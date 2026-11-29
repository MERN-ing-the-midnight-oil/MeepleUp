import test from "node:test";
import assert from "node:assert/strict";
import {
  TIME_RANGE_MAX,
  TIME_RANGE_OPEN,
  TIME_STEP_MINUTES,
  buildShortlist,
  fitsTableTime,
  formatTimeRange,
  matchesBestPlayerCount,
  snapMinutes,
  stepMinutes,
} from "./services/groupHappiness.js";

function game(partial) {
  return {
    bggId: partial.bggId,
    title: partial.title,
    minPlayers: partial.minPlayers ?? 1,
    maxPlayers: partial.maxPlayers ?? 6,
    playingTime: Object.hasOwn(partial, "playingTime") ? partial.playingTime : 60,
    bestPlayerCount: partial.bestPlayerCount ?? null,
    teachers: partial.teachers || {},
  };
}

function row(partial, hearts, texts = {}) {
  return {
    game: game(partial),
    personal: Object.entries(hearts).map(([id, value]) => ({
      id,
      name: id,
      ready: true,
      hearts: value,
      text: texts[id] || null,
    })),
  };
}

const four = { A: 4, B: 4, C: 4, D: 4 };

test("a summed 4/4/4 ranks above 5/5/1", () => {
  const list = buildShortlist([
    row({ bggId: "1", title: "Spike", maxPlayers: 3 }, { A: 5, B: 5, C: 1 }),
    row({ bggId: "2", title: "Even", maxPlayers: 3 }, { A: 4, B: 4, C: 4 }),
  ]);
  assert.equal(list.picks[0].game.title, "Even");
  assert.equal(list.picks[0].heartSum, 12);
  assert.equal(list.picks[1].heartSum, 11);
});

test("an exact best-with bonus reorders a close game", () => {
  const list = buildShortlist([
    row({ bggId: "1", title: "Loved", bestPlayerCount: "5" }, four),
    row({ bggId: "2", title: "Fits", bestPlayerCount: "4" }, { A: 3.5, B: 3.5, C: 3.5, D: 3.5 }),
  ]);
  assert.equal(list.picks[0].game.title, "Fits");
  assert.equal(list.picks[0].countMatch, true);
  assert.equal(list.picks[0].total, 18);
  assert.equal(list.picks[1].total, 16);
});

test("one willing teacher adds the same bonus, and a second teacher does not stack", () => {
  const solo = buildShortlist([
    row({ bggId: "1", title: "Plain" }, four),
    row({ bggId: "2", title: "Taught", teachers: { A: true } }, { A: 3.5, B: 3.5, C: 3.5, D: 3.5 }),
  ]);
  assert.equal(solo.picks[0].game.title, "Taught");
  assert.equal(solo.picks[0].total, 18);

  const extra = buildShortlist([
    row({ bggId: "2", title: "Taught", teachers: { A: true, B: true } }, four),
  ]);
  assert.equal(extra.picks[0].teacherBonus, 4);
  assert.deepEqual(extra.picks[0].teacherIds, ["A", "B"]);
});

test("a game that cannot seat the group is not a whole-table pick", () => {
  const list = buildShortlist([
    row({ bggId: "1", title: "Too small", maxPlayers: 3, bestPlayerCount: "3" }, four),
    row({ bggId: "2", title: "Room", maxPlayers: 4 }, { A: 1, B: 1, C: 1, D: 1 }),
  ]);
  assert.equal(list.picks.length, 1);
  assert.equal(list.picks[0].game.title, "Room");
});

test("5+ matches a larger group and not a smaller one", () => {
  assert.equal(matchesBestPlayerCount("5+", 6), true);
  assert.equal(matchesBestPlayerCount("5+", 4), false);
  assert.equal(matchesBestPlayerCount("4", 4), true);
});

test("a 4-and-2 split seats people on the game they score higher", () => {
  const people = ["A", "B", "C", "D", "E", "F"];
  const big = {};
  const small = {};
  for (const id of people) {
    big[id] = ["A", "B", "C", "D"].includes(id) ? 5 : 1;
    small[id] = ["E", "F"].includes(id) ? 5 : 1;
  }
  const list = buildShortlist([
    row({
      bggId: "big",
      title: "Big",
      maxPlayers: 4,
      bestPlayerCount: "4",
      teachers: { E: true },
    }, big),
    row({
      bggId: "small",
      title: "Small",
      maxPlayers: 2,
      bestPlayerCount: "2",
    }, small),
    row({ bggId: "whole", title: "Whole", maxPlayers: 6, bestPlayerCount: "3" }, {
      A: 3, B: 3, C: 3, D: 3, E: 3, F: 3,
    }),
  ]);
  const split = list.picks.find((pick) => pick.kind === "split");
  assert.ok(split);
  assert.equal(split.total, 36);
  const bigSeat = split.seated.find((seat) => seat.game.bggId === "big");
  assert.deepEqual(bigSeat.personIds, ["A", "B", "C", "D"]);
  assert.deepEqual(bigSeat.teacherIds, []);
  assert.ok(split.total > list.picks.find((pick) => pick.kind === "game").total);
});

test("a split teacher bonus counts only when that person sits at the game", () => {
  const people = ["A", "B", "C", "D", "E", "F"];
  const big = {};
  const small = {};
  for (const id of people) {
    big[id] = ["A", "B", "C", "D"].includes(id) ? 5 : 1;
    small[id] = ["E", "F"].includes(id) ? 5 : 1;
  }
  const list = buildShortlist([
    row({ bggId: "big", title: "Big", maxPlayers: 4, bestPlayerCount: "4" }, big),
    row({
      bggId: "small",
      title: "Small",
      maxPlayers: 2,
      bestPlayerCount: "2",
      teachers: { E: true },
    }, small),
  ]);
  const split = list.picks[0];
  assert.equal(split.kind, "split");
  assert.equal(split.teacherBonus, 2);
  assert.equal(split.total, 38);
  const smallSeat = split.seated.find((seat) => seat.game.bggId === "small");
  assert.deepEqual(smallSeat.teacherIds, ["E"]);
});

test("a split keeps each player’s reason with the game they sit for", () => {
  const people = ["A", "B", "C", "D", "E", "F"];
  const big = {};
  const small = {};
  for (const id of people) {
    big[id] = ["A", "B", "C", "D"].includes(id) ? 5 : 1;
    small[id] = ["E", "F"].includes(id) ? 5 : 1;
  }
  const list = buildShortlist([
    row({ bggId: "big", title: "Big", maxPlayers: 4, bestPlayerCount: "4" }, big, {
      A: "Ada might like Big because of Wingspan.",
      E: "Eve might like Big because of Wingspan.",
    }),
    row({ bggId: "small", title: "Small", maxPlayers: 2, bestPlayerCount: "2" }, small, {
      E: "Eve might like Small because of Azul.",
      A: "Ada might like Small because of Azul.",
    }),
  ]);
  const split = list.picks[0];
  assert.equal(split.kind, "split");
  const bigSeat = split.seated.find((seat) => seat.game.bggId === "big");
  const smallSeat = split.seated.find((seat) => seat.game.bggId === "small");
  assert.deepEqual(bigSeat.personal.map((person) => person.id), ["A", "B", "C", "D"]);
  assert.equal(bigSeat.personal[0].text, "Ada might like Big because of Wingspan.");
  assert.equal(bigSeat.personal.some((person) => person.id === "E"), false);
  assert.deepEqual(smallSeat.personal.map((person) => person.id), ["E", "F"]);
  assert.equal(smallSeat.personal[0].text, "Eve might like Small because of Azul.");
});

test("the time range uses 15 minute steps and keeps games inside it", () => {
  assert.equal(TIME_STEP_MINUTES, 15);
  assert.equal(snapMinutes(42), 45);
  assert.equal(snapMinutes(70), 75);
  assert.equal(snapMinutes(8), 15);
  assert.equal(snapMinutes(250), TIME_RANGE_OPEN);
  assert.equal(snapMinutes(240), TIME_RANGE_MAX);
  assert.equal(stepMinutes(240, TIME_STEP_MINUTES), TIME_RANGE_OPEN);
  assert.equal(stepMinutes(TIME_RANGE_OPEN, -TIME_STEP_MINUTES), TIME_RANGE_MAX);
  assert.equal(formatTimeRange(15, TIME_RANGE_OPEN), "Any length");
  assert.equal(formatTimeRange(15, 240), "Up to 4 hr");
  assert.equal(formatTimeRange(120, 240), "2 hr – 4 hr");
  assert.equal(formatTimeRange(120, TIME_RANGE_OPEN), "2 hr or longer");
  assert.equal(formatTimeRange(240, TIME_RANGE_OPEN), "More than 4 hours");
  assert.equal(formatTimeRange(TIME_RANGE_OPEN, TIME_RANGE_OPEN), "More than 4 hours");
  assert.equal(fitsTableTime({ playingTime: 70 }, { min: 60, max: 75 }), true);
  assert.equal(fitsTableTime({ playingTime: 70 }, { min: 15, max: 60 }), false);
  assert.equal(fitsTableTime({ playingTime: 20 }, { min: 30, max: 90 }), true);
  assert.equal(fitsTableTime({ playingTime: 240 }, { min: 15, max: 240 }), true);
  assert.equal(fitsTableTime({ playingTime: 300 }, { min: 15, max: 240 }), false);
  assert.equal(fitsTableTime({ playingTime: 300 }, { min: 120, max: TIME_RANGE_OPEN }), true);
  assert.equal(fitsTableTime({ playingTime: 240 }, { min: TIME_RANGE_OPEN, max: TIME_RANGE_OPEN }), true);
  assert.equal(fitsTableTime({ playingTime: 300 }, { min: 240, max: TIME_RANGE_OPEN }), true);

  const list = buildShortlist(
    [
      row({ bggId: "1", title: "Long", playingTime: 120 }, four),
      row({ bggId: "2", title: "Mid", playingTime: 60 }, { A: 1.5, B: 1.5, C: 1.5, D: 1.5 }),
      row({ bggId: "3", title: "Brief", playingTime: 20 }, { A: 1.4, B: 1.4, C: 1.4, D: 1.4 }),
      row({ bggId: "4", title: "Unknown", playingTime: null }, { A: 1, B: 1, C: 1, D: 1 }),
    ],
    { time: { min: 45, max: 90 } },
  );
  assert.deepEqual(list.picks.map((pick) => pick.game.title), ["Mid", "Brief", "Unknown"]);
  assert.equal(list.hiddenCount, 1);
});

test("time filters the stack and keeps games with no playing time", () => {
  const list = buildShortlist(
    [
      row({ bggId: "1", title: "Long", playingTime: 120 }, four),
      row({ bggId: "2", title: "Short", playingTime: 30 }, { A: 1.5, B: 1.5, C: 1.5, D: 1.5 }),
      row({ bggId: "3", title: "Unknown", playingTime: null }, { A: 1, B: 1, C: 1, D: 1 }),
    ],
    { timeId: "short" },
  );
  assert.deepEqual(list.picks.map((pick) => pick.game.title), ["Short", "Unknown"]);
  assert.equal(list.hiddenCount, 1);
  assert.equal(list.weak, true);
});

test("the short list keeps at most four picks and two splits", () => {
  const hearts = { A: 5, B: 5, C: 5, D: 5 };
  const pairs = ["A1", "A2", "B1", "B2", "C1", "C2"].map((id) => row({
    bggId: id,
    title: id,
    minPlayers: 2,
    maxPlayers: 2,
    bestPlayerCount: "2",
  }, hearts));
  const whole = [
    row({ bggId: "W1", title: "Whole 1", bestPlayerCount: "4" }, { A: 1, B: 1, C: 1, D: 1 }),
    row({ bggId: "W2", title: "Whole 2", bestPlayerCount: "4" }, { A: 1, B: 1, C: 1, D: 1 }),
  ];
  const list = buildShortlist([...pairs, ...whole]);
  assert.equal(list.picks.length, 4);
  assert.equal(list.picks.filter((pick) => pick.kind === "split").length, 2);
});
