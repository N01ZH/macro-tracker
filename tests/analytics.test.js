"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");
const goalTargets = require("../goal-targets.js");
const proteinQuality = require("../protein-quality.js");

function createAnalyticsApp() {
  const elements = new Map();
  const context = vm.createContext({
    window: {
      MacroMateSupabase: { peekSession: () => null },
      MacroMateGoalTargets: goalTargets,
      MacroTrackerProteinQuality: proteinQuality,
    },
    localStorage: { getItem: () => null, setItem() {} },
    document: {
      getElementById(id) {
        if (!elements.has(id)) elements.set(id, {
          hidden: false, textContent: "", innerHTML: "", style: {}, setAttribute() {},
        });
        return elements.get(id);
      },
    },
    Date,
    Intl,
    console,
    setTimeout,
    clearTimeout,
  });
  const source = fs.readFileSync(path.join(__dirname, "../app.js"), "utf8");
  const end = source.indexOf('byId("add-food-button").addEventListener');
  assert.notEqual(end, -1);
  vm.runInContext(source.slice(0, end), context);
  return { context, elements };
}

function localDateKey(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

test("analytics compares average logged-day intake with goals and flags estimated protein quality", () => {
  const app = createAnalyticsApp();
  const today = new Date();
  const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
  const todayKey = localDateKey(today);
  const yesterdayKey = localDateKey(yesterday);
  vm.runInContext(`state.goals.protein = 100;
    state.entries = [{ id: "today", date: "${todayKey}", name: "Collagen drink", amount: 100,
      calories: 100, protein: 80, carbs: 10, fat: 1, proteinQualityOverride: "low" }];
    localPastEntries = [{ id: "yesterday", date: "${yesterdayKey}", name: "Whey shake", amount: 100,
      calories: 120, protein: 120, carbs: 8, fat: 2, proteinQualityOverride: "complete" }];
    analyticsRange = "week";
    analyticsMetric = "protein";
    renderAnalytics();`, app.context);

  assert.match(app.elements.get("analytics-summary").innerHTML, /100 g/);
  assert.match(app.elements.get("analytics-summary").innerHTML, /At goal/);
  assert.match(app.elements.get("analytics-summary").innerHTML, /Days with food logged/);
  assert.match(app.elements.get("analytics-quality").innerHTML, /80 g flagged/);
  assert.match(app.elements.get("analytics-chart").innerHTML, /120%/);
});

test("lifetime analytics labels monthly averages", () => {
  const app = createAnalyticsApp();
  const today = new Date();
  const date = localDateKey(new Date(today.getFullYear(), today.getMonth() - 1, 15));
  vm.runInContext(`state.entries = [{ id: "month", date: "${date}", name: "Oats", amount: 100,
    calories: 200, protein: 10, carbs: 30, fat: 5 }];
    analyticsRange = "lifetime";
    analyticsMetric = "calories";
    renderAnalytics();`, app.context);

  assert.equal(app.elements.get("analytics-chart-title").textContent, "Monthly average calories");
});

test("analytics labels intake percentages above and below the goal", () => {
  const app = createAnalyticsApp();
  const date = localDateKey(new Date());
  for (const [amount, expected] of [[150, "+50% over goal"], [50, "-50% under goal"]]) {
    vm.runInContext(`state.goals.protein = 100;
      state.entries = [{ id: "today", date: "${date}", name: "Food", amount: 100,
        calories: 100, protein: ${amount}, carbs: 10, fat: 1 }];
      analyticsRange = "week";
      analyticsMetric = "protein";
      renderAnalytics();`, app.context);
    assert.match(app.elements.get("analytics-summary").innerHTML, new RegExp(expected.replaceAll("+", "\\+")));
  }
});
