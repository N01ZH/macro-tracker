"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const tools = require("../meal-tools.js");

function product(overrides = {}) {
  return {
    id: "food-1", name: "Oats", unit: "g",
    calories: 380, protein: 13, carbs: 68, fat: 7,
    ...overrides,
  };
}

test("recipe nutrition scales gram and portion ingredients before dividing servings", () => {
  const nutrition = tools.recipeNutrition([
    { food: product(), amount: 50 },
    { food: product({ id: "milk", name: "Milk", unit: "portion", calories: 60, protein: 4, carbs: 6, fat: 2 }), amount: 2 },
  ], 2);
  assert.deepEqual(nutrition, { calories: 155, protein: 7.25, carbs: 23, fat: 3.75 });
  assert.equal(tools.recipeNutrition([{ food: product(), amount: 0 }], 2), null);
});

test("weekly trend compares logged-day averages across two consecutive weeks", () => {
  const trend = tools.weeklyTrend([
    { date: "2026-01-01", calories: 1800, protein: 80 },
    { date: "2026-01-08", calories: 2000, protein: 90 },
  ], { calories: 2100, protein: 120 }, "2026-01-08");
  assert.equal(trend.loggedDays, 1);
  assert.equal(trend.caloriesAverage, 2000);
  assert.equal(trend.proteinAverage, 90);
  assert.equal(trend.previousCaloriesAverage, 1800);
  assert.equal(trend.days.length, 7);
});

test("collection merge keeps existing IDs and adds favorites and private products", () => {
  const current = {
    favorites: [{ id: "fav-1", name: "Oats" }],
  };
  const incoming = {
    favorites: [{ id: "fav-1", name: "Changed oats" }, { id: "fav-2", name: "Yogurt" }],
    products: [{ id: "barcode-1", name: "Milk" }],
  };
  const merged = tools.mergeCollections(current, incoming);
  assert.deepEqual(merged.favorites.map((item) => item.name), ["Oats", "Yogurt"]);
  assert.deepEqual(merged.products.map((item) => item.id), ["barcode-1"]);
});

test("backup validation rejects malformed dates, invalid nutrition, and conflicting IDs", () => {
  const valid = { entries: [{ id: "entry-1", name: "Oats", date: "2026-01-02", calories: 100, protein: 3, carbs: 15, fat: 2 }] };
  assert.equal(tools.validateBackup(valid).entries.length, 1);
  assert.throws(() => tools.validateBackup({ entries: [{ ...valid.entries[0], date: "2026-02-31" }] }), /valid ID, name, or date/);
  assert.throws(() => tools.validateBackup({ entries: [{ ...valid.entries[0], protein: -1 }] }), /invalid protein/);
  assert.throws(() => tools.validateBackup({ entries: [valid.entries[0], { ...valid.entries[0], calories: 200 }] }), /conflicting duplicate/);
});

test("edited recipe totals override ingredients and split evenly into meal boxes", () => {
  const recipe = {
    id: "r1", name: "Chili", servings: 3,
    ingredients: [{ food: product(), amount: 1000 }, { food: product({ id: "f2", name: "Beans", calories: 100 }), amount: 500 }],
  };
  assert.deepEqual(tools.recipeTotals(recipe), { calories: 4300, protein: 195, carbs: 1020, fat: 105, weight: 1500, custom: false });
  recipe.totals = { calories: 3000, protein: 150, carbs: 300, fat: 90, weight: 1200 };
  assert.equal(tools.recipeServing(recipe).calories, 1000);
  const prep = tools.createMealPrep(recipe, 3, "box-1");
  assert.deepEqual(prep, {
    id: "box-1", recipeId: "r1", name: "Chili", boxes: 3, remaining: 3, boxWeight: 400,
    perBox: { calories: 1000, protein: 50, carbs: 100, fat: 30 },
  });
  assert.equal(tools.createMealPrep(recipe, 0, "x"), null);
  assert.equal(tools.createMealPrep(recipe, 2.5, "x"), null);
  assert.equal(tools.recipeTotals({ ...recipe, totals: { ...recipe.totals, calories: -1 } }).custom, false);
  const portion = { ...recipe, totals: undefined, ingredients: [{ food: product({ unit: "portion", calories: 500 }), amount: 2 }] };
  assert.equal(tools.createMealPrep(portion, 2, "p").boxWeight, null);
});

test("meal boxes can be eaten once each and disappear after the last one", () => {
  const prep = { id: "box-1", recipeId: "r1", name: "Chili", boxes: 3, remaining: 3, boxWeight: 500,
    perBox: { calories: 600, protein: 40, carbs: 50, fat: 20 } };
  let collections = tools.normalizeCollections({ mealTracker: { mealPreps: [prep] } });
  for (const expected of [2, 1, 0]) {
    const result = tools.consumeMealPrep(collections, "box-1");
    assert.equal(result.remaining, expected);
    assert.equal(result.prep.perBox.calories, 600);
    collections = result.collections;
  }
  assert.deepEqual(collections.mealPreps, []);
  assert.equal(tools.consumeMealPrep(collections, "box-1"), null);
  assert.equal(tools.normalizeMealPrep({ ...prep, remaining: 4 }), null);
});
