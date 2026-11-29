import test from "node:test";
import assert from "node:assert/strict";
import { QUIZ_GAMES } from "./data/quizGames.js";
import { QUIZ_PILE_POOL } from "./data/quizPilePool.js";
import {
  QUIZ_BATCH,
  QUIZ_LIMIT,
  anchorsFromQuiz,
  answersFromDraft,
  canResumeQuiz,
  isQuizCheckpoint,
  nextQuizGame,
  quizDeckForPile,
  quizOrder,
  quizStartAnswers,
} from "./services/quizDeck.js";
import { tonightNote, usualTonight } from "./services/tonight.js";

test("the deck is the most rated games, most rated first, without near-duplicate sequels", () => {
  assert.equal(QUIZ_GAMES.length, QUIZ_LIMIT);
  assert.equal(QUIZ_LIMIT, 468);
  assert.equal(QUIZ_BATCH, 100);
  const titles = QUIZ_GAMES.map((game) => game.title);
  for (const title of [
    "Ticket to Ride: Europe",
    "Ticket to Ride: Nordic Countries",
    "Dominion: Second Edition",
    "Brass: Lancashire",
    "Carcassonne: Hunters and Gatherers",
  ]) {
    assert.equal(titles.includes(title), false, title);
  }
  for (const title of ["Ticket to Ride", "Ticket to Ride: Märklin", "Brass: Birmingham", "Dominion"]) {
    assert.equal(titles.includes(title), true, title);
  }
  assert.equal(titles.filter((title) => title === "Love Letter").length, 1);
  assert.equal(titles.filter((title) => title === "Citadels").length, 1);
  const ordered = quizOrder(QUIZ_GAMES);
  assert.equal(ordered[0].title, "Catan");
  assert.equal(ordered[1].title, "Carcassonne");
  for (let i = 1; i < ordered.length; i += 1) {
    assert.ok(Number(ordered[i - 1].usersRated) >= Number(ordered[i].usersRated));
  }
});

test("every player sees the same next card, whatever they answered", () => {
  for (const reaction of ["love", "like", "not", "unsure"]) {
    let answers = [];
    for (let i = 0; i < 5; i += 1) {
      const next = nextQuizGame(QUIZ_GAMES, answers);
      assert.equal(next.bggId, quizOrder(QUIZ_GAMES)[i].bggId);
      answers = [...answers, { game: next, reaction }];
    }
  }
});

test("checkpoints land on each hundred before 500", () => {
  assert.equal(isQuizCheckpoint(0), false);
  assert.equal(isQuizCheckpoint(99), false);
  assert.equal(isQuizCheckpoint(100), true);
  assert.equal(isQuizCheckpoint(200), true);
  assert.equal(isQuizCheckpoint(400), true);
  assert.equal(isQuizCheckpoint(500), false);
  assert.equal(nextQuizGame(QUIZ_GAMES, Array.from({ length: 100 }, () => ({ reaction: "unsure" }))), quizOrder(QUIZ_GAMES)[100]);
  assert.equal(nextQuizGame(QUIZ_GAMES, Array.from({ length: 500 }, () => ({ reaction: "unsure" }))), null);
});

test("a saved draft resumes on that same card", () => {
  const ordered = quizOrder(QUIZ_GAMES);
  const answers = answersFromDraft(QUIZ_GAMES, [
    { bggId: ordered[0].bggId, reaction: "love" },
    { bggId: ordered[1].bggId, reaction: "not" },
  ]);
  assert.equal(answers.length, 2);
  assert.equal(answers[0].game.title, ordered[0].title);
  assert.equal(answers[1].reaction, "not");
  assert.equal(nextQuizGame(QUIZ_GAMES, answers).bggId, ordered[2].bggId);
});

test("resume continues a draft before a saved quiz, and a fresh start is empty", () => {
  const ordered = quizOrder(QUIZ_GAMES);
  const draft = [{ bggId: ordered[0].bggId, reaction: "love" }];
  const quizLog = ordered.slice(0, QUIZ_BATCH).map((game) => ({ bggId: game.bggId, reaction: "like" }));

  const resumedDraft = quizStartAnswers(QUIZ_GAMES, { draft, quizLog, resume: true });
  assert.equal(resumedDraft.length, 1);
  assert.equal(nextQuizGame(QUIZ_GAMES, resumedDraft).bggId, ordered[1].bggId);

  const resumedSaved = quizStartAnswers(QUIZ_GAMES, { draft: [], quizLog, resume: true });
  assert.equal(resumedSaved.length, QUIZ_BATCH);
  assert.equal(isQuizCheckpoint(resumedSaved.length), true);
  assert.equal(nextQuizGame(QUIZ_GAMES, resumedSaved).bggId, ordered[QUIZ_BATCH].bggId);

  const fresh = quizStartAnswers(QUIZ_GAMES, { draft, quizLog, fresh: true, resume: true });
  assert.equal(fresh.length, 0);

  assert.equal(canResumeQuiz({ draft, quizLog }), true);
  assert.equal(canResumeQuiz({ draft: [], quizLog }), true);
  assert.equal(canResumeQuiz({
    draft: [],
    quizLog: ordered.map((game) => ({ bggId: game.bggId, reaction: "like" })),
  }), false);
  assert.equal(canResumeQuiz({ draft: [], quizLog: [] }), false);
});

test("a pile game from the wider most-rated pool joins the front", () => {
  const europe = QUIZ_PILE_POOL.find((game) => game.bggId === "14996");
  const rare = QUIZ_PILE_POOL.at(-1);
  assert.ok(europe);
  assert.equal(QUIZ_GAMES.some((game) => game.bggId === europe.bggId), false);
  assert.equal(QUIZ_PILE_POOL.some((game) => game.bggId === "171"), false);
  const deckIds = new Set(QUIZ_GAMES.map((game) => game.bggId));
  assert.equal(QUIZ_PILE_POOL.some((game) => deckIds.has(game.bggId)), false);

  const withFamous = quizDeckForPile([europe.bggId, QUIZ_GAMES[0].bggId, "999999"]);
  assert.equal(withFamous.length, QUIZ_GAMES.length + 1);
  const ordered = quizOrder(withFamous, [europe.bggId, QUIZ_GAMES[0].bggId]);
  assert.equal(ordered[0].bggId, QUIZ_GAMES[0].bggId);
  assert.equal(ordered[1].bggId, europe.bggId);

  const onlyRare = quizOrder(quizDeckForPile([rare.bggId]), [rare.bggId]);
  assert.equal(onlyRare[0].bggId, rare.bggId);
  assert.equal(onlyRare[1].bggId, quizOrder(QUIZ_GAMES)[0].bggId);
  assert.equal(quizDeckForPile(["999999"]).length, QUIZ_GAMES.length);
});

test("submitted games that are already in the deck move to the front", () => {
  const ordered = quizOrder(QUIZ_GAMES);
  const pile = [ordered[40], ordered[10]];
  const boosted = quizOrder(QUIZ_GAMES, pile.map((game) => game.bggId));
  assert.equal(boosted[0].bggId, ordered[10].bggId);
  assert.equal(boosted[1].bggId, ordered[40].bggId);
  assert.equal(boosted[2].bggId, ordered[0].bggId);
  assert.equal(boosted.length, ordered.length);

  const first = nextQuizGame(QUIZ_GAMES, [], [ordered[3].bggId, "999999"]);
  assert.equal(first.bggId, ordered[3].bggId);
  const second = nextQuizGame(QUIZ_GAMES, [{ game: first, reaction: "unsure" }], [ordered[3].bggId]);
  assert.equal(second.bggId, ordered[0].bggId);
});

test("anchorsFromQuiz keeps love, like, and no thanks, and drops not sure", () => {
  const anchors = anchorsFromQuiz([
    { game: QUIZ_GAMES[0], reaction: "love" },
    { game: QUIZ_GAMES[1], reaction: "like" },
    { game: QUIZ_GAMES[2], reaction: "not" },
    { game: QUIZ_GAMES[3], reaction: "unsure" },
  ]);
  assert.equal(anchors.length, 3);
  assert.equal(anchors[0].isFavorite, true);
  assert.equal(anchors[1].reaction, "like");
  assert.equal(anchors[1].isFavorite, false);
  assert.equal(anchors[2].reaction, "not");
});

test("usual tonight follows the weight of loved games", () => {
  assert.deepEqual(usualTonight([
    { isFavorite: true, averageWeight: 1.3 },
    { isFavorite: true, averageWeight: 1.8 },
  ]), { time: "short", effort: "easy" });
  assert.equal(tonightNote(
    { playingTime: 120, averageWeight: 3.8 },
    { time: "short", effort: "easy" },
  ), "Longer than tonight · Heavier teach");
});
