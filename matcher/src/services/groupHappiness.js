/** Turn per-person predicted hearts into a short list for the people in the room. */

const SHORTLIST_LIMIT = 4;
const MAX_SPLITS = 2;
const MAX_ASSIGNMENTS = 5000;
const WEAK_HEARTS = 2;

/** Playing times cluster on 15-minute marks, so the range moves in that step. */
export const TIME_STEP_MINUTES = 15;
export const TIME_RANGE_MIN = 15;
export const TIME_RANGE_MAX = 240;
/**
 * Slider position past 4 hours. Not a duration. It means the game can run
 * longer than 4 hours. The extra span leaves room for that label.
 */
export const TIME_RANGE_OPEN = 420;

export function isOpenEnded(minutes) {
  return Number(minutes) > TIME_RANGE_MAX;
}

export function snapMinutes(value) {
  const minutes = Number(value);
  if (!Number.isFinite(minutes)) return TIME_RANGE_MIN;
  if (minutes > TIME_RANGE_MAX + TIME_STEP_MINUTES / 2) return TIME_RANGE_OPEN;
  const snapped = Math.round(minutes / TIME_STEP_MINUTES) * TIME_STEP_MINUTES;
  return Math.min(TIME_RANGE_MAX, Math.max(TIME_RANGE_MIN, snapped));
}

/** One keyboard step. The open end is a single stop, not another 15 minutes. */
export function stepMinutes(current, delta) {
  const value = snapMinutes(current);
  if (!delta) return value;
  if (delta > 0) {
    if (value >= TIME_RANGE_MAX) return TIME_RANGE_OPEN;
    return snapMinutes(value + delta);
  }
  if (value > TIME_RANGE_MAX) return TIME_RANGE_MAX;
  return snapMinutes(value + delta);
}

/**
 * Upper bound used to keep or drop a game. The floor stays open so a short
 * game is never dropped for being quick. Null means the whole stack stays.
 * Older tables stored a single bucket: short, hour, or evening, or a raised
 * minimum from the old left handle.
 */
export function timeLimits(time) {
  if (!time || time === "evening") return null;
  if (time === "short") return { min: 0, max: 45 };
  if (time === "hour") return { min: 0, max: 90 };
  if (typeof time === "object") {
    const max = snapMinutes(time.max);
    if (isOpenEnded(max)) return null;
    return { min: 0, max };
  }
  return null;
}

export function displayedRange(time) {
  const limits = timeLimits(time);
  if (!limits) return { min: TIME_RANGE_MIN, max: TIME_RANGE_OPEN };
  const max = snapMinutes(Math.min(limits.max, TIME_RANGE_MAX));
  return { min: TIME_RANGE_MIN, max };
}

export function formatMinutes(minutes) {
  const n = snapMinutes(minutes);
  if (isOpenEnded(n)) return "more than 4 hours";
  if (n < 60) return `${n} min`;
  const hours = Math.floor(n / 60);
  const rest = n % 60;
  const hourLabel = hours === 1 ? "1 hr" : `${hours} hr`;
  return rest ? `${hourLabel} ${rest} min` : hourLabel;
}

export function formatTimeRange(min, max) {
  const lo = snapMinutes(min);
  const hi = snapMinutes(max);
  if (lo <= TIME_RANGE_MIN && isOpenEnded(hi)) return "Any length";
  if (isOpenEnded(hi) && lo >= TIME_RANGE_MAX) return "More than 4 hours";
  if (lo <= TIME_RANGE_MIN) return `Up to ${formatMinutes(hi)}`;
  if (isOpenEnded(hi)) return `${formatMinutes(lo)} or longer`;
  return `${formatMinutes(lo)} – ${formatMinutes(hi)}`;
}

export function fitsTableTime(game, time) {
  const limits = timeLimits(time);
  if (!limits) return true;
  const minutes = Number(game?.playingTime);
  if (!Number.isFinite(minutes) || minutes <= 0) return true;
  if (isOpenEnded(limits.max)) return true;
  return minutes <= limits.max;
}

export function playingTimeUnknown(game) {
  const minutes = Number(game?.playingTime);
  return !Number.isFinite(minutes) || minutes <= 0;
}

export function matchesBestPlayerCount(bestPlayerCount, seats) {
  const raw = String(bestPlayerCount ?? "").trim();
  if (!raw || !seats) return false;
  if (raw.endsWith("+")) {
    const count = parseInt(raw, 10);
    return Number.isFinite(count) && seats >= count;
  }
  const count = parseInt(raw, 10);
  return count === seats;
}

export function exactBestCount(bestPlayerCount) {
  const raw = String(bestPlayerCount ?? "").trim();
  if (!raw || raw.endsWith("+")) return null;
  const count = parseInt(raw, 10);
  return Number.isFinite(count) && count > 0 ? count : null;
}

export function canSeat(game, seats) {
  if (!seats || seats < 1) return false;
  const min = Number(game?.minPlayers);
  const max = Number(game?.maxPlayers);
  if (Number.isFinite(min) && min > 0 && seats < min) return false;
  if (Number.isFinite(max) && max > 0 && seats > max) return false;
  return true;
}

function combinations(items, count) {
  if (count < 0 || count > items.length) return [];
  if (count === 0) return [[]];
  const out = [];
  const chosen = [];
  const walk = (start) => {
    if (chosen.length === count) {
      out.push(chosen.slice());
      return;
    }
    const need = count - chosen.length;
    for (let index = start; index <= items.length - need; index += 1) {
      chosen.push(items[index]);
      walk(index + 1);
      chosen.pop();
    }
  };
  walk(0);
  return out;
}

function combinationCount(n, k) {
  if (k < 0 || k > n) return 0;
  const choose = Math.min(k, n - k);
  let result = 1;
  for (let i = 1; i <= choose; i += 1) {
    result = (result * (n - choose + i)) / i;
  }
  return result;
}

function assignmentCount(groupSize, sizes) {
  let count = 1;
  let left = groupSize;
  for (let index = 0; index < sizes.length - 1; index += 1) {
    count *= combinationCount(left, sizes[index]);
    left -= sizes[index];
    if (count > MAX_ASSIGNMENTS) return count;
  }
  return count;
}

function heartMap(rows) {
  const byPerson = new Map();
  for (const row of rows) {
    const gameId = String(row.game.bggId);
    for (const person of row.personal || []) {
      if (!byPerson.has(person.id)) byPerson.set(person.id, new Map());
      byPerson.get(person.id).set(gameId, Number(person.hearts) || 0);
    }
  }
  return byPerson;
}

function markedTeachers(game, personIds) {
  const marked = game?.teachers || {};
  return personIds.filter((id) => marked[id]);
}

function heartsFor(heartsByPerson, personId, game) {
  return heartsByPerson.get(personId)?.get(String(game.bggId)) || 0;
}

function reasonsForSeat(reasonsByGame, game, personIds) {
  const people = reasonsByGame?.get(String(game?.bggId)) || [];
  const seated = new Set(personIds);
  return people.filter((person) => seated.has(person.id));
}

function scoreSeating(tables, heartsByPerson, reasonsByGame) {
  let heartSum = 0;
  let teacherBonus = 0;
  const seated = tables.map((table) => {
    const teachers = markedTeachers(table.game, table.personIds);
    const heartsById = {};
    for (const id of table.personIds) {
      const hearts = heartsFor(heartsByPerson, id, table.game);
      heartsById[id] = hearts;
      heartSum += hearts;
    }
    if (teachers.length) teacherBonus += table.personIds.length;
    return {
      game: table.game,
      personIds: table.personIds,
      teacherIds: teachers,
      heartsById,
      personal: reasonsForSeat(reasonsByGame, table.game, table.personIds),
    };
  });
  const countBonus = tables.reduce((sum, table) => sum + table.personIds.length, 0);
  return {
    kind: "split",
    heartSum,
    teacherBonus,
    countBonus,
    total: heartSum + teacherBonus + countBonus,
    seated,
  };
}

function betterScore(next, current) {
  if (!current) return true;
  if (next.total !== current.total) return next.total > current.total;
  return next.heartSum > current.heartSum;
}

function bestPair(first, second, personIds, heartsByPerson, reasonsByGame) {
  const firstCount = exactBestCount(first.bestPlayerCount);
  let best = null;
  for (const group of combinations(personIds, firstCount)) {
    const chosen = new Set(group);
    const rest = personIds.filter((id) => !chosen.has(id));
    const scored = scoreSeating(
      [
        { game: first, personIds: group },
        { game: second, personIds: rest },
      ],
      heartsByPerson,
      reasonsByGame,
    );
    if (betterScore(scored, best)) best = scored;
  }
  return best;
}

function bestTriple(games, counts, personIds, heartsByPerson, reasonsByGame) {
  let best = null;
  for (const first of combinations(personIds, counts[0])) {
    const firstSet = new Set(first);
    const rest = personIds.filter((id) => !firstSet.has(id));
    for (const second of combinations(rest, counts[1])) {
      const secondSet = new Set(second);
      const third = rest.filter((id) => !secondSet.has(id));
      const scored = scoreSeating(
        [
          { game: games[0], personIds: first },
          { game: games[1], personIds: second },
          { game: games[2], personIds: third },
        ],
        heartsByPerson,
        reasonsByGame,
      );
      if (betterScore(scored, best)) best = scored;
    }
  }
  return best;
}

function findSplits(rows, personIds, heartsByPerson, reasonsByGame) {
  const eligible = rows
    .map((row) => ({
      row,
      seats: exactBestCount(row.game.bestPlayerCount),
    }))
    .filter((item) => item.seats && canSeat(item.row.game, item.seats));
  const splits = [];
  const groupSize = personIds.length;

  for (let i = 0; i < eligible.length; i += 1) {
    for (let j = i + 1; j < eligible.length; j += 1) {
      const a = eligible[i];
      const b = eligible[j];
      if (a.seats + b.seats !== groupSize) continue;
      if (assignmentCount(groupSize, [a.seats, b.seats]) > MAX_ASSIGNMENTS) continue;
      const best = bestPair(a.row.game, b.row.game, personIds, heartsByPerson, reasonsByGame);
      if (best) splits.push(best);
    }
  }

  if (groupSize < 9) return splits;

  for (let i = 0; i < eligible.length; i += 1) {
    for (let j = i + 1; j < eligible.length; j += 1) {
      for (let k = j + 1; k < eligible.length; k += 1) {
        const parts = [eligible[i], eligible[j], eligible[k]];
        const counts = parts.map((part) => part.seats);
        if (counts.reduce((sum, count) => sum + count, 0) !== groupSize) continue;
        if (assignmentCount(groupSize, counts) > MAX_ASSIGNMENTS) continue;
        const best = bestTriple(
          parts.map((part) => part.row.game),
          counts,
          personIds,
          heartsByPerson,
          reasonsByGame,
        );
        if (best) splits.push(best);
      }
    }
  }

  return splits;
}

function scoreSingle(row, personIds, heartsByPerson) {
  const seats = personIds.length;
  if (!canSeat(row.game, seats)) return null;
  let heartSum = 0;
  const heartsById = {};
  for (const id of personIds) {
    const hearts = heartsFor(heartsByPerson, id, row.game);
    heartsById[id] = hearts;
    heartSum += hearts;
  }
  const teachers = markedTeachers(row.game, personIds);
  const teacherBonus = teachers.length ? seats : 0;
  const countMatch = matchesBestPlayerCount(row.game.bestPlayerCount, seats);
  const countBonus = countMatch ? seats : 0;
  return {
    kind: "game",
    game: row.game,
    heartSum,
    heartsById,
    teacherIds: teachers,
    countMatch,
    teacherBonus,
    countBonus,
    total: heartSum + teacherBonus + countBonus,
    personal: row.personal,
  };
}

function byTotal(a, b) {
  if (b.total !== a.total) return b.total - a.total;
  return b.heartSum - a.heartSum;
}

function gameIds(pick) {
  if (pick.kind === "game") return [String(pick.game.bggId)];
  return pick.seated.map((seat) => String(seat.game.bggId));
}

/**
 * @param {Array} recommendations recommendStack rows, one per scanned game
 * @param {{ time?: object|string|null, timeId?: string|null }} [options]
 */
export function buildShortlist(recommendations, { time = null, timeId = null } = {}) {
  const source = recommendations || [];
  const rows = source.filter((row) => fitsTableTime(row.game, time ?? timeId));
  const hiddenCount = source.length - rows.length;
  if (!rows.length) {
    return { picks: [], weak: false, filteredAll: source.length > 0, hiddenCount, unseated: false };
  }

  const personIds = (rows[0].personal || []).map((person) => person.id);
  if (!personIds.length) {
    return { picks: [], weak: false, filteredAll: false, hiddenCount, unseated: false };
  }

  const heartsByPerson = heartMap(rows);
  const reasonsByGame = new Map(rows.map((row) => [String(row.game.bggId), row.personal || []]));
  const singles = rows
    .map((row) => scoreSingle(row, personIds, heartsByPerson))
    .filter(Boolean);
  const splits = findSplits(rows, personIds, heartsByPerson, reasonsByGame);
  const ranked = [...singles, ...splits].sort(byTotal);

  const picks = [];
  const used = new Set();
  let splitCount = 0;
  for (const pick of ranked) {
    const ids = gameIds(pick);
    if (ids.some((id) => used.has(id))) continue;
    if (pick.kind === "split" && splitCount >= MAX_SPLITS) continue;
    picks.push(pick);
    ids.forEach((id) => used.add(id));
    if (pick.kind === "split") splitCount += 1;
    if (picks.length >= SHORTLIST_LIMIT) break;
  }

  const leader = picks[0];
  const weak = Boolean(leader) && leader.heartSum / personIds.length < WEAK_HEARTS;
  return {
    picks,
    weak,
    filteredAll: false,
    hiddenCount,
    unseated: picks.length === 0,
  };
}
