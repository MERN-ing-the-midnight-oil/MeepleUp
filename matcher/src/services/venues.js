import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  where,
  writeBatch,
} from "firebase/firestore";
import { db } from "../firebase.js";
import { venueJoinUrl } from "./venueUrl.js";

const VENUES = "matcherVenues";
const BATCH_LIMIT = 400;

export { venueJoinUrl };

function cleanGame(game) {
  const out = {};
  for (const [key, value] of Object.entries(game || {})) {
    if (value !== undefined) out[key] = value;
  }
  return out;
}

function storedGame(game, userId, existing) {
  const bggId = String(game.bggId || game.id || "");
  return cleanGame({
    bggId,
    title: game.title || game.name,
    yearPublished: game.yearPublished || null,
    thumbnail: game.thumbnail || null,
    image: game.image || null,
    minPlayers: game.minPlayers || null,
    maxPlayers: game.maxPlayers || null,
    playingTime: game.playingTime || null,
    average: game.average ?? null,
    bayesAverage: game.bayesAverage ?? null,
    averageWeight: game.averageWeight ?? game.complexity ?? null,
    mechanics: game.mechanics || [],
    categories: game.categories || [],
    publishers: game.publishers || [],
    publisher: game.publisher || null,
    bestPlayerCount: game.bestPlayerCount || existing?.bestPlayerCount || null,
    addedBy: existing?.addedBy || userId,
    addedAt: existing?.addedAt || serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
}

export function venueLoadError(err) {
  if (err?.code === "permission-denied") return "Could not open this cafe's games.";
  return err?.message || "Could not open this cafe's games.";
}

export function mergeShelfGames(current, additions) {
  const next = [...(current || [])];
  const seen = new Set(next.map((game) => String(game?.bggId || game?.id || "")));
  for (const game of additions || []) {
    const id = String(game?.bggId || game?.id || "");
    if (!id || seen.has(id)) continue;
    seen.add(id);
    next.push(game);
  }
  return next;
}

async function commitWrites(writes) {
  let batch = writeBatch(db);
  let count = 0;
  for (const write of writes) {
    write(batch);
    count += 1;
    if (count >= BATCH_LIMIT) {
      await batch.commit();
      batch = writeBatch(db);
      count = 0;
    }
  }
  if (count) await batch.commit();
}

export async function findVenueByOwner(uid) {
  if (!db || !uid) return null;
  const snap = await getDocs(query(
    collection(db, VENUES),
    where("ownerId", "==", uid),
    limit(1),
  ));
  if (snap.empty) return null;
  const found = snap.docs[0];
  return { id: found.id, ...found.data() };
}

export async function getVenue(venueId) {
  if (!db || !venueId) return null;
  const snap = await getDoc(doc(db, VENUES, venueId));
  if (!snap.exists()) return null;
  return { id: snap.id, ...snap.data() };
}

export async function listVenueGames(venueId) {
  if (!db || !venueId) return [];
  const snap = await getDocs(collection(db, VENUES, venueId, "games"));
  const games = snap.docs.map((item) => ({ bggId: item.id, ...item.data() }));
  games.sort((a, b) => String(a.title || "").localeCompare(String(b.title || "")));
  return games;
}

/**
 * Create or update the one library for this account.
 * Games omitted from `games` are removed. The venue id does not change.
 */
export async function saveVenue(user, { venueId, name, games } = {}) {
  if (!db) throw new Error("Firestore is not configured.");
  if (!user?.uid || user.isAnonymous) throw new Error("Sign in to save a cafe library.");

  const trimmed = String(name || "").trim().slice(0, 80);
  if (!trimmed) throw new Error("Name the cafe first.");
  const list = mergeShelfGames([], games);
  if (!list.length) throw new Error("Photograph the shelf before saving.");

  let id = venueId || null;
  if (!id) {
    const existing = await findVenueByOwner(user.uid);
    id = existing?.id || null;
  }

  const ref = id ? doc(db, VENUES, id) : doc(collection(db, VENUES));
  if (id) {
    const snap = await getDoc(ref);
    if (!snap.exists()) throw new Error("That cafe library was not found.");
    if (snap.data().ownerId !== user.uid) {
      throw new Error("Only the cafe account can update this library.");
    }
  }

  const existingSnap = id
    ? await getDocs(collection(db, VENUES, ref.id, "games"))
    : null;
  const existingById = new Map((existingSnap?.docs || []).map((item) => [item.id, item.data()]));
  const keep = new Set();

  // The venue document has to exist before game rules can read its owner.
  await setDoc(ref, {
    name: trimmed,
    ownerId: user.uid,
    gameCount: list.length,
    ...(id ? {} : { createdAt: serverTimestamp() }),
    updatedAt: serverTimestamp(),
  }, { merge: true });

  const writes = [];

  for (const game of list) {
    const bggId = String(game.bggId || game.id || "");
    keep.add(bggId);
    const gameRef = doc(db, VENUES, ref.id, "games", bggId);
    const payload = storedGame(game, user.uid, existingById.get(bggId));
    writes.push((batch) => batch.set(gameRef, payload, { merge: true }));
  }

  for (const oldId of existingById.keys()) {
    if (keep.has(oldId)) continue;
    writes.push((batch) => batch.delete(doc(db, VENUES, ref.id, "games", oldId)));
  }

  await commitWrites(writes);
  return { id: ref.id, name: trimmed };
}
