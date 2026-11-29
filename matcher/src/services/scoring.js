/**
 * Plug-and-play scoring for Meeple Matcher.
 *
 * Without taste anchors: crowd appeal from BGG averages + light weight/theme hints.
 * With taste anchors (optional picks, or a MeepleUp collection later): personal match
 * using the same attribute-overlap idea as MeepleUp's personalMatchWeights.
 */

export const DEFAULT_WEIGHTS = {
  publisher: 3,
  mechanics: 3,
  category: 2,
  complexity: 1.5,
  favorite: 2,
};

function normalize(str) {
  return String(str || "").toLowerCase().trim();
}

function normalizeList(list) {
  if (!Array.isArray(list)) return [];
  return list.map(normalize).filter(Boolean);
}

function clamp(n, min, max) {
  return Math.max(min, Math.min(max, n));
}

/** Map BGG 1–10 average → 1–5 stars (half steps). */
export function crowdStars(game) {
  const avg = Number(game?.bayesAverage ?? game?.average ?? 0);
  if (!avg) return null;
  const stars = (avg / 10) * 5;
  return Math.round(stars * 2) / 2;
}

function favoriteMultiplier(anchor, weights) {
  const emphasis = Math.max(1, Number(anchor?.emphasis) || 1);
  let base = weights.favorite;
  if (anchor?.reaction === "like") base = 1 + (weights.favorite - 1) * 0.5;
  else if (anchor?.reaction === "not" || anchor?.isFavorite === false) base = 1;
  return base * emphasis;
}

function overlapScore(game, anchors, weights = DEFAULT_WEIGHTS) {
  const gPublisher = normalize(game.publisher || game.publishers?.[0]);
  const gMechs = new Set(normalizeList(game.mechanics));
  const gCats = new Set(normalizeList(game.categories));
  const gWeight = Number(game.averageWeight ?? game.complexity);

  let raw = 0;
  const matches = { publisher: [], mechanics: [], category: [], complexity: [] };

  for (const anchor of anchors) {
    const favMul = favoriteMultiplier(anchor, weights);
    const aPublisher = normalize(anchor.publisher || anchor.publishers?.[0]);
    if (gPublisher && aPublisher && gPublisher === aPublisher) {
      raw += weights.publisher * favMul;
      matches.publisher.push(anchor);
    }
    for (const m of normalizeList(anchor.mechanics)) {
      if (gMechs.has(m)) {
        raw += weights.mechanics * favMul;
        matches.mechanics.push({ ...anchor, shared: m });
      }
    }
    for (const c of normalizeList(anchor.categories)) {
      if (gCats.has(c)) {
        raw += weights.category * favMul;
        matches.category.push({ ...anchor, shared: c });
      }
    }
    const aWeight = Number(anchor.averageWeight ?? anchor.complexity);
    if (Number.isFinite(gWeight) && Number.isFinite(aWeight) && Math.abs(gWeight - aWeight) <= 0.5) {
      raw += weights.complexity * favMul;
      matches.complexity.push(anchor);
    }
  }

  const bgg = Number(game.bayesAverage ?? game.average ?? 5);
  const bggMul = 0.8 + 0.4 * clamp(bgg / 10, 0, 1);
  return { raw: raw * bggMul, matches };
}

/** Soft map unbounded match raw → 1–5 personal stars. */
export function personalStars(raw) {
  if (raw <= 0) return null;
  // Diminishing returns; ~12 raw ≈ 4★, ~25+ ≈ 5★
  const stars = 1 + 4 * (1 - Math.exp(-raw / 14));
  return Math.round(clamp(stars, 1, 5) * 2) / 2;
}

function topAnchorTitles(matches, limit = 2) {
  const seen = new Set();
  const titles = [];
  const pools = [
    matches.mechanics,
    matches.category,
    matches.publisher,
    matches.complexity,
  ];
  for (const pool of pools) {
    for (const m of pool) {
      const title = m.title || m.name;
      if (!title || seen.has(title)) continue;
      seen.add(title);
      titles.push(title);
      if (titles.length >= limit) return titles;
    }
  }
  return titles;
}

export function crossedWithBlurb(game, matches) {
  const titles = topAnchorTitles(matches, 2);
  if (titles.length >= 2) {
    return `Like ${titles[0]} crossed with ${titles[1]}`;
  }
  if (titles.length === 1) {
    return `Closest to your love of ${titles[0]}`;
  }
  const cats = (game.categories || []).slice(0, 2);
  if (cats.length) {
    return `Strong ${cats.join(" / ").toLowerCase()} energy`;
  }
  return "Worth a closer look on this table";
}

export function crowdBlurb(game) {
  const cats = (game.categories || []).slice(0, 2);
  const mechs = (game.mechanics || []).slice(0, 2);
  const weight = Number(game.averageWeight ?? game.complexity);
  const bits = [];
  if (cats.length) bits.push(cats.join(" / "));
  if (mechs.length) bits.push(mechs.slice(0, 1).join(""));
  if (Number.isFinite(weight)) {
    if (weight < 1.8) bits.push("light & approachable");
    else if (weight > 3.2) bits.push("rules-heavy");
  }
  if (!bits.length) return "Popular pick — check the box and ask the owner";
  return bits.join(" · ");
}

/**
 * Score one BGG game for display.
 * @param {object} game - BGG thing fields
 * @param {object[]} [tasteAnchors] - optional loved games (curated picks or collection)
 * @param {object} [weights]
 */
export function scoreGame(game, tasteAnchors = [], weights = DEFAULT_WEIGHTS) {
  const crowd = crowdStars(game);

  if (!tasteAnchors.length) {
    return {
      stars: crowd,
      mode: "crowd",
      label: "Crowd appeal",
      blurb: crowdBlurb(game),
      raw: null,
    };
  }

  const { raw, matches } = overlapScore(game, tasteAnchors, weights);
  const personal = personalStars(raw);
  if (personal == null) {
    return {
      stars: crowd,
      mode: "crowd",
      label: "Crowd appeal",
      blurb: crowdBlurb(game),
      raw,
      note: "Not enough overlap with your taste picks yet",
    };
  }

  return {
    stars: personal,
    mode: "personal",
    label: "Your match",
    blurb: crossedWithBlurb(game, matches),
    raw,
    matches,
  };
}

export function renderStars(stars) {
  if (stars == null) return "—";
  const full = Math.floor(stars);
  const half = stars - full >= 0.5;
  return "★".repeat(full) + (half ? "½" : "") + "☆".repeat(Math.max(0, 5 - full - (half ? 1 : 0)));
}
