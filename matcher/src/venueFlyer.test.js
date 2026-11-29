import test from "node:test";
import assert from "node:assert/strict";
import { venueJoinUrl } from "./services/venueUrl.js";
import { buildVenueFlyer } from "./services/venueFlyer.js";

test("venue url keeps the app base path", () => {
  assert.equal(
    venueJoinUrl("abc", { origin: "https://meepleup.com", base: "/matcher/" }),
    "https://meepleup.com/matcher/v/abc",
  );
  assert.equal(
    venueJoinUrl("cafe shelf", { origin: "http://127.0.0.1:5174", base: "/" }),
    "http://127.0.0.1:5174/v/cafe%20shelf",
  );
});

test("flyer pdf is a single letter page", async () => {
  const bytes = await buildVenueFlyer({
    venueName: "The Dice Cup",
    url: "https://meepleup.com/matcher/v/abc",
  });
  const text = Buffer.from(bytes).toString("latin1");
  assert.equal(text.startsWith("%PDF"), true);
  assert.match(text, /\/MediaBox\s*\[\s*0\s+0\s+612\.?\d*\s+792\.?\d*\s*\]/);
  const pages = text.match(/\/Type\s*\/Page(?!s)/g) || [];
  assert.equal(pages.length, 1);
});
