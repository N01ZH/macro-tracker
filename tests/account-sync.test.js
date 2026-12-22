"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");
const mealTools = require("../meal-tools.js");

function createAccountApp({ cache, info, guest, legacy, previousGuest, previousCache, previousInfo, storedValues, failWriteKey, session, remote, compact = false, get = async () => remote, save = async () => {} }) {
  const today = new Date();
  const date = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
  const stored = new Map();
  if (guest) stored.set("macromate.v2.guest", JSON.stringify(guest));
  if (legacy) stored.set("macromate.v1", JSON.stringify(legacy));
  if (previousGuest) stored.set("macromate.v1.guest", JSON.stringify(previousGuest));
  if (previousCache) stored.set("macromate.v1.account.user-1", JSON.stringify(previousCache));
  if (previousInfo) stored.set("macromate.v1.account.user-1.sync", JSON.stringify(previousInfo));
  const key = "macromate.v2.account.user-1";
  if (cache) stored.set(key, JSON.stringify({ ...cache, date }));
  if (info) stored.set(`${key}.sync`, JSON.stringify(info));
  for (const [name, value] of Object.entries(storedValues || {})) stored.set(name, value);
  const elements = new Map();
  const writes = [];
  const sandbox = {
    window: {
      MacroMateSupabase: {
        peekSession: () => session || null,
        getUserData: get,
        saveUserData: async (...args) => { writes.push(args); await save(...args); },
        compactStorageEnabled: () => compact,
      },
      MacroTrackerMealTools: mealTools,
    },
    localStorage: {
      getItem: (name) => stored.has(name) ? stored.get(name) : null,
      setItem: (name, value) => {
        if (name === failWriteKey) throw new Error("storage full");
        stored.set(name, String(value));
      },
    },
    document: {
      getElementById: (id) => {
        if (!elements.has(id)) elements.set(id, { hidden: false, textContent: "", classList: { toggle() {} } });
        if (["settings-modal", "goals-panel"].includes(id) && !("initialized" in elements.get(id))) {
          elements.get(id).hidden = true;
          elements.get(id).initialized = true;
        }
        return elements.get(id);
      },
    },
    crypto: { randomUUID: () => "new-revision" },
    Date,
    Intl,
    console,
    setTimeout,
    clearTimeout,
  };
  const source = fs.readFileSync(path.join(__dirname, "../app.js"), "utf8");
  const listenerStart = source.indexOf('byId("add-food-button").addEventListener');
  assert.notEqual(listenerStart, -1);
  const context = vm.createContext(sandbox);
  vm.runInContext(`${source.slice(0, listenerStart)}
    render = () => {};
    renderAccountPanel = () => {};
    renderGoalSetupForm = () => {};
    selectSettingsTab = () => {};
    showToast = () => {};
  `, context);
  return { context, date, writes, stored, elements };
}

test("offline account entries keep their own goals across midnight without promoting imported guest meals", () => {
  const app = createAccountApp({ session: { user: { id: "user-1" } } });
  const entries = vm.runInContext(`
    state.entries = [{ id: "guest", date: state.date, calories: 500 }];
    state.profile = { weightKg: 90, targetWeightKg: 80 };
    addEntry({name: "Food", protein: 12, calories: 200, fat: 10, carbs: 10}, 100);
    state.goals.protein = 160;
    saveState();
    state.date = "2001-01-01";
    state.entries.forEach(entry => entry.date = state.date);
    rolloverDate();
    state.goals.protein = 180;
    saveState();
    JSON.parse(serializedState()).entries;
  `, app.context);
  assert.equal(entries.find((entry) => entry.id === "guest").rewardGoal, undefined);
  assert.deepEqual(Array.from(entries.find((entry) => entry.id !== "guest").rewardGoal).slice(0, 3), [2000, 160, "lose"]);
});

test("migrates a previous guest cache without changing its original backup", () => {
  const date = new Date().toISOString().slice(0, 10);
  const food = { date, barcode: "1234567890123", amount: 100, name: "Example food",
    ingredients: "Ingredients and other details preserved for every food entry",
    calories: 100, protein: 10, carbs: 20, fat: 2 };
  const previousGuest = { entries: Array.from({ length: 40 }, (_, i) => ({ ...food, id: `food-${i}` })), goals: { calories: 2400 } };
  const app = createAccountApp({ previousGuest });
  assert.equal(app.stored.get("macromate.v1.guest"), JSON.stringify(previousGuest));
  const stored = JSON.parse(app.stored.get("macromate.v2.guest"));
  assert.equal(stored.entries.format, "macromate-food-cache-1");
  assert.equal(vm.runInContext("state.entries.length", app.context), 40);
  assert.deepEqual(JSON.parse(vm.runInContext("serializedState()", app.context)).entries, previousGuest.entries);
});

test("migrates pending account sync metadata and preserves offline changes", async () => {
  const date = new Date().toISOString().slice(0, 10);
  const previousCache = { entries: [{ id: "local", date, name: "Offline food" }], goals: { calories: 2300 } };
  const previousInfo = { revision: "old", dirty: true, importedGuestIds: [], pendingGuestIds: [] };
  const app = createAccountApp({ previousCache, previousInfo, session: { user: { id: "user-1" } },
    get: async () => { throw new Error("offline"); } });
  assert.equal(await vm.runInContext('activateAccount({ id: "user-1" }, { bootstrap: true })', app.context), false);
  assert.equal(vm.runInContext("state.entries[0].name", app.context), "Offline food");
  assert.equal(JSON.parse(app.stored.get("macromate.v2.account.user-1.sync")).dirty, true);
  assert.equal(app.stored.get("macromate.v1.account.user-1"), JSON.stringify(previousCache));
});

test("a full device keeps previous entries visible and blocks writes during migration", () => {
  const date = new Date().toISOString().slice(0, 10);
  const previousGuest = { entries: [{ id: "food", date, name: "Food" }] };
  const app = createAccountApp({ previousGuest, failWriteKey: "macromate.v2.guest" });
  assert.equal(vm.runInContext("state.entries[0].name", app.context), "Food");
  assert.equal(vm.runInContext("saveState()", app.context), false);
  assert.equal(app.stored.get("macromate.v1.guest"), JSON.stringify(previousGuest));
  assert.equal(app.stored.has("macromate.v2.guest"), false);
});

test("an empty or malformed cache is not replaced with an empty log", () => {
  const app = createAccountApp({ storedValues: { "macromate.v2.guest": "" } });
  assert.equal(vm.runInContext("saveState()", app.context), false);
  assert.equal(app.stored.get("macromate.v2.guest"), "");
});

test("a stale guest tab cannot overwrite another tab while saving or signing in", async () => {
  const date = new Date().toISOString().slice(0, 10);
  const app = createAccountApp({ guest: { entries: [{ id: "original", date }] } });
  const otherTab = JSON.stringify({ entries: [{ id: "other-tab", date }] });
  app.stored.set("macromate.v2.guest", otherTab);
  vm.runInContext('state.entries.push({ id: "unsaved", date: state.date })', app.context);
  assert.equal(vm.runInContext("saveState()", app.context), false);
  assert.match(app.elements.get("storage-error").textContent, /another tab/i);
  await assert.rejects(vm.runInContext('activateAccount({ id: "user-1" }, { guestData: JSON.parse(serializedState()) })', app.context), /another tab/i);
  assert.equal(app.stored.get("macromate.v2.guest"), otherTab);
  assert.equal(app.writes.length, 0);
});

test("a stale account tab preserves another tab's unsynced device changes", async () => {
  const date = new Date().toISOString().slice(0, 10);
  const original = { entries: [{ id: "original", date }], goals: {}, profile: null };
  const info = { revision: "same", dirty: false, importedGuestIds: [], pendingGuestIds: [] };
  const app = createAccountApp({ cache: original, info, session: { user: { id: "user-1" } },
    remote: { ...original, revision: "same" } });
  assert.equal(await vm.runInContext('activateAccount({ id: "user-1" }, { bootstrap: true })', app.context), true);
  const otherTab = JSON.stringify({ ...original, entries: [{ id: "other-tab", date }] });
  const otherSync = JSON.stringify({ ...info, dirty: true });
  app.stored.set("macromate.v2.account.user-1", otherTab);
  app.stored.set("macromate.v2.account.user-1.sync", otherSync);
  vm.runInContext('state.entries.push({ id: "unsaved", date: state.date })', app.context);
  assert.equal(vm.runInContext("saveState()", app.context), false);
  assert.match(app.elements.get("storage-error").textContent, /another tab/i);
  assert.equal(app.stored.get("macromate.v2.account.user-1"), otherTab);
  assert.equal(app.stored.get("macromate.v2.account.user-1.sync"), otherSync);
  await assert.rejects(vm.runInContext('activateAccount({ id: "user-1" }, { bootstrap: true })', app.context), /unsaved device changes/i);
  assert.equal(vm.runInContext('state.entries.some((entry) => entry.id === "unsaved")', app.context), true);
  assert.equal(app.writes.length, 0);
});

test("account activation cannot overwrite a tab changed while its cloud request is pending", async () => {
  const date = new Date().toISOString().slice(0, 10);
  let release;
  const app = createAccountApp({ cache: { entries: [{ id: "before", date }] },
    get: () => new Promise((resolve) => { release = resolve; }) });
  const pending = vm.runInContext('activateAccount({ id: "user-1" }, { bootstrap: true })', app.context);
  await new Promise((resolve) => setImmediate(resolve));
  const otherTab = JSON.stringify({ entries: [{ id: "other-tab", date }] });
  app.stored.set("macromate.v2.account.user-1", otherTab);
  release({ entries: [], goals: {}, revision: "remote" });
  await assert.rejects(pending, /another tab/i);
  assert.equal(app.stored.get("macromate.v2.account.user-1"), otherTab);
  assert.equal(app.writes.length, 0);
});

test("an unreadable compact cache cannot be overwritten or sent to the cloud", async () => {
  const raw = JSON.stringify({ entries: { format: "future-cache", products: [], records: [] } });
  const app = createAccountApp({ storedValues: { "macromate.v2.account.user-1": raw },
    session: { user: { id: "user-1" } }, remote: { entries: [], revision: "remote" } });
  assert.equal(vm.runInContext("saveState()", app.context), false);
  await assert.rejects(vm.runInContext('activateAccount({ id: "user-1" }, { bootstrap: true })', app.context), /could not be read/i);
  assert.equal(app.stored.get("macromate.v2.account.user-1"), raw);
  assert.equal(app.writes.length, 0);
});

test("entry conflicts ignore object property order but not value changes", () => {
  const app = createAccountApp({});
  assert.equal(vm.runInContext('hasEntryConflicts([{ id:"x", name:"food", nutrition:{ fat:2, protein:3 } }], [{ nutrition:{ protein:3, fat:2 }, name:"food", id:"x" }])', app.context), false);
  assert.equal(vm.runInContext('hasEntryConflicts([{ id:"x", nutrition:{ fat:2 } }], [{ id:"x", nutrition:{ fat:3 } }])', app.context), true);
});

test("guarded cloud migration compacts existing entries without changing their values", async () => {
  const date = new Date().toISOString().slice(0, 10);
  const entries = Array.from({ length: 30 }, (_, i) => ({
    id: `cloud-${i}`, date, barcode: "1234567890123", amount: 100,
    name: "Example food with a reasonably descriptive name",
    ingredients: "Ingredients and other details preserved for every food entry",
    calories: 100.00000000000001, protein: 10, carbs: 20, fat: 2,
  }));
  const app = createAccountApp({ compact: true, remote: { entries, revision: "old", goals: {}, profile: null } });
  assert.equal(await vm.runInContext('activateAccount({ id: "user-1" }, { bootstrap: true })', app.context), true);
  assert.equal(app.writes.length, 1);
  assert.equal(app.writes[0][0].entries.format, "macromate-food-cache-1");
  app.context.packed = app.writes[0][0].entries;
  assert.deepEqual(JSON.parse(vm.runInContext("JSON.stringify(expandFoodEntries(packed))", app.context)), entries);
  assert.equal(app.writes[0][1], "old");
});

test("damaged cloud cache pauses account sync instead of replacing it", async () => {
  const remote = { entries: { format: "future-cache", products: [], records: [] }, revision: "remote", goals: {} };
  const app = createAccountApp({ compact: true, remote });
  assert.equal(await vm.runInContext('activateAccount({ id: "user-1" }, { bootstrap: true })', app.context), false);
  assert.equal(app.writes.length, 0);
});

test("an account session never initializes from the shared legacy cache", () => {
  const app = createAccountApp({
    legacy: { entries: [{ id: "other-account", date: new Date().toISOString().slice(0, 10) }] },
    session: { user: { id: "user-1" } },
  });
  assert.equal(vm.runInContext("state.entries.length", app.context), 0);
  assert.equal(vm.runInContext("activeStorageKey", app.context), "macromate.v2.account.user-1");
  vm.runInContext("persistActiveState()", app.context);
  assert.equal(JSON.parse(app.stored.get("macromate.v1")).entries[0].id, "other-account");
});

test("guest initialization leaves untrusted legacy data untouched and does not import it", async () => {
  const legacy = { entries: [{ id: "legacy", date: new Date().toISOString().slice(0, 10) }] };
  const app = createAccountApp({
    legacy,
    remote: { revision: "first", entries: [], goals: {}, profile: null },
  });
  assert.equal(vm.runInContext("activeStorageKey", app.context), "macromate.v2.guest");
  assert.equal(vm.runInContext("state.entries.length", app.context), 0);
  vm.runInContext('state.entries.push({ id: "new-guest", date: state.date }); saveState()', app.context);
  assert.deepEqual(JSON.parse(app.stored.get("macromate.v1")), legacy);

  await vm.runInContext('activateAccount({ id: "user-1" }, { guestData: JSON.parse(serializedState()) })', app.context);
  assert.deepEqual(Array.from(app.writes[0][0].entries.map((entry) => entry.id)), ["new-guest"]);
  assert.deepEqual(JSON.parse(app.stored.get("macromate.v1")), legacy);
});

test("a guest country is included in account sync and restored on another device", async () => {
  const guest = { entries: [], goals: {}, profile: { country: "Sweden" } };
  const app = createAccountApp({ guest, remote: null });
  app.context.guestData = guest;
  assert.equal(await vm.runInContext('activateAccount({ id: "user-1" }, { guestData })', app.context), true);
  assert.equal(app.writes[0][0].profile.country, "Sweden");
  const other = createAccountApp({ remote: { ...app.writes[0][0], revision: "saved" } });
  assert.equal(await vm.runInContext('activateAccount({ id: "user-1" })', other.context), true);
  assert.equal(vm.runInContext("state.profile.country", other.context), "Sweden");
});

test("saved Ultra nutrition survives account sync and another device", async () => {
  const app = createAccountApp({ remote: null });
  vm.runInContext(`state.profile = {}; state.entries = [{ id: "food", date: state.date, name: "Food", amount: 200, unit: "g",
    calories: 100, protein: 10, carbs: 20, fat: 1, ultraNutrients: { fiber: 2 } }];
    state.entries[0].ultraBasis = ultraProductBasis(state.entries[0]);
    globalThis.guestData = JSON.parse(serializedState());`, app.context);
  assert.equal(await vm.runInContext('activateAccount({ id: "user-1" }, { guestData })', app.context), true);
  const saved = app.writes[0][0];
  assert.equal(saved.entries[0].ultraNutrients.fiber, 2);
  const other = createAccountApp({ remote: { ...saved, revision: "saved" } });
  assert.equal(await vm.runInContext('activateAccount({ id: "user-1" })', other.context), true);
  assert.equal(vm.runInContext('currentUltraTotals().find((item) => item.label === "Fiber").total', other.context), 4);
});

test("legacy recovery previews before restoring guest history without overwriting existing IDs", () => {
  const date = new Date().toISOString().slice(0, 10);
  const guest = { entries: [{ id: "shared", date, name: "Current" }], goals: { calories: 2500 }, profile: { allergies: ["milk"] } };
  const legacy = {
    entries: [
      { id: "old", date: "2000-01-01", name: "Past food" },
      { id: "today", date, name: "Today's food" },
      { id: "shared", date, name: "Older version" },
    ],
    goals: { calories: 1800 },
    profile: { allergies: ["peanuts"] },
  };
  const app = createAccountApp({ guest, legacy });
  const original = app.stored.get("macromate.v1");
  vm.runInContext("reviewLegacyRecovery()", app.context);
  assert.equal(app.elements.get("legacy-review").hidden, false);
  assert.match(app.elements.get("legacy-preview").textContent, /3 old food entries.*1 matching/);
  assert.deepEqual(JSON.parse(app.stored.get("macromate.v2.guest")), guest);
  vm.runInContext("restoreLegacyRecovery()", app.context);
  let saved = JSON.parse(app.stored.get("macromate.v2.guest"));
  assert.deepEqual(saved.entries.map((entry) => entry.id).sort(), ["old", "shared", "today"]);
  assert.equal(saved.entries.find((entry) => entry.id === "shared").name, "Current");
  assert.equal(saved.goals.calories, 2500);
  assert.deepEqual(saved.profile.allergies, ["milk"]);
  assert.equal(app.stored.get("macromate.v1"), original);
  vm.runInContext("reviewLegacyRecovery(); restoreLegacyRecovery()", app.context);
  saved = JSON.parse(app.stored.get("macromate.v2.guest"));
  assert.equal(saved.entries.length, 3);
  assert.match(app.elements.get("legacy-recovery-message").textContent, /Restored 0 food entries/);
});

test("legacy recovery replaces guest settings only when selected", () => {
  const app = createAccountApp({
    guest: { entries: [], goals: { calories: 2500 }, profile: { allergies: ["milk"] } },
    legacy: { entries: [], goals: { calories: 1800 }, profile: { allergies: ["peanuts"] } },
  });
  vm.runInContext("reviewLegacyRecovery()", app.context);
  app.elements.get("legacy-restore-profile").checked = true;
  vm.runInContext("restoreLegacyRecovery()", app.context);
  const saved = JSON.parse(app.stored.get("macromate.v2.guest"));
  assert.equal(saved.goals.calories, 1800);
  assert.deepEqual(saved.profile.allergies, ["peanuts"]);
});

test("legacy recovery is unavailable to signed-in and pending sessions", () => {
  for (const session of [{ user: { id: "user-1" } }, { access_token: "pending" }]) {
    const app = createAccountApp({ legacy: { entries: [] }, session });
    vm.runInContext("reviewLegacyRecovery(); restoreLegacyRecovery()", app.context);
    assert.equal(app.stored.has("macromate.v2.guest"), false);
    assert.match(app.elements.get("legacy-recovery-message").textContent, /guest mode/i);
  }
});

test("legacy recovery rejects malformed and conflicting records without modifying storage", () => {
  const cases = [
    "{broken",
    JSON.stringify({ entries: [{ name: "Missing ID", date: "2000-01-01" }] }),
    JSON.stringify({ entries: [{ id: "bad-date", name: "Food", date: "2026-02-31" }] }),
    JSON.stringify({ entries: [
      { id: "same", name: "Food", date: "2000-01-01" },
      { id: "same", name: "Different", date: "2000-01-01" },
    ] }),
  ];
  for (const raw of cases) {
    const app = createAccountApp({});
    app.stored.set("macromate.v1", raw);
    vm.runInContext("reviewLegacyRecovery()", app.context);
    assert.equal(app.elements.get("legacy-review").hidden, true);
    assert.match(app.elements.get("legacy-recovery-message").textContent, /unchanged|not been changed/i);
    assert.equal(app.stored.get("macromate.v1"), raw);
    assert.equal(app.stored.has("macromate.v2.guest"), false);
  }
});

test("legacy recovery refuses stale previews and changed guest data", () => {
  for (const key of ["macromate.v1", "macromate.v2.guest"]) {
    const app = createAccountApp({ legacy: { entries: [] } });
    vm.runInContext("reviewLegacyRecovery()", app.context);
    app.stored.set(key, JSON.stringify({ entries: [{ id: "changed", name: "Changed", date: "2000-01-01" }] }));
    vm.runInContext("restoreLegacyRecovery()", app.context);
    assert.match(app.elements.get("legacy-recovery-message").textContent, /changed since the preview/i);
  }
  const app = createAccountApp({ legacy: { entries: [] } });
  app.stored.set("macromate.v2.guest", JSON.stringify({ entries: [{ id: "other-tab", name: "Food", date: "2000-01-01" }] }));
  vm.runInContext("reviewLegacyRecovery()", app.context);
  assert.match(app.elements.get("legacy-recovery-message").textContent, /changed in another tab/i);
});

test("legacy recovery rolls back in-memory changes if device storage fails", () => {
  const legacy = { entries: [{ id: "old", name: "Food", date: "2000-01-01" }], goals: { calories: 1800 } };
  const app = createAccountApp({ legacy });
  vm.runInContext("reviewLegacyRecovery(); showToast = () => {}", app.context);
  app.elements.get("legacy-restore-profile").checked = true;
  app.context.localStorage.setItem = () => { throw new Error("storage full"); };
  vm.runInContext("restoreLegacyRecovery()", app.context);
  assert.equal(vm.runInContext("localPastEntries.length", app.context), 0);
  assert.equal(vm.runInContext("state.goals.calories", app.context), 2000);
  assert.deepEqual(JSON.parse(app.stored.get("macromate.v1")), legacy);
  assert.equal(app.stored.has("macromate.v2.guest"), false);
  assert.match(app.elements.get("legacy-recovery-message").textContent, /couldn't save/i);
});

for (const hasGuest of [false, true]) {
  test(`sign-out ${hasGuest ? "restores guest data" : "starts an empty guest log"} without exposing legacy data`, async () => {
    const date = new Date().toISOString().slice(0, 10);
    const legacy = { entries: [{ id: "legacy-account", date }] };
    const guest = hasGuest ? { entries: [{ id: "guest", date }], goals: {}, profile: null } : null;
    const app = createAccountApp({
      legacy, guest, session: { user: { id: "user-1" } },
      cache: { entries: [{ id: "account", date }] },
    });
    const button = app.context.document.getElementById("signout-button");
    button.addEventListener = (name, handler) => { button[name] = handler; };
    app.context.window.MacroMateSupabase.signOut = async () => {};
    app.context.document.querySelectorAll = () => [];
    vm.runInContext(`summaryScope = "week"; summaryValid = true;
      byId("analytics-copy-fallback").value = "Private account food history";`, app.context);
    vm.runInContext("resetGoalsForm = () => {}; showToast = () => {};", app.context);
    const source = fs.readFileSync(path.join(__dirname, "../app.js"), "utf8");
    const start = source.indexOf('byId("signout-button").addEventListener');
    const end = source.indexOf('byId("goal-setup-form").addEventListener', start);
    vm.runInContext(source.slice(start, end), app.context);

    await button.click();
    assert.equal(app.elements.get("analytics-copy-fallback").value, "");
    assert.equal(app.elements.get("summary-result").hidden, true);
    assert.equal(vm.runInContext("summaryValid", app.context), false);
    assert.equal(vm.runInContext("activeStorageKey", app.context), "macromate.v2.guest");
    assert.deepEqual(Array.from(vm.runInContext("state.entries.map((entry) => entry.id)", app.context)), hasGuest ? ["guest"] : []);
    assert.deepEqual(JSON.parse(app.stored.get("macromate.v1")), legacy);
    assert.equal(JSON.parse(app.stored.get("macromate.v2.account.user-1")).entries[0].id, "account");
  });
}

test("a clean stale cache does not restore an entry deleted on another device", async () => {
  const today = new Date();
  const date = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
  const app = createAccountApp({
    cache: { entries: [{ id: "deleted", date }] },
    info: { revision: "old", dirty: false, importedGuestIds: [], pendingGuestIds: [] },
    remote: { revision: "new", entries: [], goals: {}, profile: null },
  });
  const synced = await vm.runInContext('activateAccount({ id: "user-1" }, { bootstrap: true })', app.context);
  assert.equal(synced, true);
  assert.equal(vm.runInContext("state.entries.length", app.context), 0);
  assert.equal(app.writes.length, 0);
});

test("sign-in retains dirty same-day account entries alongside guest and remote data", async () => {
  const today = new Date().toISOString().slice(0, 10);
  const guest = { goals: {}, profile: null, entries: [{ id: "guest-today", date: today }] };
  const app = createAccountApp({
    cache: { entries: [{ id: "account-local", date: today }] },
    info: { revision: "old", dirty: true, importedGuestIds: [], pendingGuestIds: [] },
    guest,
    remote: { revision: "new", entries: [{ id: "remote-today", date: today }], goals: {}, profile: null },
  });
  app.context.guestData = guest;

  assert.equal(await vm.runInContext('activateAccount({ id: "user-1" }, { guestData })', app.context), true);
  assert.deepEqual(
    Array.from(vm.runInContext("state.entries.map((entry) => entry.id)", app.context)).sort(),
    ["account-local", "guest-today", "remote-today"],
  );
  assert.deepEqual(
    Array.from(app.writes[0][0].entries.map((entry) => entry.id)).sort(),
    ["account-local", "guest-today", "remote-today"],
  );
});

test("same-entry device conflicts pause sync without overwriting either version", async () => {
  const today = new Date().toISOString().slice(0, 10);
  const app = createAccountApp({
    cache: { entries: [{ id: "shared-entry", date: today, calories: 100 }] },
    info: { revision: "old", dirty: true, importedGuestIds: [], pendingGuestIds: [] },
    remote: { revision: "new", entries: [{ id: "shared-entry", date: today, calories: 200 }], goals: {}, profile: null },
  });

  assert.equal(await vm.runInContext('activateAccount({ id: "user-1" }, { bootstrap: true })', app.context), false);
  assert.equal(vm.runInContext("state.entries[0].calories", app.context), 100);
  assert.equal(vm.runInContext("cloudSyncReady", app.context), false);
  assert.equal(app.writes.length, 0);
});

test("a sync conflict on an edited entry does not retry over a newer device edit", async () => {
  const today = new Date().toISOString().slice(0, 10);
  let remote = { revision: "first", entries: [{ id: "shared-entry", date: today, calories: 100 }], goals: {}, profile: null };
  const app = createAccountApp({
    get: async () => remote,
    save: async () => { throw new Error("Sync conflict: account data changed on another device."); },
  });
  await vm.runInContext('activateAccount({ id: "user-1" }, { bootstrap: true })', app.context);
  vm.runInContext('state.entries[0].calories = 150; saveState(); clearTimeout(cloudSyncTimer)', app.context);
  remote = { revision: "second", entries: [{ id: "shared-entry", date: today, calories: 200 }], goals: {}, profile: null };

  await assert.rejects(vm.runInContext("queueAccountSync()", app.context), /same food entry changed/);
  assert.equal(vm.runInContext("state.entries[0].calories", app.context), 150);
  assert.equal(app.writes.length, 1);
});

test("refresh pulls another session's food and goals without writing them back", async () => {
  let remote = { revision: "first", entries: [], goals: { calories: 2000 }, profile: null };
  const app = createAccountApp({ get: async () => remote });
  await vm.runInContext('activateAccount({ id: "user-1" }, { bootstrap: true })', app.context);
  remote = { revision: "second", entries: [{ id: "food", date: app.date }], goals: { calories: 1800 }, profile: null };
  await vm.runInContext("queueAccountRefresh()", app.context);
  assert.equal(vm.runInContext("state.entries[0].id", app.context), "food");
  assert.equal(vm.runInContext("state.goals.calories", app.context), 1800);
  assert.equal(vm.runInContext("syncInfo.revision", app.context), "second");
  assert.equal(app.writes.length, 0);
});

test("sign-in merges the previous tab's today, history, and goals with account data", async () => {
  const yesterday = "2000-01-01";
  const guest = {
    goals: { calories: 1750, protein: 120, carbs: 190, fat: 55 },
    profile: { allergies: ["milk"], birthDate: "1990-01-01" },
    entries: [
      { id: "guest-today", date: "replace-me", calories: 300 },
      { id: "guest-history", date: yesterday, calories: 500 },
    ],
  };
  guest.entries[0].date = new Date().toISOString().slice(0, 10);
  const remote = {
    revision: "first",
    entries: [{ id: "account-today", date: guest.entries[0].date, calories: 700 }],
    goals: {},
    profile: null,
  };
  const app = createAccountApp({ guest, remote });
  app.context.guestData = guest;

  const synced = await vm.runInContext(
    'activateAccount({ id: "user-1" }, { guestData: guestData })',
    app.context,
  );

  assert.equal(synced, true);
  assert.equal(vm.runInContext("state.goals.calories", app.context), 1750);
  assert.equal(vm.runInContext("state.profile.allergies[0]", app.context), "milk");
  assert.equal(vm.runInContext("state.entries.length", app.context), 2);
  assert.deepEqual(
    Array.from(vm.runInContext("state.entries.map((entry) => entry.id)", app.context)),
    ["account-today", "guest-today"],
  );
  assert.equal(vm.runInContext("localPastEntries[0].id", app.context), "guest-history");
  assert.equal(app.writes.length, 1);
});

test("allergy selections are synced in the profile and refreshed from another device", async () => {
  let remote = { revision: "first", entries: [], goals: {}, profile: { allergies: ["milk"] } };
  const app = createAccountApp({ get: async () => remote });
  await vm.runInContext('activateAccount({ id: "user-1" }, { bootstrap: true })', app.context);
  vm.runInContext('state.profile = { ...state.profile, allergies: ["peanuts"] }; saveState(); clearTimeout(cloudSyncTimer)', app.context);
  await vm.runInContext("queueAccountSync()", app.context);
  assert.deepEqual(Array.from(app.writes[0][0].profile.allergies), ["peanuts"]);
  remote = { revision: "other-device", entries: [], goals: {}, profile: { allergies: ["eggs"] } };
  await vm.runInContext("queueAccountRefresh()", app.context);
  assert.equal(vm.runInContext("state.profile.allergies[0]", app.context), "eggs");
});

test("barcode allergen metadata survives logging, editing, local storage and sync", async () => {
  const app = createAccountApp({ remote: { revision: "first", entries: [], goals: {}, profile: null } });
  await vm.runInContext('activateAccount({ id: "user-1" }, { bootstrap: true })', app.context);
  vm.runInContext(`addEntry({ name: "Food", ingredients: "soy", allergenTags: ["en:milk"],
    traceTags: ["en:peanuts"], calories: 1, protein: 1, carbs: 1, fat: 1 }, 100);
    state.entries[0] = updateFoodEntry(state.entries[0], { name: "Food", brand: "", ingredients: "soy",
      proteinQualityOverride: "auto", calories: 1, protein: 1, carbs: 1, fat: 1 }, 200);
    saveState(); clearTimeout(cloudSyncTimer);`, app.context);
  const local = JSON.parse(app.stored.get("macromate.v2.account.user-1")).entries[0];
  assert.deepEqual(local.allergenTags, ["en:milk"]);
  assert.deepEqual(local.traceTags, ["en:peanuts"]);
  await vm.runInContext("queueAccountSync()", app.context);
  assert.deepEqual(Array.from(app.writes[0][0].entries[0].allergenTags), ["en:milk"]);
  assert.deepEqual(Array.from(app.writes[0][0].entries[0].traceTags), ["en:peanuts"]);
  assert.deepEqual(Array.from(vm.runInContext('assessAllergens(loadState(activeStorageKey).entries[0], ["milk", "peanuts"]).possible', app.context)), ["Peanuts"]);
});

test("account refresh waits while settings are open to protect unsaved edits", async () => {
  let remote = { revision: "first", entries: [], goals: { calories: 2000 }, profile: null };
  const app = createAccountApp({ get: async () => remote });
  await vm.runInContext('activateAccount({ id: "user-1" }, { bootstrap: true })', app.context);
  remote = { revision: "second", entries: [], goals: { calories: 1800 }, profile: null };
  app.elements.get("settings-modal").hidden = false;
  await vm.runInContext("queueAccountRefresh()", app.context);
  assert.equal(vm.runInContext("state.goals.calories", app.context), 2000);
  app.elements.get("settings-modal").hidden = true;
  await vm.runInContext("queueAccountRefresh()", app.context);
  assert.equal(vm.runInContext("state.goals.calories", app.context), 1800);
});

test("account refresh waits while the Goals tab is open, including an in-flight refresh", async () => {
  let release;
  let wait = false;
  let remote = { revision: "first", entries: [], goals: { calories: 2000 }, profile: null };
  const app = createAccountApp({ get: async () => {
    if (wait) await new Promise((resolve) => { release = resolve; });
    return remote;
  } });
  await vm.runInContext('activateAccount({ id: "user-1" }, { bootstrap: true })', app.context);
  remote = { revision: "second", entries: [], goals: { calories: 1800 }, profile: null };
  vm.runInContext('byId("goals-panel")', app.context);
  app.elements.get("goals-panel").hidden = false;
  await vm.runInContext("queueAccountRefresh()", app.context);
  assert.equal(vm.runInContext("state.goals.calories", app.context), 2000);
  app.elements.get("goals-panel").hidden = true;
  wait = true;
  const refresh = vm.runInContext("queueAccountRefresh()", app.context);
  await new Promise((resolve) => setImmediate(resolve));
  app.elements.get("goals-panel").hidden = false;
  release();
  await refresh;
  assert.equal(vm.runInContext("state.goals.calories", app.context), 2000);
  app.elements.get("goals-panel").hidden = true;
  wait = false;
  await vm.runInContext("queueAccountRefresh()", app.context);
  assert.equal(vm.runInContext("state.goals.calories", app.context), 1800);
});

test("refresh preserves local edits made while account data is loading", async () => {
  let release;
  let remote = { revision: "first", entries: [], goals: {}, profile: null };
  let wait = false;
  const app = createAccountApp({
    get: async () => {
      if (wait) await new Promise((resolve) => { release = resolve; });
      return remote;
    },
  });
  await vm.runInContext('activateAccount({ id: "user-1" }, { bootstrap: true })', app.context);
  remote = { revision: "second", entries: [{ id: "remote", date: app.date }], goals: {}, profile: null };
  wait = true;
  const refresh = vm.runInContext("queueAccountRefresh()", app.context);
  await new Promise((resolve) => setImmediate(resolve));
  vm.runInContext('state.entries = [{ id: "local", date: state.date }]; saveState(); clearTimeout(cloudSyncTimer)', app.context);
  release();
  await refresh;
  assert.equal(vm.runInContext("state.entries[0].id", app.context), "local");
  assert.equal(vm.runInContext("syncInfo.dirty", app.context), true);
  assert.equal(vm.runInContext("syncInfo.revision", app.context), "first");
});

test("refresh does not overwrite another tab's pending local changes", async () => {
  let reads = 0;
  const app = createAccountApp({ get: async () => { reads++; return { revision: "first", entries: [], goals: {}, profile: null }; } });
  await vm.runInContext('activateAccount({ id: "user-1" }, { bootstrap: true })', app.context);
  app.stored.set("macromate.v2.account.user-1.sync", JSON.stringify({ revision: "first", dirty: true }));
  await assert.rejects(vm.runInContext("queueAccountRefresh()", app.context), /another tab/i);
  assert.equal(reads, 1);
  assert.equal(JSON.parse(app.stored.get("macromate.v2.account.user-1.sync")).dirty, true);
});

test("refresh preserves local data if the remote account row disappears", async () => {
  let remote = { revision: "first", entries: [], goals: { calories: 1800 }, profile: null };
  const app = createAccountApp({ get: async () => remote });
  await vm.runInContext('activateAccount({ id: "user-1" }, { bootstrap: true })', app.context);
  remote = null;
  await assert.rejects(vm.runInContext("queueAccountRefresh()", app.context), /local data has been preserved/);
  assert.equal(vm.runInContext("state.goals.calories", app.context), 1800);
  assert.equal(vm.runInContext("syncInfo.revision", app.context), "first");
});

test("device backup exports local logs and goals without account tokens", () => {
  const app = createAccountApp({});
  const link = { click() { this.clicked = true; } };
  let contents;
  app.context.Blob = class {
    constructor(parts) { contents = parts.join(""); }
  };
  app.context.URL = { createObjectURL: () => "blob:backup", revokeObjectURL() {} };
  app.context.document.createElement = () => link;
  app.context.setTimeout = () => 1;
  vm.runInContext(`
    state.goals.calories = 1800;
    state.entries = [{ id: "local", date: state.date }];
    localPastEntries = [{ id: "past", date: "2000-01-01" }];
    currentUser = { id: "user-1", access_token: "do-not-export" };
    downloadDeviceData();`, app.context);
  const backup = JSON.parse(contents);
  assert.equal(backup.goals.calories, 1800);
  assert.deepEqual(backup.entries.map((entry) => entry.id), ["past", "local"]);
  assert.doesNotMatch(contents, /do-not-export/);
  assert.equal(link.clicked, true);
  assert.match(link.download, /^macrotracker-device-data-/);
});

test("unsynced local edits merge with a changed remote revision instead of pausing", async () => {
  const today = new Date();
  const date = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
  const app = createAccountApp({
    cache: { entries: [{ id: "local", date }] },
    info: { revision: "old", dirty: true, importedGuestIds: [], pendingGuestIds: [] },
    remote: { revision: "new", entries: [{ id: "remote", date }], goals: {}, profile: null },
  });
  const synced = await vm.runInContext('activateAccount({ id: "user-1" }, { bootstrap: true })', app.context);
  assert.equal(synced, true);
  assert.deepEqual(Array.from(vm.runInContext("state.entries.map((e) => e.id).sort()", app.context)), ["local", "remote"]);
  assert.equal(app.writes.length, 1);
  assert.equal(app.writes[0][1], "new");
});

test("a sync conflict is merged with the other device's changes and retried", async () => {
  let remote = { revision: "first", entries: [], goals: { calories: 2000 }, profile: null };
  const app = createAccountApp({
    get: async () => remote,
    save: async (data, expected) => {
      if (expected !== remote.revision) throw new Error("Sync conflict: account data changed on another device.");
      remote = { ...data };
    },
  });
  await vm.runInContext('activateAccount({ id: "user-1" }, { bootstrap: true })', app.context);
  remote = { revision: "other", entries: [{ id: "phone", date: app.date }], goals: { calories: 1500 }, profile: null };
  vm.runInContext('addEntry({ name: "Pc", calories: 1, protein: 1, carbs: 1, fat: 1 }, 100); clearTimeout(cloudSyncTimer)', app.context);
  await vm.runInContext("queueAccountSync()", app.context);
  assert.equal(vm.runInContext("state.entries.length", app.context), 2);
  assert.equal(vm.runInContext("state.goals.calories", app.context), 1500);
  assert.equal(remote.entries.length, 2);
  assert.equal(remote.goals.calories, 1500);
});

test("a paused or failed sync recovers on the next background refresh", async () => {
  let fail = true;
  let remote = { revision: "first", entries: [{ id: "phone", date: new Date().toISOString().slice(0, 10) }], goals: {}, profile: null };
  const app = createAccountApp({ get: async () => { if (fail) throw new Error("offline"); return remote; } });
  await vm.runInContext('activateAccount({ id: "user-1" }, { bootstrap: true })', app.context);
  assert.equal(vm.runInContext("cloudSyncReady", app.context), false);
  fail = false;
  await vm.runInContext("refreshAccountInBackground(); accountReactivating && 0", app.context);
  await new Promise((resolve) => setImmediate(resolve));
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(vm.runInContext("cloudSyncReady", app.context), true);
});

test("keeps unsynced previous-day entries when reconnecting", async () => {
  const app = createAccountApp({
    cache: { entries: [{ id: "offline", date: "2000-01-01" }] },
    info: { revision: "same", dirty: true, importedGuestIds: [], pendingGuestIds: [] },
    remote: { revision: "same", entries: [{ id: "old", date: "1999-01-01" }], goals: {}, profile: null },
  });
  assert.equal(await vm.runInContext('activateAccount({ id: "user-1" }, { bootstrap: true })', app.context), true);
  assert.deepEqual(Array.from(app.writes[0][0].entries, (entry) => entry.id), ["old", "offline"]);
});

test("serializes an initial sync and a subsequent edit", async () => {
  let release;
  const firstWrite = new Promise((resolve) => { release = resolve; });
  const app = createAccountApp({
    remote: null,
    save: async () => { if (app.writes.length === 1) await firstWrite; },
  });
  const activation = vm.runInContext('activateAccount({ id: "user-1" }, { bootstrap: true })', app.context);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(app.writes.length, 1);
  vm.runInContext('state.goals.calories = 1800; saveState()', app.context);
  const nextWrite = vm.runInContext("queueAccountSync()", app.context);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(app.writes.length, 1);
  release();
  await Promise.all([activation, nextWrite]);
  assert.equal(app.writes.length, 2);
  assert.equal(app.writes[1][1], "new-revision");
  assert.equal(app.writes[1][0].goals.calories, 1800);
  vm.runInContext("clearTimeout(cloudSyncTimer)", app.context);
});

test("keeps guest entries for retry after an initial offline sign-in", async () => {
  let online = false;
  const app = createAccountApp({
    get: async () => { if (!online) throw new Error("offline"); return null; },
  });
  const guest = { entries: [{ id: "guest", date: app.date }], goals: {}, profile: null };
  app.context.guest = guest;
  assert.equal(await vm.runInContext('activateAccount({ id: "user-1" }, { guestData: guest })', app.context), false);
  online = true;
  assert.equal(await vm.runInContext('activateAccount({ id: "user-1" }, { bootstrap: true })', app.context), true);
  assert.equal(app.writes[0][0].entries[0].id, "guest");
  assert.deepEqual(JSON.parse(app.stored.get("macromate.v2.account.user-1.sync")).importedGuestIds, ["guest"]);
});

test("imports guest history without deleting it from guest storage", async () => {
  const guest = { entries: [{ id: "guest-old", date: "2000-01-01" }], goals: {}, profile: null };
  const app = createAccountApp({ guest, remote: { revision: "same", entries: [], goals: {}, profile: null } });
  vm.runInContext('state.entries = [{ id: "guest-today", date: state.date }]', app.context);
  assert.equal(await vm.runInContext('activateAccount({ id: "user-1" }, { guestData: JSON.parse(serializedState()) })', app.context), true);
  assert.deepEqual(Array.from(app.writes[0][0].entries, (entry) => entry.id), ["guest-old", "guest-today"]);
  assert.deepEqual(JSON.parse(app.stored.get("macromate.v2.guest")).entries.map((entry) => entry.id), ["guest-old", "guest-today"]);
});

test("retains guest history on offline activation with an existing account cache", async () => {
  let online = false;
  const guest = { entries: [{ id: "guest-old", date: "2000-01-01" }], goals: {}, profile: null };
  const app = createAccountApp({
    guest,
    cache: { entries: [{ id: "account-old", date: "1999-01-01" }] },
    info: { revision: "same", dirty: false, importedGuestIds: [], pendingGuestIds: [] },
    get: async () => {
      if (!online) throw new Error("offline");
      return { revision: "same", entries: [{ id: "account-old", date: "1999-01-01" }], goals: {}, profile: null };
    },
  });
  vm.runInContext('state.entries = [{ id: "guest-today", date: state.date }]', app.context);
  assert.equal(await vm.runInContext('activateAccount({ id: "user-1" }, { guestData: JSON.parse(serializedState()) })', app.context), false);
  online = true;
  assert.equal(await vm.runInContext('activateAccount({ id: "user-1" }, { bootstrap: true })', app.context), true);
  assert.deepEqual(Array.from(app.writes[0][0].entries, (entry) => entry.id), ["account-old", "guest-old", "guest-today"]);
  assert.deepEqual(JSON.parse(app.stored.get("macromate.v2.guest")).entries.map((entry) => entry.id), ["guest-old", "guest-today"]);
});

test("rolls over at midnight before adding food and retains the previous day", () => {
  const app = createAccountApp({});
  let now = new Date(2026, 1, 1, 23, 59).getTime();
  app.context.Date = class extends Date {
    constructor(...args) { super(...(args.length ? args : [now])); }
  };
  vm.runInContext(`
    state.date = getLocalDateKey(new Date());
    state.entries = [{ id: "yesterday", date: state.date }];
  `, app.context);
  now = new Date(2026, 1, 2, 0, 1).getTime();
  vm.runInContext('addEntry({ name: "Breakfast", calories: 100, protein: 1, carbs: 2, fat: 3 }, 100)', app.context);
  assert.equal(vm.runInContext("state.date", app.context), "2026-02-02");
  assert.equal(vm.runInContext("state.entries[0].date", app.context), "2026-02-02");
  const saved = JSON.parse(app.stored.get("macromate.v2.guest"));
  assert.deepEqual(saved.entries.map((entry) => [entry.id, entry.date]), [
    ["yesterday", "2026-02-01"],
    ["new-revision", "2026-02-02"],
  ]);
});

test("date refresh preserves earlier account entries for the next sync", async () => {
  const app = createAccountApp({ remote: { revision: "same", entries: [], goals: {}, profile: null } });
  await vm.runInContext('activateAccount({ id: "user-1" }, { bootstrap: true })', app.context);
  vm.runInContext(`
    state.date = "2000-01-01";
    state.entries = [{ id: "earlier", date: state.date }];
    refreshDate();
  `, app.context);
  await vm.runInContext("queueAccountSync()", app.context);
  assert.equal(app.writes[0][0].entries[0].id, "earlier");
  assert.equal(app.writes[0][0].entries[0].date, "2000-01-01");
  assert.equal(vm.runInContext("state.entries.length", app.context), 0);
  vm.runInContext("clearTimeout(cloudSyncTimer)", app.context);
});
