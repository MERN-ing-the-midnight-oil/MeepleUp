/**
 * Taste quiz over the most-rated games, with near-duplicate sequels removed.
 * The survey aims for the first 100. A submitted pile game comes first when it
 * is in this deck or in the rest of the 1000 most-rated games.
 * Anyone can keep going through the rest of the deck.
 */

import { QUIZ_GAMES } from "../data/quizGames.js";
import { QUIZ_PILE_POOL } from "../data/quizPilePool.js";

export const QUIZ_BATCH = 100;
export const QUIZ_LIMIT = 468;

export function weightBand(weight) {
  const n = Number(weight);
  if (!Number.isFinite(n)) return "mid";
  if (n < 2.2) return "light";
  if (n > 3.2) return "heavy";
  return "mid";
}

function priorityIdSet(priorityIds) {
  if (priorityIds instanceof Set) return priorityIds;
  const ids = new Set();
  for (const item of priorityIds || []) {
    const id = String(item?.bggId || item?.id || item || "");
    if (id) ids.add(id);
  }
  return ids;
}

/** The shared deck, plus pile games from the wider most-rated pool. */
export function quizDeckForPile(pileIds, pool = QUIZ_PILE_POOL) {
  const want = priorityIdSet(pileIds);
  const inDeck = new Set(QUIZ_GAMES.map((game) => String(game.bggId)));
  const seen = new Set();
  const extras = [];
  for (const game of pool || []) {
    const id = String(game?.bggId || "");
    if (!id || !want.has(id) || inDeck.has(id) || seen.has(id)) continue;
    seen.add(id);
    extras.push(game);
  }
  return [...QUIZ_GAMES, ...extras];
}

/** Most-played order, with submitted games that are already in the deck moved to the front. */
export function quizOrder(games, priorityIds) {
  const priority = priorityIdSet(priorityIds);
  return [...(games || [])].sort((a, b) => {
    const aFirst = priority.has(String(a.bggId)) ? 0 : 1;
    const bFirst = priority.has(String(b.bggId)) ? 0 : 1;
    if (aFirst !== bFirst) return aFirst - bFirst;
    const byPlayers = (Number(b.usersRated) || 0) - (Number(a.usersRated) || 0);
    if (byPlayers) return byPlayers;
    return (Number(a.rank) || 9999) - (Number(b.rank) || 9999);
  });
}

/**
 * The next card is the next deck game in quiz order.
 * Answered games are skipped, so a pile added after a draft still surfaces
 * those boxes without repeating a card.
 */
export function nextQuizGame(games, answers, priorityIds) {
  const ordered = quizOrder(games, priorityIds);
  const answered = new Set(
    (answers || [])
      .map((answer) => String(answer?.game?.bggId || answer?.bggId || ""))
      .filter(Boolean),
  );
  if (answered.size) {
    return ordered.find((game) => !answered.has(String(game.bggId))) || null;
  }
  return ordered[(answers || []).length] || null;
}

/** Rebuild in-progress answers for the person currently holding the phone. */
export function answersFromDraft(games, draft) {
  const byId = new Map(quizOrder(games).map((game) => [String(game.bggId), game]));
  return (draft || []).flatMap((item) => {
    const game = byId.get(String(item?.bggId || ""));
    if (!game || !item?.reaction) return [];
    return [{ game, reaction: item.reaction }];
  });
}

/** A fresh quiz starts at card 1. Resume keeps a draft, or the saved quiz when that draft is empty. */
export function quizStartAnswers(games, { draft, quizLog, fresh = false, resume = false } = {}) {
  if (fresh) return [];
  const fromDraft = answersFromDraft(games, draft);
  if (fromDraft.length || !resume) return fromDraft;
  return answersFromDraft(games, quizLog);
}

/** True when this person can continue past cards they already answered. */
export function canResumeQuiz({ draft, quizLog, limit = QUIZ_LIMIT } = {}) {
  const pending = Array.isArray(draft) ? draft.length : 0;
  if (pending > 0 && pending < limit) return true;
  const saved = Array.isArray(quizLog) ? quizLog.length : 0;
  return saved > 0 && saved < limit;
}

export function isQuizCheckpoint(answeredCount, limit = QUIZ_LIMIT) {
  return answeredCount > 0
    && answeredCount % QUIZ_BATCH === 0
    && answeredCount < limit;
}

function isUnknown(reaction) {
  return reaction === "skip" || reaction === "unsure";
}

export function anchorReaction(anchor) {
  const reaction = anchor?.reaction;
  if (reaction === "love" || reaction === "like" || reaction === "not") return reaction;
  if (isUnknown(reaction)) return "unsure";
  return anchor?.isFavorite === false ? "not" : "love";
}

export function isPositiveAnchor(anchor) {
  const reaction = anchorReaction(anchor);
  return reaction === "love" || reaction === "like";
}

export function anchorsFromQuiz(answers) {
  const byGame = new Map();
  for (const answer of answers) {
    if (isUnknown(answer.reaction) || !answer.game?.bggId) continue;
    byGame.set(String(answer.game.bggId), {
      ...answer.game,
      reaction: answer.reaction,
      isFavorite: answer.reaction === "love",
    });
  }
  return [...byGame.values()];
}

export function quizLogFromAnswers(answers) {
  return (answers || []).map((answer) => ({
    bggId: String(answer.game?.bggId || ""),
    title: answer.game?.title || "Unknown",
    reaction: answer.reaction,
    averageWeight: answer.game?.averageWeight ?? null,
    publisher: answer.game?.publisher || "",
    mechanics: answer.game?.mechanics || [],
    categories: answer.game?.categories || [],
  }));
}
