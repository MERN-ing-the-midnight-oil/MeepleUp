const GUEST_ACK_KEY = "meeple_matcher_guest_ack";

/** Phones and in-app browsers block Firebase's Google popup, so they use a full-page redirect. */
export function prefersOAuthRedirect(nav = typeof navigator === "undefined" ? undefined : navigator) {
  if (!nav) return false;
  const ua = nav.userAgent || "";
  if (/Android|iPhone|iPad|iPod|Mobile|Instagram|FBAN|FBAV|Line\//i.test(ua)) return true;
  return nav.platform === "MacIntel" && Number(nav.maxTouchPoints) > 1;
}

export function isPopupBlockedError(error) {
  const code = error?.code || "";
  return (
    code === "auth/popup-blocked"
    || code === "auth/popup-closed-by-user"
    || code === "auth/cancelled-popup-request"
  );
}

/**
 * Game recognition needs a Firebase session. A named account can go straight
 * through. A guest must see the "won't be saved" warning once.
 */
export function needsAccountChoice(user, acknowledged) {
  if (!user) return true;
  if (user.isAnonymous && !acknowledged) return true;
  return false;
}

export function guestAcknowledged() {
  try {
    return globalThis.localStorage?.getItem(GUEST_ACK_KEY) === "1";
  } catch {
    return false;
  }
}

export function acknowledgeGuest() {
  try {
    globalThis.localStorage?.setItem(GUEST_ACK_KEY, "1");
  } catch {
    /* private mode */
  }
}

export function friendlyAuthError(error) {
  const code = error?.code || "";
  if (code === "auth/operation-not-allowed" || code === "auth/admin-restricted-operation") {
    return "Continuing without an account isn't available right now. Use Google to log in.";
  }
  if (code === "auth/unauthorized-domain") {
    return "Google sign-in isn't allowed from this address. Add it under Firebase Authentication → Authorized domains, or open Matcher on meepleup.com.";
  }
  if (code === "auth/popup-closed-by-user" || code === "auth/cancelled-popup-request") {
    return "Google sign-in was cancelled.";
  }
  if (code === "auth/network-request-failed") {
    return "Couldn't reach Google. Check your connection and try again.";
  }
  if (code === "auth/account-exists-with-different-credential") {
    return "That email already uses a different sign-in method.";
  }
  return error?.message || "Could not sign in.";
}
