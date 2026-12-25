"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const { rateFoodLog } = require("../food-rating.js");

// 100 g portions of a 200 kcal food with 2.5 g fiber, 2 g saturated fat and 0.5 g salt per 100 g:
// 12.5 g fiber/1000 kcal, 9 E% saturated fat, 2.5 g salt/1000 kcal → 12/12 points.
function food(date, overrides = {}) {
  return {
    date, amount: 100, unit: "g", calories: 200,
    ultraNutrients: { fiber: 2.5, "saturated-fat": 2, salt: 0.5 }, ...overrides,
  };
}

function days(count, endKey, overrides) {
  const end = Date.parse(`${endKey}T00:00:00Z`);
  return Array.from({ length: count }, (_, index) =>
    food(new Date(end - index * 86400000).toISOString().slice(0, 10), overrides));
}

test("week and month are rolling periods including today; later dates and invalid dates are ignored", () => {
  const entries = [...days(3, "2026-12-25"), food("2026-12-19"), food("2026-12-18"), food("2026-12-26"), food("2026-02-30")];
  const week = rateFoodLog(entries, { range: "week", today: "2026-12-25" });
  assert.equal(week.startDate, "2026-12-19");
  assert.equal(week.endDate, "2026-12-25");
  assert.equal(week.foods, 4);
  assert.equal(week.grade, "A");
  const month = rateFoodLog(entries, { range: "month", today: "2026-12-25" });
  assert.equal(month.startDate, "2026-11-26");
  assert.equal(month.foods, 5);
});

test("lifetime starts at the first valid logged date", () => {
  const result = rateFoodLog([...days(7, "2026-12-25"), food("2025-03-01")], { range: "lifetime", today: "2026-12-25" });
  assert.equal(result.startDate, "2025-03-01");
  assert.equal(result.assessableDays, 8);
  assert.equal(result.grade, "A");
});

test("grade bands follow the summed factor points", () => {
  const rate = (nutrients) => rateFoodLog(days(3, "2026-12-25", { ultraNutrients: nutrients }), { range: "week", today: "2026-12-25" });
  // Just inside each limit: ≥10 g fiber/1000 kcal (3), ≤12 E% (3), ≤3 g salt/1000 kcal (3) = 9 → B
  assert.equal(rate({ fiber: 2.01, "saturated-fat": 2.6, salt: 0.59 }).grade, "B");
  // ≥7.5 (2), ≤14 E% (2), ≤4 g (2) = 6 → C
  const c = rate({ fiber: 1.51, "saturated-fat": 3.1, salt: 0.79 });
  assert.deepEqual(c.factors.map((factor) => factor.points), [2, 2, 2]);
  assert.equal(c.grade, "C");
  // ≥5 (1), ≤16 E% (1), ≤5 g (1) = 3 → D
  assert.equal(rate({ fiber: 1.01, "saturated-fat": 3.55, salt: 0.99 }).grade, "D");
  // Just past the best limits drops one point each: 3 + 3 + 3 = 9 → B, and 11 points → A
  assert.equal(rate({ fiber: 2.49, "saturated-fat": 2.3, salt: 0.51 }).points, 9);
  assert.equal(rate({ fiber: 2.49, "saturated-fat": 2, salt: 0.5 }).grade, "A");
  // 0 fiber, 20 E%, 10 g salt = 0 → E
  const e = rate({ fiber: 0, "saturated-fat": 4.4444, salt: 2 });
  assert.equal(e.points, 0);
  assert.equal(e.grade, "E");
});

test("sodium is converted to salt only when salt is missing", () => {
  const sodiumOnly = rateFoodLog(days(3, "2026-12-25", { ultraNutrients: { fiber: 2.5, "saturated-fat": 2, sodium: 0.2 } }),
    { range: "week", today: "2026-12-25" });
  assert.equal(sodiumOnly.factors[2].value, 2.5);
  const both = rateFoodLog(days(3, "2026-12-25", { ultraNutrients: { fiber: 2.5, "saturated-fat": 2, salt: 0.5, sodium: 0.2 } }),
    { range: "week", today: "2026-12-25" });
  assert.equal(both.factors[2].value, 2.5);
});

test("missing values are unknown, not zero, and very low coverage withholds the grade", () => {
  const entries = [
    ...days(3, "2026-12-25", { amount: 10, calories: 20 }),
    ...days(3, "2026-12-25", { ultraNutrients: { fiber: 0, "saturated-fat": 2 } }),
    food("2026-12-25", { ultraNutrients: undefined, calories: 100 }),
  ];
  const result = rateFoodLog(entries, { range: "week", today: "2026-12-25" });
  assert.equal(result.missing.salt, 4);
  assert.equal(result.missing.fiber, 1);
  assert.equal(result.assessableFoods, 3);
  assert.equal(result.factors[0].value, 12.5);
  assert.ok(result.coverage < 0.25);
  assert.equal(result.assessableDays, 3);
  assert.equal(result.grade, null);
  assert.deepEqual(result.reasons, ["low-coverage"]);
});

test("fiber is optional: it uses only foods that list it, and is left out when none do", () => {
  // Assessed foods without fiber still count; fiber comes from the foods that list it.
  const partial = rateFoodLog([...days(3, "2026-12-25"), ...days(3, "2026-12-25", { ultraNutrients: { "saturated-fat": 2, salt: 0.5 } })],
    { range: "week", today: "2026-12-25" });
  assert.equal(partial.assessableFoods, 6);
  assert.equal(partial.coverage, 1);
  assert.equal(partial.fiberCoverage, 0.5);
  assert.equal(partial.factors[0].value, 12.5);
  assert.equal(partial.grade, "A");
  assert.equal(partial.provisional, false);
  // Without any fiber the two remaining factors are scaled to 12: 4 + 3 of 8 = 10.5 → B, and provisional.
  const noFiber = rateFoodLog(days(3, "2026-12-25", { ultraNutrients: { "saturated-fat": 2.6, salt: 0.5 } }),
    { range: "week", today: "2026-12-25" });
  assert.equal(noFiber.factors[0].value, null);
  assert.equal(noFiber.points, 7);
  assert.equal(noFiber.maxPoints, 8);
  assert.equal(noFiber.grade, "B");
  assert.equal(noFiber.provisional, true);
});

test("between 25% and 70% coverage the grade is shown as provisional", () => {
  const entries = [...days(3, "2026-12-25"), ...days(3, "2026-12-25", { calories: 400, ultraNutrients: undefined })];
  const result = rateFoodLog(entries, { range: "week", today: "2026-12-25" });
  assert.ok(result.coverage > 0.25 && result.coverage < 0.7);
  assert.equal(result.grade, "A");
  assert.equal(result.provisional, true);
  assert.deepEqual(result.reasons, []);
});

test("a day counts with one assessable food, while period energy coverage still decides", () => {
  // Each day: one assessable 200 kcal food plus a 50 kcal manual snack without details.
  const mixed = [...days(3, "2026-12-25"), ...days(3, "2026-12-25", { calories: 50, ultraNutrients: undefined })];
  const result = rateFoodLog(mixed, { range: "week", today: "2026-12-25" });
  assert.equal(result.assessableDays, 3);
  assert.equal(result.coverage, 0.8);
  assert.equal(result.grade, "A");
  // A tiny assessable food on a day dominated by unknown foods still counts as a day, but low coverage withholds the grade.
  const sparse = [...days(3, "2026-12-25", { amount: 10, calories: 20 }), ...days(3, "2026-12-25", { calories: 800, ultraNutrients: undefined })];
  const withheld = rateFoodLog(sparse, { range: "week", today: "2026-12-25" });
  assert.equal(withheld.assessableDays, 3);
  assert.deepEqual(withheld.reasons, ["low-coverage"]);
  assert.equal(withheld.grade, null);
});

test("too few assessable days withholds the grade instead of giving an E", () => {
  const week = rateFoodLog(days(2, "2026-12-25", { ultraNutrients: { fiber: 0, "saturated-fat": 10, salt: 5 } }),
    { range: "week", today: "2026-12-25" });
  assert.equal(week.grade, null);
  assert.equal(week.points, null);
  assert.deepEqual(week.reasons, ["few-days"]);
  assert.equal(week.factors[0].points, 0);
  const month = rateFoodLog(days(6, "2026-12-25"), { range: "month", today: "2026-12-25" });
  assert.deepEqual(month.reasons, ["few-days"]);
  assert.equal(rateFoodLog(days(7, "2026-12-25"), { range: "month", today: "2026-12-25" }).grade, "A");
  assert.deepEqual(rateFoodLog([], { range: "lifetime", today: "2026-12-25" }).reasons, ["no-foods"]);
});

test("an entry with unknown energy withholds the grade because coverage cannot be verified", () => {
  for (const calories of [undefined, "", -5, "abc"]) {
    const result = rateFoodLog([...days(7, "2026-12-25"), food("2026-12-24", { calories, ultraNutrients: undefined })],
      { range: "week", today: "2026-12-25" });
    assert.equal(result.missing.energy, 1);
    assert.equal(result.coverage, 1);
    assert.equal(result.assessableDays, 6);
    assert.equal(result.grade, null);
    assert.equal(result.points, null);
    assert.deepEqual(result.reasons, ["unknown-energy"]);
  }
});

test("portion entries, invalid values and rejected nutrient snapshots are not assessable", () => {
  const entries = [
    ...days(3, "2026-12-25"),
    food("2026-12-25", { unit: "portion", amount: 1 }),
    food("2026-12-24", { ultraNutrients: { fiber: 2.5, "saturated-fat": 2, salt: -1 } }),
    food("2026-12-23", { stale: true }),
  ];
  const result = rateFoodLog(entries, {
    range: "week", today: "2026-12-25", nutrientsFor: (entry) => (entry.stale ? null : entry.ultraNutrients),
  });
  assert.equal(result.assessableFoods, 3);
  assert.equal(result.coverage, 0.5);
  assert.equal(result.assessableDays, 3);
  assert.deepEqual(result.reasons, []);
  assert.equal(result.provisional, true);
});
