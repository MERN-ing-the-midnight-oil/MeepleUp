import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useAuth } from "../auth.jsx";
import { CameraCapture } from "../components/CameraCapture.jsx";
import { GoogleLoginButton, usePhotoAuth } from "../components/RecognitionAuthPrompt.jsx";
import { primeCamera } from "../services/cameraPrime.js";
import { batchLoadingLabel, scanStackFiles, unreadNote } from "../services/scanPipeline.js";
import { clearSessionDraft, takeSessionDraft, writeSessionDraft } from "../services/sessionDraft.js";
import {
  hasSubmittedCollection,
  markCollectionSubmitted,
  readActiveTableId,
  rememberActiveTable,
} from "../services/collectionGate.js";
import { addGamesToTable, createTable } from "../services/tables.js";
import { getVenue, listVenueGames, mergeShelfGames, venueLoadError } from "../services/venues.js";

const SCAN_PILE_KEY = "meeple_matcher_scan_pile";

function mergeGames(current, results) {
  return mergeShelfGames(
    current,
    results.map((result) => result.game).filter(Boolean),
  );
}

export function ScanScreen() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const venueParam = params.get("venue") || "";
  const { user, isGuest, ensureSession, authError } = useAuth();
  const runScanRef = useRef(async () => {});
  const { submitPhoto, prompt: recognitionPrompt, promptOpen } = usePhotoAuth((files) => runScanRef.current(files));
  const [cameraWanted, setCameraWanted] = useState(!venueParam);
  const cameraOpen = cameraWanted && !promptOpen;
  const [pile, setPile] = useState([]);
  const [misses, setMisses] = useState([]);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [scanning, setScanning] = useState(false);
  const [progress, setProgress] = useState(null);
  const [unread, setUnread] = useState(0);
  const [saving, setSaving] = useState(false);
  const [venueName, setVenueName] = useState("");
  const [venueLoading, setVenueLoading] = useState(Boolean(venueParam));

  useEffect(() => {
    if (venueParam) return undefined;
    const games = takeSessionDraft(SCAN_PILE_KEY);
    if (Array.isArray(games) && games.length) setPile(games);
    return undefined;
  }, [venueParam]);

  useEffect(() => {
    if (!venueParam) return undefined;
    let cancelled = false;
    (async () => {
      try {
        await ensureSession();
        const venue = await getVenue(venueParam);
        if (cancelled) return;
        if (!venue) {
          setError("Ask the cafe for a new flyer.");
          setVenueLoading(false);
          return;
        }
        const games = await listVenueGames(venue.id);
        if (cancelled) return;
        setVenueName(venue.name || "this cafe");
        setPile(games);
        setVenueLoading(false);
      } catch (err) {
        console.error(err);
        if (cancelled) return;
        setError(venueLoadError(err));
        setVenueLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [venueParam, ensureSession]);

  const runScan = async (input) => {
    const files = (Array.isArray(input) ? input : [input]).filter(Boolean);
    if (!files.length || scanning) return;
    setCameraWanted(false);
    setScanning(true);
    setProgress({ index: 1, total: files.length });
    setUnread(0);
    setError("");
    setStatus("");
    try {
      const { results, unread: missedPhotos } = await scanStackFiles(files, {
        onProgress: setProgress,
      });
      const resolved = results.filter((result) => result.game);
      const missed = results.filter((result) => result.unresolved).map((result) => result.title).filter(Boolean);
      if (!resolved.length) {
        setStatus("No games found. Try closer, with less glare.");
      } else {
        setPile((current) => mergeGames(current, results));
        setStatus("");
      }
      setUnread(missedPhotos);
      if (missed.length) {
        setMisses((current) => [...current, ...missed.filter((title) => !current.includes(title))]);
      }
    } catch (err) {
      console.error(err);
      setError(err.message || "Scan failed.");
      setStatus("");
    } finally {
      setScanning(false);
      setProgress(null);
    }
  };
  runScanRef.current = runScan;

  const finish = async () => {
    if (!pile.length || saving) return;
    setSaving(true);
    setError("");
    setStatus("Saving the stack…");
    try {
      const user = await ensureSession();
      const requested = params.get("table");
      let tableId = requested || null;
      if (!tableId && !venueParam && !hasSubmittedCollection()) {
        tableId = readActiveTableId();
      }
      if (!tableId) {
        tableId = await createTable(user, {
          venueId: venueParam || undefined,
          venueName: venueName || undefined,
        });
        rememberActiveTable(tableId);
      }
      await addGamesToTable(tableId, user, pile);
      markCollectionSubmitted({ tableId, games: pile });
      navigate(`/t/${tableId}?invite=1`, { replace: true });
    } catch (err) {
      console.error(err);
      setError(err.message || "Could not save the stack.");
      setStatus("");
      setSaving(false);
    }
  };

  if (scanning) {
    return (
      <div className="boot" role="status">
        <p>{batchLoadingLabel(progress)}</p>
      </div>
    );
  }

  return (
    <div className="screen">
      <header className="page-header">
        <Link to="/" className="back">← Home</Link>
        <h1>Show the games</h1>
        <p>
          {venueName
            ? `These are ${venueName}'s games, already identified. Remove any that aren't in play, or photograph a box that isn't on the list.`
            : venueLoading
              ? "Opening the cafe's games…"
              : "Photograph the boxes you're choosing from. Take or choose several photos, then submit them together."}
        </p>
      </header>

      {error || authError ? <p className="status-line is-error">{error || authError}</p> : null}
      {status ? <p className="status-line" role="status">{status}</p> : null}

      {pile.length ? (
        <div className="game-list">
          <h2 className="stack-heading">The stack · {pile.length}</h2>
          {pile.map((game) => {
            const image = game.thumbnail || game.image;
            return (
              <article className="game-card" key={game.bggId || game.id}>
                <div className="game-card__media">
                  {image ? <img src={image} alt="" /> : <div className="game-card__placeholder">No art</div>}
                </div>
                <div className="game-card__body">
                  <h3 className="game-card__title">{game.title || game.name}</h3>
                  <p className="game-card__meta">
                    {[game.yearPublished, game.publisher].filter(Boolean).join(" · ")}
                  </p>
                  <button
                    type="button"
                    className="btn btn--ghost btn--small"
                    onClick={() => setPile((current) => current.filter((item) => item !== game))}
                  >
                    Remove
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <section className="panel">
          <p className="muted">
            {venueLoading
              ? "Opening the cafe's games…"
              : "No games yet. Add photos of the boxes you're choosing from."}
          </p>
        </section>
      )}

      {unread ? <p className="muted scan-misses">{unreadNote(unread)}</p> : null}

      {misses.length ? (
        <p className="muted scan-misses">
          Couldn't match {misses.join(", ")}. A closer photo of those boxes usually finds them.
        </p>
      ) : null}

      <div className="stack-actions">
        {pile.length ? (
          <button
            type="button"
            className="btn btn--primary btn--xl"
            disabled={saving || venueLoading}
            onClick={finish}
          >
            {saving ? "Creating the invite…" : "All done"}
          </button>
        ) : null}
        <button
          type="button"
          className={`btn btn--xl ${pile.length ? "btn--secondary" : "btn--primary"}`}
          disabled={saving || venueLoading}
          onClick={() => {
            primeCamera();
            setCameraWanted(true);
          }}
        >
          {pile.length ? "Add more photos" : "Add photos"}
        </button>
        {user && !user.isAnonymous ? null : (
          <GoogleLoginButton
            disabled={scanning || saving || venueLoading}
            beforeSignIn={() => {
              if (!venueParam && pile.length) writeSessionDraft(SCAN_PILE_KEY, pile);
            }}
            onSignedIn={() => clearSessionDraft(SCAN_PILE_KEY)}
            onError={setError}
          />
        )}
      </div>

      {isGuest ? (
        <p className="hero__hint">You’re browsing as a guest. Your info won’t be saved to an account.</p>
      ) : null}

      {recognitionPrompt}

      <CameraCapture
        open={cameraOpen}
        onClose={() => setCameraWanted(false)}
        onSubmit={(files) => {
          setCameraWanted(false);
          submitPhoto(files);
        }}
      />
    </div>
  );
}
