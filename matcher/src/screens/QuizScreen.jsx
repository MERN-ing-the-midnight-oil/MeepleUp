import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { PlayerSwitch } from "../components/PlayerSwitch.jsx";
import { FavoritePrompt } from "../components/FavoritePrompt.jsx";
import { useAuth } from "../auth.jsx";
import {
  loadQuizCatalog,
  quizCover,
  withQuizDetails,
} from "../services/quizCatalog.js";
import {
  QUIZ_BATCH,
  isQuizCheckpoint,
  nextQuizGame,
  quizDeckForPile,
  quizStartAnswers,
  weightBand,
} from "../services/quizDeck.js";
import { hasSubmittedCollection, readSubmittedCollection } from "../services/collectionGate.js";
import { openGameCollection } from "../services/openCollection.js";
import { useTaste } from "../taste.jsx";

function safeNext(value) {
  if (!value || !value.startsWith("/") || value.startsWith("//")) return "/now";
  return value;
}

const BAND_LABEL = {
  light: "Light",
  mid: "Medium",
  heavy: "Heavy",
};

function weightWords(game) {
  return BAND_LABEL[weightBand(game.averageWeight)] || "Medium";
}

function playerSpan(game) {
  const min = Number(game.minPlayers);
  const max = Number(game.maxPlayers);
  const hasMin = Number.isFinite(min) && min > 0;
  const hasMax = Number.isFinite(max) && max > 0;
  if (hasMin && hasMax && min !== max) return `${min}–${max}`;
  if (hasMin) return String(min);
  if (hasMax) return String(max);
  return "";
}

function timeLabel(game) {
  const time = Number(game.playingTime);
  if (!Number.isFinite(time) || time <= 0) return "";
  return `${time} min`;
}

function weightLabel(game) {
  const n = Number(game.averageWeight);
  if (!Number.isFinite(n)) return "";
  return `${weightWords(game)} · ${n.toFixed(1)}`;
}

function infoRows(game) {
  const join = (items) => (items || []).filter(Boolean).join(" · ");
  return [
    ["Weight", weightLabel(game)],
    ["Published", game.yearPublished || ""],
    ["Players", playerSpan(game)],
    ["Time", timeLabel(game)],
    ["Publisher", game.publisher || ""],
    ["Designer", game.designer || ""],
    ["Mechanics", join(game.mechanics)],
    ["Categories", join(game.categories)],
  ].filter(([, value]) => String(value || "").trim());
}

function QuizInfoModal({ game, open, onClose }) {
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (event) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open || !game) return null;

  const rows = infoRows(game);
  const blurb = plainText(game.blurb);

  return (
    <div className="modal-backdrop" role="presentation" onClick={onClose}>
      <div
        className="modal quiz-info-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="quiz-info-title"
        onClick={(event) => event.stopPropagation()}
      >
        <button type="button" className="quiz-info-modal__close" aria-label="Close" onClick={onClose}>
          ×
        </button>
        <h2 id="quiz-info-title">{game.title}</h2>
        {rows.length ? (
          <dl className="quiz-info">
            {rows.map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
        ) : null}
        {blurb ? <p className="quiz-info__blurb">{blurb}</p> : null}
        {!rows.length && !blurb ? <p className="muted">No extra details for this game yet.</p> : null}
        <div className="modal-actions">
          <button type="button" className="btn btn--ghost" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
}

function plainText(value) {
  return String(value || "")
    .replace(/&nbsp;|&#160;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, "\"")
    .replace(/&#0?39;|&#x27;/g, "'");
}

function unlockedFor(count, limit) {
  if (count <= 0) return Math.min(QUIZ_BATCH, limit);
  if (isQuizCheckpoint(count, limit)) return count;
  return Math.min(limit, Math.ceil(count / QUIZ_BATCH) * QUIZ_BATCH);
}

const SWIPE_COMMIT = 90;
const SWIPE_HINT = 36;
const REST = { x: 0, y: 0 };
const LEAVE_MS = 380;
const LEAVE_FALLBACK = {
  love: { x: 0, y: -190 },
  like: { x: 210, y: 0 },
  not: { x: -210, y: 0 },
  unsure: { x: 0, y: 190 },
};

const CUES = [
  { reaction: "love", label: "Love", arrow: "↑", place: "up" },
  { reaction: "not", label: "No Thanks", arrow: "←", place: "left" },
  { reaction: "like", label: "Like", arrow: "→", place: "right" },
  { reaction: "unsure", label: "Not sure/never played", arrow: "↓", place: "down" },
];

function swipeDirection(x, y, threshold) {
  const ax = Math.abs(x);
  const ay = Math.abs(y);
  if (ax < threshold && ay < threshold) return null;
  if (ax >= ay) return x > 0 ? "like" : "not";
  return y < 0 ? "love" : "unsure";
}

export function QuizScreen() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const { ensureSession } = useAuth();
  const { saveQuiz, saveDraft, draft, quizLog, playerId, playerName } = useTaste();
  const [catalog, setCatalog] = useState(null);
  const [startError, setStartError] = useState("");
  const [starting, setStarting] = useState(false);
  const [favoriteAsk, setFavoriteAsk] = useState(null);
  const pileIds = useMemo(
    () => (readSubmittedCollection()?.games || []).map((game) => game.bggId),
    [],
  );
  const deck = useMemo(() => quizDeckForPile(pileIds), [pileIds]);
  const games = useMemo(() => withQuizDetails(deck, catalog), [deck, catalog]);
  const limit = deck.length;
  const fresh = params.get("fresh") === "1";
  const resume = params.get("resume") === "1";
  const [answers, setAnswers] = useState(() => quizStartAnswers(deck, { draft, quizLog, fresh, resume }));
  const [offset, setOffset] = useState(REST);
  const [dragging, setDragging] = useState(false);
  const [unlockedThrough, setUnlockedThrough] = useState(() => unlockedFor(
    quizStartAnswers(deck, { draft, quizLog, fresh, resume }).length,
    deck.length,
  ));
  const [syncedPlayer, setSyncedPlayer] = useState(playerId);
  const [infoOpen, setInfoOpen] = useState(false);
  const drag = useRef(null);
  const answersRef = useRef(answers);
  const chooseRef = useRef(null);
  const offsetRef = useRef(REST);
  const leavingRef = useRef(false);
  const leaveTimer = useRef(0);
  const leaveFrame = useRef(0);
  const stageRef = useRef(null);
  const cardRef = useRef(null);
  const [leaving, setLeaving] = useState(null);
  const [instant, setInstant] = useState(false);

  if (syncedPlayer !== playerId) {
    const next = quizStartAnswers(deck, { draft, quizLog, resume });
    answersRef.current = next;
    setSyncedPlayer(playerId);
    setAnswers(next);
    setOffset(REST);
    offsetRef.current = REST;
    setDragging(false);
    setLeaving(null);
    setInstant(true);
    leavingRef.current = false;
    window.clearTimeout(leaveTimer.current);
    cancelAnimationFrame(leaveFrame.current);
    setUnlockedThrough(unlockedFor(next.length, deck.length));
  }

  useEffect(() => () => {
    window.clearTimeout(leaveTimer.current);
    cancelAnimationFrame(leaveFrame.current);
  }, []);

  useEffect(() => {
    if (!instant) return undefined;
    let second = 0;
    const first = requestAnimationFrame(() => {
      second = requestAnimationFrame(() => setInstant(false));
    });
    return () => {
      cancelAnimationFrame(first);
      cancelAnimationFrame(second);
    };
  }, [instant]);

  useEffect(() => {
    let cancel = false;
    (async () => {
      try {
        await ensureSession();
      } catch {
        // Titles still work if guest sign-in is unavailable.
      }
      const next = await loadQuizCatalog();
      if (!cancel) setCatalog(next);
    })();
    return () => {
      cancel = true;
    };
  }, [ensureSession]);

  const game = useMemo(
    () => nextQuizGame(games, answers, pileIds),
    [games, answers, pileIds],
  );
  const atCheckpoint = isQuizCheckpoint(answers.length, limit) && answers.length >= unlockedThrough;
  const batchEnd = Math.min(
    limit,
    Math.ceil((answers.length + 1) / QUIZ_BATCH) * QUIZ_BATCH,
  );

  const finish = (finalAnswers) => {
    setFavoriteAsk(finalAnswers);
  };

  const completeSurvey = (volunteered) => {
    const games = Array.isArray(volunteered) ? volunteered : [];
    saveQuiz(favoriteAsk || [], games);
    navigate(safeNext(params.get("next")), { replace: true });
  };

  const leave = () => navigate(safeNext(params.get("next")));

  const placeCard = (next) => {
    offsetRef.current = next;
    setOffset(next);
  };

  const applyChoice = (reaction) => {
    const current = answersRef.current;
    const currentGame = nextQuizGame(games, current, pileIds);
    if (!currentGame) {
      finish(current);
      return;
    }
    const next = [...current, { game: currentGame, reaction }];
    answersRef.current = next;
    placeCard(REST);
    setDragging(false);
    setInfoOpen(false);
    if (next.length >= limit || !nextQuizGame(games, next, pileIds)) {
      finish(next);
      return;
    }
    saveDraft(next);
    setAnswers(next);
  };

  const landingOffset = (reaction) => {
    const card = cardRef.current;
    const cue = stageRef.current?.querySelector(`[data-reaction="${reaction}"]`);
    if (!card || !cue) return LEAVE_FALLBACK[reaction] || REST;
    const cardBox = card.getBoundingClientRect();
    const cueBox = cue.getBoundingClientRect();
    const from = offsetRef.current;
    return {
      x: from.x + ((cueBox.left + cueBox.width / 2) - (cardBox.left + cardBox.width / 2)),
      y: from.y + ((cueBox.top + cueBox.height / 2) - (cardBox.top + cardBox.height / 2)),
    };
  };

  const launch = (reaction) => {
    if (leavingRef.current) return;
    const reduceMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
    if (reduceMotion) {
      applyChoice(reaction);
      return;
    }
    leavingRef.current = true;
    setDragging(false);
    setInfoOpen(false);
    setInstant(false);
    cancelAnimationFrame(leaveFrame.current);
    leaveFrame.current = requestAnimationFrame(() => {
      if (!leavingRef.current) return;
      const spot = landingOffset(reaction);
      setLeaving(reaction);
      placeCard(spot);
      window.clearTimeout(leaveTimer.current);
      leaveTimer.current = window.setTimeout(() => {
        leavingRef.current = false;
        setLeaving(null);
        setInstant(true);
        applyChoice(reaction);
      }, LEAVE_MS);
    });
  };

  chooseRef.current = launch;

  const back = () => {
    if (leavingRef.current) return;
    const current = answersRef.current;
    placeCard(REST);
    setDragging(false);
    if (atCheckpoint) {
      const next = current.slice(0, -1);
      answersRef.current = next;
      saveDraft(next);
      setAnswers(next);
      return;
    }
    if (isQuizCheckpoint(current.length) && unlockedThrough > current.length) {
      setUnlockedThrough(current.length);
      return;
    }
    if (!current.length) {
      leave();
      return;
    }
    const next = current.slice(0, -1);
    answersRef.current = next;
    saveDraft(next);
    setAnswers(next);
  };

  useEffect(() => {
    if (!playerName || atCheckpoint || !game || infoOpen) return undefined;
    const onKey = (event) => {
      if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) return;
      const byKey = {
        ArrowUp: "love",
        ArrowRight: "like",
        ArrowLeft: "not",
        ArrowDown: "unsure",
      };
      const reaction = byKey[event.key];
      if (!reaction) return;
      event.preventDefault();
      chooseRef.current?.(reaction);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [playerName, atCheckpoint, game, infoOpen]);

  const onPointerDown = (event) => {
    if (leavingRef.current) return;
    drag.current = { x: event.clientX, y: event.clientY, pointerId: event.pointerId };
    setDragging(true);
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // The card still follows pointer events that reach it.
    }
  };

  const onPointerMove = (event) => {
    if (!drag.current || drag.current.pointerId !== event.pointerId) return;
    placeCard({
      x: event.clientX - drag.current.x,
      y: event.clientY - drag.current.y,
    });
  };

  const onPointerUp = (event) => {
    if (!drag.current || drag.current.pointerId !== event.pointerId) return;
    const dx = event.clientX - drag.current.x;
    const dy = event.clientY - drag.current.y;
    drag.current = null;
    const reaction = swipeDirection(dx, dy, SWIPE_COMMIT);
    if (reaction) launch(reaction);
    else {
      setDragging(false);
      placeCard(REST);
    }
  };

  const lean = swipeDirection(offset.x, offset.y, SWIPE_HINT);
  const collectionReady = hasSubmittedCollection();

  if (!collectionReady) {
    const showGames = async () => {
      setStarting(true);
      setStartError("");
      try {
        await openGameCollection({ ensureSession, navigate });
      } catch (err) {
        console.error(err);
        setStartError(err.message || "Could not start.");
        setStarting(false);
      }
    };
    return (
      <div className="screen">
        <header className="page-header">
          <Link to="/" className="back">← Home</Link>
          <h1>Show your games first</h1>
          <p>
            The survey stays closed until the games you’re choosing from have been submitted.
          </p>
        </header>
        <button
          type="button"
          className="btn btn--primary btn--xl home-start"
          disabled={starting}
          onClick={showGames}
        >
          {starting ? "Starting…" : "Photograph your games"}
        </button>
        {startError ? <p className="status-line is-error">{startError}</p> : null}
      </div>
    );
  }

  if (favoriteAsk) {
    return (
      <FavoritePrompt onFinish={(games) => completeSurvey(games)} />
    );
  }

  return (
    <div className="screen screen--quiz">
      <header className="page-header">
        <div className="page-header__bar">
          <Link to="/now" className="back">← Deciding tonight</Link>
          <PlayerSwitch />
        </div>
        <h1>Taste quiz</h1>
        {!playerName ? (
          <p className="quiz-lead">Put your name in the header. Someone else can use this same phone later.</p>
        ) : atCheckpoint ? (
          <p className="quiz-lead">You can stop after each 100 games, through {limit}.</p>
        ) : (
          <p className="quiz-lead">Card {answers.length + 1} of {batchEnd}. Drag the card toward an answer.</p>
        )}
      </header>

      {!playerName ? null : atCheckpoint ? (
        <section className="panel quiz-checkpoint">
          <h2>That’s {answers.length} games.</h2>
          <p>
            You can stop here. Keep going rates the next {Math.min(QUIZ_BATCH, limit - answers.length)} games.
          </p>
          <div className="stack-actions">
            <button type="button" className="btn btn--primary" onClick={() => finish(answers)}>
              That’s enough
            </button>
            <button
              type="button"
              className="btn btn--secondary"
              onClick={() => setUnlockedThrough(answers.length + QUIZ_BATCH)}
            >
              Keep going
            </button>
            <button type="button" className="btn btn--ghost" onClick={back}>
              Back
            </button>
          </div>
        </section>
      ) : game ? (
        <div className="quiz-play">
          <div className={`quiz-stage${lean ? " is-dragging" : ""}`} ref={stageRef}>
            {CUES.map((cue) => {
              const arrow = <span className="quiz-cue__arrow" aria-hidden="true">{cue.arrow}</span>;
              const catching = leaving === cue.reaction;
              const active = catching || (!leaving && lean === cue.reaction);
              return (
                <p
                  key={cue.reaction}
                  data-reaction={cue.reaction}
                  className={`quiz-cue quiz-cue--${cue.place}${active ? " is-active" : ""}${catching ? " is-catching" : ""}`}
                >
                  {cue.place === "down" ? null : arrow}
                  <span>{cue.label}</span>
                  {cue.place === "down" ? arrow : null}
                </p>
              );
            })}
            <article
              ref={cardRef}
              className={`quiz-card${dragging ? " is-dragging" : ""}${leaving ? " is-leaving" : ""}${instant ? " is-instant" : ""}${(leaving || lean) ? ` quiz-card--${leaving || lean}` : ""}`}
              style={{
                transform: leaving
                  ? `translate(${offset.x}px, ${offset.y}px) rotate(0deg) scale(0.28)`
                  : `translate(${offset.x}px, ${offset.y}px) rotate(${offset.x / 32}deg) scale(1)`,
              }}
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
              onPointerCancel={onPointerUp}
            >
              {quizCover(game) || catalog === null ? (
                <div className="quiz-card__art">
                  {quizCover(game) ? (
                    <img src={quizCover(game)} alt="" draggable={false} />
                  ) : (
                    <div className="quiz-card__placeholder">Cover</div>
                  )}
                </div>
              ) : null}
              <div className="quiz-card__heading">
                <h2>{game.title}</h2>
                <button
                  type="button"
                  className="quiz-card__info"
                  aria-label="More info"
                  aria-haspopup="dialog"
                  aria-expanded={infoOpen}
                  onPointerDown={(event) => event.stopPropagation()}
                  onClick={(event) => {
                    event.stopPropagation();
                    setInfoOpen(true);
                  }}
                >
                  i
                </button>
              </div>
            </article>
          </div>
        </div>
      ) : (
        <p className="muted">That’s the deck.</p>
      )}

      {!playerName || atCheckpoint || !game ? null : (
        <button type="button" className="quiz-rewind" aria-label="Back" onClick={back}>
          <svg className="quiz-rewind__icon" viewBox="0 0 24 24" aria-hidden="true">
            <path fill="currentColor" d="M11 6.2v11.6L3 12l8-5.8zm10 0v11.6L12.4 12l8.6-5.8z" />
          </svg>
        </button>
      )}
      <QuizInfoModal game={game} open={infoOpen && Boolean(game)} onClose={() => setInfoOpen(false)} />
    </div>
  );
}
