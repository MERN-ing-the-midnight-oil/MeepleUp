import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { anchorsFromQuiz, quizLogFromAnswers } from "./services/quizDeck.js";
import { applyVolunteeredFavorites, volunteeredAnchor } from "./services/tasteProfile.js";
import {
  activePlayer,
  addNamedPlayerKeeping,
  claimPlayerName,
  draftFromAnswers,
  emptyTasteStore,
  parseTasteStore,
  replacePlayer,
  selectPlayer,
} from "./services/players.js";

const STORAGE_KEY = "meeple_matcher_taste_v1";
const TONIGHT_KEY = "meeple_matcher_tonight_v1";
const TasteContext = createContext(null);

function loadStored() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return emptyTasteStore();
    return parseTasteStore(JSON.parse(raw));
  } catch {
    return emptyTasteStore();
  }
}

function loadTonightMap(activeId) {
  try {
    const raw = sessionStorage.getItem(TONIGHT_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (parsed?.byPlayer && typeof parsed.byPlayer === "object") return parsed.byPlayer;
    if (parsed && (parsed.time || parsed.effort) && activeId) {
      return {
        [activeId]: {
          time: parsed.time || null,
          effort: parsed.effort || null,
        },
      };
    }
    return {};
  } catch {
    return {};
  }
}

function tonightFor(map, playerId) {
  const row = map[playerId] || {};
  return {
    time: row.time || null,
    effort: row.effort || null,
  };
}

export function TasteProvider({ children }) {
  const [store, setStore] = useState(loadStored);
  const storeRef = useRef(store);
  storeRef.current = store;
  const active = activePlayer(store);
  const [tonightByPlayer, setTonightByPlayer] = useState(() => loadTonightMap(active.id));

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
    } catch {
      // ignore quota / private mode
    }
  }, [store]);

  const patchActive = useCallback((patch) => {
    setStore((prev) => replacePlayer(prev, activePlayer(prev).id, patch));
  }, []);

  const saveQuiz = useCallback((answers, volunteered) => {
    const games = Array.isArray(volunteered) ? volunteered : (volunteered ? [volunteered] : []);
    let anchors = applyVolunteeredFavorites(anchorsFromQuiz(answers), games);
    let quizLog = quizLogFromAnswers(answers);
    for (const game of games) {
      const extra = volunteeredAnchor(game);
      if (!extra) continue;
      quizLog = [
        ...quizLog.filter((item) => item.bggId !== extra.bggId),
        {
          bggId: extra.bggId,
          title: extra.title,
          reaction: "love",
          emphasis: extra.emphasis,
          averageWeight: extra.averageWeight,
          publisher: extra.publisher || "",
          mechanics: extra.mechanics,
          categories: extra.categories,
        },
      ];
    }
    patchActive({
      anchors,
      quizLog,
      quizCompletedAt: new Date().toISOString(),
      draft: [],
    });
  }, [patchActive]);

  const saveDraft = useCallback((answers) => {
    patchActive({ draft: draftFromAnswers(answers) });
  }, [patchActive]);

  const claimCurrentName = useCallback((name) => {
    setStore((prev) => claimPlayerName(prev, name));
  }, []);

  const addPlayer = useCallback((name, keepId) => {
    const next = addNamedPlayerKeeping(storeRef.current, name, keepId);
    setStore(next);
    const player = activePlayer(next);
    return {
      id: player.id,
      hasCompletedQuiz: Boolean(player.quizCompletedAt),
    };
  }, []);

  const switchPlayer = useCallback((id) => {
    setStore((prev) => selectPlayer(prev, id));
  }, []);

  const setTonight = useCallback((patch) => {
    setTonightByPlayer((prev) => {
      const id = activePlayer(store).id;
      const next = {
        ...prev,
        [id]: { ...tonightFor(prev, id), ...patch },
      };
      try {
        sessionStorage.setItem(TONIGHT_KEY, JSON.stringify({ byPlayer: next }));
      } catch {
        // ignore quota / private mode
      }
      return next;
    });
  }, [store]);

  const tonight = tonightFor(tonightByPlayer, active.id);
  const deviceRoster = useMemo(() => store.players.map((player) => ({
    id: player.id,
    name: player.name,
    anchors: player.anchors,
    quizCompletedAt: player.quizCompletedAt,
  })), [store]);

  const value = useMemo(
    () => ({
      anchors: active.anchors,
      saveQuiz,
      saveDraft,
      quizLog: active.quizLog,
      quizCompletedAt: active.quizCompletedAt,
      draft: active.draft,
      hasCompletedQuiz: Boolean(active.quizCompletedAt),
      playerId: active.id,
      playerName: active.name,
      players: store.players.flatMap((player) => {
        if (!player.name && store.players.length < 2) return [];
        return [{
          id: player.id,
          name: player.name || "You",
          hasCompletedQuiz: Boolean(player.quizCompletedAt),
        }];
      }),
      deviceRoster,
      claimCurrentName,
      addPlayer,
      switchPlayer,
      tonight,
      setTonight,
    }),
    [
      active,
      store,
      deviceRoster,
      saveQuiz,
      saveDraft,
      claimCurrentName,
      addPlayer,
      switchPlayer,
      tonight,
      setTonight,
    ],
  );

  return <TasteContext.Provider value={value}>{children}</TasteContext.Provider>;
}

export function useTaste() {
  const ctx = useContext(TasteContext);
  if (!ctx) throw new Error("useTaste must be used within TasteProvider");
  return ctx;
}
