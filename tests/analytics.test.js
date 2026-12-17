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
    navigator: {},
    localStorage: { getItem: () => null, setItem() {} },
    document: {
      getElementById(id) {
        if (!elements.has(id)) elements.set(id, {
          hidden: false, textContent: "", innerHTML: "", value: "", style: {},
          classList: { add() {}, remove() {} },
          setAttribute() {}, focus() { this.focused = true; }, select() { this.selected = true; },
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
  vm.runInContext(`dayProgress = () => 1;
    state.goals.protein = 100;
    state.entries = [{ id: "today", date: "${todayKey}", name: "Collagen drink", amount: 100,
      calories: 100, protein: 80, carbs: 10, fat: 1, proteinQualityOverride: "low" }];
    localPastEntries = [{ id: "yesterday", date: "${yesterdayKey}", name: "Whey shake", amount: 100,
      calories: 120, protein: 120, carbs: 8, fat: 2, proteinQualityOverride: "complete" }];
    analyticsRange = "month";
    analyticsMetric = "protein";
    renderAnalytics();`, app.context);

  assert.match(app.elements.get("analytics-summary").innerHTML, /100 g/);
  assert.match(app.elements.get("analytics-summary").innerHTML, /At expected pace/);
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
    vm.runInContext(`dayProgress = () => 1; state.goals.protein = 100;
      state.entries = [{ id: "today", date: "${date}", name: "Food", amount: 100,
        calories: 100, protein: ${amount}, carbs: 10, fat: 1 }];
      analyticsRange = "week";
      analyticsMetric = "protein";
      renderAnalytics();`, app.context);
    assert.match(app.elements.get("analytics-summary").innerHTML, new RegExp(expected.replace("goal", "expected pace").replaceAll("+", "\\+")));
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

test("weekly chart includes today and compares its goal line to the current pace", () => {
  const app = createAnalyticsApp();
  const today = new Date();
  const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
  app.context.yesterdayKey = localDateKey(yesterday);
  vm.runInContext(`
    state.goals.protein = 100;
    dayProgress = () => 0.5;
    state.entries = [{ id: "today", date: state.date, protein: 10, calories: 0, carbs: 0, fat: 0, proteinQualityOverride: "low" }];
    localPastEntries = [{ id: "yesterday", date: yesterdayKey, protein: 120, calories: 0, carbs: 0, fat: 0, proteinQualityOverride: "complete" }];
    renderAnalytics();`, app.context);
  const chart = app.elements.get("analytics-chart").innerHTML;
  assert.match(chart, /Protein: 120%/);
  assert.match(chart, /Protein: 10%/);
  assert.match(chart, /expected by now: 50% of daily goal/);
  assert.match(chart, /daily goal: 100%/);
  assert.match(chart, />Today</);
  assert.match(app.elements.get("analytics-summary").innerHTML, /65 g/);
  assert.match(app.elements.get("analytics-quality").innerHTML, /10 g flagged/);
});

test("weekly chart includes today when it is the only logged day", () => {
  const app = createAnalyticsApp();
  vm.runInContext(`
    dayProgress = () => 1;
    state.goals.protein = 100;
    state.entries = [{ id: "today", date: state.date, protein: 10, calories: 0, carbs: 0, fat: 0 }];
    renderAnalytics();`, app.context);
  assert.match(app.elements.get("analytics-chart").innerHTML, /Protein: 10%/);
  assert.match(app.elements.get("analytics-summary").innerHTML, /-90% under expected pace/);
});

test("weekly view covers six prior days and today", () => {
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
  assert.match(chart, /Protein: 7%/);
  assert.match(app.elements.get("analytics-summary").innerHTML, /10 g/);
});

test("advice checks all nutrients against time-of-day pace with the daily tolerance", () => {
  const app = createAnalyticsApp();
  vm.runInContext(`state.goals = { calories: 2000, protein: 100, carbs: 200, fat: 60 };
    state.entries = [{ calories: 1000, protein: 20, carbs: 30, fat: 10 }];
    dayProgress = () => 0.5; renderAdvice();`, app.context);
  const advice = app.elements.get("analytics-advice");
  assert.match(advice.innerHTML, /Protein: 30 g behind/);
  assert.match(advice.innerHTML, /Carbohydrates: 70 g behind/);
  assert.match(advice.innerHTML, /Fat: 20 g behind/);
  assert.doesNotMatch(advice.innerHTML, /Calories:.*behind/);
  vm.runInContext(`state.entries = [{ calories: 400, protein: 20, carbs: 40, fat: 12 }];
    dayProgress = () => 0.2; renderAdvice();`, app.context);
  assert.match(advice.innerHTML, /On track/);
  vm.runInContext(`dayProgress = () => 0; state.entries = []; renderAdvice();`, app.context);
  assert.match(advice.innerHTML, /Nothing logged/);
  assert.doesNotMatch(advice.innerHTML, /behind/);
});

test("month view shows today's expected pace even when there is no log today", () => {
  const app = createAnalyticsApp();
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  app.context.yesterdayKey = localDateKey(yesterday);
  vm.runInContext(`localPastEntries = [{ id: "y", date: yesterdayKey, protein: 40 }];
    state.entries = []; analyticsRange = "month"; dayProgress = () => 0.25; renderAnalytics();`, app.context);
  const chart = app.elements.get("analytics-chart").innerHTML;
  assert.match(chart, /no log; expected by now: 25% of daily goal/);
  assert.match(chart, />Today</);
});

test("averages compare today's partial intake with today's partial goal", () => {
  const app = createAnalyticsApp();
  vm.runInContext(`state.goals.protein = 100; dayProgress = () => 0.25;
    state.entries = [{ id: "today", date: state.date, protein: 25 }];
    analyticsMetric = "protein"; renderAnalytics();`, app.context);
  assert.match(app.elements.get("analytics-summary").innerHTML, /At expected pace/);
  vm.runInContext(`dayProgress = () => 0; renderAnalytics();`, app.context);
  assert.match(app.elements.get("analytics-summary").innerHTML, /starts at 07:00/);
});

test("ChatGPT summary includes goals and explains when the selected range has no logs", () => {
  const app = createAnalyticsApp();
  vm.runInContext('analyticsRange = "week"; renderAnalytics();', app.context);

  const summary = vm.runInContext("analyticsSummaryText", app.context);
  assert.match(summary, /Week \(/);
  assert.match(summary, /Logged days: 0/);
  assert.match(summary, /no logged-day average \(daily goal: 2,000 kcal\)/);
  assert.match(summary, /days without food entries are excluded/);
  assert.match(summary, /general information, not medical advice/);
});

test("ChatGPT summary averages the selected date range over logged days only", () => {
  const app = createAnalyticsApp();
  const today = new Date();
  const yesterday = localDateKey(new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1));
  const todayKey = localDateKey(today);
  app.context.yesterday = yesterday;
  app.context.todayKey = todayKey;
  vm.runInContext(`
    localPastEntries = [{ id: "yesterday", date: yesterday, name: "Private food name", calories: 100, protein: 10, carbs: 20, fat: 3 }];
    state.entries = [{ id: "today", date: todayKey, name: "Another private food", calories: 300, protein: 30, carbs: 40, fat: 7 }];
    analyticsRange = "week";
    renderAnalytics();`, app.context);
  assert.match(vm.runInContext("analyticsSummaryText", app.context), /Logged days: 2/);
  assert.match(vm.runInContext("analyticsSummaryText", app.context), /Calories: 200 kcal\/day .*10% of goal/);

  vm.runInContext('analyticsRange = "month"; renderAnalytics();', app.context);
  assert.match(vm.runInContext("analyticsSummaryText", app.context), /Month \(/);
  assert.match(vm.runInContext("analyticsSummaryText", app.context), /Logged days: 2/);
  assert.match(vm.runInContext("analyticsSummaryText", app.context), /Calories: 200 kcal\/day .*10% of goal/);
  assert.doesNotMatch(vm.runInContext("analyticsSummaryText", app.context), /Private food/);
});

test("clipboard failure reveals and selects the manual-copy summary", async () => {
  const app = createAnalyticsApp();
  vm.runInContext("renderAnalytics();", app.context);
  app.context.navigator.clipboard = { writeText: async () => { throw new Error("denied"); } };

  await vm.runInContext("copyAnalyticsSummary()", app.context);

  const fallback = app.elements.get("analytics-copy-fallback");
  assert.equal(fallback.hidden, false);
  assert.equal(fallback.value, vm.runInContext("analyticsSummaryText", app.context));
  assert.equal(fallback.focused, true);
  assert.equal(fallback.selected, true);
  assert.match(app.elements.get("analytics-copy-status").textContent, /Select and copy/);
});

test("clipboard success confirms the copy and hides the manual fallback", async () => {
  const app = createAnalyticsApp();
  vm.runInContext("renderAnalytics();", app.context);
  let copied = "";
  app.context.navigator.clipboard = { writeText: async (text) => { copied = text; } };

  await vm.runInContext("copyAnalyticsSummary()", app.context);

  assert.equal(copied, vm.runInContext("analyticsSummaryText", app.context));
  assert.equal(app.elements.get("analytics-copy-fallback").hidden, true);
  assert.equal(app.elements.get("analytics-copy-label").hidden, true);
  assert.equal(app.elements.get("toast").textContent, "Summary copied. Paste it into ChatGPT.");
});
