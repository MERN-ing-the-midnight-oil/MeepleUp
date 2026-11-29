export function decodeXml(value) {
  return String(value || "")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, "\"")
    .replace(/&#0?39;/g, "'")
    .replace(/&#x27;/g, "'");
}

function attr(source, name) {
  const match = String(source).match(new RegExp(`\\b${name}="([^"]*)"`, "i"));
  return match ? decodeXml(match[1]) : "";
}

function textTag(inner, tag) {
  const match = inner.match(new RegExp(`<${tag}\\b[^>]*>([^<]*)</${tag}>`, "i"));
  return match ? decodeXml(match[1].trim()) : "";
}

function valueAttr(inner, tag) {
  const match = inner.match(new RegExp(`<${tag}\\b[^>]*\\bvalue="([^"]*)"`, "i"));
  return match ? decodeXml(match[1]) : "";
}

function gameName(inner) {
  const primary = inner.match(/<name\b[^>]*type="primary"[^>]*value="([^"]*)"/i)
    || inner.match(/<name\b[^>]*value="([^"]*)"[^>]*type="primary"/i);
  if (primary) return decodeXml(primary[1]);
  const valued = inner.match(/<name\b[^>]*value="([^"]*)"/i);
  if (valued) return decodeXml(valued[1]);
  return textTag(inner, "name");
}

function ratingValue(inner) {
  const match = inner.match(/<rating\b[^>]*value="([^"]*)"/i);
  if (!match) return null;
  const value = decodeXml(match[1]);
  if (!value || value === "N/A") return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function itemBlocks(xml) {
  const blocks = [];
  const pattern = /<item\b([^>]*)>([\s\S]*?)<\/item>/gi;
  let match = pattern.exec(xml);
  while (match) {
    blocks.push({ open: match[1], inner: match[2] });
    match = pattern.exec(xml);
  }
  return blocks;
}

export function bggErrorMessage(xml) {
  if (!xml || !xml.includes("<error")) return "";
  const match = xml.match(/<message>([^<]+)<\/message>/i);
  return match ? decodeXml(match[1].trim()) : "BoardGameGeek rejected the request.";
}

export function parseCollection(xml) {
  return itemBlocks(xml)
    .filter(({ open, inner }) => {
      const subtype = attr(open, "subtype");
      if (subtype && subtype !== "boardgame") return false;
      const status = inner.match(/<status\b[^>]*>/i);
      return status ? attr(status[0], "own") === "1" : false;
    })
    .map(({ open, inner }) => {
      const stats = inner.match(/<stats\b[^>]*>/i)?.[0] || "";
      return {
        bggId: attr(open, "objectid"),
        title: gameName(inner),
        yearPublished: textTag(inner, "yearpublished") || valueAttr(inner, "yearpublished"),
        image: textTag(inner, "image"),
        thumbnail: textTag(inner, "thumbnail"),
        userRating: ratingValue(inner),
        numplays: Number(textTag(inner, "numplays")) || 0,
        minPlayers: attr(stats, "minplayers"),
        maxPlayers: attr(stats, "maxplayers"),
      };
    })
    .filter((game) => game.bggId && game.title);
}

export function parseSearch(xml) {
  return itemBlocks(xml)
    .map(({ open, inner }) => ({
      bggId: attr(open, "id") || attr(open, "objectid"),
      title: gameName(inner),
      yearPublished: valueAttr(inner, "yearpublished") || textTag(inner, "yearpublished"),
    }))
    .filter((game) => game.bggId && game.title);
}

const SEARCH_MATCH_RANK = {
  exact: 0,
  startsWith: 1,
  contains: 2,
  reverseContains: 3,
  none: 4,
};

/**
 * Same name ranking MeepleUp uses after a BoardGameGeek search.
 * The XML search returns titles alphabetically, so an exact title like
 * "Trouble" would otherwise sit behind every earlier name that merely contains the word.
 */
export function rankSearchHits(results, query) {
  const needle = String(query || "").trim().toLowerCase();
  const ranked = (results || []).map((game, index) => {
    const name = String(game.title || game.name || "").trim().toLowerCase();
    let matchType = "none";
    if (needle && name === needle) matchType = "exact";
    else if (needle && name.startsWith(needle)) matchType = "startsWith";
    else if (needle && name.includes(needle)) matchType = "contains";
    else if (needle && name.length >= 4 && needle.includes(name)) matchType = "reverseContains";
    return { game, matchType, index };
  });
  ranked.sort((a, b) => {
    const byType = (SEARCH_MATCH_RANK[a.matchType] ?? 4) - (SEARCH_MATCH_RANK[b.matchType] ?? 4);
    if (byType) return byType;
    const byTitle = String(a.game.title || a.game.name || "").localeCompare(String(b.game.title || b.game.name || ""));
    if (byTitle) return byTitle;
    return a.index - b.index;
  });
  return ranked.map((item) => item.game);
}

function linkValues(inner, type) {
  const values = [];
  const pattern = new RegExp(`<link\\b[^>]*type="${type}"[^>]*>`, "gi");
  let match = pattern.exec(inner);
  while (match) {
    const value = attr(match[0], "value");
    if (value) values.push(value);
    match = pattern.exec(inner);
  }
  return values;
}

function bestPlayerCountFromPoll(inner) {
  const poll = inner.match(/<polls?\b[^>]*\bname="suggested_numplayers"[^>]*>([\s\S]*?)<\/polls?>/i);
  if (!poll) return null;
  const results = /<results\b([^>]*)>([\s\S]*?)<\/results>/gi;
  let best = null;
  let maxVotes = 0;
  let match = results.exec(poll[1]);
  while (match) {
    const numPlayers = attr(match[1], "numplayers");
    const tags = match[2].match(/<result\b[^>]*>/gi) || [];
    let votes = 0;
    for (const tag of tags) {
      if (attr(tag, "value") === "Best") {
        votes = Number(attr(tag, "numvotes")) || 0;
      }
    }
    if (numPlayers && votes > maxVotes) {
      maxVotes = votes;
      best = numPlayers;
    }
    match = results.exec(poll[1]);
  }
  return best;
}

function averageFromStats(inner) {
  const ratings = inner.match(/<ratings\b[\s\S]*?<\/ratings>/i)?.[0] || "";
  const average = Number(valueAttr(ratings, "average"));
  const bayesAverage = Number(valueAttr(ratings, "bayesaverage"));
  const averageWeight = Number(valueAttr(ratings, "averageweight"));
  return {
    average: Number.isFinite(average) ? average : null,
    bayesAverage: Number.isFinite(bayesAverage) ? bayesAverage : null,
    averageWeight: Number.isFinite(averageWeight) ? averageWeight : null,
  };
}

export function parseThing(xml) {
  const [first] = itemBlocks(xml);
  if (!first) return null;
  const stats = first.inner.match(/<statistics\b[\s\S]*?<\/statistics>/i)?.[0]
    || first.inner.match(/<stats\b[^>]*>/i)?.[0]
    || "";
  const ratingStats = averageFromStats(stats || first.inner);
  const minPlayers = valueAttr(first.inner, "minplayers") || attr(stats, "minplayers");
  const maxPlayers = valueAttr(first.inner, "maxplayers") || attr(stats, "maxplayers");
  const publishers = linkValues(first.inner, "boardgamepublisher");
  const mechanics = linkValues(first.inner, "boardgamemechanic");
  const categories = linkValues(first.inner, "boardgamecategory");
  return {
    bggId: attr(first.open, "id") || attr(first.open, "objectid"),
    title: gameName(first.inner),
    yearPublished: valueAttr(first.inner, "yearpublished") || textTag(first.inner, "yearpublished"),
    image: textTag(first.inner, "image"),
    thumbnail: textTag(first.inner, "thumbnail"),
    description: textTag(first.inner, "description"),
    minPlayers,
    maxPlayers,
    playingTime: valueAttr(first.inner, "playingtime"),
    publishers,
    publisher: publishers[0] || null,
    mechanics,
    categories,
    average: ratingStats.average,
    bayesAverage: ratingStats.bayesAverage,
    averageWeight: ratingStats.averageWeight,
    complexity: ratingStats.averageWeight,
    bestPlayerCount: bestPlayerCountFromPoll(first.inner),
    userRating: null,
    numplays: 0,
  };
}

export function parseThings(xml) {
  return itemBlocks(xml).map((block) => {
    const fakeXml = `<items><item ${block.open}>${block.inner}</item></items>`;
    return parseThing(fakeXml);
  }).filter(Boolean);
}
