/**
 * End-to-end scan test: photo → Claude titles → BGG things.
 * Usage (from matcher/): node --env-file=../.env scripts/scan-stack-test.mjs [imagePath]
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { initializeApp } from "firebase/app";
import { getAuth, signInAnonymously } from "firebase/auth";
import { getFunctions, httpsCallable } from "firebase/functions";

const imagePath = resolve(
  process.argv[2]
    || new URL("../public/test-stack.png", import.meta.url).pathname,
);

const firebaseConfig = {
  apiKey: process.env.EXPO_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID,
  storageBucket: process.env.EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.EXPO_PUBLIC_FIREBASE_APP_ID,
};

const MODEL = process.env.EXPO_PUBLIC_ANTHROPIC_MODEL || "claude-haiku-4-5-20251001";
const EXPECTED = ["Codenames", "Dixit", "Pandemic", "Catan", "Camel Up", "Blokus"];

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function attr(source, name) {
  const match = String(source).match(new RegExp(`\\b${name}="([^"]*)"`, "i"));
  return match ? match[1] : "";
}

function parseSearch(xml) {
  const out = [];
  const pattern = /<item\b([^>]*)>([\s\S]*?)<\/item>/gi;
  let match = pattern.exec(xml);
  while (match) {
    const open = match[1];
    const inner = match[2];
    const id = attr(open, "id") || attr(open, "objectid");
    const primary = inner.match(/<name\b[^>]*type="primary"[^>]*value="([^"]*)"/i)
      || inner.match(/<name\b[^>]*value="([^"]*)"/i);
    const title = primary ? primary[1] : "";
    if (id && title) out.push({ bggId: id, title });
    match = pattern.exec(xml);
  }
  return out;
}

function parseThing(xml) {
  const item = xml.match(/<item\b([^>]*)>([\s\S]*?)<\/item>/i);
  if (!item) return null;
  const open = item[1];
  const inner = item[2];
  const primary = inner.match(/<name\b[^>]*type="primary"[^>]*value="([^"]*)"/i)
    || inner.match(/<name\b[^>]*value="([^"]*)"/i);
  const thumb = inner.match(/<thumbnail>([^<]*)<\/thumbnail>/i)?.[1] || "";
  const image = inner.match(/<image>([^<]*)<\/image>/i)?.[1] || "";
  const average = inner.match(/<average[^>]*value="([^"]*)"/i)?.[1] || null;
  return {
    bggId: attr(open, "id") || attr(open, "objectid"),
    title: primary ? primary[1] : "",
    thumbnail: thumb,
    image,
    average: average ? Number(average) : null,
  };
}

async function fetchBggXml(type, payload) {
  const token = process.env.EXPO_PUBLIC_BGG_API_TOKEN || process.env.EXPO_PUBLIC_BGGbearerToken || "";
  if (!token) throw new Error("Missing EXPO_PUBLIC_BGG_API_TOKEN in .env");
  let url = "";
  if (type === "search") {
    url = `https://boardgamegeek.com/xmlapi2/search?query=${encodeURIComponent(payload.query)}&type=boardgame`;
  } else {
    url = `https://boardgamegeek.com/xmlapi2/thing?id=${encodeURIComponent(payload.id)}&stats=1`;
  }
  let delay = 1500;
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const response = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
    if (response.status === 202) {
      await sleep(delay);
      delay = Math.min(delay * 2, 8000);
      continue;
    }
    const xml = await response.text();
    if (!response.ok) throw new Error(`BGG ${response.status}`);
    return xml;
  }
  throw new Error("BGG still preparing");
}

async function main() {
  console.log("Image:", imagePath);
  console.log("Model:", MODEL);
  console.log("Project:", firebaseConfig.projectId);

  const missing = Object.entries(firebaseConfig).filter(([, v]) => !v).map(([k]) => k);
  if (missing.length) throw new Error(`Missing Firebase config: ${missing.join(", ")}`);

  const bytes = readFileSync(imagePath);
  const base64 = bytes.toString("base64");
  console.log(`Image bytes: ${bytes.length}, base64 chars: ${base64.length}`);

  const app = initializeApp(firebaseConfig);
  const auth = getAuth(app);
  const functions = getFunctions(app);

  console.log("Signing in anonymously…");
  const cred = await signInAnonymously(auth);
  console.log("UID:", cred.user.uid);

  const callClaude = httpsCallable(functions, "callClaude", { timeout: 120000 });
  console.log("Calling callClaude…");
  const { data } = await callClaude({
    model: MODEL,
    max_tokens: 2048,
    temperature: 0,
    system: "Always produce output in strict JSON. Do not use Markdown code blocks.",
    messages: [
      {
        role: "user",
        content: [
          {
            type: "text",
            text: `Identify board game titles from this photo of stacked boxes.
Return ONLY JSON: {"games":[{"title":"...","confidence":"high|medium|low"}],"comments":"..."}`,
          },
          {
            type: "image",
            source: { type: "base64", media_type: "image/png", data: base64 },
          },
        ],
      },
    ],
  });

  const text = (data?.content || []).find((b) => b.type === "text")?.text || "";
  console.log("Claude raw (first 800):", text.slice(0, 800));
  let parsed;
  try {
    const cleaned = text.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
    parsed = JSON.parse(cleaned.match(/\{[\s\S]*\}/)?.[0] || cleaned);
  } catch (err) {
    throw new Error(`Failed to parse Claude JSON: ${err.message}\n${text.slice(0, 500)}`);
  }

  const titles = (parsed.games || []).map((g) => g.title).filter(Boolean);
  console.log("Titles found:", titles);

  const resolved = [];
  for (const title of titles) {
    process.stdout.write(`BGG search: ${title} … `);
    try {
      const searchXml = await fetchBggXml("search", { query: title });
      const hits = parseSearch(searchXml);
      const exact = hits.find((h) => h.title.toLowerCase() === title.toLowerCase());
      const pick = exact || hits[0];
      if (!pick) {
        console.log("no search hits");
        resolved.push({ title, ok: false });
        continue;
      }
      await sleep(400);
      const thingXml = await fetchBggXml("thing", { id: pick.bggId });
      const game = parseThing(thingXml);
      console.log(`→ ${game?.title} (#${game?.bggId}) avg=${game?.average}`);
      resolved.push({ title, ok: true, game });
    } catch (err) {
      console.log("ERR", err.message);
      resolved.push({ title, ok: false, error: err.message });
    }
  }

  console.log("\n=== SUMMARY ===");
  for (const expected of EXPECTED) {
    const hit = resolved.find(
      (r) => r.ok && (
        r.game?.title?.toLowerCase().includes(expected.toLowerCase())
        || r.title.toLowerCase().includes(expected.toLowerCase())
      ),
    );
    console.log(`${hit ? "OK" : "MISS"}  ${expected}${hit ? ` → ${hit.game.title}` : ""}`);
  }

  const okCount = resolved.filter((r) => r.ok).length;
  if (okCount < 1) {
    process.exitCode = 1;
    throw new Error("No BGG resolutions succeeded.");
  }
  console.log(`Resolved ${okCount}/${titles.length} titles.`);
}

main().catch((err) => {
  console.error("\nTEST FAILED:", err.message || err);
  if (err?.code) console.error("code:", err.code);
  if (err?.details) console.error("details:", err.details);
  process.exitCode = 1;
});
