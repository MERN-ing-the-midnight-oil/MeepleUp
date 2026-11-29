import test from "node:test";
import assert from "node:assert/strict";
import { collectionIsSubmitted, submittedGames } from "./services/collectionGate.js";

test("a submitted collection is the recognized games, without blanks or duplicates", () => {
  const games = submittedGames([
    { bggId: "13", title: "Catan" },
    { id: "13", title: "Catan again" },
    { title: "No id" },
    { bggId: "9209", name: "Ticket to Ride" },
  ]);
  assert.deepEqual(games, [
    { bggId: "13", title: "Catan" },
    { bggId: "9209", title: "Ticket to Ride" },
  ]);
  assert.equal(collectionIsSubmitted({ games }), true);
  assert.equal(collectionIsSubmitted({ games: [] }), false);
  assert.equal(collectionIsSubmitted(null), false);
});
