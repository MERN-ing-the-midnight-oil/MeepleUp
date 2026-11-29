import { httpsCallable } from "firebase/functions";
import { functions } from "../firebase.js";
import { bggErrorMessage, parseSearch, parseThing, parseThings, rankSearchHits } from "../bggParse.js";

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchXmlDirect(url) {
  const token = import.meta.env.EXPO_PUBLIC_BGG_API_TOKEN
    || import.meta.env.EXPO_PUBLIC_BGGbearerToken
    || "";
  if (!token) {
    throw new Error("No BoardGameGeek token is set for local development.");
  }

  let delay = 1500;
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const response = await fetch(url, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (response.status === 202) {
      await sleep(delay);
      delay = Math.min(delay * 2, 8000);
      continue;
    }
    const xml = await response.text();
    if (!response.ok) {
      throw new Error(`BoardGameGeek returned ${response.status}.`);
    }
    const message = bggErrorMessage(xml);
    if (message) throw new Error(message);
    return xml;
  }
  throw new Error("BoardGameGeek is still preparing that request. Try again in a minute.");
}

async function lookup(type, payload) {
  if (import.meta.env.DEV) {
    if (type === "search") {
      const url = `https://boardgamegeek.com/xmlapi2/search?query=${encodeURIComponent(payload.query.trim())}&type=boardgame`;
      return fetchXmlDirect(url);
    }
    const url = `https://boardgamegeek.com/xmlapi2/thing?id=${encodeURIComponent(payload.id)}&stats=1`;
    return fetchXmlDirect(url);
  }

  if (!functions) {
    throw new Error("Firebase is not configured.");
  }
  const call = httpsCallable(functions, "bggLookup");
  const result = await call({ type, ...payload, stats: true });
  const xml = result.data?.xml || "";
  const message = bggErrorMessage(xml);
  if (message) throw new Error(message);
  return xml;
}

export async function searchBoardGames(query) {
  const xml = await lookup("search", { query });
  return rankSearchHits(parseSearch(xml), query).slice(0, 8);
}

export async function fetchBoardGame(bggId) {
  const xml = await lookup("thing", { id: String(bggId) });
  return parseThing(xml);
}

export async function fetchBoardGames(bggIds) {
  const ids = [...new Set(bggIds.map(String).filter(Boolean))];
  if (ids.length === 0) return [];
  const chunks = [];
  for (let i = 0; i < ids.length; i += 20) {
    chunks.push(ids.slice(i, i + 20));
  }
  const games = [];
  for (const chunk of chunks) {
    const xml = await lookup("thing", { id: chunk.join(",") });
    games.push(...parseThings(xml));
    if (chunks.length > 1) await sleep(500);
  }
  return games;
}

/**
 * Resolve a free-text title to a BGG game (best effort).
 */
export async function resolveTitle(title) {
  const results = await searchBoardGames(title);
  if (!results.length) return null;
  const exact = results.find(
    (r) => r.title.toLowerCase() === title.toLowerCase(),
  );
  const pick = exact || results[0];
  return fetchBoardGame(pick.bggId);
}
