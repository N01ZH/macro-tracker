"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");
const goalTargets = require("../goal-targets.js");

function createApp() {
  const elements = new Map();
  const stored = new Map();
  const themeColor = { content: "" };
  const element = () => ({
    hidden: false, disabled: false, textContent: "", value: "", handlers: {},
    addEventListener(type, handler) { this.handlers[type] = handler; },
    focus() {}, reportValidity: () => true,
  });
  const get = (id) => {
    if (!elements.has(id)) elements.set(id, element());
    return elements.get(id);
  };
  get("goals-form").elements = Object.fromEntries(["calories", "protein", "carbs", "fat"].map((key) => [key, element()]));
  get("weight-form").elements = { weightKg: element() };
  get("goal-setup-form").values = {
    birthDate: "1990-01-01", sex: "male", heightCm: "180", weightKg: "80",
    activityLevel: "moderate", trainingType: "strength", weightGoal: "maintain",
  };
  const context = vm.createContext({
    window: { MacroMateSupabase: { peekSession: () => null }, MacroMateGoalTargets: goalTargets },
    localStorage: { getItem: (key) => stored.get(key) || null, setItem: (key, value) => stored.set(key, value) },
    document: { getElementById: get, documentElement: { dataset: {} }, querySelector: () => themeColor },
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
    ['byId("change-goals").addEventListener', "for (const allergen of ALLERGENS)"],
    ['byId("change-weight").addEventListener', 'document.querySelectorAll("[data-close]")'],
    ['byId("goals-form").addEventListener', 'byId("account-auth-form").addEventListener'],
    ['byId("goal-setup-form").addEventListener', 'byId("food-list").addEventListener'],
  ];
  for (const [start, end] of sections) {
    const from = source.indexOf(start);
    vm.runInContext(source.slice(from, source.indexOf(end, from)), context);
  }
  return { context, get, stored };
}

function trigger(element, type) {
  element.handlers[type]({ preventDefault() {}, currentTarget: element });
}

test("daily goals stay locked until changed and cancel restores values", () => {
  const app = createApp();
  vm.runInContext("resetGoalsForm()", app.context);
  assert.equal(app.get("goals-fields").disabled, true);
  trigger(app.get("change-goals"), "click");
  app.get("goals-form").elements.calories.value = "2500";
  trigger(app.get("cancel-goals"), "click");
  assert.equal(app.get("goals-fields").disabled, true);
  assert.equal(app.get("goals-form").elements.calories.value, 2000);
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

test("existing and new theme preferences survive initialization", () => {
  const app = createApp();
  for (const theme of ["light", "dark", "gray", "girly"]) {
    app.stored.set("macromate.theme", theme);
    vm.runInContext("initializeTheme()", app.context);
    assert.equal(app.context.document.documentElement.dataset.theme, theme);
    assert.equal(app.get("theme-select").value, theme);
  }
});

test("weight updates recompute goals and retain allergy preferences", () => {
  const app = createApp();
  vm.runInContext(`state.profile = { birthDate:"1990-01-01", sex:"male", heightCm:180,
    weightKg:80, activityLevel:"moderate", trainingType:"strength", weightGoal:"maintain",
    allergies:["milk"] }`, app.context);
  trigger(app.get("change-weight"), "click");
  app.get("weight-form").elements.weightKg.value = "90";
  trigger(app.get("weight-form"), "submit");
  assert.equal(vm.runInContext("state.profile.weightKg", app.context), 90);
  assert.equal(vm.runInContext("state.goals.protein", app.context), 144);
  assert.equal(vm.runInContext("state.profile.allergies[0]", app.context), "milk");
});

test("saving or skipping profile setup preserves allergies", () => {
  const app = createApp();
  vm.runInContext('state.profile = { allergies: ["peanuts"] }', app.context);
  trigger(app.get("goal-setup-form"), "submit");
  assert.equal(vm.runInContext("state.profile.allergies[0]", app.context), "peanuts");
  trigger(app.get("skip-goal-setup"), "click");
  assert.equal(vm.runInContext("state.profile.allergies[0]", app.context), "peanuts");
});
