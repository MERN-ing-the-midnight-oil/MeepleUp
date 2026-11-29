/**
 * Turn quiz answers into the stand-in collection Beeple expects.
 * Love = a hearted game. Like = a game you know, but did not heart.
 * No Thanks and Not sure/never played stay out of the collection.
 */

import { scoreAgainstFavorites, predictedHearts } from "./beeple.js";
import { anchorReaction } from "./quizDeck.js";

/** A named favorite counts four times as much as a love from the card deck. */
export const VOLUNTEERED_EMPHASIS = 4;

export function anchorEmphasis(anchor) {
  const emphasis = Number(anchor?.emphasis);
  if (!Number.isFinite(emphasis) || emphasis < 1) return 1;
  return emphasis;
}

export function volunteeredAnchor(game) {
  if (!game?.bggId && !game?.id) return null;
  return {
    bggId: String(game.bggId || game.id),
    title: game.title || game.name || "Unknown",
    publisher: game.publisher || (Array.isArray(game.publishers) ? game.publishers[0] : null) || null,
    mechanics: game.mechanics || [],
    categories: game.categories || [],
    averageWeight: game.averageWeight ?? game.complexity ?? null,
    bayesAverage: game.bayesAverage || game.average || null,
    average: game.average || game.bayesAverage || null,
    reaction: "love",
    isFavorite: true,
    emphasis: VOLUNTEERED_EMPHASIS,
  };
}

/** The volunteered title replaces any earlier answer for that same game. */
export function applyVolunteeredFavorite(anchors, game) {
  const extra = volunteeredAnchor(game);
  if (!extra) return anchors || [];
  const rest = (anchors || []).filter((anchor) => String(anchor.bggId) !== extra.bggId);
  return [...rest, extra];
}

/** Each named favorite is kept. A repeat title replaces the earlier one. */
export function applyVolunteeredFavorites(anchors, games) {
  const list = Array.isArray(games) ? games : (games ? [games] : []);
  return list.reduce((next, game) => applyVolunteeredFavorite(next, game), anchors || []);
}

function positiveReaction(anchor) {
  const reaction = anchorReaction(anchor);
  return reaction === "love" || reaction === "like" ? reaction : null;
}

function tally(anchors, valuesFor) {
  const counts = new Map();
  for (const anchor of anchors || []) {
    const reaction = positiveReaction(anchor);
    if (!reaction) continue;
    const weight = (reaction === "love" ? 2 : 1) * anchorEmphasis(anchor);
    for (const value of valuesFor(anchor)) {
      if (!value) continue;
      counts.set(value, (counts.get(value) || 0) + weight);
    }
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 5)
    .map(([label, score]) => ({ label, score }));
}

export function beepleCollection(anchors) {
  return (anchors || []).flatMap((anchor) => {
    const reaction = positiveReaction(anchor);
    if (!reaction) return [];
    return [{
      bggId: String(anchor.bggId),
      title: anchor.title,
      publisher: anchor.publisher || null,
      mechanics: anchor.mechanics || [],
      categories: anchor.categories || [],
      averageWeight: anchor.averageWeight ?? null,
      complexity: anchor.averageWeight ?? null,
      average: anchor.bayesAverage || anchor.average || null,
      bayesAverage: anchor.bayesAverage || anchor.average || null,
      isFavorite: reaction === "love",
      emphasis: anchorEmphasis(anchor),
    }];
  });
}

export function buildTasteProfile(anchors) {
  const collection = beepleCollection(anchors);
  const loved = collection.filter((game) => game.isFavorite);
  const liked = collection.filter((game) => !game.isFavorite);
  let weightSum = 0;
  let weightCount = 0;
  for (const game of collection) {
    const weight = Number(game.averageWeight);
    if (!Number.isFinite(weight)) continue;
    const multiplier = (game.isFavorite ? 2 : 1) * anchorEmphasis(game);
    weightSum += weight * multiplier;
    weightCount += multiplier;
  }
  return {
    loved,
    liked,
    mechanics: tally(anchors, (game) => game.mechanics || []),
    categories: tally(anchors, (game) => game.categories || []),
    publishers: tally(anchors, (game) => [game.publisher]),
    averageWeight: weightCount ? weightSum / weightCount : null,
  };
}

export function memberProfileFromAnchors(anchors) {
  const collection = beepleCollection(anchors);
  return {
    loves: collection.filter((game) => game.isFavorite),
    likes: collection.filter((game) => !game.isFavorite),
  };
}

/** Rank a scanned stack the way Beeple ranks games to nominate. */
export function recommendStack(games, profiles) {
  const people = (profiles || []).map((profile) => ({
    id: profile.id,
    name: profile.name,
    collection: [...(profile.loves || []), ...(profile.likes || [])],
  }));

  return (games || []).map((game) => {
    const personal = people.map((person) => {
      if (!person.collection.length) {
        return { id: person.id, name: person.name, ready: false, hearts: null, raw: 0, text: null };
      }
      const score = scoreAgainstFavorites(game, person.collection);
      return { id: person.id, name: person.name, ...score };
    });
    const ready = personal.filter((person) => person.ready);
    const raw = ready.length
      ? ready.reduce((sum, person) => sum + (person.raw || 0), 0) / ready.length
      : 0;
    return {
      game,
      personal,
      raw,
      hearts: ready.length ? predictedHearts(raw) : null,
    };
  }).sort((a, b) => b.raw - a.raw);
}
