import test from "node:test";
import assert from "node:assert/strict";
import { emptySeat, localMemberId, memberIdForViewer, withExtra, withOwner } from "./services/tableSeats.js";

test("the first person on the phone owns the table seat", () => {
  const seat = withOwner(emptySeat(), "owner-1");
  assert.equal(seat.ownerPlayerId, "owner-1");
  assert.deepEqual(withOwner(seat, "someone-else").ownerPlayerId, "owner-1");
});

test("another person on the phone is an extra seat, and the owner is not duplicated", () => {
  const seat = withExtra(withOwner(emptySeat(), "owner-1"), "owner-1");
  assert.deepEqual(seat.extraIds, []);
  const withSam = withExtra(seat, "sam");
  assert.deepEqual(withExtra(withSam, "sam").extraIds, ["sam"]);
});

test("the person holding the phone is the only member whose reason is addressed", () => {
  assert.equal(memberIdForViewer("owner-1", "owner-1", "uid-1"), "uid-1");
  assert.equal(memberIdForViewer("sam", "owner-1", "uid-1"), "local_sam");
  assert.equal(memberIdForViewer("sam", "", "uid-1"), "uid-1");
});

test("local member ids stay safe as a single firestore field", () => {
  assert.equal(localMemberId("abc-123"), "local_abc-123");
  assert.equal(localMemberId("a.b/c"), "local_abc");
  assert.equal(localMemberId(""), "");
});
