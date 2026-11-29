import test from "node:test";
import assert from "node:assert/strict";
import { parseThing, rankSearchHits } from "./bggParse.js";

test("an exact title outranks names that only contain the word", () => {
  const ranked = rankSearchHits([
    { bggId: "1", title: "Adventure Time Card Wars: Doubles Trouble" },
    { bggId: "2", title: "Agent Trouble" },
    { bggId: "3", title: "Big Trouble" },
    { bggId: "1410", title: "Trouble", yearPublished: "1965" },
    { bggId: "4", title: "Trouble at Hand" },
    { bggId: "5", title: "Double Trouble" },
  ], "trouble");
  assert.equal(ranked[0].title, "Trouble");
  assert.equal(ranked[0].bggId, "1410");
  assert.equal(ranked[1].title, "Trouble at Hand");
  assert.equal(ranked[2].title, "Adventure Time Card Wars: Doubles Trouble");
});

test("parseThing keeps the player count with the most Best votes", () => {
  const xml = `
    <items>
      <item type="boardgame" id="13">
        <name type="primary" value="Catan"/>
        <minplayers value="3"/>
        <maxplayers value="4"/>
        <playingtime value="120"/>
        <poll name="suggested_numplayers" title="User Suggested Number of Players" totalvotes="30">
          <results numplayers="3">
            <result value="Best" numvotes="2"/>
            <result value="Recommended" numvotes="8"/>
          </results>
          <results numplayers="4">
            <result value="Recommended" numvotes="5"/>
            <result value="Best" numvotes="20"/>
          </results>
          <results numplayers="5+">
            <result numvotes="1" value="Best"/>
          </results>
        </poll>
      </item>
    </items>
  `;
  const game = parseThing(xml);
  assert.equal(game.bestPlayerCount, "4");
  assert.equal(game.title, "Catan");
});
