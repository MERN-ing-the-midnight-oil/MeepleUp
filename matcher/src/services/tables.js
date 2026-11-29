import {
  collection,
  doc,
  setDoc,
  getDoc,
  updateDoc,
  onSnapshot,
  serverTimestamp,
  arrayUnion,
  deleteField,
} from "firebase/firestore";
import { db } from "../firebase.js";

const TABLES = "matcherTables";

function shortName(uid) {
  return `Guest ${String(uid || "").slice(-4).toUpperCase()}`;
}

export function tableJoinUrl(tableId) {
  const base = `${window.location.origin}${import.meta.env.BASE_URL || "/"}`.replace(/\/?$/, "/");
  return `${base}t/${tableId}`;
}

export async function createTable(user, { displayName, profile, venueId, venueName } = {}) {
  if (!db) throw new Error("Firestore is not configured.");
  if (!user?.uid) throw new Error("Sign-in required to start a table.");

  const ref = doc(collection(db, TABLES));
  const name = displayName?.trim() || shortName(user.uid);
  const data = {
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    createdBy: user.uid,
    memberIds: [user.uid],
    memberNames: { [user.uid]: name },
    status: "open",
  };
  if (profile) data.memberProfiles = { [user.uid]: profile };
  if (venueId) data.venueId = String(venueId);
  if (venueName) data.venueName = String(venueName).slice(0, 80);
  await setDoc(ref, data);
  return ref.id;
}

export async function joinTable(tableId, user, { displayName } = {}) {
  if (!db) throw new Error("Firestore is not configured.");
  if (!user?.uid) throw new Error("Sign-in required to join a table.");

  const ref = doc(db, TABLES, tableId);
  const snap = await getDoc(ref);
  if (!snap.exists()) throw new Error("That table was not found. Ask for a fresh QR.");

  const name = displayName?.trim() || shortName(user.uid);
  await updateDoc(ref, {
    memberIds: arrayUnion(user.uid),
    [`memberNames.${user.uid}`]: name,
    updatedAt: serverTimestamp(),
  });
  return { id: tableId, ...snap.data() };
}

export function subscribeTable(tableId, onData, onError) {
  if (!db) {
    onError?.(new Error("Firestore is not configured."));
    return () => {};
  }
  return onSnapshot(
    doc(db, TABLES, tableId),
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      onData({ id: snap.id, ...snap.data() });
    },
    (err) => onError?.(err),
  );
}

export function subscribeTableGames(tableId, onData, onError) {
  if (!db) {
    onError?.(new Error("Firestore is not configured."));
    return () => {};
  }
  return onSnapshot(
    collection(db, TABLES, tableId, "games"),
    (snap) => {
      const games = snap.docs.map((d) => ({ bggId: d.id, ...d.data() }));
      games.sort((a, b) => String(a.title || "").localeCompare(String(b.title || "")));
      onData(games);
    },
    (err) => onError?.(err),
  );
}

/** Strip undefined so Firestore accepts the payload. */
function cleanGame(game) {
  const out = {};
  for (const [key, value] of Object.entries(game || {})) {
    if (value !== undefined) out[key] = value;
  }
  return out;
}

export async function addGamesToTable(tableId, user, games) {
  if (!db || !user?.uid) throw new Error("Cannot add games right now.");
  const list = Array.isArray(games) ? games : [];
  await Promise.all(
    list.map(async (game) => {
      const bggId = String(game.bggId || game.id || "");
      if (!bggId) return;
      const ref = doc(db, TABLES, tableId, "games", bggId);
      const existing = await getDoc(ref);
      const payload = cleanGame({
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
        bestPlayerCount: game.bestPlayerCount
          || (existing.exists() ? existing.data()?.bestPlayerCount || null : null),
        addedBy: user.uid,
        addedAt: existing.exists() ? existing.data()?.addedAt || serverTimestamp() : serverTimestamp(),
        updatedAt: serverTimestamp(),
        votes: existing.exists() ? existing.data()?.votes || {} : {},
      });
      await setDoc(ref, payload, { merge: true });
    }),
  );
  await updateDoc(doc(db, TABLES, tableId), { updatedAt: serverTimestamp() });
}

export async function saveMemberProfile(tableId, user, profile) {
  if (!db || !user?.uid || !profile) return;
  await updateDoc(doc(db, TABLES, tableId), {
    [`memberProfiles.${user.uid}`]: profile,
    updatedAt: serverTimestamp(),
  });
}

/** Record a person at the table. Local players pass enroll so they join memberIds. */
export async function writeTableMember(tableId, memberId, { displayName, profile, enroll = false } = {}) {
  if (!db || !tableId || !memberId || memberId.includes(".")) return;
  const patch = { updatedAt: serverTimestamp() };
  if (enroll) patch.memberIds = arrayUnion(memberId);
  const name = String(displayName || "").trim();
  if (name) patch[`memberNames.${memberId}`] = name.slice(0, 40);
  if (profile) patch[`memberProfiles.${memberId}`] = profile;
  if (!enroll && !name && !profile) return;
  await updateDoc(doc(db, TABLES, tableId), patch);
}

export async function setTableTime(tableId, time) {
  if (!db) throw new Error("Cannot save the time.");
  let value = deleteField();
  if (time && Number.isFinite(Number(time.min)) && Number.isFinite(Number(time.max))) {
    const min = Number(time.min);
    const max = Number(time.max);
    value = { min: Math.min(min, max), max: Math.max(min, max) };
  }
  await updateDoc(doc(db, TABLES, tableId), {
    time: value,
    updatedAt: serverTimestamp(),
  });
}

export async function setWillingToTeach(tableId, bggId, uid, willing) {
  if (!db || !uid) throw new Error("Cannot save that.");
  const ref = doc(db, TABLES, tableId, "games", String(bggId));
  await updateDoc(ref, {
    [`teachers.${uid}`]: willing ? true : deleteField(),
    updatedAt: serverTimestamp(),
  });
}

export async function setTableVote(tableId, bggId, uid, rating) {
  if (!db || !uid) throw new Error("Cannot save vote.");
  const ref = doc(db, TABLES, tableId, "games", String(bggId));
  if (rating == null || rating === 0) {
    await updateDoc(ref, {
      [`votes.${uid}`]: deleteField(),
      updatedAt: serverTimestamp(),
    });
  } else {
    await updateDoc(ref, {
      [`votes.${uid}`]: rating,
      updatedAt: serverTimestamp(),
    });
  }
  await updateDoc(doc(db, TABLES, tableId), { updatedAt: serverTimestamp() });
}
