import test from "node:test";
import assert from "node:assert/strict";
import {
  crowdStars,
  personalStars,
  scoreGame,
  crossedWithBlurb,
} from "./services/scoring.js";

test("crowdStars maps BGG average to half-star scale", () => {
  assert.equal(crowdStars({ average: 8 }), 4);
  assert.equal(crowdStars({ bayesAverage: 7 }), 3.5);
  assert.equal(crowdStars({}), null);
});

test("personalStars returns null for zero overlap", () => {
  assert.equal(personalStars(0), null);
  assert.ok(personalStars(12) >= 3);
});

test("scoreGame uses crowd mode without anchors", () => {
  const game = {
    title: "Wingspan",
    average: 8,
    categories: ["Animals", "Card Game"],
    mechanics: ["Engine Building"],
  };
  const score = scoreGame(game, []);
  assert.equal(score.mode, "crowd");
  assert.equal(score.stars, 4);
  assert.match(score.blurb, /Animals|Engine/i);
});

test("a like weighs less than a love on the same overlap", () => {
  const game = {
    title: "New Hotness",
    publisher: "Stonemaier Games",
    mechanics: ["Engine Building"],
    categories: ["Animals"],
    average: 8,
    averageWeight: 2.4,
  };
  const base = {
    title: "Wingspan",
    publisher: "Stonemaier Games",
    mechanics: ["Engine Building"],
    categories: ["Animals"],
    averageWeight: 2.4,
  };
  const loved = scoreGame(game, [{ ...base, reaction: "love", isFavorite: true }]);
  const liked = scoreGame(game, [{ ...base, reaction: "like", isFavorite: false }]);
  assert.equal(loved.mode, "personal");
  assert.equal(liked.mode, "personal");
  assert.ok(loved.raw > liked.raw);
});

test("scoreGame personal blurb can be crossed-with", () => {
  const game = {
    title: "New Hotness",
    publisher: "Stonemaier Games",
    mechanics: ["Engine Building", "Hand Management"],
    categories: ["Animals"],
    average: 8,
    averageWeight: 2.5,
  };
  const anchors = [
    {
      title: "Wingspan",
      publisher: "Stonemaier Games",
      mechanics: ["Engine Building"],
      categories: ["Animals"],
      averageWeight: 2.4,
      isFavorite: true,
    },
    {
      title: "Everdell",
      publisher: "Starling Games",
      mechanics: ["Hand Management", "Worker Placement"],
      categories: ["Animals", "Fantasy"],
      averageWeight: 2.8,
      isFavorite: true,
    },
  ];
  const score = scoreGame(game, anchors);
  assert.equal(score.mode, "personal");
  assert.ok(score.stars >= 3);
  assert.match(score.blurb, /crossed with|Closest to/i);
  assert.ok(crossedWithBlurb(game, score.matches).length > 0);
});
