import test from "node:test";
import assert from "node:assert/strict";
import {
  friendlyAuthError,
  needsAccountChoice,
  prefersOAuthRedirect,
} from "./services/authErrors.js";

test("game recognition asks signed-out visitors and unwarned guests to choose", () => {
  assert.equal(needsAccountChoice(null, false), true);
  assert.equal(needsAccountChoice({ isAnonymous: true }, false), true);
  assert.equal(needsAccountChoice({ isAnonymous: true }, true), false);
  assert.equal(needsAccountChoice({ isAnonymous: false }, false), false);
});

test("iPhone uses Google's redirect sign-in", () => {
  assert.equal(prefersOAuthRedirect({
    userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)",
    platform: "iPhone",
    maxTouchPoints: 5,
  }), true);
  assert.equal(prefersOAuthRedirect({
    userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X)",
    platform: "MacIntel",
    maxTouchPoints: 0,
  }), false);
  assert.equal(prefersOAuthRedirect({
    userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X)",
    platform: "MacIntel",
    maxTouchPoints: 5,
  }), true);
});

test("auth errors stay usable on a phone", () => {
  assert.match(friendlyAuthError({ code: "auth/operation-not-allowed" }), /Use Google to log in/);
  assert.match(friendlyAuthError({ code: "auth/admin-restricted-operation" }), /Use Google to log in/);
  assert.match(friendlyAuthError({ code: "auth/unauthorized-domain" }), /Authorized domains/);
  assert.equal(friendlyAuthError({ code: "auth/popup-closed-by-user" }), "Google sign-in was cancelled.");
});
