import { useEffect, useRef, useState } from "react";
import { useAuth } from "../auth.jsx";
import { auth } from "../firebase.js";
import {
  acknowledgeGuest,
  friendlyAuthError,
  guestAcknowledged,
  needsAccountChoice,
  prefersOAuthRedirect,
} from "../services/authErrors.js";
import {
  claimPendingPhoto,
  discardPendingPhoto,
  finishPendingPhotoClaim,
  peekPendingPhoto,
  stashPendingPhoto,
} from "../services/pendingPhoto.js";

export function GoogleLoginButton({
  beforeSignIn,
  onSignedIn,
  onError,
  disabled,
  className = "btn btn--secondary",
}) {
  const { signInGoogle } = useAuth();
  const [busy, setBusy] = useState(false);

  return (
    <button
      type="button"
      className={className}
      disabled={disabled || busy}
      onClick={async () => {
        setBusy(true);
        try {
          await beforeSignIn?.();
          const signedIn = await signInGoogle();
          if (signedIn) onSignedIn?.();
        } catch (err) {
          onError?.(friendlyAuthError(err));
        } finally {
          setBusy(false);
        }
      }}
    >
      {busy ? "Opening Google…" : "Use Google to log in"}
    </button>
  );
}

function RecognitionAuthPrompt({ open, busy, error, onGoogle, onGuest, onCancel }) {
  if (!open) return null;

  return (
    <div className="modal-backdrop" role="presentation" onClick={busy ? undefined : onCancel}>
      <div
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="recognition-auth-title"
        onClick={(event) => event.stopPropagation()}
      >
        <h2 id="recognition-auth-title">Identify these games</h2>
        <p className="muted">
          Use Google to log in and your games and survey answers are saved with your MeepleUp account.
        </p>
        {error ? <p className="status-line is-error">{error}</p> : null}
        <div className="modal-actions">
          <button
            type="button"
            className="btn btn--primary"
            disabled={Boolean(busy)}
            onClick={onGoogle}
          >
            {busy === "google" ? "Opening Google…" : "Use Google to log in"}
          </button>
          <p className="modal-warning">
            Continue without an account and your info won’t be saved. It stays on this phone until the browser data is cleared.
          </p>
          <button
            type="button"
            className="btn btn--secondary"
            disabled={Boolean(busy)}
            onClick={onGuest}
          >
            {busy === "guest" ? "Continuing…" : "Continue without an account"}
          </button>
          <button type="button" className="btn btn--ghost" disabled={Boolean(busy)} onClick={onCancel}>
            Not now
          </button>
        </div>
      </div>
    </div>
  );
}

function asPhotoList(input) {
  return (Array.isArray(input) ? input : [input]).filter(Boolean);
}

/**
 * Holds games photos until the visitor either signs in with Google
 * or continues as a guest. On iPhone, Google leaves the page, so the
 * photos are stored and picked up when they come back.
 */
export function usePhotoAuth(onAuthed) {
  const { user, startAsGuest, signInGoogle, authError, clearAuthError } = useAuth();
  const onAuthedRef = useRef(onAuthed);
  const held = useRef(null);
  const signingInHere = useRef(false);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");

  onAuthedRef.current = onAuthed;

  useEffect(() => {
    // A sign-in that started on this page scans the photo it already holds.
    // This effect only resumes a photo that survived a full-page Google redirect.
    if (!user || signingInHere.current) return undefined;
    let active = true;
    claimPendingPhoto().then((files) => {
      if (!active) return;
      finishPendingPhotoClaim();
      if (!files?.length) return;
      if (needsAccountChoice(user, guestAcknowledged())) {
        held.current = files;
        setError("");
        setOpen(true);
        return;
      }
      onAuthedRef.current(files);
    });
    return () => {
      active = false;
    };
  }, [user]);

  useEffect(() => {
    if (user || !authError) return undefined;
    let active = true;
    peekPendingPhoto().then((files) => {
      if (!active || !files?.length) return;
      held.current = files;
      setOpen(true);
    });
    return () => {
      active = false;
    };
  }, [user, authError]);

  const submitPhoto = (input) => {
    const files = asPhotoList(input);
    if (!files.length) return;
    const current = auth?.currentUser || user;
    if (!needsAccountChoice(current, guestAcknowledged())) {
      onAuthedRef.current(files);
      return;
    }
    held.current = files;
    setError("");
    clearAuthError();
    setOpen(true);
  };

  const continueAsGuest = async () => {
    signingInHere.current = true;
    setBusy("guest");
    setError("");
    clearAuthError();
    try {
      await discardPendingPhoto();
      if (!auth?.currentUser) await startAsGuest();
      acknowledgeGuest();
      const files = held.current;
      held.current = null;
      setOpen(false);
      if (files?.length) onAuthedRef.current(files);
    } catch (err) {
      setError(friendlyAuthError(err));
    } finally {
      signingInHere.current = false;
      setBusy("");
    }
  };

  const useGoogle = async () => {
    signingInHere.current = true;
    setBusy("google");
    setError("");
    clearAuthError();
    const files = held.current;
    try {
      if (files?.length && prefersOAuthRedirect()) {
        try {
          await stashPendingPhoto(files);
        } catch (err) {
          console.warn("Could not keep the photos across Google sign-in:", err);
        }
      }
      const signedIn = await signInGoogle();
      if (!signedIn) return;
      await discardPendingPhoto();
      held.current = null;
      setOpen(false);
      if (files?.length) onAuthedRef.current(files);
    } catch (err) {
      setError(friendlyAuthError(err));
    } finally {
      signingInHere.current = false;
      setBusy("");
    }
  };

  const prompt = (
    <RecognitionAuthPrompt
      open={open}
      busy={busy}
      error={error || authError || ""}
      onGoogle={useGoogle}
      onGuest={continueAsGuest}
      onCancel={() => {
        held.current = null;
        setOpen(false);
      }}
    />
  );

  return { submitPhoto, prompt, promptOpen: open };
}
