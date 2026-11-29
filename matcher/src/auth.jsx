import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import {
  onAuthStateChanged,
  signInAnonymously,
  signOut as firebaseSignOut,
  linkWithCredential,
  linkWithPopup,
  linkWithRedirect,
  EmailAuthProvider,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithRedirect,
  signInWithCredential,
  getRedirectResult,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
} from "firebase/auth";
import { doc, getDoc, setDoc, serverTimestamp } from "firebase/firestore";
import { auth, db, firebaseReady } from "./firebase.js";
import {
  friendlyAuthError,
  isPopupBlockedError,
  prefersOAuthRedirect,
} from "./services/authErrors.js";

const AuthContext = createContext(null);

async function ensureMatcherProfile(user) {
  if (!db || !user) return null;
  const ref = doc(db, "users", user.uid);
  const snap = await getDoc(ref);
  if (snap.exists()) {
    const data = snap.data() || {};
    const apps = { ...(data.apps || {}), matcher: true };
    await setDoc(
      ref,
      {
        apps,
        updatedAt: serverTimestamp(),
        matcher: {
          ...(data.matcher || {}),
          lastOpenedAt: serverTimestamp(),
        },
      },
      { merge: true },
    );
    return { id: user.uid, ...data, apps };
  }

  const profile = {
    id: user.uid,
    email: user.email || null,
    name: user.displayName || (user.isAnonymous ? "Guest" : ""),
    origin: "matcher",
    apps: { matcher: true },
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    matcher: {
      onboardingComplete: false,
      lastOpenedAt: serverTimestamp(),
    },
  };
  await setDoc(ref, profile, { merge: true });
  return profile;
}

async function recoverExistingGoogleAccount(error) {
  const code = String(error?.code || "");
  if (!code.includes("credential-already-in-use") || !auth) return false;
  const credential = GoogleAuthProvider.credentialFromError(error);
  if (!credential) return false;
  await signInWithCredential(auth, credential);
  return true;
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [profile, setProfile] = useState(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState(null);
  const [authError, setAuthError] = useState("");

  const clearAuthError = useCallback(() => setAuthError(""), []);

  useEffect(() => {
    if (!firebaseReady || !auth) {
      setReady(true);
      setError("Firebase is not configured. Check EXPO_PUBLIC_FIREBASE_* env vars.");
      return undefined;
    }

    let cancelled = false;

    const unsub = onAuthStateChanged(auth, async (next) => {
      setUser(next);
      if (next && !next.isAnonymous) {
        try {
          const p = await ensureMatcherProfile(next);
          setProfile(p);
        } catch (err) {
          console.warn("Profile sync failed:", err);
          setProfile(null);
        }
      } else {
        setProfile(null);
      }
      setReady(true);
    });

    getRedirectResult(auth).catch(async (err) => {
      console.warn("Google redirect failed:", err);
      try {
        const recovered = await recoverExistingGoogleAccount(err);
        if (!recovered && !cancelled) setAuthError(friendlyAuthError(err));
      } catch (recoverErr) {
        console.warn("Google account switch failed:", recoverErr);
        if (!cancelled) setAuthError(friendlyAuthError(err));
      }
    });

    return () => {
      cancelled = true;
      unsub();
    };
  }, []);

  const startAsGuest = useCallback(async () => {
    if (!auth) throw new Error("Firebase auth is not available.");
    setAuthError("");
    const cred = await signInAnonymously(auth);
    return cred.user;
  }, []);

  const ensureSession = useCallback(async () => {
    if (!auth) throw new Error("Firebase auth is not available.");
    if (auth.currentUser) return auth.currentUser;
    const cred = await signInAnonymously(auth);
    return cred.user;
  }, []);

  const signInEmail = useCallback(async (email, password) => {
    if (!auth) throw new Error("Firebase auth is not available.");
    setError(null);
    const cred = await signInWithEmailAndPassword(auth, email, password);
    await ensureMatcherProfile(cred.user);
    return cred.user;
  }, []);

  const signUpEmail = useCallback(async (email, password, name) => {
    if (!auth) throw new Error("Firebase auth is not available.");
    setError(null);
    let cred;
    if (auth.currentUser?.isAnonymous) {
      const emailCred = EmailAuthProvider.credential(email, password);
      cred = await linkWithCredential(auth.currentUser, emailCred);
    } else {
      cred = await createUserWithEmailAndPassword(auth, email, password);
    }
    const ref = doc(db, "users", cred.user.uid);
    await setDoc(
      ref,
      {
        email,
        name: name || "",
        origin: "matcher",
        apps: { matcher: true },
        updatedAt: serverTimestamp(),
        createdAt: serverTimestamp(),
      },
      { merge: true },
    );
    return cred.user;
  }, []);

  const signInGoogle = useCallback(async () => {
    if (!auth) throw new Error("Firebase auth is not available.");
    setAuthError("");
    const provider = new GoogleAuthProvider();
    provider.addScope("profile");
    provider.addScope("email");
    const current = auth.currentUser;
    const linkGuest = Boolean(current?.isAnonymous);

    const redirect = async () => {
      if (linkGuest) await linkWithRedirect(current, provider);
      else await signInWithRedirect(auth, provider);
      return null;
    };

    if (prefersOAuthRedirect()) return redirect();

    try {
      let cred;
      if (linkGuest) {
        try {
          cred = await linkWithPopup(current, provider);
        } catch (err) {
          if (String(err?.code || "").includes("credential-already-in-use")) {
            cred = await signInWithPopup(auth, provider);
          } else if (isPopupBlockedError(err)) {
            return redirect();
          } else {
            throw err;
          }
        }
      } else {
        cred = await signInWithPopup(auth, provider);
      }
      await ensureMatcherProfile(cred.user);
      return cred.user;
    } catch (err) {
      if (isPopupBlockedError(err)) return redirect();
      throw err;
    }
  }, []);

  const signOut = useCallback(async () => {
    if (!auth) return;
    await firebaseSignOut(auth);
    setProfile(null);
  }, []);

  const value = useMemo(
    () => ({
      user,
      profile,
      ready,
      error,
      isGuest: Boolean(user?.isAnonymous),
      isSignedIn: Boolean(user),
      authError,
      clearAuthError,
      startAsGuest,
      ensureSession,
      signInEmail,
      signUpEmail,
      signInGoogle,
      signOut,
    }),
    [
      user,
      profile,
      ready,
      error,
      authError,
      clearAuthError,
      startAsGuest,
      ensureSession,
      signInEmail,
      signUpEmail,
      signInGoogle,
      signOut,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
