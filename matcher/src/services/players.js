/**
 * People who share one phone. Each name keeps its own quiz.
 * Stored in localStorage, not on the account.
 */

function createId() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `p_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export function createPlayer(name = "") {
  return {
    id: createId(),
    name: String(name || "").trim(),
    anchors: [],
    quizCompletedAt: null,
    quizLog: [],
    draft: [],
  };
}

export function emptyTasteStore() {
  const player = createPlayer("");
  return { activeId: player.id, players: [player] };
}

export function draftFromAnswers(answers) {
  return (answers || []).flatMap((answer) => {
    const bggId = String(answer?.game?.bggId || answer?.bggId || "");
    if (!bggId || !answer?.reaction) return [];
    return [{ bggId, reaction: answer.reaction }];
  });
}

function asDraft(value) {
  return draftFromAnswers(value);
}

function asPlayer(raw) {
  if (!raw || typeof raw !== "object") return null;
  return {
    id: String(raw.id || createId()),
    name: typeof raw.name === "string" ? raw.name.trim() : "",
    anchors: Array.isArray(raw.anchors) ? raw.anchors : [],
    quizCompletedAt: raw.quizCompletedAt || null,
    quizLog: Array.isArray(raw.quizLog) ? raw.quizLog : [],
    draft: asDraft(raw.draft),
  };
}

function legacyProfile(parsed) {
  if (Array.isArray(parsed)) {
    return { anchors: parsed, quizCompletedAt: null, quizLog: [] };
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed.players)) return null;
  return {
    anchors: Array.isArray(parsed.anchors) ? parsed.anchors : [],
    quizCompletedAt: parsed.quizCompletedAt || null,
    quizLog: Array.isArray(parsed.quizLog) ? parsed.quizLog : [],
  };
}

export function parseTasteStore(parsed) {
  if (parsed && Array.isArray(parsed.players)) {
    const players = parsed.players.map(asPlayer).filter(Boolean);
    if (!players.length) return emptyTasteStore();
    const activeId = players.some((player) => player.id === parsed.activeId)
      ? parsed.activeId
      : players[0].id;
    return { activeId, players };
  }

  const legacy = legacyProfile(parsed);
  if (!legacy) return emptyTasteStore();
  const player = {
    ...createPlayer(""),
    anchors: legacy.anchors,
    quizCompletedAt: legacy.quizCompletedAt,
    quizLog: legacy.quizLog,
  };
  return { activeId: player.id, players: [player] };
}

export function activePlayer(store) {
  return store.players.find((player) => player.id === store.activeId) || store.players[0];
}

function playerHasProgress(player) {
  return Boolean(
    player.name
    || player.quizCompletedAt
    || player.anchors.length
    || player.quizLog.length
    || player.draft.length,
  );
}

function dropEmptySpare(store) {
  const players = store.players.filter((player) => (
    player.id === store.activeId || playerHasProgress(player)
  ));
  if (!players.length) return emptyTasteStore();
  const activeId = players.some((player) => player.id === store.activeId)
    ? store.activeId
    : players[0].id;
  return { activeId, players };
}

export function replacePlayer(store, id, patch) {
  if (!store.players.some((player) => player.id === id)) return store;
  return {
    ...store,
    players: store.players.map((player) => (
      player.id === id ? { ...player, ...patch } : player
    )),
  };
}

export function selectPlayer(store, id) {
  if (!store.players.some((player) => player.id === id)) return store;
  return dropEmptySpare({ ...store, activeId: id });
}

export function addNamedPlayer(store, name) {
  const trimmed = String(name || "").trim();
  if (!trimmed) return store;
  const match = store.players.find((player) => player.name.toLowerCase() === trimmed.toLowerCase());
  if (match) return selectPlayer(store, match.id);
  const player = createPlayer(trimmed);
  return dropEmptySpare({
    activeId: player.id,
    players: [...store.players, player],
  });
}

/** Add someone on this phone without dropping the person who owns the table account. */
export function addNamedPlayerKeeping(store, name, keepId) {
  const next = addNamedPlayer(store, name);
  if (!keepId || next.players.some((player) => player.id === keepId)) return next;
  const kept = store.players.find((player) => player.id === keepId);
  if (!kept) return next;
  return { ...next, players: [...next.players, kept] };
}

/** Name the person currently holding the phone, keeping any quiz already on that profile. */
export function claimPlayerName(store, name) {
  const trimmed = String(name || "").trim();
  if (!trimmed) return store;
  const current = activePlayer(store);
  if (current.name) return addNamedPlayer(store, trimmed);

  const match = store.players.find((player) => (
    player.id !== current.id && player.name.toLowerCase() === trimmed.toLowerCase()
  ));
  if (match && !playerHasProgress(current)) return selectPlayer(store, match.id);

  return replacePlayer(store, current.id, { name: trimmed });
}
