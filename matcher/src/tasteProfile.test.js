import test from "node:test";
import assert from "node:assert/strict";
import { buildTasteProfile, recommendStack, applyVolunteeredFavorite, applyVolunteeredFavorites, VOLUNTEERED_EMPHASIS } from "./services/tasteProfile.js";
import { scoreAgainstFavorites } from "./services/beeple.js";

const wingspan = {
  bggId: "266192",
  title: "Wingspan",
  publisher: "Stonemaier Games",
  mechanics: ["Engine Building"],
  categories: ["Animals"],
  averageWeight: 2.4,
  bayesAverage: 8.1,
  reaction: "love",
};

const azul = {
  bggId: "230802",
  title: "Azul",
  publisher: "Plan B Games",
  mechanics: ["Tile Placement"],
  categories: ["Abstract Strategy"],
  averageWeight: 1.8,
  bayesAverage: 7.8,
  reaction: "like",
};

test("profile treats love as a heart and like as a known game", () => {
  const profile = buildTasteProfile([
    wingspan,
    azul,
    { ...wingspan, bggId: "13", title: "CATAN", reaction: "not" },
    { ...azul, bggId: "822", title: "Carcassonne", reaction: "unsure" },
  ]);
  assert.deepEqual(profile.loved.map((game) => game.title), ["Wingspan"]);
  assert.deepEqual(profile.liked.map((game) => game.title), ["Azul"]);
  assert.equal(profile.mechanics[0].label, "Engine Building");
  assert.ok(profile.publishers.some((item) => item.label === "Stonemaier Games"));
});

test("a volunteered favorite outweighs one swiped love", () => {
  const volunteered = applyVolunteeredFavorite([], {
    bggId: "230802",
    title: "Azul",
    publisher: "Plan B Games",
    mechanics: ["Tile Placement"],
    categories: ["Abstract Strategy"],
    averageWeight: 1.8,
    average: 7.8,
  });
  assert.equal(volunteered[0].emphasis, VOLUNTEERED_EMPHASIS);
  assert.equal(volunteered[0].reaction, "love");

  const replaced = applyVolunteeredFavorite(
    [{ ...azul, reaction: "not", isFavorite: false }],
    azul,
  );
  assert.equal(replaced.length, 1);
  assert.equal(replaced[0].reaction, "love");

  const profile = buildTasteProfile([wingspan, ...volunteered]);
  assert.equal(profile.mechanics[0].label, "Tile Placement");
  assert.ok(profile.mechanics[0].score > profile.mechanics.find((item) => item.label === "Engine Building").score);

  const tileGame = {
    bggId: "1",
    title: "Mosaic",
    publisher: "Plan B Games",
    mechanics: ["Tile Placement"],
    categories: ["Abstract Strategy"],
    averageWeight: 1.8,
    average: 7.5,
  };
  const engineGame = {
    bggId: "2",
    title: "Flock",
    publisher: "Stonemaier Games",
    mechanics: ["Engine Building"],
    categories: ["Animals"],
    averageWeight: 2.4,
    average: 7.5,
  };
  const loved = scoreAgainstFavorites(engineGame, [wingspan]);
  const named = scoreAgainstFavorites(tileGame, volunteered);
  assert.ok(named.raw > loved.raw * 3);
});

test("several volunteered favorites each count as a named love", () => {
  const named = applyVolunteeredFavorites(
    [{ ...azul, reaction: "not", isFavorite: false }],
    [azul, wingspan, azul],
  );
  assert.deepEqual(named.map((game) => game.title), ["Wingspan", "Azul"]);
  assert.ok(named.every((game) => game.reaction === "love" && game.emphasis === VOLUNTEERED_EMPHASIS));
});

test("stack ranking uses Beeple overlap from quiz profiles", () => {
  const scanned = {
    bggId: "99",
    title: "Finch",
    publisher: "Stonemaier Games",
    mechanics: ["Engine Building"],
    categories: ["Animals"],
    averageWeight: 2.5,
    average: 8,
  };
  const other = {
    bggId: "100",
    title: "Unrelated",
    publisher: "Other",
    mechanics: ["Auction/Bidding"],
    categories: ["Trivia"],
    averageWeight: 4.2,
    average: 6,
  };
  const ranked = recommendStack(
    [other, scanned],
    [{
      id: "a",
      name: "Ada",
      loves: [{ ...wingspan, isFavorite: true }],
      likes: [{ ...azul, isFavorite: false }],
    }],
  );
  assert.equal(ranked[0].game.title, "Finch");
  assert.ok(ranked[0].hearts > 0);
  assert.match(
    ranked[0].personal[0].text,
    /We think you might like "Finch"\. It’s published by "Stonemaier Games" just like "Wingspan"\. It uses an Engine Building Mechanic like "Wingspan" does\./,
  );
  assert.doesNotMatch(ranked[0].personal[0].text, /Ada|Beeple/);
});
