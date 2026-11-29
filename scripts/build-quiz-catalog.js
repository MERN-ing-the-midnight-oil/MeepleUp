#!/usr/bin/env node

/**
 * Copy display fields for the 500 Taste-quiz games into one Firestore document.
 * The games collection already holds the BoardGameGeek download (covers,
 * descriptions, player counts). This does not call BoardGameGeek.
 *
 * Usage: node scripts/build-quiz-catalog.js
 */

const fs = require("fs");
const path = require("path");
const admin = require("firebase-admin");
const serviceAccount = require("../firebase-service-account.json");

if (!admin.apps.length) {
  admin.initializeApp({ credential: admin.credential.cert(serviceAccount) });
}

const db = admin.firestore();

function decodeText(value) {
  return String(value || "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&#10;|&#13;|&nbsp;/gi, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, "\"")
    .replace(/&#0?39;|&#x27;/gi, "'")
    .replace(/\s+/g, " ")
    .trim();
}

function blurbFrom(description) {
  const clean = decodeText(description);
  const max = 220;
  if (!clean) return "";
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max);
  const sentence = cut.match(/^[\s\S]{80,}?[.!](?:\s|$)/);
  if (sentence) return sentence[0].trim();
  const space = cut.lastIndexOf(" ");
  return `${(space > 80 ? cut.slice(0, space) : cut).trim()}…`;
}

function asNumber(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function quizIds() {
  const src = fs.readFileSync(path.join(__dirname, "../matcher/src/data/quizGames.js"), "utf8");
  return [...src.matchAll(/"bggId": "(\d+)"/g)].map((match) => match[1]);
}

function displayFields(data) {
  const designer = Array.isArray(data.designers) ? data.designers.find(Boolean) : "";
  const fields = {
    image: data.image || "",
    thumbnail: data.thumbnail || "",
    yearPublished: data.yearPublished ? String(data.yearPublished) : "",
    minPlayers: asNumber(data.minPlayers),
    maxPlayers: asNumber(data.maxPlayers),
    playingTime: asNumber(data.playingTime),
    designer: designer || "",
    blurb: blurbFrom(data.description),
  };
  return Object.fromEntries(
    Object.entries(fields).filter(([, value]) => value != null && value !== ""),
  );
}

async function main() {
  const ids = quizIds();
  const games = {};
  let withArt = 0;

  for (let i = 0; i < ids.length; i += 100) {
    const slice = ids.slice(i, i + 100);
    const snaps = await db.getAll(...slice.map((id) => db.collection("games").doc(id)));
    snaps.forEach((snap, index) => {
      if (!snap.exists) return;
      const fields = displayFields(snap.data() || {});
      if (fields.image || fields.thumbnail) withArt += 1;
      games[slice[index]] = fields;
    });
  }

  const payload = {
    source: "games",
    gameCount: Object.keys(games).length,
    updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    games,
  };
  const bytes = Buffer.byteLength(JSON.stringify({ ...payload, updatedAt: null }));
  if (bytes > 900000) {
    throw new Error(`Quiz catalog is ${bytes} bytes, over the Firestore document budget.`);
  }

  await db.collection("matcherCatalog").doc("quizGames").set(payload);
  const sample = games["13"] || {};
  console.log(JSON.stringify({
    written: Object.keys(games).length,
    withArt,
    bytes,
    sampleTitleFields: {
      yearPublished: sample.yearPublished,
      minPlayers: sample.minPlayers,
      maxPlayers: sample.maxPlayers,
      designer: sample.designer,
      hasImage: Boolean(sample.image),
      blurb: sample.blurb,
    },
  }, null, 2));
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
