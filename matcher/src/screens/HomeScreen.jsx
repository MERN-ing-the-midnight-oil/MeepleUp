import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../auth.jsx";
import { GoogleLoginButton } from "../components/RecognitionAuthPrompt.jsx";
import { hasSubmittedCollection, readActiveTableId } from "../services/collectionGate.js";
import { openGameCollection } from "../services/openCollection.js";

export function HomeScreen() {
  const navigate = useNavigate();
  const { user, isGuest, ensureSession, authError } = useAuth();
  const named = Boolean(user && !user.isAnonymous);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const tableId = readActiveTableId();
  const canReturn = Boolean(tableId && hasSubmittedCollection());

  const showGames = async () => {
    setBusy(true);
    setError("");
    try {
      await openGameCollection({ ensureSession, navigate });
    } catch (err) {
      console.error(err);
      setError(err.message || "Could not start.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="screen screen--home">
      <header className="hero">
        <img className="hero__mark" src={`${import.meta.env.BASE_URL}matcher-icon.png`} alt="" />
        <p className="hero__eyebrow">Open gaming · conventions · game night</p>
        <h1 className="hero__brand">
          Meeple Matcher <span className="hero__by">by MeepleUp</span>
        </h1>
        <a
          className="hero__powered"
          href="https://boardgamegeek.com/"
          target="_blank"
          rel="noreferrer"
        >
          <img src={`${import.meta.env.BASE_URL}bgg-logo-color.png`} alt="Powered by BGG" />
        </a>
        <ol className="hero__tag hero__steps">
          <li>Photograph your games (we’ll identify them).</li>
          <li>We get to know all players with a five-minute survey.</li>
          <li>We tell you which games would likely be loved by all.</li>
        </ol>
        {canReturn ? (
          <p className="hero__hint">Your stack is saved on this phone.</p>
        ) : null}
      </header>

      <div className="stack-actions">
        {canReturn ? (
          <Link className="btn btn--primary btn--xl home-start" to={`/t/${tableId}`}>
            Back to the stack
          </Link>
        ) : (
          <button
            type="button"
            className="btn btn--primary btn--xl home-start"
            disabled={busy}
            onClick={showGames}
          >
            {busy ? "Starting…" : "Photograph your games"}
          </button>
        )}
        {named ? null : (
          <GoogleLoginButton disabled={busy} onError={setError} />
        )}
        {error || authError ? <p className="status-line is-error">{error || authError}</p> : null}
      </div>

      {isGuest ? (
        <p className="hero__hint">You’re browsing as a guest. Your info won’t be saved to an account.</p>
      ) : null}
      <p className="cafe-link">
        <Link to="/venue">Game cafe? Set up your shelf.</Link>
      </p>
    </div>
  );
}
