"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");
const goalTargets = require("../goal-targets.js");
const mealTools = require("../meal-tools.js");

function createApp() {
  const elements = new Map();
  const stored = new Map();
  const themeColor = { content: "" };
  const themes = ["light", "girly", "plain"].map((value) => ({ value, checked: false }));
  const allergies = ["milk", "peanuts"].map((value) => ({ value, checked: false }));
  const element = () => ({
    hidden: false, disabled: false, textContent: "", value: "", handlers: {}, children: [],
    classList: { toggle() {} },
    setAttribute() {}, getAttribute: () => null,
    addEventListener(type, handler) { this.handlers[type] = handler; },
    append(...children) { this.children.push(...children); },
    focus() {}, reportValidity: () => true,
  });
  const get = (id) => {
    if (!elements.has(id)) elements.set(id, element());
    return elements.get(id);
  };
  get("goals-form").elements = Object.fromEntries(["calories", "protein", "carbs", "fat"].map((key) => [key, element()]));
  get("weight-form").elements = { weightKg: element(), targetWeightKg: element() };
  get("allergy-options").querySelectorAll = (selector) => selector === "input:checked" ? allergies.filter((input) => input.checked) : allergies;
  get("goal-setup-form").values = {
    birthDate: "1990-01-01", sex: "male", heightCm: "180", weightKg: "80",
    activityLevel: "moderate", trainingType: "strength", targetWeightKg: "80",
  };
  const context = vm.createContext({
    window: { MacroMateSupabase: { peekSession: () => null }, MacroMateGoalTargets: goalTargets, MacroTrackerMealTools: mealTools },
    localStorage: { getItem: (key) => stored.get(key) || null, setItem: (key, value) => stored.set(key, value) },
    document: { getElementById: get, createElement: element, documentElement: { dataset: {} }, querySelector: () => themeColor, querySelectorAll: () => themes },
    FormData: class {
      constructor(form) { this.values = form.values; }
      [Symbol.iterator]() { return Object.entries(this.values)[Symbol.iterator](); }
    },
    Date, Intl, console, setTimeout, clearTimeout,
  });
  const source = fs.readFileSync(path.join(__dirname, "../app.js"), "utf8");
  vm.runInContext(source.slice(0, source.indexOf('byId("add-food-button").addEventListener')), context);
  vm.runInContext("saveState = () => {}; render = () => {}; renderGoalSetupForm = () => {}; showToast = () => {}; setAccountMessage = () => {}; closeModal = () => {};", context);
  const sections = [
    ['byId("change-country").addEventListener', 'document.querySelectorAll("[data-settings-tab]")'],
    ['byId("change-goals").addEventListener', "for (const allergen of ALLERGENS)"],
    ['byId("change-allergies").addEventListener', 'byId("change-weight").addEventListener'],
    ['byId("change-weight").addEventListener', 'document.querySelectorAll("[data-close]")'],
    ['byId("goals-form").addEventListener', 'byId("account-auth-form").addEventListener'],
    ['byId("goal-setup-form").addEventListener("submit"', 'byId("food-list").addEventListener'],
  ];
  for (const [start, end] of sections) {
    const from = source.indexOf(start);
    vm.runInContext(source.slice(from, source.indexOf(end, from)), context);
  }
  return { context, get, elements, stored, themes, allergies };
}

function trigger(element, type, target = element) {
  element.handlers[type]({ preventDefault() {}, currentTarget: element, target });
}

test("recovery callbacks open the account reset form and focus the password input", () => {
  const app = createApp();
  let focused = false;
  const tabs = ["appearance", "account"].map((name) => ({
    dataset: { settingsTab: name }, classList: { toggle() {} }, setAttribute() {},
  }));
  const panels = ["appearance", "account"].map((name) => ({
    dataset: { settingsPanel: name }, hidden: false,
  }));
  app.context.document.querySelectorAll = (selector) => {
    if (selector === "[data-settings-tab]") return tabs;
    if (selector === "[data-settings-panel]") return panels;
    return [];
  };
  app.get("settings-modal").querySelector = () => ({ focus() {} });
  app.get("password-reset-form").querySelector = () => ({ focus() { focused = true; } });
  app.context.window.MacroMateSupabase = { getCallbackError: () => "", peekSession: () => ({ type: "recovery" }) };
  vm.runInContext("showAuthCallbackResult()", app.context);
  assert.equal(app.get("settings-modal").hidden, false);
  assert.equal(panels[0].hidden, true);
  assert.equal(panels[1].hidden, false);
  assert.equal(app.get("account-login-panel").hidden, true);
  assert.equal(app.get("account-reset-panel").hidden, false);
  assert.equal(focused, true);
});

test("failed account callbacks show their error in the account dialog", () => {
  const app = createApp();
  app.context.window.MacroMateSupabase = { getCallbackError: () => "Link expired", peekSession: () => null };
  vm.runInContext(`globalThis.callbackActions = [];
    selectSettingsTab = (name) => callbackActions.push(["tab", name]);
    showAccountAuthPanel = (name) => callbackActions.push(["panel", name]);
    setAccountMessage = (message, isError) => callbackActions.push(["message", message, isError]);
    showModal = () => callbackActions.push(["modal"]);
    showAuthCallbackResult();`, app.context);
  assert.deepEqual(JSON.parse(JSON.stringify(app.context.callbackActions)), [
    ["tab", "account"], ["panel", "signin"], ["message", "Link expired", true], ["modal"],
  ]);
});

test("daily goals stay locked until changed and cancel restores values", () => {
  const app = createApp();
  vm.runInContext("resetGoalsForm()", app.context);
  assert.equal(app.get("goals-fields").disabled, true);
  assert.equal(app.get("goals-summary").hidden, false);
  assert.equal(app.get("summary-calories").textContent, "2,000");
  trigger(app.get("change-goals"), "click");
  assert.equal(app.get("goals-summary").hidden, true);
  app.get("goals-form").elements.calories.value = "2500";
  trigger(app.get("cancel-goals"), "click");
  assert.equal(app.get("goals-fields").disabled, true);
  assert.equal(app.get("goals-form").elements.calories.value, 2000);
});

test("allergies change, cancel, and save restore summaries and rerender", () => {
  const app = createApp();
  vm.runInContext('state.profile = { allergies: ["milk"] }; render = () => { globalThis.renders = (globalThis.renders || 0) + 1; }; renderAllergySettings()', app.context);
  assert.equal(app.get("allergy-summary").textContent, "Milk");
  trigger(app.get("change-allergies"), "click");
  app.allergies[0].checked = false;
  app.allergies[1].checked = true;
  trigger(app.get("cancel-allergies"), "click");
  assert.equal(app.allergies[0].checked, true);
  assert.equal(app.get("allergy-form").hidden, true);
  trigger(app.get("change-allergies"), "click");
  app.allergies[0].checked = false;
  app.allergies[1].checked = true;
  trigger(app.get("allergy-form"), "submit");
  assert.equal(app.get("allergy-summary").textContent, "Peanuts");
  assert.equal(vm.runInContext("state.profile.allergies[0]", app.context), "peanuts");
  assert.equal(app.context.renders, 1);
});

test("country is optional, persists in the profile, and preserves other profile details", () => {
  const app = createApp();
  app.context.document.querySelectorAll = () => [];
  vm.runInContext(`state.profile = { allergies: ["milk"] };
    saveState = () => { persistActiveState(); return true; };
    globalThis.messages = []; showToast = (message) => messages.push(message);
    renderCountrySettings();`, app.context);
  assert.equal(app.get("profile-country").value, "");
  assert.equal(app.get("profile-form").hidden, true);
  assert.equal(app.get("change-country").textContent, "Set country");
  trigger(app.get("change-country"), "click");
  assert.equal(app.get("profile-form").hidden, false);
  assert.ok(app.get("country-suggestions").children.some((option) => option.value === "Sweden"));
  assert.ok(app.get("country-suggestions").children.some((option) => option.value === "United States"));
  const count = app.get("country-suggestions").children.length;
  app.get("profile-country").value = "  Sweden  ";
  trigger(app.get("profile-form"), "submit");
  assert.equal(app.get("profile-country").value, "Sweden");
  assert.equal(app.get("country-summary").textContent, "Sweden");
  assert.equal(app.get("profile-form").hidden, true);
  assert.equal(app.get("change-country").textContent, "Change country");
  assert.equal(vm.runInContext('loadState("macromate.v2.guest").profile.country', app.context), "Sweden");
  assert.equal(vm.runInContext('loadState("macromate.v2.guest").profile.allergies[0]', app.context), "milk");
  assert.equal(app.context.messages[0], "Country saved.");
  trigger(app.get("change-country"), "click");
  assert.equal(app.get("country-suggestions").children.length, count);
  app.get("profile-country").value = "Norway";
  trigger(app.get("cancel-country"), "click");
  assert.equal(app.get("country-summary").textContent, "Sweden");
  assert.equal(app.get("profile-form").hidden, true);
  trigger(app.get("change-country"), "click");
  app.get("profile-country").value = "";
  trigger(app.get("profile-form"), "submit");
  assert.equal(vm.runInContext('loadState("macromate.v2.guest").profile.country', app.context), "");
});

test("signed-in account actions follow sign-in state without hiding guest country settings", () => {
  const app = createApp();
  app.context.window.MacroMateSupabase.isConfigured = () => true;
  vm.runInContext("renderAccountPanel()", app.context);
  assert.equal(app.get("account-signed-out").hidden, false);
  assert.equal(app.get("account-signed-in").hidden, true);
  assert.equal(app.get("account-signed-in-actions").hidden, true);
  assert.equal(app.get("sync-tools").hidden, true);
  vm.runInContext('currentUser = { id: "user-1" }; renderAccountPanel()', app.context);
  assert.equal(app.get("account-signed-out").hidden, true);
  assert.equal(app.get("account-signed-in").hidden, false);
  assert.equal(app.get("account-signed-in-actions").hidden, false);
  assert.equal(app.get("sync-tools").hidden, false);
});

test("a failed country save remains editable and does not show success", () => {
  const app = createApp();
  vm.runInContext(`state.profile = { country: "Sweden" }; saveState = () => false;
    globalThis.messages = []; showToast = (message) => messages.push(message);
    renderCountrySettings();`, app.context);
  trigger(app.get("change-country"), "click");
  app.get("profile-country").value = "Norway";
  trigger(app.get("profile-form"), "submit");
  assert.equal(app.get("profile-form").hidden, false);
  assert.equal(app.context.messages.length, 0);
  trigger(app.get("cancel-country"), "click");
  assert.equal(app.get("country-summary").textContent, "Sweden");
  assert.equal(vm.runInContext("state.profile.country", app.context), "Sweden");
});

test("switching accounts refreshes and locks the displayed country", () => {
  const app = createApp();
  vm.runInContext('state.profile = { country: "Sweden" }; renderCountrySettings();', app.context);
  trigger(app.get("change-country"), "click");
  app.get("profile-country").value = "Unfinished edit";
  app.get("settings-modal").hidden = false;
  vm.runInContext('applyState({ profile: { country: "Norway" }, entries: [], goals: {} })', app.context);
  assert.equal(app.get("country-summary").textContent, "Norway");
  assert.equal(app.get("profile-country").value, "Norway");
  assert.equal(app.get("profile-form").hidden, true);
});

test("saving edited daily goals locks the form", () => {
  const app = createApp();
  vm.runInContext("resetGoalsForm()", app.context);
  trigger(app.get("change-goals"), "click");
  app.get("goals-form").elements.calories.value = "2500";
  trigger(app.get("goals-form"), "submit");
  assert.equal(vm.runInContext("state.goals.calories", app.context), 2500);
  assert.equal(app.get("goals-fields").disabled, true);
});

test("sign-out is blocked when unsaved device changes cannot be persisted", async () => {
  const app = createApp();
  app.context.window.MacroMateSupabase.signOut = async () => { app.context.signedOut = true; };
  vm.runInContext(`currentUser = { id: "user-1" }; storageWriteFailed = true;
    saveState = () => false; globalThis.signoutMessage = "";
    setAccountMessage = (message) => { signoutMessage = message; };`, app.context);
  const source = fs.readFileSync(path.join(__dirname, "../app.js"), "utf8");
  const start = source.indexOf('byId("signout-button").addEventListener');
  const end = source.indexOf("async function cloudSyncNowBeforeSignout", start);
  vm.runInContext(source.slice(start, end), app.context);
  await app.get("signout-button").handlers.click();
  assert.equal(app.context.signedOut, undefined);
  assert.match(app.context.signoutMessage, /not saved/i);
  assert.equal(app.get("signout-button").disabled, false);
  assert.equal(vm.runInContext("currentUser.id", app.context), "user-1");
});

function createMainTabs({ unlocked = true } = {}) {
  const app = createApp();
  const tabs = ["today", "meals", "analytics", "goals", "chatgpt"].map((name) => ({
    dataset: { mainTab: name }, attributes: {}, classList: { toggle() {} },
    setAttribute(name, value) { this.attributes[name] = value; },
    getAttribute(name) { return this.attributes[name] ?? null; },
    addEventListener(type, handler) { this[type] = handler; },
    focus() { app.context.document.activeElement = this; },
  }));
  const panels = ["today", "meals", "analytics", "goals", "chatgpt"].map((name) => {
    const panel = app.get(`${name}-panel`);
    panel.dataset = { mainPanel: name };
    panel.hidden = name !== "today";
    return panel;
  });
  app.context.document.querySelectorAll = (selector) => selector === "[data-main-tab]" ? tabs : panels;
  vm.runInContext(`resetGoalsForm = () => { globalThis.resetCalled = true; };
    renderGoalSetupForm = () => { globalThis.profileRendered = true; };
    refreshAccountInBackground = () => { globalThis.refreshCalled = true; };
    renderAnalytics = () => { globalThis.analyticsRendered = true; };
    globalThis.toasts = []; showToast = (message) => toasts.push(message);
    selectSettingsTab = renderAccountPanel = renderCountrySettings = showModal = () => { globalThis.settingsOpened = true; };`, app.context);
  if (unlocked) vm.runInContext('tabLockReason = () => "";', app.context);
  tabs.forEach((tab) => app.elements.set(`main-tab-${tab.dataset.mainTab}`, tab));
  const source = fs.readFileSync(path.join(__dirname, "../app.js"), "utf8");
  app.context.document.addEventListener ||= () => {};
  const start = source.indexOf("function selectMainTab(tab) {");
  const end = source.indexOf('document.querySelectorAll("[data-analytics-range]")', start);
  vm.runInContext(source.slice(start, end), app.context);
  return { app, tabs, panels };
}

test("the Goals main tab opens the goal editor and resumes sync when leaving", () => {
  const { app, tabs } = createMainTabs();
  tabs[3].click();
  assert.equal(app.get("goals-panel").hidden, false);
  assert.equal(app.get("today-panel").hidden, true);
  assert.equal(app.context.resetCalled, true);
  assert.equal(app.context.profileRendered, true);
  tabs[0].click();
  assert.equal(app.get("goals-panel").hidden, true);
  assert.equal(app.context.refreshCalled, true);
});

test("analytics opens on the standard view after using Ultra macro", () => {
  const { app, tabs } = createMainTabs();
  tabs[2].click();
  trigger(app.get("analytics-ultra-button"), "click");
  assert.equal(app.get("analytics-ultra-view").hidden, false);
  assert.equal(app.get("analytics-standard-view").hidden, true);
  tabs[0].click();
  tabs[2].click();
  assert.equal(app.get("analytics-ultra-view").hidden, true);
  assert.equal(app.get("analytics-standard-view").hidden, false);
});

test("main tab keys wrap, focus and activate tabs with their panels", () => {
  const { app, tabs, panels } = createMainTabs();
  function press(from, key, expected) {
    let prevented = false;
    tabs[from].keydown({ key, preventDefault() { prevented = true; } });
    assert.equal(prevented, true);
    assert.equal(app.context.document.activeElement, tabs[expected]);
    tabs.forEach((tab, index) => {
      assert.equal(tab.attributes["aria-selected"], String(index === expected));
      assert.equal(tab.tabIndex, index === expected ? 0 : -1);
      assert.equal(panels[index].hidden, index !== expected);
    });
  }
  press(0, "ArrowLeft", 4);
  press(4, "ArrowRight", 0);
  press(0, "ArrowRight", 1);
  press(1, "ArrowRight", 2);
  assert.equal(app.context.analyticsRendered, true);
  press(2, "ArrowRight", 3);
  assert.equal(app.context.resetCalled, true);
  press(3, "ArrowRight", 4);
  assert.equal(app.context.refreshCalled, true);
  press(3, "Home", 0);
  press(0, "End", 4);
  let prevented = false;
  tabs[4].keydown({ key: "Tab", preventDefault() { prevented = true; } });
  assert.equal(prevented, false);
  assert.equal(app.context.document.activeElement, tabs[4]);
});

test("Meals needs sign-in and ChatGPT needs a paid role; locked tabs do not open", () => {
  const { app, tabs, panels } = createMainTabs({ unlocked: false });
  vm.runInContext("updateTabLocks()", app.context);
  assert.equal(app.get("meals-tab-lock").hidden, false);
  assert.equal(app.get("chatgpt-tab-lock").hidden, false);
  tabs[1].click();
  tabs[4].click();
  assert.equal(panels[0].hidden, false);
  assert.equal(panels[1].hidden, true);
  assert.equal(panels[4].hidden, true);
  assert.match(app.context.toasts[0], /sign in/i);
  assert.equal(app.context.settingsOpened, true);

  vm.runInContext('currentUser = { id: "user-1" }; rewards = { role: () => "free" }; updateTabLocks();', app.context);
  assert.equal(app.get("meals-tab-lock").hidden, true);
  assert.equal(app.get("chatgpt-tab-lock").hidden, false);
  tabs[1].click();
  assert.equal(panels[1].hidden, false);
  tabs[4].click();
  assert.equal(panels[4].hidden, true);
  assert.match(app.context.toasts.at(-1), /part of Plus/);

  for (const role of ["goat", "ultra_instinkt"]) {
    vm.runInContext(`rewards = { role: () => "${role}" }; updateTabLocks();`, app.context);
    assert.equal(app.get("chatgpt-tab-lock").hidden, true);
  }
  // An active test period unlocks Plus for a free account until it ends.
  vm.runInContext('rewards = { role: () => "free", plus: () => true }; updateTabLocks();', app.context);
  assert.equal(app.get("chatgpt-tab-lock").hidden, true);
  tabs[4].click();
  assert.equal(panels[4].hidden, false);
  vm.runInContext('rewards = { role: () => "free" }; updateTabLocks();', app.context);
  assert.equal(panels[4].hidden, true, "losing access leaves the locked tab");
  assert.equal(panels[0].hidden, false);
});

test("theme preferences survive initialization and removed themes migrate safely", () => {
  const app = createApp();
  for (const theme of ["light", "dark", "gray", "girly", "plain"]) {
    app.stored.set("macromate.theme", theme);
    vm.runInContext("initializeTheme()", app.context);
    const expected = ["dark", "gray"].includes(theme) ? "light" : theme;
    assert.equal(app.context.document.documentElement.dataset.theme, expected);
    assert.equal(app.stored.get("macromate.theme"), expected);
    assert.deepEqual(app.themes.filter((input) => input.checked).map((input) => input.value), [expected]);
  }
});

test("saving a goal profile does not change appearance", () => {
  const app = createApp();
  const form = app.get("goal-setup-form");
  vm.runInContext('setTheme("plain")', app.context);
  trigger(form, "submit");
  assert.equal(vm.runInContext("state.profile.sex", app.context), "male");
  assert.equal(app.context.document.documentElement.dataset.theme, "plain");
  vm.runInContext("initializeTheme()", app.context);
  assert.equal(app.context.document.documentElement.dataset.theme, "plain");
});

test("logging a weigh-in recalculates personalized goals and preserves profile preferences", () => {
  const app = createApp();
  vm.runInContext(`state.profile = { birthDate:"1990-01-01", sex:"male", heightCm:180,
    weightKg:80, activityLevel:"moderate", trainingType:"strength", targetWeightKg:80,
    allergies:["milk"] }`, app.context);
  trigger(app.get("change-weight"), "click");
  app.get("weight-form").elements.weightKg.value = "90";
  app.get("weight-form").elements.targetWeightKg.value = "75";
  trigger(app.get("weight-form"), "submit");
  assert.equal(vm.runInContext("state.profile.weightKg", app.context), 90);
  assert.equal(vm.runInContext("state.goals.protein", app.context), 180);
  assert.equal(vm.runInContext("state.profile.targetWeightKg", app.context), 75);
  assert.equal(vm.runInContext("state.profile.weightHistory[state.date]", app.context), 90);
  assert.equal(vm.runInContext("state.profile.allergies[0]", app.context), "milk");
});

test("a weigh-in keeps manual goals when personalized setup was skipped", () => {
  const app = createApp();
  vm.runInContext(`state.goals = { calories: 1800, protein: 120, carbs: 200, fat: 60 };
    state.profile = { goalSetupSkipped: true }`, app.context);
  trigger(app.get("change-weight"), "click");
  app.get("weight-form").elements.weightKg.value = "90";
  app.get("weight-form").elements.targetWeightKg.value = "80";
  trigger(app.get("weight-form"), "submit");
  assert.equal(vm.runInContext("state.profile.weightKg", app.context), 90);
  assert.equal(vm.runInContext("state.goals.protein", app.context), 120);
  assert.equal(vm.runInContext("state.profile.weightHistory[state.date]", app.context), 90);
});

test("editing only the target on an older profile preserves its weight history", () => {
  const app = createApp();
  vm.runInContext(`state.profile = { birthDate:"1990-01-01", sex:"male", heightCm:180,
    weightKg:80, activityLevel:"moderate", trainingType:"strength",
    weightHistory: { "2020-01-01": 80 } }`, app.context);
  trigger(app.get("change-weight"), "click");
  assert.equal(app.get("weight-form").elements.targetWeightKg.value, "");
  app.get("weight-form").elements.targetWeightKg.value = "75";
  trigger(app.get("weight-form"), "submit");
  assert.equal(vm.runInContext("state.profile.targetWeightKg", app.context), 75);
  assert.deepEqual(JSON.parse(vm.runInContext("JSON.stringify(state.profile.weightHistory)", app.context)), { "2020-01-01": 80 });
});

test("saving or skipping profile setup preserves allergies", () => {
  const app = createApp();
  vm.runInContext('state.profile = { allergies: ["peanuts"] }', app.context);
  trigger(app.get("goal-setup-form"), "submit");
  assert.equal(vm.runInContext("state.profile.allergies[0]", app.context), "peanuts");
  assert.equal(vm.runInContext("state.profile.targetWeightKg", app.context), 80);
  assert.equal(vm.runInContext("state.profile.weightHistory[state.date]", app.context), 80);
  trigger(app.get("skip-goal-setup"), "click");
  assert.equal(vm.runInContext("state.profile.allergies[0]", app.context), "peanuts");
});

test("the Plus test period is announced once when it starts and once when it ends", () => {
  const app = createApp();
  vm.runInContext(`currentUser = { id: "user-1" }; globalThis.trialEnd = Date.now() + 3600000;
    rewards = { role: () => "free", plus: () => trialEnd > Date.now(), trialEndsAt: () => trialEnd };
    for (const modal of modals) modal.hidden = true;
    globalThis.popups = 0; showModal = () => { popups += 1; };`, app.context);
  vm.runInContext("showPlusTrialNotice(); showPlusTrialNotice();", app.context);
  assert.equal(app.context.popups, 1);
  assert.match(app.get("plus-trial-title").textContent, /testing Plus for 1 day/);
  assert.match(app.get("plus-trial-text").textContent, /free test period, not a subscription/);
  vm.runInContext("trialEnd = Date.now() - 1; showPlusTrialNotice(); showPlusTrialNotice();", app.context);
  assert.equal(app.context.popups, 2);
  assert.match(app.get("plus-trial-title").textContent, /has ended/);
  vm.runInContext('rewards.role = () => "goat"; localStorage.clear?.(); showPlusTrialNotice();', app.context);
  assert.equal(app.context.popups, 2, "paid accounts never see test-period notices");
});