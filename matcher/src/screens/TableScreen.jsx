import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useAuth } from "../auth.jsx";
import { CameraCapture } from "../components/CameraCapture.jsx";
import { PlayerSwitch } from "../components/PlayerSwitch.jsx";
import { usePhotoAuth } from "../components/RecognitionAuthPrompt.jsx";
import { primeCamera } from "../services/cameraPrime.js";
import { batchLoadingLabel, scanStackFiles, unreadNote } from "../services/scanPipeline.js";
import { recommendStack, memberProfileFromAnchors } from "../services/tasteProfile.js";
import {
  TIME_RANGE_MIN,
  TIME_RANGE_OPEN,
  TIME_STEP_MINUTES,
  buildShortlist,
  displayedRange,
  formatMinutes,
  formatTimeRange,
  playingTimeUnknown,
  snapMinutes,
  stepMinutes,
  timeLimits,
} from "../services/groupHappiness.js";
import { forgetActiveTable, markCollectionSubmitted } from "../services/collectionGate.js";
import {
  emptySeat,
  ensureOwner,
  localMemberId,
  memberIdForViewer,
  readTableSeat,
  rememberExtra,
} from "../services/tableSeats.js";
import { useTaste } from "../taste.jsx";
import {
  addGamesToTable,
  joinTable,
  setTableTime,
  subscribeTable,
  subscribeTableGames,
  tableJoinUrl,
  writeTableMember,
} from "../services/tables.js";

function formatHearts(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return "0";
  return number.toFixed(1).replace(/\.0$/, "");
}

function namesOf(ids, memberNames) {
  return (ids || []).map((id) => memberNames?.[id] || "Guest").join(", ");
}

function heartSpread(heartsById, memberNames) {
  return Object.entries(heartsById || {})
    .map(([id, hearts]) => `${memberNames?.[id] || "Guest"} ${formatHearts(hearts)}♥`)
    .join(" · ");
}

function ReasonList({ people, viewerId }) {
  if (!viewerId) return null;
  const reason = (people || []).find((person) => person?.id === viewerId && person.text);
  if (!reason) return null;
  return <p className="rank-reason">{reason.text}</p>;
}

function TakeSurvey({ tableId }) {
  return (
    <section className="panel">
      <h2>Take the survey</h2>
      <p className="muted">
        These are the games you’re choosing from. The survey learns which of them this group enjoys.
      </p>
      <Link className="btn btn--primary" to={`/quiz?next=${encodeURIComponent(`/t/${tableId}`)}`}>
        Take the survey
      </Link>
    </section>
  );
}

function SurveyRoster({ table, alsoDone }) {
  const ids = table?.memberIds || [];
  const profiles = table?.memberProfiles || {};
  const names = table?.memberNames || {};
  const done = (id) => Boolean(profiles[id]) || alsoDone.has(id);
  const finished = ids.filter(done);
  const pending = ids.filter((id) => !done(id));
  const waitingForGroup = ids.length < 2;

  return (
    <section className="panel">
      <h2>Still taking the survey</h2>
      {waitingForGroup ? (
        <p className="muted">
          You’re done. The results show up when everyone who joins has finished the survey.
        </p>
      ) : (
        <p className="muted">
          Results show up when {pending.map((id) => names[id] || "Someone").join(", ")} {pending.length === 1 ? "finishes" : "finish"}.
        </p>
      )}
      <ul className="survey-roster">
        {finished.map((id) => (
          <li key={id}>
            <span>{names[id] || "Someone"}</span>
            <span className="survey-roster__state survey-roster__state--done">Done</span>
          </li>
        ))}
        {pending.map((id) => (
          <li key={id}>
            <span>{names[id] || "Someone"}</span>
            <span className="survey-roster__state survey-roster__state--wait">Still going</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function InviteModal({ open, onClose, qrSrc, joinUrl, tableId, hasCompletedQuiz, onAddPlayer }) {
  const [copied, setCopied] = useState(false);
  const [naming, setNaming] = useState(false);
  const [deviceName, setDeviceName] = useState("");
  const [adding, setAdding] = useState(false);
  const [addError, setAddError] = useState("");
  const nameRef = useRef(null);

  useEffect(() => {
    if (!open) {
      setCopied(false);
      setNaming(false);
      setDeviceName("");
      setAdding(false);
      setAddError("");
      return undefined;
    }
    const onKey = (event) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  useEffect(() => {
    if (naming) nameRef.current?.focus();
  }, [naming]);

  if (!open) return null;

  const shareLink = async () => {
    if (!joinUrl) return;
    if (typeof navigator.share === "function") {
      const payload = { title: "Invite Players", url: joinUrl };
      try {
        const canShare = typeof navigator.canShare !== "function" || navigator.canShare(payload);
        await navigator.share(canShare ? payload : { title: "Invite Players", text: joinUrl });
        return;
      } catch (error) {
        if (error?.name === "AbortError") return;
      }
    }
    try {
      await navigator.clipboard.writeText(joinUrl);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  const addHere = async (event) => {
    event.preventDefault();
    const name = deviceName.trim();
    if (!name || adding) return;
    setAdding(true);
    setAddError("");
    try {
      await onAddPlayer(name);
    } catch (err) {
      setAddError(err.message || "Could not add that player.");
      setAdding(false);
    }
  };

  return (
    <div className="modal-backdrop" role="presentation" onClick={onClose}>
      <div
        className="modal invite-qr"
        role="dialog"
        aria-modal="true"
        aria-labelledby="invite-title"
        onClick={(event) => event.stopPropagation()}
      >
        <h2 id="invite-title">Invite Players</h2>
        <p className="muted">
          Share this link with each person you are wanting to play with.
        </p>
        {qrSrc ? <img className="qr-image" src={qrSrc} alt="Invite link QR code" /> : null}
        {joinUrl ? <p className="join-url"><a href={joinUrl}>{joinUrl}</a></p> : null}
        <div className="modal-actions">
          {hasCompletedQuiz ? null : (
            <Link className="btn btn--primary" to={`/quiz?next=${encodeURIComponent(`/t/${tableId}`)}`}>
              Take the survey
            </Link>
          )}
          <button type="button" className="btn btn--secondary" onClick={shareLink}>
            {copied ? "Link copied" : "Share link"}
          </button>
        </div>
        <div className="invite-or"><span>or</span></div>
        <form className="field invite-device" onSubmit={addHere}>
          {naming ? (
            <>
              <span>Their name</span>
              <input
                ref={nameRef}
                aria-label="Name of the player on this device"
                placeholder="Their name"
                value={deviceName}
                autoComplete="nickname"
                enterKeyHint="done"
                onChange={(event) => setDeviceName(event.target.value)}
              />
            </>
          ) : null}
          <button
            type={naming ? "submit" : "button"}
            className="btn btn--secondary"
            disabled={adding || (naming && !deviceName.trim())}
            onClick={naming ? undefined : () => setNaming(true)}
          >
            {adding ? "Adding…" : "Add another player using this device"}
          </button>
          {addError ? <p className="status-line is-error">{addError}</p> : null}
        </form>
        <div className="modal-actions">
          <button type="button" className="btn btn--ghost" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
}

function ShortlistPanel({
  tableId,
  hasCompletedQuiz,
  allQuizzed,
  missingNames,
  games,
  shortlist,
  memberNames,
  viewerId,
}) {
  if (!hasCompletedQuiz) {
    if (!games.length) return null;
    return (
      <section className="panel">
        <h2>Play one of these</h2>
        <p className="muted">
          These are the games you’re choosing from. Take the survey so Matcher can see which ones the table would enjoy.
        </p>
        <Link className="btn btn--primary" to={`/quiz?next=${encodeURIComponent(`/t/${tableId}`)}`}>
          Take the survey
        </Link>
      </section>
    );
  }
  if (!games.length) return null;
  if (!allQuizzed) {
    return (
      <section className="panel">
        <h2>Play one of these</h2>
        <p className="muted">
          Waiting for {missingNames.join(", ")} to finish the quiz.
          Then Beeple totals predicted hearts for the whole table.
        </p>
      </section>
    );
  }
  if (shortlist.filteredAll) {
    return (
      <section className="panel">
        <h2>Play one of these</h2>
        <p className="muted">Nothing in this stack fits that time.</p>
      </section>
    );
  }
  if (shortlist.unseated) {
    return (
      <section className="panel">
        <h2>Play one of these</h2>
        <p className="muted">
          None of these games can seat everyone here, and no combination of best-with counts splits the group evenly.
        </p>
      </section>
    );
  }
  if (!shortlist.picks.length) {
    return (
      <section className="panel">
        <h2>Play one of these</h2>
        <p className="muted">The quizzes didn’t record games anyone loves or likes yet.</p>
      </section>
    );
  }
  return (
    <section className="panel">
      <h2>Play one of these</h2>
      <p className="muted">
        Each total adds everyone’s predicted hearts. A game also gets one heart per person
        when it is best with this many players, or when someone here can teach it.
        Your note on each game says why you might like it, based on games you already love or like.
      </p>
      {shortlist.weak ? (
        <p className="muted">Best of this stack. None are a strong match.</p>
      ) : null}
      {shortlist.hiddenCount > 0 ? (
        <p className="muted">Games outside this time are left off this list.</p>
      ) : null}
      <ol className="rank-list">
        {shortlist.picks.map((pick, index) => (
          pick.kind === "split" ? (
            <li key={pick.seated.map((seat) => seat.game.bggId).join("-")}>
              <span className="rank-list__n">{index + 1}</span>
              <span className="rank-list__title">
                {pick.seated.map((seat) => seat.game.title).join(" + ")}
              </span>
              <span className="rank-list__meta">
                Total {formatHearts(pick.total)} · split the table
              </span>
              {pick.seated.map((seat) => (
                <div className="rank-list__seat" key={seat.game.bggId}>
                  <span className="rank-list__meta">
                    {seat.game.title}: {heartSpread(seat.heartsById, memberNames)}
                    {seat.teacherIds.length
                      ? ` · ${namesOf(seat.teacherIds, memberNames)} can teach`
                      : ""}
                  </span>
                  <ReasonList people={seat.personal} viewerId={viewerId} />
                </div>
              ))}
            </li>
          ) : (
            <li key={pick.game.bggId}>
              <span className="rank-list__n">{index + 1}</span>
              <span className="rank-list__title">{pick.game.title}</span>
              <span className="rank-list__meta">
                {[
                  `Total ${formatHearts(pick.total)}`,
                  pick.countMatch && `Best with ${pick.game.bestPlayerCount}`,
                  pick.teacherIds.length && `${namesOf(pick.teacherIds, memberNames)} can teach`,
                  playingTimeUnknown(pick.game) && "Time unknown",
                ].filter(Boolean).join(" · ")}
              </span>
              <span className="rank-list__meta">{heartSpread(pick.heartsById, memberNames)}</span>
              <ReasonList people={pick.personal} viewerId={viewerId} />
            </li>
          )
        ))}
      </ol>
    </section>
  );
}

export function TimeRangeField({ time, onChange }) {
  const trackRef = useRef(null);
  const railRef = useRef(null);
  const rangeRef = useRef(displayedRange(time));
  const dragRef = useRef(null);
  const [range, setRange] = useState(() => displayedRange(time));
  const [drag, setDrag] = useState(null);

  useEffect(() => {
    if (dragRef.current) return;
    const next = displayedRange(time);
    rangeRef.current = next;
    setRange(next);
  }, [time]);

  const apply = (raw) => {
    const next = { min: TIME_RANGE_MIN, max: snapMinutes(raw) };
    rangeRef.current = next;
    setRange(next);
  };

  const valueFromEvent = (event) => {
    const rect = railRef.current?.getBoundingClientRect();
    if (!rect?.width) return rangeRef.current.max;
    const ratio = (event.clientX - rect.left) / rect.width;
    return TIME_RANGE_MIN + Math.min(1, Math.max(0, ratio)) * (TIME_RANGE_OPEN - TIME_RANGE_MIN);
  };

  const finish = () => {
    if (!dragRef.current) return;
    dragRef.current = null;
    setDrag(null);
    const next = rangeRef.current;
    const limits = timeLimits(next);
    onChange(limits ? { min: limits.min, max: limits.max } : null);
  };

  const begin = (event) => {
    event.stopPropagation();
    dragRef.current = "max";
    setDrag("max");
    apply(valueFromEvent(event));
    try {
      trackRef.current?.setPointerCapture(event.pointerId);
    } catch {
      // The track still receives the move while the pointer stays on it.
    }
  };

  const onTrackPointerDown = (event) => {
    if (event.target?.getAttribute?.("role") === "slider") return;
    dragRef.current = "max";
    setDrag("max");
    apply(valueFromEvent(event));
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // The track still receives the move while the pointer stays on it.
    }
  };

  const onPointerMove = (event) => {
    if (!dragRef.current) return;
    apply(valueFromEvent(event));
  };

  const onKeyDown = (event) => {
    const delta = event.key === "ArrowRight" || event.key === "ArrowUp"
      ? 1
      : event.key === "ArrowLeft" || event.key === "ArrowDown"
        ? -1
        : 0;
    if (!delta) return;
    event.preventDefault();
    apply(stepMinutes(rangeRef.current.max, delta * TIME_STEP_MINUTES));
    const next = rangeRef.current;
    const limits = timeLimits(next);
    onChange(limits ? { min: limits.min, max: limits.max } : null);
  };

  const span = TIME_RANGE_OPEN - TIME_RANGE_MIN;
  const end = ((range.max - TIME_RANGE_MIN) / span) * 100;

  return (
    <div className="time-range">
      <p className="time-range__value">{formatTimeRange(TIME_RANGE_MIN, range.max)}</p>
      <div
        className="time-range__track"
        ref={trackRef}
        onPointerDown={onTrackPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={finish}
        onPointerCancel={finish}
      >
        <div className="time-range__rail" ref={railRef}>
          <div className="time-range__fill" style={{ left: 0, width: `${end}%` }} />
          <div
            role="slider"
            tabIndex={0}
            className={`time-range__thumb${drag === "max" ? " is-active" : ""}`}
            aria-label="Longest time"
            aria-valuemin={TIME_RANGE_MIN}
            aria-valuemax={TIME_RANGE_OPEN}
            aria-valuenow={range.max}
            aria-valuetext={formatMinutes(range.max)}
            style={{ left: `${end}%` }}
            onPointerDown={begin}
            onKeyDown={onKeyDown}
          />
        </div>
      </div>
      <div className="time-range__ticks" aria-hidden="true">
        {[
          [15, "15m"],
          [60, "1h"],
          [120, "2h"],
          [180, "3h"],
          [240, "4h"],
          [TIME_RANGE_OPEN, "more than\n4 hours"],
        ].map(([minutes, label]) => (
          <span
            key={minutes}
            className={minutes === TIME_RANGE_OPEN ? "time-range__tick--open" : undefined}
            style={{ left: `${((minutes - TIME_RANGE_MIN) / span) * 100}%` }}
          >
            {label}
          </span>
        ))}
      </div>
    </div>
  );
}

function StackGrid({ games }) {
  return (
    <ul className="stack-grid">
      {games.map((game) => {
        const image = game.thumbnail || game.image;
        const title = game.title || game.name || "Game";
        return (
          <li className="stack-tile" key={game.bggId || title}>
            <div className="stack-tile__art">
              {image ? <img src={image} alt="" /> : <div className="game-card__placeholder">No art</div>}
            </div>
            <p className="stack-tile__title">{title}</p>
          </li>
        );
      })}
    </ul>
  );
}

function LibraryModal({ open, onClose, games, onAddPhotos, status }) {
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (event) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const countLabel = `${games.length} game${games.length === 1 ? "" : "s"}`;

  return (
    <div className="modal-backdrop" role="presentation" onClick={onClose}>
      <div
        className="modal modal--library"
        role="dialog"
        aria-modal="true"
        aria-labelledby="library-title"
        onClick={(event) => event.stopPropagation()}
      >
        <h2 id="library-title">Available Games</h2>
        <p className="muted">
          {countLabel}. Add a photo when a box isn’t in this list.
        </p>
        {status ? <p className="status-line" role="status">{status}</p> : null}
        <StackGrid games={games} />
        <div className="modal-actions">
          <button type="button" className="btn btn--primary" onClick={onAddPhotos}>
            Add more photos
          </button>
          <button type="button" className="btn btn--ghost" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
}

export function TableScreen() {
  const { tableId } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { user, ensureSession } = useAuth();
  const {
    hasCompletedQuiz,
    playerId,
    players,
    addPlayer,
    deviceRoster,
  } = useTaste();
  const runScanRef = useRef(async () => {});
  const { submitPhoto, prompt: recognitionPrompt } = usePhotoAuth((files) => runScanRef.current(files));

  const [table, setTable] = useState(undefined);
  const [games, setGames] = useState([]);
  const [gamesReady, setGamesReady] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(params.get("invite") === "1");
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [scanning, setScanning] = useState(false);
  const [progress, setProgress] = useState(null);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [joined, setJoined] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const u = await ensureSession();
        if (cancelled || !tableId) return;
        const name = sessionStorage.getItem(`matcher_name_${tableId}`) || "";
        await joinTable(tableId, u, { displayName: name });
        if (!cancelled) setJoined(true);
      } catch (err) {
        if (!cancelled) setError(err.message || "Could not join table.");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [tableId, ensureSession]);

  useEffect(() => {
    if (!joined || !user?.uid || !tableId) return undefined;
    const ownerId = ensureOwner(tableId, playerId);
    const seat = readTableSeat(tableId);
    let cancelled = false;
    (async () => {
      try {
        const owner = deviceRoster.find((player) => player.id === ownerId);
        if (owner) {
          await writeTableMember(tableId, user.uid, {
            displayName: owner.name,
            profile: owner.quizCompletedAt ? memberProfileFromAnchors(owner.anchors) : null,
          });
        }
        for (const id of seat.extraIds) {
          if (cancelled) return;
          const player = deviceRoster.find((person) => person.id === id);
          const memberId = localMemberId(id);
          if (!player || !memberId) continue;
          await writeTableMember(tableId, memberId, {
            displayName: player.name,
            profile: player.quizCompletedAt ? memberProfileFromAnchors(player.anchors) : null,
            enroll: true,
          });
        }
      } catch (err) {
        if (!cancelled) console.error(err);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [joined, user, tableId, playerId, deviceRoster]);

  useEffect(() => {
    if (!tableId || !joined) return undefined;
    const unsub = subscribeTable(
      tableId,
      (data) => setTable(data),
      (err) => setError(err.message),
    );
    return unsub;
  }, [tableId, joined]);

  useEffect(() => {
    if (!tableId || !joined) return undefined;
    const unsub = subscribeTableGames(
      tableId,
      (list) => {
        setGames(list);
        setGamesReady(true);
      },
      (err) => setError(err.message),
    );
    return unsub;
  }, [tableId, joined]);

  useEffect(() => {
    if (!tableId || !games.length) return;
    markCollectionSubmitted({ tableId, games });
  }, [tableId, games]);

  useEffect(() => {
    if (table === null && tableId) forgetActiveTable(tableId);
  }, [table, tableId]);

  const joinUrl = useMemo(() => (tableId ? tableJoinUrl(tableId) : ""), [tableId]);
  const qrSrc = useMemo(
    () => (joinUrl
      ? `https://api.qrserver.com/v1/create-qr-code/?size=220x220&data=${encodeURIComponent(joinUrl)}`
      : ""),
    [joinUrl],
  );

  const memberIds = table?.memberIds || [];
  const memberProfiles = table?.memberProfiles || {};
  const memberCount = memberIds.length;
  const seat = tableId ? readTableSeat(tableId) : emptySeat();
  const ownerPlayerId = seat.ownerPlayerId || playerId;
  const viewerMemberId = memberIdForViewer(playerId, ownerPlayerId, user?.uid);
  const alsoDone = new Set();
  const seatedOwner = deviceRoster.find((player) => player.id === ownerPlayerId);
  if (seatedOwner?.quizCompletedAt && user?.uid) alsoDone.add(user.uid);
  for (const id of seat.extraIds) {
    const player = deviceRoster.find((person) => person.id === id);
    const memberId = localMemberId(id);
    if (player?.quizCompletedAt && memberId) alsoDone.add(memberId);
  }
  const memberDone = (id) => Boolean(memberProfiles[id]) || alsoDone.has(id);
  const pendingIds = memberIds.filter((id) => !memberDone(id));
  const allQuizzed = memberCount > 0 && pendingIds.length === 0;
  const showResults = games.length > 0 && hasCompletedQuiz && memberCount >= 2 && pendingIds.length === 0;
  const libraryReady = games.length > 0;
  const time = table?.time || null;
  const recommendations = useMemo(() => {
    if (!showResults || !games.length) return [];
    const people = memberIds.map((id) => ({
      id,
      name: table?.memberNames?.[id] || "Guest",
      loves: memberProfiles[id]?.loves || [],
      likes: memberProfiles[id]?.likes || [],
    }));
    if (!people.some((person) => person.loves.length || person.likes.length)) return [];
    return recommendStack(games, people);
  }, [showResults, games, memberIds, memberProfiles, table?.memberNames]);
  const shortlist = useMemo(
    () => buildShortlist(recommendations, { time }),
    [recommendations, time],
  );

  const runScan = async (input) => {
    const files = (Array.isArray(input) ? input : [input]).filter(Boolean);
    if (!files.length || !tableId || scanning) return;
    setScanning(true);
    setProgress({ index: 1, total: files.length });
    setStatus("");
    setError("");
    try {
      const current = await ensureSession();
      const { results, unread } = await scanStackFiles(files, {
        onProgress: setProgress,
      });
      const resolved = results.filter((result) => result.game).map((result) => result.game);
      const note = unreadNote(unread);
      if (!resolved.length) {
        setStatus(note || "No games found. Try closer, with less glare.");
        return;
      }
      await addGamesToTable(tableId, current, resolved);
      markCollectionSubmitted({ tableId, games: resolved });
      setStatus(note ? `Added ${resolved.length}. ${note}` : `Added ${resolved.length}.`);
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

  const addOnThisDevice = async (name) => {
    const ownerId = ensureOwner(tableId, playerId);
    const added = addPlayer(name, ownerId);
    if (!added?.id) throw new Error("Add a name first.");
    if (added.id !== ownerId) {
      rememberExtra(tableId, added.id);
      const memberId = localMemberId(added.id);
      if (!memberId) throw new Error("Could not add that player.");
      await writeTableMember(tableId, memberId, {
        displayName: name.trim(),
        enroll: true,
      });
    }
    setInviteOpen(false);
    if (!added.hasCompletedQuiz) {
      navigate(`/quiz?next=${encodeURIComponent(`/t/${tableId}`)}`);
    }
  };

  const chooseTime = async (next) => {
    try {
      await setTableTime(tableId, next);
    } catch (err) {
      setError(err.message || "Could not save the time.");
    }
  };

  if (table === null) {
    return (
      <div className="screen">
        <p className="status-line is-error">Table not found. Ask the host for a new QR.</p>
        <Link to="/" className="btn btn--primary">Home</Link>
      </div>
    );
  }

  if (table === undefined && !error) {
    return <div className="boot"><p>Joining table…</p></div>;
  }

  if (scanning) {
    return (
      <div className="boot" role="status">
        <p>{batchLoadingLabel(progress)}</p>
      </div>
    );
  }

  return (
    <div className="screen screen--table">
      <header className="page-header">
        <div className="topbar">
          <Link to="/" className="back">← Home</Link>
          {players.length > 1 ? <PlayerSwitch /> : null}
        </div>
        <h1>{showResults ? "Play one of these" : "Deciding what to play"}</h1>
        <p>
          {memberCount} player{memberCount === 1 ? "" : "s"} · {games.length} game{games.length === 1 ? "" : "s"}
          {table?.venueName ? ` · ${table.venueName}` : ""}
          {table?.memberNames
            ? ` · ${Object.values(table.memberNames).join(", ")}`
            : ""}
        </p>
      </header>

      {libraryReady ? (
        <div className="folder-rail">
          <button
            type="button"
            className="folder-chip"
            onClick={() => setLibraryOpen(true)}
          >
            Available Games
          </button>
          <button
            type="button"
            className="folder-chip"
            onClick={() => setInviteOpen(true)}
          >
            Add players
          </button>
        </div>
      ) : null}

      {error ? <p className="status-line is-error">{error}</p> : null}
      {status ? <p className="status-line" role="status">{status}</p> : null}

      {!gamesReady ? (
        <p className="muted">Opening the stack…</p>
      ) : !libraryReady ? (
        <section className="panel">
          <h2>Show the games first</h2>
          <p className="muted">
            The survey invite is created after the boxes you’re choosing from have been submitted.
          </p>
          <button
            type="button"
            className="btn btn--primary"
            onClick={() => {
              primeCamera();
              navigate(`/scan?table=${encodeURIComponent(tableId)}`);
            }}
          >
            Photograph your games
          </button>
        </section>
      ) : (
        <>
          {hasCompletedQuiz && !showResults ? (
            <SurveyRoster table={table} alsoDone={alsoDone} />
          ) : null}
          {!hasCompletedQuiz ? <TakeSurvey tableId={tableId} /> : null}
          {showResults ? (
            <ShortlistPanel
              tableId={tableId}
              hasCompletedQuiz={hasCompletedQuiz}
              allQuizzed={allQuizzed}
              missingNames={[]}
              games={games}
              shortlist={shortlist}
              memberNames={table?.memberNames}
              viewerId={viewerMemberId}
            />
          ) : null}

          <section className="panel">
            <h2>About how long are we playing for?</h2>
            <TimeRangeField time={time} onChange={chooseTime} />
          </section>
        </>
      )}

      <LibraryModal
        open={libraryOpen && libraryReady && !cameraOpen}
        onClose={() => setLibraryOpen(false)}
        games={games}
        status={status}
        onAddPhotos={() => {
          primeCamera();
          setCameraOpen(true);
        }}
      />

      <InviteModal
        open={inviteOpen && libraryReady}
        onClose={() => setInviteOpen(false)}
        qrSrc={qrSrc}
        joinUrl={joinUrl}
        tableId={tableId}
        hasCompletedQuiz={hasCompletedQuiz}
        onAddPlayer={addOnThisDevice}
      />

      {recognitionPrompt}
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
