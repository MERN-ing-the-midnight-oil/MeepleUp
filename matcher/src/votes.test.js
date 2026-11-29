import test from "node:test";
import assert from "node:assert/strict";
import { VOTE, rankTableGames, summarizeVotes } from "./services/votes.js";

test("summarizeVotes counts interest bands", () => {
  const s = summarizeVotes({
    a: VOTE.REALLY_WANT,
    b: VOTE.INTERESTED,
    c: VOTE.RATHER_NOT,
  });
  assert.equal(s.counts.reallyWant, 1);
  assert.equal(s.counts.interested, 1);
  assert.equal(s.counts.ratherNot, 1);
  assert.equal(s.positive, 2);
  assert.ok(Math.abs(s.avg - (3 + 2 - 1) / 3) < 0.001);
});

test("rankTableGames returns three perspectives", () => {
  const games = [
    {
      bggId: "1",
      title: "Loved",
      // High love, but one veto → not the safest
      votes: { a: VOTE.REALLY_WANT, b: VOTE.REALLY_WANT, c: VOTE.RATHER_NOT },
    },
    {
      bggId: "2",
      title: "Safe",
      votes: { a: VOTE.INTERESTED, b: VOTE.MAYBE, c: VOTE.MAYBE },
    },
    {
      bggId: "3",
      title: "Vetoed",
      votes: { a: VOTE.REALLY_WANT, b: VOTE.RATHER_NOT, c: VOTE.RATHER_NOT },
    },
  ];
  const { mostLoved, safestPick, broadAppeal } = rankTableGames(games, 3);
  assert.equal(mostLoved[0].game.title, "Loved");
  assert.equal(safestPick[0].game.title, "Safe");
  // Two players at least Interested on Loved vs one on Safe
  assert.equal(broadAppeal[0].game.title, "Loved");
  assert.ok(
    safestPick.findIndex((r) => r.game.title === "Vetoed")
      > safestPick.findIndex((r) => r.game.title === "Safe"),
  );
});
