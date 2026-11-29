import { useState } from "react";
import { useAuth } from "../auth.jsx";
import { friendlyAuthError } from "../services/authErrors.js";

export function AccountPrompt({ open, onDismiss, onCancel }) {
  const { isGuest, signInGoogle, signUpEmail, signInEmail } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  if (!open || !isGuest) return null;

  const run = async (fn) => {
    setBusy(true);
    setError("");
    try {
      await fn();
      onDismiss?.();
    } catch (err) {
      setError(friendlyAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onClick={() => {
        onCancel?.();
        onDismiss?.();
      }}
    >
      <div className="modal" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
        <h2>Keep your taste?</h2>
        <p className="muted">
          Without an account, your personal library and hearts stay only in this browser.
          Table votes live on a guest sign-in that can disappear if you clear Safari data.
        </p>
        <p className="muted">
          Make an account to keep preferences as you use Matcher over and over — and later bring them into MeepleUp.
        </p>
        {error ? <p className="status-line is-error">{error}</p> : null}
        <div className="hero__actions" style={{ marginTop: "0.75rem" }}>
          <button
            type="button"
            className="btn btn--primary"
            disabled={busy}
            onClick={() => run(() => signInGoogle())}
          >
            Use Google to log in
          </button>
          <button
            type="button"
            className="btn btn--secondary"
            disabled={busy}
            onClick={() => {
              const email = window.prompt("Email");
              const password = window.prompt("Password (6+ characters)");
              if (email && password) run(() => signUpEmail(email, password));
            }}
          >
            Email sign-up
          </button>
          <button
            type="button"
            className="btn btn--ghost"
            disabled={busy}
            onClick={() => {
              const email = window.prompt("Email");
              const password = window.prompt("Password");
              if (email && password) run(() => signInEmail(email, password));
            }}
          >
            I already have an account
          </button>
          <button
            type="button"
            className="btn btn--ghost"
            onClick={() => {
              onCancel?.();
              onDismiss?.();
            }}
          >
            Not now
          </button>
        </div>
      </div>
    </div>
  );
}
