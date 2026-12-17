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
    analyticsRange = "month";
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

test("combined chart shows four nutrients and starts on account creation day", () => {
  const app = createAnalyticsApp();
  const today = new Date();
  const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1, 12);
  const dayBefore = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 2, 12);
  app.context.createdAt = yesterday.toISOString();
  app.context.beforeKey = localDateKey(dayBefore);
  app.context.todayKey = localDateKey(today);
  vm.runInContext(`
    currentUser = { id: "new-user", created_at: createdAt };
    localPastEntries = [{ id: "imported", date: beforeKey, calories: 100, protein: 2, carbs: 3, fat: 4 }];
    state.entries = [{ id: "today", date: todayKey, calories: 100, protein: 2, carbs: 3, fat: 4 }];
    renderAnalytics();`, app.context);
  const chart = app.elements.get("analytics-chart").innerHTML;
  assert.equal((chart.match(/class="chart-column"/g) || []).length, 2);
  for (const metric of ["calories", "protein", "carbs", "fat"]) assert.match(chart, new RegExp(`chart-bar-${metric}`));
  assert.equal(app.elements.get("analytics-chart-title").textContent, "Daily nutrition");
  assert.match(app.elements.get("analytics-summary").innerHTML, /Days with food logged<\/span><strong>1/);
});

test("an account with no logs still shows its start day", () => {
  const app = createAnalyticsApp();
  app.context.createdAt = new Date().toISOString();
  vm.runInContext('currentUser = { id: "new-user", created_at: createdAt }; renderAnalytics();', app.context);
  const chart = app.elements.get("analytics-chart").innerHTML;
  assert.equal((chart.match(/class="chart-column"/g) || []).length, 1);
  assert.match(chart, /no log/);
});

test("weekly chart and averages exclude today when a completed day is logged", () => {
  const app = createAnalyticsApp();
  const today = new Date();
  const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
  app.context.yesterdayKey = localDateKey(yesterday);
  vm.runInContext(`
    state.goals.protein = 100;
    state.entries = [{ id: "today", date: state.date, protein: 10, calories: 0, carbs: 0, fat: 0, proteinQualityOverride: "low" }];
    localPastEntries = [{ id: "yesterday", date: yesterdayKey, protein: 120, calories: 0, carbs: 0, fat: 0, proteinQualityOverride: "complete" }];
    renderAnalytics();`, app.context);
  const chart = app.elements.get("analytics-chart").innerHTML;
  assert.match(chart, /Protein: 120%/);
  assert.doesNotMatch(chart, /Protein: 10%/);
  assert.match(app.elements.get("analytics-summary").innerHTML, /\+20% over goal/);
  assert.match(app.elements.get("analytics-quality").innerHTML, /0 g flagged/);
});

test("weekly chart includes today when it is the only logged day", () => {
  const app = createAnalyticsApp();
  vm.runInContext(`
    state.goals.protein = 100;
    state.entries = [{ id: "today", date: state.date, protein: 10, calories: 0, carbs: 0, fat: 0 }];
    renderAnalytics();`, app.context);
  assert.match(app.elements.get("analytics-chart").innerHTML, /Protein: 10%/);
  assert.match(app.elements.get("analytics-summary").innerHTML, /-90% under goal/);
});

test("weekly view includes the seventh completed day and excludes today", () => {
  const app = createAnalyticsApp();
  const today = new Date();
  app.context.weekAgo = localDateKey(new Date(today.getFullYear(), today.getMonth(), today.getDate() - 7));
  vm.runInContext(`
    currentUser = { id: "account", created_at: "2000-01-01T12:00:00Z" };
    localPastEntries = [{ id: "last-week", date: weekAgo, protein: 100, calories: 0, carbs: 0, fat: 0 }];
    state.entries = [{ id: "today", date: state.date, protein: 10, calories: 0, carbs: 0, fat: 0 }];
    renderAnalytics();`, app.context);
  const chart = app.elements.get("analytics-chart").innerHTML;
  assert.equal((chart.match(/class="chart-column"/g) || []).length, 7);
  assert.doesNotMatch(chart, /Protein: 7%/);
  assert.match(app.elements.get("analytics-summary").innerHTML, /100 g/);
});
