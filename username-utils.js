"use strict";

(function exposeUsernameUtils(root) {
  const usernamePattern = /^[a-z0-9._-]{3,24}$/;

  function normalizeUsername(value) {
    return String(value || "").trim().toLowerCase();
  }

  function isValidUsername(value) {
    return usernamePattern.test(normalizeUsername(value));
  }

  const api = Object.freeze({ normalizeUsername, isValidUsername });
  root.MacroMateUsername = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(globalThis);
