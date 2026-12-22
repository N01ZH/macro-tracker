"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");

function setup(stored, rewardStatus) {
  const elements = new Map();
  const element = () => ({
    hidden: false, textContent: "", style: {}, dataset: {}, classList: { add() {}, remove() {}, contains: () => false },
    append() {}, replaceChildren() {}, setAttribute() {}, addEventListener() {}, focus() {},
  });
  globalThis.localStorage = {
    getItem: (key) => stored.has(key) ? stored.get(key) : null,
    setItem: (key, value) => stored.set(key, String(value)),
  };
  globalThis.document = {
    documentElement: { dataset: {}, lang: "en" },
    createElement: element,
    querySelector: () => ({ content: "" }),
    querySelectorAll: () => [],
  };
  globalThis.MacroTrackerThemes = [{ id: "starter", name: "Daybreak", rarity: "starter", swatches: ["#f8f7f0"] }];
  globalThis.MacroMateSupabase = { rewardStatus: async () => rewardStatus() };
  delete require.cache[require.resolve("../rewards.js")];
  const roles = [];
  const rewards = require("../rewards.js").init({
    byId: (id) => { if (!elements.has(id)) elements.set(id, element()); return elements.get(id); },
    appText: (text) => text, showModal() {}, closeModal() {}, showToast() {},
    onRoleChange: (role) => roles.push(role),
  });
  return { rewards, roles };
}

test("a signed-in theme and role survive reloads before and without reward status", async () => {
  const stored = new Map([["macromate.appearance.user-1", "plain"]]);
  let online = true;
  const status = () => {
    if (!online) throw new Error("offline");
    return { role: "goat", owned: ["plain"], zone: "Europe/Stockholm", streak: 0, boxes: 0 };
  };
  let { rewards, roles } = setup(stored, status);
  rewards.switchUser("user-1");
  assert.equal(document.documentElement.dataset.theme, "starter", "an unverified theme is not applied without a cache");
  await rewards.refresh();
  assert.equal(document.documentElement.dataset.theme, "plain");
  assert.equal(rewards.role(), "goat");

  online = false;
  ({ rewards, roles } = setup(stored, status));
  rewards.switchUser("user-1");
  assert.equal(document.documentElement.dataset.theme, "plain", "reload keeps the owned theme while rewards load");
  assert.equal(roles.at(-1), "goat");
  await rewards.refresh();
  assert.equal(document.documentElement.dataset.theme, "plain", "an offline refresh does not reset the theme");
  rewards.switchUser(null);
  assert.equal(rewards.role(), null);
});
