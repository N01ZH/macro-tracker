"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const { isValidUsername, normalizeUsername } = require("../username-utils.js");

test("normalizes usernames by trimming and case-folding", () => {
  assert.equal(normalizeUsername("  Macro.Mate_7  "), "macro.mate_7");
});

test("accepts 3–24 character usernames with the supported punctuation", () => {
  assert.equal(isValidUsername("Abc"), true);
  assert.equal(isValidUsername("Macro.Mate-7_test"), true);
  assert.equal(isValidUsername("A".repeat(24)), true);
});

test("rejects usernames outside the length or character rules", () => {
  for (const username of ["ab", "A".repeat(25), "two words", "user@example.com", "name/with/slash", "caf\u00e9"]) {
    assert.equal(isValidUsername(username), false, `Expected ${username} to be invalid`);
  }
});
