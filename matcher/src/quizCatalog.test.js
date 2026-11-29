import test from "node:test";
import assert from "node:assert/strict";
import { quizCover, quizFactLine, withQuizDetails } from "./services/quizCatalog.js";

const catan = {
  bggId: "13",
  title: "Catan",
  publisher: "KOSMOS",
  mechanics: ["Dice Rolling", "Trading"],
  playingTime: 120,
};

test("withQuizDetails adds cover and box facts without replacing the quiz title", () => {
  const [game] = withQuizDetails([catan], {
    13: {
      title: "CATAN",
      image: "https://example.test/catan.png",
      yearPublished: "1995",
      minPlayers: 3,
      maxPlayers: 4,
      designer: "Klaus Teuber",
      blurb: "Build settlements on the island.",
      mechanics: ["Should not replace"],
    },
  });
  assert.equal(game.title, "Catan");
  assert.deepEqual(game.mechanics, ["Dice Rolling", "Trading"]);
  assert.equal(game.image, "https://example.test/catan.png");
  assert.equal(game.designer, "Klaus Teuber");
  assert.equal(quizCover(game), "https://example.test/catan.png");
  assert.equal(quizFactLine(game), "3–4 players · 120 min · Klaus Teuber");
});

test("quiz facts stay empty when the catalog has no row", () => {
  const [game] = withQuizDetails([catan], {});
  assert.equal(game.image, undefined);
  assert.equal(quizCover(game), "");
  assert.equal(quizFactLine(game), "120 min");
});
