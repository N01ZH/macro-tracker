"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");
const goalTargets = require("../goal-targets.js");
const proteinQuality = require("../protein-quality.js");
const foodData = require("../food-data-central.js");
const mealTools = require("../meal-tools.js");

function createAnalyticsApp() {
  const elements = new Map();
  const context = vm.createContext({
    window: {
      MacroMateSupabase: { peekSession: () => null },
      MacroMateGoalTargets: goalTargets,
      MacroTrackerProteinQuality: proteinQuality,
      MacroFoodDataCentral: foodData,
      MacroTrackerMealTools: mealTools,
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
  vm.runInContext('summaryScope = "week";', context);
  return { context, elements };
}

function localDateKey(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

test("weight chart zooms around one weigh-in and keeps an equal target aligned", () => {
  const { context, elements } = createAnalyticsApp();
  context.window.MacroTrackerLocalization = require("../localization.js");
  vm.runInContext(`state.date = "2026-12-21";
    state.profile = { country: "Sweden", weightKg: 80.5, targetWeightKg: 80.5, weightHistory: { "2026-12-19": 80.5 } };
    renderWeightProgress();`, context);

  const chart = elements.get("weight-progress-chart").innerHTML;
  assert.match(chart, /Startvikt: <strong>80,5 kg<\/strong>/);
  assert.match(chart, /Målvikt: <strong>80,5 kg<\/strong>/);
  assert.match(chart, /Skalan zoomar in på dina loggade vikter/);
  assert.match(chart, /weight-chart-axis"[^>]*><span style="--weight-level:0%">80,25<\/span>/);
  assert.match(chart, /weight-baseline" style="--weight-level:0%"/);
  const [, bar] = chart.match(/weight-column" style="--weight-level:([^"]+)"/);
  assert.ok(parseFloat(bar) > 0 && parseFloat(bar) < 100);
  assert.ok(chart.includes(`weight-target-line" style="--weight-level:${bar}"`));
  assert.match(chart, /weight-bar-track"><span class="weight-bar"><\/span><svg class="weight-start-arrow"/);
  assert.doesNotMatch(chart, /tabindex=/);
  assert.doesNotMatch(chart, /class="weight-trend"/);
  assert.match(elements.get("weight-history-list").innerHTML, /80,5 kg/);
});

test("weight chart joins consecutive bar tops without zooming out to a distant target", () => {
  const { context, elements } = createAnalyticsApp();
  vm.runInContext(`state.date = "2026-12-21";
    state.profile = { targetWeightKg: 65, weightHistory: {
      "2026-12-19": 80.5, "2026-12-20": 80, "2026-12-21": 80.25,
    } }; renderWeightProgress();`, context);

  const chart = elements.get("weight-progress-chart").innerHTML;
  const tops = [...chart.matchAll(/weight-column" style="--weight-level:([\d.]+)%"/g)]
    .map(([, level]) => 100 - Number(level));
  const lines = [...chart.matchAll(/<line x1="0" y1="([\d.]+)" x2="100" y2="([\d.]+)"/g)]
    .map(([, from, to]) => [Number(from), Number(to)]);
  assert.deepEqual(lines, [[tops[0], tops[1]], [tops[1], tops[2]]]);
  assert.ok(Math.max(...tops) - Math.min(...tops) >= 40);
  assert.match(chart, /65 kg<\/strong> \(outside chart range\)/);
  assert.doesNotMatch(chart, /weight-target-line/);
});

test("weight chart keeps all dates and provides a keyboard scroll region for long histories without a target", () => {
  const { context, elements } = createAnalyticsApp();
  vm.runInContext(`state.date = "2026-12-21";
    state.profile = { weightKg: 87, weightHistory: Object.fromEntries(
      Array.from({ length: 20 }, (_, i) => [\`2026-12-\${String(20-i).padStart(2, "0")}\`, 87 + i / 10])) };
    renderWeightProgress();`, context);

  const chart = elements.get("weight-progress-chart").innerHTML;
  assert.match(chart, /role="region" aria-label="Weight history chart"[^>]*tabindex="0"/);
  assert.doesNotMatch(chart, /weight-target-line/);
  assert.equal([...chart.matchAll(/class="weight-column"/g)].length, 20);
  assert.match(chart, /Starting weight: <strong>88.9 kg<\/strong>/);
  const history = elements.get("weight-history-list").innerHTML;
  assert.ok(history.startsWith("<li>Dec 20, 2026 · 87 kg</li>"));
  assert.ok(history.endsWith("<li>Dec 1, 2026 · 88.9 kg</li>"));
});

test("a current weight without a dated weigh-in leaves the chart empty", () => {
  const { context, elements } = createAnalyticsApp();
  vm.runInContext('state.profile = { weightKg: 80, targetWeightKg: 75 }; renderWeightProgress();', context);
  assert.equal(elements.get("weight-progress-chart").textContent, "Log your first weigh-in to start the chart.");
  assert.equal(elements.get("weight-history-details").hidden, true);
  assert.match(elements.get("weight-progress-summary").innerHTML, /Current weight<\/span><strong>80 kg/);
});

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

test("analytics includes known amino acid drinks from today and previous days", () => {
  const app = createAnalyticsApp();
  vm.runInContext(`const yesterday = dateFromKey(state.date);
    yesterday.setDate(yesterday.getDate() - 1);
    state.entries = [
    { id: "today", date: state.date, name: "Pear & Lime", brand: "Wave",
      barcode: "7350160440028", ingredients: "", protein: 19.8 }
  ];
    localPastEntries = [{ id: "yesterday", date: keyFromDate(yesterday), name: "Lemon/Lime",
      brand: "Wave", barcode: "7350160440035", protein: 10 }];
    renderAnalytics();`, app.context);
  assert.match(app.elements.get("analytics-quality").innerHTML, /30 g flagged/);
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

test("ChatGPT summary includes saved profile and food data but excludes account information", () => {
  const app = createAnalyticsApp();
  vm.runInContext(`
    state.profile = { birthDate: "1990-05-01", sex: "female", heightCm: 170, weightKg: 65,
      activityLevel: "moderate", trainingType: "strength", targetWeightKg: 63, weightHistory: { "2019-12-31": 70 },
      allergies: ["milk"], privateAccountData: "do-not-export" };
    currentUser = { id: "private-account-id", email: "private@example.test" };
    localPastEntries = [{ id: "old", date: "2020-01-02", name: "Old food", calories: 100,
      protein: 10, carbs: 20, fat: 3, ingredients: "oats" }];
    state.entries = [{ id: "today", date: state.date, name: "Today's food", calories: 300,
      protein: 30, carbs: 40, fat: 7, allergenTags: ["en:milk"] }];
    summaryScope = "custom";
    byId("summary-start").value = "2020-01-01";
    byId("summary-end").value = state.date;
    refreshChatGPTSummary();`, app.context);
  const summary = app.elements.get("analytics-copy-fallback").value;
  for (const value of ["1990-05-01", "female", "170", "65", "3–4 times a week", "strength", "target weight: 63 kg",
    "Milk", "Old food", "Today's food", "2020-01-02", "oats", "DAILY GOALS"]) assert.ok(summary.includes(value), value);
  assert.doesNotMatch(summary, /private-account-id|private@example\.test|do-not-export|2019-12-31/);
  assert.match(summary, /Today's log may be incomplete/);
});

test("ChatGPT summary handles missing profile and logs without fabricating values", () => {
  const app = createAnalyticsApp();
  vm.runInContext("refreshChatGPTSummary();", app.context);
  const summary = app.elements.get("analytics-copy-fallback").value;
  assert.match(summary, /Age: not recorded/);
  assert.match(summary, /No food logged/);
  assert.match(summary, /Missing values are unknown/);
});

test("Ultra macro scales saved nutrient values and reports missing coverage", () => {
  const app = createAnalyticsApp();
  vm.runInContext(`state.entries = [
    { id: "one", date: state.date, amount: 200, unit: "g", calories: 100, protein: 10, carbs: 20, fat: 1,
      ultraNutrients: { fiber: 2, sugars: 0, caffeine: 0.032, "added-sugars": 3,
        polyols: 1, salt: 0.2, cholesterol: 0.005, sodium: 0.1, "vitamin-c": 0.00005,
          "vitamin-b5": 0.0004, "vitamin-b7": 0.000003 } },
    { id: "two", date: state.date, amount: 50, unit: "g", calories: 50, protein: 5, carbs: 8, fat: 1 }
  ]; state.entries[0].ultraBasis = ultraProductBasis(state.entries[0]); renderUltra();`, app.context);
  const results = app.elements.get("ultra-results").innerHTML;
  assert.match(results, /Fiber<\/span><strong>4 g \(partial\)<\/strong><span>1 of 2 foods/);
  assert.match(results, /Sugars<\/span><strong>0 g \(partial\)/);
  assert.match(results, /Caffeine<\/span><strong>64 mg \(partial\)/);
  assert.match(results, /Added sugars<\/span><strong>6 g \(partial\)/);
  assert.match(results, /Sugar alcohols<\/span><strong>2 g \(partial\)/);
  assert.match(results, /Salt<\/span><strong>0\.4 g \(partial\)/);
  assert.match(results, /Cholesterol<\/span><strong>10 mg \(partial\)/);
  assert.match(results, /Sodium<\/span><strong>200 mg \(partial\)/);
  assert.match(results, /Vitamin C<\/span><strong>0\.1 mg \(partial\)/);
  assert.match(results, /Vitamin B5<\/span><strong>0\.8 mg \(partial\)/);
  assert.match(results, /Vitamin B7 \(Biotin\)<\/span><strong>6 µg \(partial\)/);
  assert.match(results, /Vitamin D<\/span><strong>Not available/);
  assert.match(results, /Calories<\/span><strong>150 kcal/);
  vm.runInContext(`state.entries[0].protein = 11; renderUltra();`, app.context);
  assert.match(app.elements.get("ultra-results").innerHTML, /Fiber<\/span><strong>Not available/);
});

test("Ultra nutrient details list only foods with known positive amounts and escape their names", () => {
  const app = createAnalyticsApp();
  vm.runInContext(`state.entries = [
    { name: "<B12 food>", amount: 100, calories: 100, protein: 10, carbs: 10, fat: 1,
      ultraNutrients: { "vitamin-b12": 0.000002 } },
    { name: "Zero food", amount: 100, calories: 0, protein: 0, carbs: 0, fat: 0,
      ultraNutrients: { "vitamin-b12": 0 } },
    { name: "Unknown food", amount: 100, calories: 10, protein: 1, carbs: 1, fat: 1 }
  ]; for (const entry of state.entries) entry.ultraBasis = ultraProductBasis(entry); renderUltra();`, app.context);
  const results = app.elements.get("ultra-results").innerHTML;
  const b12 = results.match(/<details class="analytics-stat ultra-stat"><summary><span>Vitamin B12<\/span>[\s\S]*?<\/details>/)[0];
  assert.match(b12, /&lt;B12 food&gt;/);
  assert.doesNotMatch(b12, /Zero food|Unknown food|<B12 food>/);
  assert.match(b12, /2 of 3 foods have data/);
  assert.match(b12, /62 % DRI \(partial\)/);
  assert.match(b12, /100 % DRI equals<\/span> 3\.25 µg/);
});

test("DRI uses one mean reference, preserves unknown and zero, and follows age and sex", () => {
  const { context } = createAnalyticsApp();
  const result = vm.runInContext(`state.profile = { age: 25, sex: "female" };
    const woman = driReferences(state.profile);
    const older = driReferences({ age: 75, sex: "male" });
    const percent = (key, total, covered = 1, ref = woman) => driText({ key, total, covered }, ref);
    [percent("vitamin-d", 7.5), percent("vitamin-d", 7.5, 1, older),
     percent("iron", 14.5), percent("iron", 11.5, 1, older), percent("vitamin-c", 175),
     percent("vitamin-c", 0), percent("vitamin-c", 0, 0), percent("vitamin-c", 0.1),
     percent("caffeine", 5), percent("iron", 10, 1, driReferences({ age: 16 }))]`, context);
  assert.deepEqual(Array.from(result), ["100 % DRI", "60 % DRI", "100 % DRI", "100 % DRI",
    "200 % DRI", "0 % DRI", "", "<1 % DRI", "", ""]);
});

test("Today Ultra macros shares only today's foods and their saved details", () => {
  const app = createAnalyticsApp();
  vm.runInContext(`summaryScope = "today-ultra";
    localPastEntries = [{ id: "old", date: "2020-01-02", name: "Old food" }];
    state.entries = [{ id: "today", date: state.date, name: "Today's food", amount: 50,
      calories: 100, protein: 10, carbs: 20, fat: 1, ultraNutrients: { fiber: 4, caffeine: 0.032, sugars: 12, "vitamin-d": 0.000015 } }];
    state.entries[0].ultraBasis = ultraProductBasis(state.entries[0]);
    refreshChatGPTSummary();`, app.context);
  const summary = app.elements.get("analytics-copy-fallback").value;
  assert.match(summary, /Today's food/);
  assert.doesNotMatch(summary, /Old food/);
  assert.match(summary, /TODAY ULTRA MACROS/);
  assert.match(summary, /Fiber: 2 g; 1 of 1 foods have data/);
  assert.match(summary, /Caffeine: 16 mg; 1 of 1 foods have data/);
  assert.match(summary, /Sugars: 6 g; 1 of 1 foods have data/);
  assert.match(summary, /Vitamin C: Not available; 0 of 1 foods have data/);
  assert.match(summary, /Vitamin D: 7\.5 µg; 1 of 1 foods have data\. 100 % DRI \(100 % DRI equals 7\.5 µg\)/);
});

test("compact food snapshots preserve Ultra totals and the ChatGPT summary", () => {
  const app = createAnalyticsApp();
  vm.runInContext(`state.entries = Array.from({ length: 30 }, (_, index) => {
    const amount = index % 2 ? 37 : 150;
    const ratio = amount / 100;
    const entry = { id: String(index), date: state.date, barcode: "1234567890123", amount, unit: "g",
      name: "Cereal with a long descriptive name", brand: "Example", ingredients: "Oats and other ingredients",
      calories: 123.45 * ratio, protein: 10.1 * ratio, carbs: 21.3 * ratio, fat: 4.7 * ratio,
      ultraNutrients: { fiber: 2, caffeine: 0.032, sugars: 0, "vitamin-c": 0.00005 } };
    entry.ultraBasis = ultraProductBasis(entry);
    return entry;
  });
  summaryScope = "today-ultra";
  renderUltra(); refreshChatGPTSummary();
  globalThis.beforeTotals = JSON.stringify(currentUltraTotals());
  globalThis.beforeSummary = byId("analytics-copy-fallback").value;
  globalThis.beforeResults = byId("ultra-results").innerHTML;
  globalThis.packed = JSON.parse(JSON.stringify(compactFoodEntries(state.entries)));
  state.entries = expandFoodEntries(packed);
  renderUltra(); refreshChatGPTSummary();`, app.context);

  assert.equal(app.context.packed.format, "macromate-food-cache-1");
  assert.equal(vm.runInContext("JSON.stringify(currentUltraTotals())", app.context), app.context.beforeTotals);
  assert.equal(app.elements.get("analytics-copy-fallback").value, app.context.beforeSummary);
  assert.equal(app.elements.get("ultra-results").innerHTML, app.context.beforeResults);
});

test("Ultra analytics includes Open Food Facts nutrients supplied per 100 ml", () => {
  const app = createAnalyticsApp();
  vm.runInContext(`const product = productFromOpenFoodFacts({ product: {
    code: "1234567890123", product_name: "Synthetic drink", nutrition_data_per: "100ml",
    nutriments: { "energy-kcal_100g": 40, proteins_100g: 1, carbohydrates_100g: 8, fat_100g: 0,
      fiber_100ml: 0.4, caffeine_100ml: 0.012, sugars_100ml: 6 }
  } }, "1234567890123");
  state.entries = [{ ...product, id: "drink", date: state.date, amount: 250 }];
  state.entries[0].ultraBasis = ultraProductBasis(state.entries[0]);
  renderUltra();`, app.context);
  const results = app.elements.get("ultra-results").innerHTML;
  assert.match(results, /Fiber<\/span><strong>1 g/);
  assert.match(results, /Caffeine<\/span><strong>30 mg/);
  assert.match(results, /Sugars<\/span><strong>15 g/);
});

test("summary is not generated before a period is selected", () => {
  const app = createAnalyticsApp();
  vm.runInContext("summaryScope = null; refreshChatGPTSummary();", app.context);
  assert.equal(app.elements.has("analytics-copy-fallback"), false);
});

test("choosing a summary option reveals and updates the preview", () => {
  const app = createAnalyticsApp();
  const buttons = ["week", "today-ultra", "custom", "lifetime"].map((scope) => ({
    dataset: { summaryScope: scope }, attributes: {},
    classList: { toggle() {} },
    setAttribute(name, value) { this.attributes[name] = value; },
    addEventListener(type, handler) { this[type] = handler; },
  }));
  app.context.document.querySelectorAll = () => buttons;
  for (const id of ["summary-start", "summary-end"]) {
    const element = app.context.document.getElementById(id);
    element.addEventListener = (type, handler) => { element[type] = handler; };
  }
  const result = app.context.document.getElementById("summary-result");
  result.hidden = true;
  const source = fs.readFileSync(path.join(__dirname, "../app.js"), "utf8");
  const start = source.indexOf('document.querySelectorAll("[data-summary-scope]")');
  const end = source.indexOf('byId("analytics-metric").addEventListener("keydown"', start);
  vm.runInContext(source.slice(start, end), app.context);
  assert.equal(result.hidden, true);
  buttons[0].click();
  assert.equal(result.hidden, false);
  assert.match(app.elements.get("analytics-copy-fallback").value, /FOOD LOG/);
  buttons[1].click();
  assert.equal(app.elements.get("summary-ultra-controls").hidden, false);
  assert.match(app.elements.get("analytics-copy-fallback").value, /TODAY ULTRA MACROS/);
  buttons[2].click();
  assert.equal(app.elements.get("summary-ultra-controls").hidden, true);
  assert.equal(app.elements.get("summary-dates").hidden, false);
  assert.ok(app.elements.get("summary-start").value);
  buttons[3].click();
  assert.equal(app.elements.get("summary-dates").hidden, true);
  assert.match(app.elements.get("analytics-copy-fallback").value, /LIFETIME STATISTICS/);
  assert.equal(buttons[3].attributes["aria-pressed"], "true");
  assert.equal(buttons[0].attributes["aria-pressed"], "false");
});

test("ChatGPT summary groups foods by day and rounds totals without hiding missing data", () => {
  const app = createAnalyticsApp();
  vm.runInContext(`state.entries = [
    { id: "one", date: state.date, name: "First food", brand: "Brand", amount: 100, unit: "g",
      calories: 127.19999999999999, protein: 28.799999999999997, carbs: 0, fat: 1.2,
      ingredients: "oats", allergenTags: ["en:gluten"], traceTags: ["en:milk"], barcode: "123",
      proteinQualityOverride: "low" },
    { id: "two", date: state.date, name: "Second food", amount: 30,
      calories: 72.8, protein: null, carbs: 20, fat: 0 },
  ]; refreshChatGPTSummary();`, app.context);
  const summary = app.elements.get("analytics-copy-fallback").value;
  assert.match(summary, /Daily total: 200 kcal \| 28\.8 g protein \(partial\) \| 20 g carbs \| 1\.2 g fat/);
  assert.match(summary, /First food \(Brand\), 100 g: 127\.2 kcal \| 28\.8 g protein/);
  assert.match(summary, /Second food, 30 \(unit not recorded\): 72\.8 kcal \| unknown g protein/);
  assert.match(summary, /Ingredients: oats/);
  assert.match(summary, /Declared allergen tags: en:gluten/);
  assert.match(summary, /Possible trace tags: en:milk/);
  assert.match(summary, /Barcode: 123/);
  assert.match(summary, /Protein-quality override: low/);
  assert.doesNotMatch(summary, /127\.199999|28\.799999|"foodLog"/);
});

test("weekly summary includes exactly seven local dates and excludes invalid dates", () => {
  const app = createAnalyticsApp();
  vm.runInContext(`state.date = "2024-01-03";
    localPastEntries = [
      { id: "before", date: "2023-12-27", name: "Too early" },
      { id: "start", date: "2023-12-28", name: "First day" },
      { id: "today", date: "2024-01-03", name: "Last day" },
      { id: "after", date: "2024-01-04", name: "Future food" },
      { id: "invalid", date: "2023-12-32", name: "Invalid date food" },
      { id: "undated", name: "Undated food" },
    ]; refreshChatGPTSummary();`, app.context);
  const summary = app.elements.get("analytics-copy-fallback").value;
  assert.match(summary, /2023-12-28 to 2024-01-03, inclusive/);
  assert.match(summary, /First day/);
  assert.match(summary, /Last day/);
  assert.doesNotMatch(summary, /Too early|Future food|Invalid date food|Undated food/);
});

test("custom summary includes both endpoints and rejects incomplete or reversed dates", async () => {
  const app = createAnalyticsApp();
  vm.runInContext(`summaryScope = "custom";
    byId("summary-start").value = "2024-02-28";
    byId("summary-end").value = "2024-02-29";
    localPastEntries = [
      { id: "before", date: "2024-02-27", name: "Outside" },
      { id: "first", date: "2024-02-28", name: "Start" },
      { id: "last", date: "2024-02-29", name: "End" },
      { id: "after", date: "2024-03-01", name: "After" },
    ]; refreshChatGPTSummary();`, app.context);
  let summary = app.elements.get("analytics-copy-fallback").value;
  assert.match(summary, /Start/);
  assert.match(summary, /End/);
  assert.doesNotMatch(summary, /Outside|After/);
  for (const [start, end] of [["2024-03-01", "2024-02-29"], ["", "2024-02-29"], ["2023-02-29", "2024-02-29"]]) {
    app.elements.get("summary-start").value = start;
    app.elements.get("summary-end").value = end;
    vm.runInContext("refreshChatGPTSummary();", app.context);
    summary = app.elements.get("analytics-copy-fallback").value;
    assert.equal(summary, "");
    assert.match(app.elements.get("analytics-copy-status").textContent, /Choose valid dates/);
    const event = { preventDefault() { this.prevented = true; } };
    app.context.copyEvent = event;
    await vm.runInContext("copyAnalyticsSummary(copyEvent)", app.context);
    assert.equal(event.prevented, true);
  }
  app.elements.get("summary-start").value = "2024-02-28";
  app.elements.get("summary-end").value = "2024-02-29";
  vm.runInContext("refreshChatGPTSummary();", app.context);
  assert.match(app.elements.get("analytics-copy-fallback").value, /Start/);
  assert.equal(app.elements.get("analytics-copy-status").textContent, "");
});

test("lifetime summary shows aggregate totals and missing data without individual foods", () => {
  const app = createAnalyticsApp();
  vm.runInContext(`summaryScope = "lifetime";
    localPastEntries = [
      { id: "one", date: "2020-01-02", name: "Private food", calories: 100, protein: 10, carbs: null, fat: 1 },
      { id: "two", date: "2020-01-02", name: "Other food", calories: 200, protein: null, carbs: null, fat: 2 },
      { id: "three", name: "Undated food", calories: 50, protein: 5, carbs: null, fat: 1 },
    ]; refreshChatGPTSummary();`, app.context);
  const summary = app.elements.get("analytics-copy-fallback").value;
  assert.match(summary, /Food entries: 3; logged days with a valid date: 1/);
  assert.match(summary, /1 entry has no valid date/);
  assert.match(summary, /Total: 350 kcal \| 15 g protein \(partial\) \| unknown g carbs \| 4 g fat/);
  assert.doesNotMatch(summary, /Private food|Other food|Undated food|2020-01-02/);
});

test("clipboard failure selects the editable summary for manual copying", async () => {
  const app = createAnalyticsApp();
  vm.runInContext("refreshChatGPTSummary();", app.context);
  app.context.navigator.clipboard = { writeText: async () => { throw new Error("denied"); } };
  const fallback = app.elements.get("analytics-copy-fallback");
  fallback.value = "Edited preview";

  await vm.runInContext("copyAnalyticsSummary()", app.context);

  assert.equal(fallback.value, "Edited preview");
  assert.equal(fallback.focused, true);
  assert.equal(fallback.selected, true);
  assert.match(app.elements.get("analytics-copy-status").textContent, /manually/);
});

test("clipboard success copies the user's edited preview", async () => {
  const app = createAnalyticsApp();
  vm.runInContext("refreshChatGPTSummary();", app.context);
  let copied = "";
  app.context.navigator.clipboard = { writeText: async (text) => { copied = text; } };
  app.elements.get("analytics-copy-fallback").value = "Edited preview";

  await vm.runInContext("copyAnalyticsSummary()", app.context);

  assert.equal(copied, "Edited preview");
  assert.match(app.elements.get("analytics-copy-status").textContent, /Summary copied/);
});

test("food rating view grades only saved product details and withholds a grade with reasons", () => {
  const app = createAnalyticsApp();
  app.context.window.MacroTrackerFoodRating = require("../food-rating.js");
  app.context.window.MacroTrackerLocalization = require("../localization.js");
  vm.runInContext(`state.date = "2026-12-25"; currentUser = { id: "user-1" }; rewards = { role: () => "goat", plus: () => true };
    globalThis.ratingEntry = (date, overrides = {}) => {
      const entry = { id: date + Math.random(), date, name: "Oats", barcode: "", unit: "g", amount: 100,
        calories: 200, protein: 10, carbs: 30, fat: 4, ultraNutrients: { fiber: 2.5, "saturated-fat": 2, sodium: 0.2 } };
      entry.ultraBasis = ultraProductBasis(entry);
      return Object.assign(entry, overrides);
    };
    state.entries = [ratingEntry("2026-12-25")];
    localPastEntries = [ratingEntry("2026-12-24"), ratingEntry("2026-12-23")];
    foodRatingRange = "week";
    renderFoodRating();`, app.context);
  let result = app.elements.get("food-rating-result").innerHTML;
  assert.match(result, /Grade A/);
  assert.match(result, /12 \/ 12 points/);
  assert.match(app.elements.get("food-rating-notes").innerHTML, /not to you or your whole diet/);
  assert.match(app.elements.get("food-rating-factors").innerHTML, /Salt<\/span><strong>2.5 g per 1,000 kcal/);
  assert.match(app.elements.get("food-rating-coverage").innerHTML, /100%/);

  // An edited food no longer matches its saved details and is treated as unknown, never as zero or an E.
  vm.runInContext(`state.entries[0].calories = 600; state.profile = { country: "Sweden" }; renderFoodRating();`, app.context);
  result = app.elements.get("food-rating-result").innerHTML;
  assert.doesNotMatch(result, /food-rating-grade|Betyg [A-E]/);
  assert.match(result, /För lite underlag för ett betyg/);
  assert.doesNotMatch(result, /Mindre än 25 %/);
  assert.match(result, /Färre än 3 dagar/);
  assert.doesNotMatch(app.elements.get("food-rating-factors").innerHTML, /poäng/);
  assert.match(app.elements.get("food-rating-coverage").innerHTML, /40 %/);

  // With a third assessed day, 25–70% coverage gives a provisional grade.
  vm.runInContext(`localPastEntries.push(ratingEntry("2026-12-22")); renderFoodRating();`, app.context);
  result = app.elements.get("food-rating-result").innerHTML;
  assert.match(result, /Preliminärt betyg A/);
  assert.match(result, /food-rating-grade grade-a provisional/);
  assert.match(app.elements.get("food-rating-notes").innerHTML, /Mindre än 70 %/);

  vm.runInContext(`foodRatingRange = "month"; renderFoodRating();`, app.context);
  assert.doesNotMatch(app.elements.get("food-rating-coverage").innerHTML, /krävs/);
  assert.match(app.elements.get("food-rating-result").innerHTML, /Färre än 7 dagar/);

  // Today's energy card shows the week's grade only when one exists.
  vm.runInContext(`renderTodayFoodRating();`, app.context);
  const todayRating = app.elements.get("today-food-rating");
  assert.equal(todayRating.hidden, false);
  assert.match(todayRating.innerHTML, /Veckans matbetyg.*grade-a provisional/);
  vm.runInContext(`localPastEntries = []; renderTodayFoodRating();`, app.context);
  assert.equal(todayRating.hidden, true);

  // Free accounts keep the week grade but not its details.
  vm.runInContext(`localPastEntries = ["2026-12-24", "2026-12-23", "2026-12-22"].map((date) => ratingEntry(date));
    rewards.plus = () => false; foodRatingRange = "week"; renderFoodRating();`, app.context);
  assert.match(app.elements.get("food-rating-result").innerHTML, /food-rating-grade/);
  assert.match(app.elements.get("food-rating-factors").innerHTML, /ingår i Plus/);
  assert.equal(app.elements.get("food-rating-coverage").innerHTML, "");
});
