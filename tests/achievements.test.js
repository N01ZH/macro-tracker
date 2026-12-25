"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const { translateText } = require("../localization.js");

function setup(achievementStatus) {
  const elements = new Map();
  const element = () => {
    const node = {
      hidden: false, disabled: false, textContent: "", className: "", children: [], attributes: {}, listeners: {},
      append(...items) { node.children.push(...items); },
      replaceChildren() { node.children = []; },
      setAttribute(name, value) { node.attributes[name] = value; },
      addEventListener(type, listener) { node.listeners[type] = listener; },
    };
    return node;
  };
  globalThis.document = { documentElement: { lang: "en" }, createElement: element };
  globalThis.MacroMateSupabase = { achievementStatus };
  delete require.cache[require.resolve("../achievements.js")];
  const module = require("../achievements.js");
  const byId = (id) => { if (!elements.has(id)) elements.set(id, element()); return elements.get(id); };
  return { module, byId, achievements: module.init({ byId, appText: (text) => text }) };
}

test("the client catalog covers exactly the 25 achievement IDs returned by the server", () => {
  const sql = fs.readFileSync(path.join(__dirname, "../supabase/achievements.sql"), "utf8");
  const serverIds = [...sql.matchAll(/jsonb_build_array\('([a-z0-9_]+)', /g)].map((match) => match[1]);
  const { module } = setup(async () => null);
  assert.equal(serverIds.length, 25);
  assert.deepEqual(module.catalog.map((entry) => entry.id), serverIds);
});

test("every achievement name and condition switches between English and Swedish", () => {
  const { module } = setup(async () => null);
  for (const { name, condition } of module.catalog) {
    for (const text of [name, condition]) {
      const swedish = translateText(text, "sv");
      assert.notEqual(swedish, text, text);
      assert.equal(translateText(swedish, "en"), text);
    }
  }
  assert.equal(translateText("3 of 25 unlocked", "sv"), "3 av 25 upplåsta");
  assert.equal(translateText("Upplåst 2026-12-25", "en"), "Unlocked 2026-12-25");
});

test("guests see the locked catalog and a sign-in message without a request", () => {
  let calls = 0;
  const { byId, achievements } = setup(async () => { calls += 1; });
  achievements.refresh();
  assert.equal(calls, 0);
  assert.equal(byId("achievement-message").textContent, "Sign in to unlock achievements.");
  assert.equal(byId("achievement-list").children.length, 25);
  assert.equal(byId("achievement-list").children[0].children.length, 2);
});

test("loading, failure, retry and progress states are shown", async () => {
  let fail = true;
  let resolve;
  const { byId, achievements } = setup(() => new Promise((done, reject) => {
    if (fail) return reject(new Error("offline"));
    resolve = done;
  }));
  achievements.switchUser("user-1");
  await achievements.refresh();
  assert.match(byId("achievement-message").textContent, /unavailable/);
  assert.equal(byId("achievement-retry").hidden, false);

  fail = false;
  const pending = achievements.refresh();
  assert.equal(byId("achievement-message").textContent, "Checking achievements…");
  assert.equal(byId("achievement-retry").hidden, true);
  const { catalog } = require("../achievements.js");
  resolve({ user_id: "user-1", achievements: catalog.map(({ id }, index) => ({
    id, progress: index === 15 ? 22 : index < 2 ? 1 : 0, target: index === 15 ? 23 : 1,
    unlocked_on: index < 2 || index === 15 ? "2026-12-25" : null,
  })) });
  await pending;
  const rows = byId("achievement-list").children;
  assert.equal(byId("achievement-message").textContent, "");
  assert.equal(byId("achievement-summary").textContent, "3 of 25 unlocked");
  assert.equal(rows[0].className, "achievement is-unlocked");
  assert.equal(rows[0].children[3].textContent, "Unlocked 2026-12-25");
  assert.equal(rows[2].children[3].textContent, "0/1");
  assert.equal(rows[15].children[3].children.join(""), "Unlocked 2026-12-25 · 22/23");
});

test("a response for a previous account is ignored", async () => {
  let resolve;
  const { byId, achievements } = setup(() => new Promise((done) => { resolve = done; }));
  achievements.switchUser("user-1");
  const pending = achievements.refresh();
  achievements.switchUser(null);
  resolve({ achievements: [{ id: "first_log", progress: 1, target: 1, unlocked_on: "2026-12-25" }] });
  await pending;
  assert.equal(byId("achievement-summary").textContent, "");
  assert.equal(byId("achievement-message").textContent, "Sign in to unlock achievements.");
});
