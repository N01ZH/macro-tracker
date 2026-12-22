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

test("planned recipe ingredients aggregate by name and unit using planned servings", () => {
  const recipe = {
    id: "overnight-oats",
    servings: 2,
    ingredients: [
      { food: product({ name: "Oats" }), amount: 100 },
      { food: product({ id: "milk", name: "Milk", unit: "ml" }), amount: 200 },
    ],
  };
  const list = tools.shoppingList({
    recipes: [recipe],
    plan: {
      "2026-01-03": [{ id: "plan-a", recipeId: recipe.id, servings: 2 }],
      "2026-01-04": [{ id: "plan-b", recipeId: recipe.id, servings: 1 }],
    },
  });
  assert.deepEqual(list.map(({ name, unit, amount }) => ({ name, unit, amount })), [
    { name: "Milk", unit: "ml", amount: 300 },
    { name: "Oats", unit: "g", amount: 150 },
  ]);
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

test("collection merge keeps existing IDs and adds planned meals and private products", () => {
  const current = {
    favorites: [{ id: "fav-1", name: "Oats" }],
    plan: { "2026-01-02": [{ id: "meal-1", recipeId: "r1", servings: 1 }] },
  };
  const incoming = {
    favorites: [{ id: "fav-1", name: "Changed oats" }, { id: "fav-2", name: "Yogurt" }],
    products: [{ id: "barcode-1", name: "Milk" }],
    plan: { "2026-01-02": [{ id: "meal-1", recipeId: "r2", servings: 3 }, { id: "meal-2", recipeId: "r2", servings: 2 }] },
  };
  const merged = tools.mergeCollections(current, incoming);
  assert.deepEqual(merged.favorites.map((item) => item.name), ["Oats", "Yogurt"]);
  assert.deepEqual(merged.products.map((item) => item.id), ["barcode-1"]);
  assert.deepEqual(merged.plan["2026-01-02"].map((item) => item.id), ["meal-1", "meal-2"]);
});

test("backup validation rejects malformed dates, invalid nutrition, and conflicting IDs", () => {
  const valid = { entries: [{ id: "entry-1", name: "Oats", date: "2026-01-02", calories: 100, protein: 3, carbs: 15, fat: 2 }] };
  assert.equal(tools.validateBackup(valid).entries.length, 1);
  assert.throws(() => tools.validateBackup({ entries: [{ ...valid.entries[0], date: "2026-02-31" }] }), /valid ID, name, or date/);
  assert.throws(() => tools.validateBackup({ entries: [{ ...valid.entries[0], protein: -1 }] }), /invalid protein/);
  assert.throws(() => tools.validateBackup({ entries: [valid.entries[0], { ...valid.entries[0], calories: 200 }] }), /conflicting duplicate/);
});
