import test from "node:test";
import assert from "node:assert/strict";
import {
  scoreAgainstFavorites,
  predictedHearts,
  calculateGameScore,
  preCalculateMatches,
} from "./services/beeple.js";

const wingspan = {
  bggId: "1",
  title: "Wingspan",
  publisher: "Stonemaier Games",
  mechanics: ["Engine Building", "Hand Management"],
  categories: ["Animals"],
  averageWeight: 2.4,
  average: 8.1,
  heartScore: 5,
  isFavorite: true,
};

const everdell = {
  bggId: "2",
  title: "Everdell",
  publisher: "Starling Games",
  mechanics: ["Worker Placement", "Hand Management"],
  categories: ["Animals", "Fantasy"],
  averageWeight: 2.8,
  average: 7.9,
  heartScore: 4,
  isFavorite: true,
};

test("predictedHearts maps raw scores into 0-5", () => {
  assert.equal(predictedHearts(0), 0);
  assert.ok(predictedHearts(12) >= 3);
  assert.ok(predictedHearts(40) <= 5);
});

test("Beeple overlap scores a similar candidate", () => {
  const candidate = {
    bggId: "99",
    title: "Ark Nova",
    publisher: "Feuerland Spiele",
    mechanics: ["Engine Building", "Hand Management"],
    categories: ["Animals"],
    averageWeight: 2.5,
    average: 8.5,
  };
  const matches = preCalculateMatches(candidate, [wingspan, everdell]);
  assert.ok(matches.mechanics.length > 0);
  assert.ok(matches.category.length > 0);
  const raw = calculateGameScore(matches, undefined, candidate);
  assert.ok(raw > 0);
  const scored = scoreAgainstFavorites(candidate, [wingspan, everdell], undefined, "Ada");
  assert.equal(scored.ready, true);
  assert.ok(scored.hearts > 0);
  assert.match(scored.text, /We think you might like "Ark Nova"/);
  assert.match(scored.text, /Engine Building Mechanic like "Wingspan" does/);
  assert.match(scored.text, /Hand Management Mechanic like "Wingspan" and "Everdell" do/);
  assert.doesNotMatch(scored.text, /Ada|Beeple/);
});

test("a like is described as a game the player likes", () => {
  const azul = {
    bggId: "3",
    title: "Azul",
    publisher: "Plan B Games",
    mechanics: ["Tile Placement"],
    categories: ["Abstract Strategy"],
    averageWeight: 1.8,
    average: 7.8,
    isFavorite: false,
  };
  const mosaic = {
    bggId: "4",
    title: "Mosaic",
    publisher: "Plan B Games",
    mechanics: ["Tile Placement"],
    categories: ["Abstract Strategy"],
    averageWeight: 1.8,
    average: 7.5,
  };
  const scored = scoreAgainstFavorites(mosaic, [azul], undefined, "Bo");
  assert.match(
    scored.text,
    /We think you might like "Mosaic"\. It’s published by "Plan B Games" just like "Azul"\. It uses a Tile Placement Mechanic like "Azul" does\./,
  );
  assert.doesNotMatch(scored.text, /Bo|Beeple/);
});

test("a mechanic match still explains the game when the publisher is unknown", () => {
  const candidate = {
    bggId: "99",
    title: "Ark Nova",
    mechanics: ["Engine Building"],
    categories: ["Animals"],
    averageWeight: 2.4,
    average: 8.5,
  };
  const scored = scoreAgainstFavorites(candidate, [wingspan], undefined, "Ada");
  assert.match(
    scored.text,
    /We think you might like "Ark Nova"\. It uses an Engine Building Mechanic like "Wingspan" does\./,
  );
  assert.doesNotMatch(scored.text, /Ada|Beeple/);
});
