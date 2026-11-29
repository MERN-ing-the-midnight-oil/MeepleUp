import { useEffect, useRef, useState } from "react";
import { fetchBoardGame, fetchBoardGames, searchBoardGames } from "../services/bgg.js";

/** Same pause MeepleUp uses before a single-title lookup. */
const SEARCH_DEBOUNCE_MS = 300;

function Cover({ game }) {
  const [failed, setFailed] = useState(false);
  const letter = (game.title || "?").slice(0, 1).toUpperCase();
  if (!game.thumbnail || failed) {
    return <span className="title-hit__fallback" aria-hidden="true">{letter}</span>;
  }
  return (
    <img
      src={game.thumbnail}
      alt=""
      onError={() => setFailed(true)}
    />
  );
}

const LAST_QUESTION = "One last optional question — what is the title of the last game you really enjoyed playing?";
const MORE_QUESTION = "Any other game favorites we should know about?";

export function FavoritePrompt({ onFinish }) {
  const [title, setTitle] = useState("");
  const [results, setResults] = useState([]);
  const [phase, setPhase] = useState("idle");
  const [picking, setPicking] = useState(false);
  const [step, setStep] = useState("last");
  const [favorites, setFavorites] = useState([]);
  const inputRef = useRef(null);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [step, favorites.length]);

  useEffect(() => {
    const query = title.trim();
    if (query.length < 2) {
      setResults([]);
      setPhase("idle");
      return undefined;
    }

    let cancel = false;
    setPhase("searching");
    const timer = setTimeout(async () => {
      try {
        const found = await searchBoardGames(query);
        if (cancel) return;
        let detailed = [];
        try {
          detailed = await fetchBoardGames(found.map((game) => game.bggId));
        } catch {
          detailed = [];
        }
        if (cancel) return;
        const byId = new Map(detailed.filter(Boolean).map((game) => [String(game.bggId), game]));
        const next = found.map((game) => byId.get(String(game.bggId)) || game);
        setResults(next);
        setPhase(next.length ? "ready" : "empty");
      } catch {
        if (!cancel) {
          setResults([]);
          setPhase("error");
        }
      }
    }, SEARCH_DEBOUNCE_MS);

    return () => {
      cancel = true;
      clearTimeout(timer);
    };
  }, [title]);

  const resetSearch = () => {
    setTitle("");
    setResults([]);
    setPhase("idle");
    setPicking(false);
  };

  const remember = (game) => {
    const id = String(game?.bggId || game?.id || "");
    if (!id) {
      setPicking(false);
      return;
    }
    setFavorites((current) => [
      ...current.filter((item) => String(item.bggId || item.id) !== id),
      game,
    ]);
    resetSearch();
    setStep("more");
    window.requestAnimationFrame(() => inputRef.current?.focus());
  };

  const pick = async (game) => {
    if (picking) return;
    setPicking(true);
    try {
      const full = game.mechanics ? game : await fetchBoardGame(game.bggId);
      remember(full || game);
    } catch {
      remember(game);
    }
  };

  const skipLast = () => {
    resetSearch();
    setStep("more");
    window.requestAnimationFrame(() => inputRef.current?.focus());
  };

  return (
    <div className="screen">
      <header className="page-header">
        <p className="hero__eyebrow">Optional</p>
        <h1>{step === "last" ? LAST_QUESTION : MORE_QUESTION}</h1>
      </header>

      {step === "more" && favorites.length ? (
        <p className="status-line">Added {favorites.map((game) => game.title).join(", ")}.</p>
      ) : null}

      <button
        type="button"
        className="btn btn--primary btn--xl"
        onClick={step === "last" ? skipLast : () => onFinish(favorites)}
        disabled={picking}
      >
        {step === "last" ? "Skip" : "Finish Quiz"}
      </button>

      <label className="field">
        <span>Game title</span>
        <input
          ref={inputRef}
          value={title}
          autoComplete="off"
          enterKeyHint="search"
          placeholder="Start typing a title"
          onChange={(event) => setTitle(event.target.value)}
        />
      </label>

      {phase === "searching" ? <p className="status-line">Searching…</p> : null}
      {phase === "empty" ? <p className="status-line">No matches yet.</p> : null}
      {phase === "error" ? (
        <p className="status-line is-error">
          {step === "last"
            ? "Couldn’t search just now. Skip, or try the title again."
            : "Couldn’t search just now. Finish the quiz, or try the title again."}
        </p>
      ) : null}

      {results.length ? (
        <ul className="title-hits">
          {results.map((game) => (
            <li key={game.bggId}>
              <button
                type="button"
                className="title-hit"
                disabled={picking}
                onClick={() => pick(game)}
              >
                <Cover game={game} />
                <span className="title-hit__name">{game.title}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
