/**
 * The survey stays closed until this phone has a submitted pile of games.
 * The pile is shared by the table, so it lives beside the per-player quiz.
 */

const COLLECTION_KEY = "meeple_matcher_collection_v1";
const TABLE_KEY = "meeple_matcher_active_table_v1";

export function submittedGames(games) {
  const seen = new Set();
  const list = [];
  for (const game of games || []) {
    const bggId = String(game?.bggId || game?.id || "");
    if (!bggId || seen.has(bggId)) continue;
    seen.add(bggId);
    list.push({ bggId, title: String(game.title || game.name || "") });
  }
  return list;
}

export function collectionIsSubmitted(record) {
  return submittedGames(record?.games).length > 0;
}

export function readSubmittedCollection() {
  try {
    const raw = localStorage.getItem(COLLECTION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!collectionIsSubmitted(parsed)) return null;
    return { ...parsed, games: submittedGames(parsed.games) };
  } catch {
    return null;
  }
}

export function hasSubmittedCollection() {
  return collectionIsSubmitted(readSubmittedCollection());
}

export function markCollectionSubmitted({ tableId, games } = {}) {
  const list = submittedGames(games);
  if (!list.length) return null;
  const record = {
    tableId: tableId || readActiveTableId() || null,
    submittedAt: new Date().toISOString(),
    games: list,
  };
  try {
    localStorage.setItem(COLLECTION_KEY, JSON.stringify(record));
  } catch {
    // ignore quota / private mode
  }
  return record;
}

export function readActiveTableId() {
  try {
    const id = localStorage.getItem(TABLE_KEY);
    return id || null;
  } catch {
    return null;
  }
}

export function rememberActiveTable(tableId) {
  if (!tableId) return;
  try {
    localStorage.setItem(TABLE_KEY, String(tableId));
  } catch {
    // ignore quota / private mode
  }
}

export function forgetActiveTable(tableId) {
  try {
    const current = localStorage.getItem(TABLE_KEY);
    if (tableId && current && current !== String(tableId)) return;
    localStorage.removeItem(TABLE_KEY);
  } catch {
    // ignore quota / private mode
  }
}
