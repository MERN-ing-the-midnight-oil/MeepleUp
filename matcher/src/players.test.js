import test from "node:test";
import assert from "node:assert/strict";
import {
  activePlayer,
  addNamedPlayer,
  addNamedPlayerKeeping,
  claimPlayerName,
  parseTasteStore,
  selectPlayer,
} from "./services/players.js";

test("a saved quiz without names becomes one unnamed player", () => {
  const store = parseTasteStore({
    anchors: [{ bggId: "13", title: "Catan", isFavorite: true }],
    quizCompletedAt: "2026-11-01T00:00:00.000Z",
    quizLog: [{ bggId: "13", title: "Catan", reaction: "love" }],
  });
  assert.equal(store.players.length, 1);
  assert.equal(activePlayer(store).name, "");
  assert.equal(activePlayer(store).anchors[0].title, "Catan");
  assert.equal(activePlayer(store).quizLog[0].reaction, "love");
});

test("naming the current person keeps their quiz", () => {
  const store = claimPlayerName(parseTasteStore({
    anchors: [{ bggId: "13", title: "Catan" }],
    quizCompletedAt: "2026-11-01T00:00:00.000Z",
    quizLog: [],
  }), "Alex");
  assert.equal(activePlayer(store).name, "Alex");
  assert.equal(activePlayer(store).anchors[0].title, "Catan");
});

test("another name on this phone gets a separate quiz", () => {
  let store = claimPlayerName(parseTasteStore(null), "Alex");
  store = {
    ...store,
    players: store.players.map((player) => (
      player.id === store.activeId
        ? { ...player, quizCompletedAt: "2026-11-01T00:00:00.000Z", anchors: [{ bggId: "13" }] }
        : player
    )),
  };
  store = addNamedPlayer(store, "Sam");
  assert.equal(store.players.length, 2);
  assert.equal(activePlayer(store).name, "Sam");
  assert.equal(activePlayer(store).anchors.length, 0);
  assert.equal(activePlayer(store).quizCompletedAt, null);

  store = selectPlayer(store, store.players.find((player) => player.name === "Alex").id);
  assert.equal(activePlayer(store).name, "Alex");
  assert.equal(activePlayer(store).anchors[0].bggId, "13");
});

test("adding someone else keeps an unnamed owner who has not taken the quiz", () => {
  const store = parseTasteStore(null);
  const ownerId = activePlayer(store).id;
  const next = addNamedPlayerKeeping(store, "Sam", ownerId);
  assert.equal(activePlayer(next).name, "Sam");
  assert.equal(next.players.some((player) => player.id === ownerId), true);
  assert.equal(next.players.find((player) => player.id === ownerId).anchors.length, 0);
});

test("adding a name that already exists switches to that person", () => {
  let store = addNamedPlayer(parseTasteStore(null), "Alex");
  const alexId = activePlayer(store).id;
  store = addNamedPlayer(store, "Sam");
  store = addNamedPlayer(store, "alex");
  assert.equal(store.players.length, 2);
  assert.equal(activePlayer(store).id, alexId);
});
