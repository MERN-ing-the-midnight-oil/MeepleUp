/**
 * Cover art and box details for the Taste quiz.
 * Loaded once from matcherCatalog/quizGames, which is copied from the
 * games collection. The quiz does not call BoardGameGeek.
 */

const DETAIL_KEYS = [
  "image",
  "thumbnail",
  "yearPublished",
  "minPlayers",
  "maxPlayers",
  "playingTime",
  "designer",
  "blurb",
];

let pending = null;

export function withQuizDetails(games, catalog) {
  if (!catalog) return games;
  return games.map((game) => {
    const extra = catalog[String(game.bggId)];
    if (!extra || typeof extra !== "object") return game;
    const details = {};
    for (const key of DETAIL_KEYS) {
      if (extra[key] != null && extra[key] !== "") details[key] = extra[key];
    }
    return Object.keys(details).length ? { ...game, ...details } : game;
  });
}

export function quizFactLine(game) {
  const min = Number(game.minPlayers);
  const max = Number(game.maxPlayers);
  const hasMin = Number.isFinite(min) && min > 0;
  const hasMax = Number.isFinite(max) && max > 0;
  let players = null;
  if (hasMin && hasMax && min !== max) players = `${min}–${max} players`;
  else if (hasMin) players = `${min} ${min === 1 ? "player" : "players"}`;
  else if (hasMax) players = `${max} players`;

  const time = Number(game.playingTime);
  return [
    players,
    Number.isFinite(time) && time > 0 ? `${time} min` : null,
    game.designer || null,
  ].filter(Boolean).join(" · ");
}

export function quizCover(game) {
  return game?.image || game?.thumbnail || "";
}

async function fetchCatalog() {
  const { db } = await import("../firebase.js");
  if (!db) return {};
  const { doc, getDoc } = await import("firebase/firestore");
  const snap = await getDoc(doc(db, "matcherCatalog", "quizGames"));
  if (!snap.exists()) return {};
  const games = snap.data()?.games;
  return games && typeof games === "object" ? games : {};
}

/** One in-flight read per page load. Returns {} when Firebase has no catalog. */
export function loadQuizCatalog() {
  if (!pending) {
    pending = fetchCatalog().catch((error) => {
      pending = null;
      console.warn("Quiz catalog unavailable:", error);
      return {};
    });
  }
  return pending;
}
