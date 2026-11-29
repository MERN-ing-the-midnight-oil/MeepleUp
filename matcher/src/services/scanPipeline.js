import { titlesFromPhoto } from "./claudeScan.js";
import { resolveTitle } from "./bgg.js";
import { fileToBase64 } from "../utils/image.js";

/**
 * Photo → Claude titles → BGG games.
 * @param {File|Blob} file
 * @param {{ onStatus?: (msg: string) => void }} [opts]
 */
export async function scanStackFile(file, { onStatus } = {}) {
  onStatus?.("Compressing photo…");
  const { base64, mediaType } = await fileToBase64(file);
  onStatus?.("Reading game spines with Claude…");
  const identified = await titlesFromPhoto({
    imageBase64: base64,
    imageMediaType: mediaType,
  });

  if (!identified.games.length) {
    return {
      results: [],
      comments: identified.comments || "",
      emptyMessage:
        identified.comments
        || "No readable titles found. Try closer, less glare, or better light.",
    };
  }

  const results = [];
  for (let i = 0; i < identified.games.length; i += 1) {
    const hit = identified.games[i];
    onStatus?.(`Looking up ${i + 1}/${identified.games.length}: ${hit.title}`);
    try {
      const game = await resolveTitle(hit.title);
      if (!game) {
        results.push({ title: hit.title, confidence: hit.confidence, unresolved: true });
        continue;
      }
      results.push({ game, confidence: hit.confidence });
    } catch (err) {
      results.push({
        title: hit.title,
        confidence: hit.confidence,
        unresolved: true,
        error: err.message,
      });
    }
  }

  return { results, comments: identified.comments || "" };
}

/**
 * Read several photos in order. One unreadable photo does not cancel the rest.
 * @param {File|Blob|Array<File|Blob>} input
 * @param {{ onProgress?: (progress: { index: number, total: number }) => void }} [opts]
 */
export async function scanStackFiles(input, { onProgress } = {}) {
  const files = (Array.isArray(input) ? input : [input]).filter(Boolean);
  const results = [];
  let unread = 0;
  for (let i = 0; i < files.length; i += 1) {
    onProgress?.({ index: i + 1, total: files.length });
    try {
      const outcome = await scanStackFile(files[i]);
      const readable = outcome.results.some((result) => result.game || result.title);
      if (!readable) unread += 1;
      else results.push(...outcome.results);
    } catch (err) {
      console.error(err);
      unread += 1;
    }
  }
  return { results, unread };
}

export function batchLoadingLabel(progress) {
  if (!progress || progress.total < 2) return "Loading…";
  return `Loading… ${progress.index} of ${progress.total}`;
}

export function unreadNote(unread) {
  if (!unread) return "";
  const noun = unread === 1 ? "photo" : "photos";
  return `Couldn't read ${unread} ${noun}. You can retake those.`;
}
