/**
 * Beeple-style matching ported for Meeple Matcher (web).
 * Same attribute-overlap idea as MeepleUp optimizedRecommendations:
 * publisher / mechanics / category / complexity × favorite multiplier × BGG factor.
 */

export const DEFAULT_WEIGHTS = {
  publisher: 3,
  mechanics: 3,
  category: 2,
  complexity: 1.5,
  favorite: 2,
};

function normalizeString(str) {
  if (!str) return "";
  return String(str).toLowerCase().trim();
}

function matchFactor(match, weights) {
  const emphasis = Math.max(1, Number(match?.emphasis) || 1);
  const favorite = match?.isFavorite ? weights.favorite : 1;
  return favorite * emphasis;
}

function normalizeArray(arr) {
  if (!Array.isArray(arr)) return [];
  return arr.map((item) => normalizeString(item)).filter(Boolean);
}

function decodeHTML(text) {
  if (!text || typeof text !== "string") return text;
  return text
    .replace(/&#(\d+);/g, (_, dec) => String.fromCharCode(dec))
    .replace(/&apos;/g, "'")
    .replace(/&#039;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");
}

function formatMechanic(mechanic) {
  return String(mechanic).replace(
    /(^|[\s/_-])([a-z])/g,
    (_, separator, letter) => separator + letter.toUpperCase(),
  );
}

function publisherOf(game) {
  const bggData = game._bggData || game;
  return (
    bggData.publisher
    || (Array.isArray(bggData.publishers) && bggData.publishers[0])
    || (Array.isArray(game.publishers) && game.publishers[0])
    || game.publisher
    || null
  );
}

function normalizeCollectionGame(game) {
  const bggData = game._bggData || game;
  const ratingValue =
    bggData.average || bggData.bayesAverage || game.average || game.bayesAverage || game.bggRating || 0;
  const bggRating =
    typeof ratingValue === "number"
      ? ratingValue
      : typeof ratingValue === "string"
        ? parseFloat(ratingValue) || 0
        : 0;

  return {
    id: String(game.bggId || game.id),
    title: game.title || game.name || "Unknown Game",
    isFavorite: game.isFavorite === true || (game.heartScore || 0) > 0,
    heartScore: game.heartScore || (game.isFavorite ? 5 : 0),
    emphasis: Math.max(1, Number(game.emphasis) || 1),
    publisher: normalizeString(publisherOf(game)),
    mechanics: normalizeArray(bggData.mechanics || game.mechanics || []),
    categories: normalizeArray(bggData.categories || game.categories || []),
    complexity: bggData.averageWeight || bggData.complexity || game.averageWeight || game.complexity || null,
    bggRating,
  };
}

export function preCalculateMatches(candidate, collection) {
  const normalizedCollection = collection.map(normalizeCollectionGame);
  const bggData = candidate._bggData || candidate;
  const proposedPublisher = normalizeString(publisherOf(candidate));
  const proposedMechanics = normalizeArray(bggData.mechanics || candidate.mechanics || []);
  const proposedCategories = normalizeArray(bggData.categories || candidate.categories || []);
  const proposedComplexity =
    bggData.averageWeight || bggData.complexity || candidate.averageWeight || candidate.complexity || null;

  const matches = {
    publisher: [],
    mechanics: [],
    category: [],
    complexity: [],
  };

  for (const userGame of normalizedCollection) {
    if (proposedPublisher && userGame.publisher && proposedPublisher === userGame.publisher) {
      matches.publisher.push({
        game: userGame.title,
        isFavorite: userGame.isFavorite,
        emphasis: userGame.emphasis,
        bggRating: userGame.bggRating,
        heartScore: userGame.heartScore,
      });
    }

    for (const mechanic of proposedMechanics) {
      if (userGame.mechanics.includes(mechanic)) {
        matches.mechanics.push({
          game: userGame.title,
          mechanic,
          isFavorite: userGame.isFavorite,
          emphasis: userGame.emphasis,
          bggRating: userGame.bggRating,
          heartScore: userGame.heartScore,
        });
      }
    }

    for (const category of proposedCategories) {
      if (userGame.categories.includes(category)) {
        matches.category.push({
          game: userGame.title,
          category,
          isFavorite: userGame.isFavorite,
          emphasis: userGame.emphasis,
          bggRating: userGame.bggRating,
          heartScore: userGame.heartScore,
        });
      }
    }

    if (
      proposedComplexity != null
      && userGame.complexity != null
      && Math.abs(Number(proposedComplexity) - Number(userGame.complexity)) <= 0.5
    ) {
      matches.complexity.push({
        game: userGame.title,
        isFavorite: userGame.isFavorite,
        emphasis: userGame.emphasis,
        bggRating: userGame.bggRating,
        heartScore: userGame.heartScore,
      });
    }
  }

  return matches;
}

export function calculateGameScore(matches, weights = DEFAULT_WEIGHTS, game = null) {
  if (!matches) return 0;
  let totalScore = 0;

  matches.publisher.forEach((match) => {
    totalScore += weights.publisher * matchFactor(match, weights);
  });
  matches.mechanics.forEach((match) => {
    totalScore += weights.mechanics * matchFactor(match, weights);
  });
  matches.category.forEach((match) => {
    totalScore += weights.category * matchFactor(match, weights);
  });
  matches.complexity.forEach((match) => {
    totalScore += weights.complexity * matchFactor(match, weights);
  });

  if (game) {
    const bggData = game._bggData || game;
    const ratingValue = bggData.average || bggData.bayesAverage || game.average || game.bayesAverage || null;
    if (ratingValue != null) {
      const rating = typeof ratingValue === "string" ? parseFloat(ratingValue) : ratingValue;
      if (!Number.isNaN(rating) && rating > 0) {
        const normalizedRating = Math.max(0, Math.min(10, rating)) / 10;
        totalScore *= 0.8 + normalizedRating * 0.4;
      }
    }
  }

  return totalScore;
}

/** Map Beeple raw score → predicted hearts 0–5 (half steps). */
export function predictedHearts(rawScore) {
  if (!rawScore || rawScore <= 0) return 0;
  const hearts = 1 + 4 * (1 - Math.exp(-rawScore / 14));
  return Math.round(Math.max(0, Math.min(5, hearts)) * 2) / 2;
}

function topCited(matchArray, maxGames = 2) {
  if (!matchArray?.length) return [];
  const favorited = matchArray.filter((match) => match?.isFavorite);
  const rest = matchArray.filter((match) => match && !match.isFavorite);
  const byRating = (a, b) => (b.bggRating || 0) - (a.bggRating || 0);
  favorited.sort(byRating);
  rest.sort(byRating);
  const seen = new Set();
  const cited = [];
  for (const match of [...favorited, ...rest]) {
    if (!match?.game || seen.has(match.game)) continue;
    seen.add(match.game);
    cited.push({ title: match.game, isFavorite: Boolean(match.isFavorite) });
    if (cited.length >= maxGames) break;
  }
  return cited;
}

function quoteList(titles) {
  const decoded = titles.map((title) => decodeHTML(title));
  if (decoded.length === 1) return `"${decoded[0]}"`;
  if (decoded.length === 2) return `"${decoded[0]}" and "${decoded[1]}"`;
  return `"${decoded.slice(0, -1).join('", "')}", and "${decoded.at(-1)}"`;
}

function strongestGroups(matchArray, key, limit) {
  const groups = new Map();
  for (const match of matchArray || []) {
    const label = match?.[key];
    if (!label) continue;
    if (!groups.has(label)) groups.set(label, []);
    groups.get(label).push(match);
  }
  return [...groups.entries()]
    .map(([label, items]) => ({
      label,
      games: topCited(items, 3),
      score: Math.max(...items.map((item) => item.score || 0)),
    }))
    .filter((group) => group.games.length)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}

export function getRecommendationText(matches, gameTitle, game, weights = DEFAULT_WEIGHTS, playerName = "") {
  if (!matches) return null;

  const scored = {
    publisher: matches.publisher.map((m) => ({
      ...m,
      score: weights.publisher * matchFactor(m, weights),
    })),
    mechanics: matches.mechanics.map((m) => ({
      ...m,
      score: weights.mechanics * matchFactor(m, weights),
    })),
    category: matches.category.map((m) => ({
      ...m,
      score: weights.category * matchFactor(m, weights),
    })),
    complexity: matches.complexity.map((m) => ({
      ...m,
      score: weights.complexity * matchFactor(m, weights),
    })),
  };

  const title = decodeHTML(gameTitle || game?.title || game?.name || "this game");
  const publisher = publisherOf(game);
  const publisherGames = topCited(scored.publisher, 3);
  const topMechanics = strongestGroups(scored.mechanics, "mechanic", 2);
  const parts = [`We think you might like "${title}".`];

  if (publisher && publisherGames.length) {
    parts.push(
      `It’s published by "${decodeHTML(publisher)}" just like ${quoteList(publisherGames.map((item) => item.title))}.`,
    );
  }

  topMechanics.forEach(({ label, games }, index) => {
    const mechanicName = formatMechanic(label);
    const titles = games.map((item) => item.title);
    const verb = titles.length === 1 ? "does" : "do";
    const lead = index === 0 ? "It uses" : "It also uses";
    const article = /^[aeiou]/i.test(mechanicName) ? "an" : "a";
    parts.push(`${lead} ${article} ${mechanicName} Mechanic like ${quoteList(titles)} ${verb}.`);
  });

  if (parts.length === 1) {
    const cited = topCited([...scored.category, ...scored.complexity, ...scored.mechanics], 3);
    if (!cited.length) return null;
    parts.push(`It’s closest to ${quoteList(cited.map((item) => item.title))}.`);
  }

  return parts.join(" ");
}

export function scoreAgainstFavorites(candidate, favoritedGames, weights = DEFAULT_WEIGHTS, playerName = "") {
  if (!favoritedGames?.length) {
    return { ready: false, hearts: null, raw: 0, matches: null, text: null };
  }
  const matches = preCalculateMatches(candidate, favoritedGames);
  const raw = calculateGameScore(matches, weights, candidate);
  const hearts = predictedHearts(raw);
  const text = getRecommendationText(
    matches,
    candidate.title || candidate.name,
    candidate,
    weights,
    playerName,
  );
  return { ready: true, hearts, raw, matches, text };
}
