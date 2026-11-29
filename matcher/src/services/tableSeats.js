/**
 * People who take the survey on one phone still need their own seat
 * at the table. The phone's account stays the owner. Everyone else
 * added here gets a local member id.
 */

const KEY = "meeple_matcher_table_seats_v1";

export function emptySeat() {
  return { ownerPlayerId: "", extraIds: [] };
}

export function withOwner(seat, playerId) {
  const current = seat?.ownerPlayerId ? seat : { ...emptySeat(), ...seat };
  if (current.ownerPlayerId || !playerId) return current;
  return { ...current, extraIds: current.extraIds || [], ownerPlayerId: playerId };
}

export function withExtra(seat, playerId) {
  const current = {
    ownerPlayerId: seat?.ownerPlayerId || "",
    extraIds: Array.isArray(seat?.extraIds) ? seat.extraIds : [],
  };
  if (!playerId || playerId === current.ownerPlayerId || current.extraIds.includes(playerId)) {
    return current;
  }
  return { ...current, extraIds: [...current.extraIds, playerId] };
}

/** The table member id for the person currently holding this phone. */
export function memberIdForViewer(playerId, ownerPlayerId, userId) {
  if (playerId && ownerPlayerId && playerId !== ownerPlayerId) {
    return localMemberId(playerId);
  }
  return userId || "";
}

export function localMemberId(playerId) {
  const safe = String(playerId || "").replace(/[^A-Za-z0-9_-]/g, "");
  return safe ? `local_${safe}` : "";
}

function readMap() {
  try {
    const raw = localStorage.getItem(KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function normalize(raw) {
  if (!raw || typeof raw !== "object") return emptySeat();
  return {
    ownerPlayerId: typeof raw.ownerPlayerId === "string" ? raw.ownerPlayerId : "",
    extraIds: Array.isArray(raw.extraIds)
      ? raw.extraIds.filter((id) => typeof id === "string" && id)
      : [],
  };
}

export function readTableSeat(tableId) {
  if (!tableId) return emptySeat();
  return normalize(readMap()[tableId]);
}

function writeSeat(tableId, seat) {
  if (!tableId) return seat;
  try {
    const map = readMap();
    map[tableId] = seat;
    localStorage.setItem(KEY, JSON.stringify(map));
  } catch {
    // ignore quota / private mode
  }
  return seat;
}

export function ensureOwner(tableId, playerId) {
  const current = readTableSeat(tableId);
  const next = withOwner(current, playerId);
  if (next.ownerPlayerId !== current.ownerPlayerId) writeSeat(tableId, next);
  return next.ownerPlayerId;
}

export function rememberExtra(tableId, playerId) {
  const next = withExtra(readTableSeat(tableId), playerId);
  return writeSeat(tableId, next);
}
