import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../auth.jsx";
import { AccountPrompt } from "../components/AccountPrompt.jsx";
import { usePhotoAuth } from "../components/RecognitionAuthPrompt.jsx";
import { CameraCapture } from "../components/CameraCapture.jsx";
import { primeCamera } from "../services/cameraPrime.js";
import { batchLoadingLabel, scanStackFiles, unreadNote } from "../services/scanPipeline.js";
import { downloadVenueFlyer } from "../services/venueFlyer.js";
import { readSessionDraft, writeSessionDraft } from "../services/sessionDraft.js";
import {
  findVenueByOwner,
  listVenueGames,
  mergeShelfGames,
  saveVenue,
  venueJoinUrl,
} from "../services/venues.js";

const VENUE_DRAFT_KEY = "meeple_matcher_venue_draft";

export function VenueScreen() {
  const { user } = useAuth();
  const runScanRef = useRef(async () => {});
  const { submitPhoto, prompt: recognitionPrompt } = usePhotoAuth((files) => runScanRef.current(files));
  const venueIdRef = useRef("");
  const nameRef = useRef("");
  const pileRef = useRef([]);
  const pendingAction = useRef("");
  const hydratedFor = useRef("");
  const [venueId, setVenueId] = useState("");
  const [name, setName] = useState("");
  const [pile, setPile] = useState([]);
  const [misses, setMisses] = useState([]);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [scanning, setScanning] = useState(false);
  const [progress, setProgress] = useState(null);
  const [unread, setUnread] = useState(0);
  const [saving, setSaving] = useState(false);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [readyShelf, setReadyShelf] = useState(false);
  const [dirty, setDirty] = useState(false);

  venueIdRef.current = venueId;
  nameRef.current = name;
  pileRef.current = pile;

  const applySaved = (saved) => {
    setVenueId(saved.id);
    venueIdRef.current = saved.id;
    setName(saved.name);
    setDirty(false);
    setStatus("Shelf saved. The flyer code stays the same when you update it.");
  };

  const persist = async (currentUser, { nextId, nextName, nextGames } = {}) => {
    const saved = await saveVenue(currentUser, {
      venueId: nextId ?? venueIdRef.current,
      name: nextName ?? nameRef.current,
      games: nextGames ?? pileRef.current,
    });
    applySaved(saved);
    return saved;
  };

  useEffect(() => {
    if (!name.trim() && !pile.length && !venueId) return undefined;
    writeSessionDraft(VENUE_DRAFT_KEY, { name, pile, venueId });
    return undefined;
  }, [name, pile, venueId]);

  useEffect(() => {
    const draft = readSessionDraft(VENUE_DRAFT_KEY);
    if (draft) {
      if (!nameRef.current.trim() && draft.name) {
        nameRef.current = draft.name;
        setName(draft.name);
      }
      if (!pileRef.current.length && Array.isArray(draft.pile) && draft.pile.length) {
        pileRef.current = draft.pile;
        setPile(draft.pile);
      }
      if (!venueIdRef.current && draft.venueId) {
        venueIdRef.current = draft.venueId;
        setVenueId(draft.venueId);
      }
    }

    if (!user || user.isAnonymous) {
      setReadyShelf(true);
      return undefined;
    }
    let cancelled = false;
    (async () => {
      try {
        const venue = await findVenueByOwner(user.uid);
        if (cancelled) return;
        let nextId = venueIdRef.current;
        let nextName = nameRef.current;
        let nextGames = pileRef.current;
        if (venue && hydratedFor.current !== user.uid) {
          const stored = await listVenueGames(venue.id);
          if (cancelled) return;
          hydratedFor.current = user.uid;
          nextId = venue.id;
          if (!nextName.trim()) nextName = venue.name || "";
          nextGames = nextGames.length ? mergeShelfGames(stored, nextGames) : stored;
          venueIdRef.current = nextId;
          setVenueId(nextId);
          setName(nextName);
          setPile(nextGames);
        }
        const action = pendingAction.current;
        if (action) {
          pendingAction.current = "";
          setSaving(true);
          const saved = await saveVenue(user, {
            venueId: nextId,
            name: nextName,
            games: nextGames,
          });
          if (cancelled) return;
          applySaved(saved);
          if (action === "download") {
            await downloadVenueFlyer({
              venueName: saved.name,
              url: venueJoinUrl(saved.id),
            });
            setStatus("Flyer downloaded. Print it, then cut along the line.");
          }
        }
      } catch (err) {
        console.error(err);
        if (!cancelled) setError(err.message || "Could not open your shelf.");
      } finally {
        if (!cancelled) {
          setSaving(false);
          setReadyShelf(true);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [user]);

  const runScan = async (input) => {
    const files = (Array.isArray(input) ? input : [input]).filter(Boolean);
    if (!files.length || scanning) return;
    setScanning(true);
    setProgress({ index: 1, total: files.length });
    setUnread(0);
    setError("");
    setStatus("");
    try {
      const { results, unread: missedPhotos } = await scanStackFiles(files, {
        onProgress: setProgress,
      });
      const resolved = results.filter((result) => result.game).map((result) => result.game);
      const missed = results.filter((result) => result.unresolved).map((result) => result.title).filter(Boolean);
      if (!resolved.length) {
        setStatus("No games found. Try closer, with less glare.");
      } else {
        setPile((current) => mergeShelfGames(current, resolved));
        setDirty(true);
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

  const save = async () => {
    if (saving || scanning) return;
    if (!user || user.isAnonymous) {
      pendingAction.current = "save";
      setAccountOpen(true);
      return;
    }
    setSaving(true);
    setError("");
    try {
      await persist(user);
    } catch (err) {
      console.error(err);
      setError(err.message || "Could not save the shelf.");
    } finally {
      setSaving(false);
    }
  };

  const download = async () => {
    if (saving || scanning) return;
    if (!user || user.isAnonymous) {
      pendingAction.current = "download";
      setAccountOpen(true);
      return;
    }
    setSaving(true);
    setError("");
    try {
      const saved = dirty || !venueIdRef.current
        ? await persist(user)
        : { id: venueIdRef.current, name: nameRef.current.trim() };
      await downloadVenueFlyer({
        venueName: saved.name,
        url: venueJoinUrl(saved.id),
      });
      setStatus("Flyer downloaded. Print it, then cut along the line.");
    } catch (err) {
      console.error(err);
      setError(err.message || "Could not download the flyer.");
    } finally {
      setSaving(false);
    }
  };

  const flyerUrl = venueId ? venueJoinUrl(venueId) : "";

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
        <h1>Your shelf</h1>
        <p>
          Photograph the games on the shelf. Take or choose several photos, then submit them together. Groups who scan your flyer start from this list.
        </p>
      </header>

      {error ? <p className="status-line is-error">{error}</p> : null}
      {status ? <p className="status-line" role="status">{status}</p> : null}

      {!readyShelf ? (
        <p className="muted">Opening your shelf…</p>
      ) : (
        <>
          <label className="field">
            <span>Cafe name</span>
            <input
              value={name}
              onChange={(event) => {
                setName(event.target.value);
                setDirty(true);
              }}
              placeholder="The Dice Cup"
              maxLength={80}
              aria-label="Cafe name"
            />
          </label>

          {pile.length ? (
            <div className="game-list">
              <h2 className="stack-heading">On the shelf · {pile.length}</h2>
              {pile.map((game) => {
                const id = String(game.bggId || game.id);
                const image = game.thumbnail || game.image;
                return (
                  <article className="game-card" key={id}>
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
                        onClick={() => {
                          setPile((current) => current.filter((item) => String(item.bggId || item.id) !== id));
                          setDirty(true);
                        }}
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
                No games yet. Add photos of the shelf, then save it.
              </p>
            </section>
          )}

          {unread ? <p className="muted scan-misses">{unreadNote(unread)}</p> : null}

          {misses.length ? (
            <p className="muted scan-misses">
              Couldn't match {misses.join(", ")}. A closer photo of those boxes usually finds them.
            </p>
          ) : null}

          {flyerUrl && !dirty ? (
            <p className="join-url">Flyer link: <a href={flyerUrl}>{flyerUrl}</a></p>
          ) : null}

          <div className="stack-actions">
            <button
              type="button"
              className="btn btn--primary btn--xl"
              disabled={!pile.length || !name.trim() || saving || scanning}
              onClick={save}
            >
              {saving ? "Saving…" : "Save shelf"}
            </button>
            <button
              type="button"
              className="btn btn--secondary"
              disabled={!pile.length || !name.trim() || saving || scanning}
              onClick={download}
            >
              Download flyer
            </button>
            <button
              type="button"
              className="btn btn--secondary"
              disabled={scanning || saving}
              onClick={() => {
                primeCamera();
                setCameraOpen(true);
              }}
            >
              {pile.length ? "Add more photos" : "Add photos"}
            </button>
          </div>
        </>
      )}

      {recognitionPrompt}
      <AccountPrompt
        open={accountOpen}
        onCancel={() => {
          pendingAction.current = "";
        }}
        onDismiss={() => setAccountOpen(false)}
      />
      <CameraCapture
        open={cameraOpen}
        onClose={() => setCameraOpen(false)}
        onSubmit={(files) => {
          setCameraOpen(false);
          submitPhoto(files);
        }}
      />
    </div>
  );
}
