"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const source = fs.readFileSync(path.join(__dirname, "../app.js"), "utf8");
const start = source.indexOf("function compactFoodEntries(");
const end = source.indexOf("const initialSession", start);
const context = vm.createContext({ MACROS: ["protein", "carbs", "fat"] });
vm.runInContext(source.slice(start, end), context);
const compact = vm.runInContext("compactFoodEntries", context);
const expand = vm.runInContext("expandFoodEntries", context);
const plain = (value) => JSON.parse(JSON.stringify(value));

function food(id, amount, extra = {}) {
  return {
    id: `entry-${id}`, date: "2026-12-17", barcode: "1234567890123", amount,
    name: "Example breakfast cereal", brand: "Example brand",
    ingredients: "Wholegrain oats, dried fruit, milk, and other ingredients.",
    allergenTags: ["en:milk", "en:gluten"], traceTags: null, unit: "g",
    calories: 123.45 * (amount / 100), protein: 10.1 * (amount / 100),
    carbs: 21.3 * (amount / 100), fat: 4.7 * (amount / 100),
    ultraNutrients: { fiber: 2, caffeine: 0 }, ...extra,
  };
}

test("repeated barcoded foods compact substantially and round-trip exactly", () => {
  const entries = Array.from({ length: 60 }, (_, index) => food(index, [37, 100, 150][index % 3]));
  const packed = plain(compact(entries));
  assert.equal(packed.format, "macromate-food-cache-1");
  assert.ok(JSON.stringify(packed).length < JSON.stringify(entries).length * 0.6);
  assert.deepEqual(plain(expand(packed)), entries);
});

test("product changes, unknown fields, custom foods and missing values survive", () => {
  const entries = Array.from({ length: 20 }, (_, index) => food(index, 100));
  entries.push(food("edited", 100, { name: "Edited product", protein: 7, custom: { flag: true } }));
  entries.push({ id: "custom", name: "Custom", date: "2026-12-17", amount: 40, protein: null });
  entries.push({ id: "incomplete", barcode: "1234567890123", amount: 100, name: "Missing date" });
  const packed = plain(compact(entries));
  assert.equal(packed.format, "macromate-food-cache-1");
  assert.deepEqual(plain(expand(packed)), entries);
});

test("small logs remain in their original format and corrupted caches fail explicitly", () => {
  const entries = [food("one", 100)];
  assert.deepEqual(plain(compact(entries)), entries);
  assert.throws(() => expand({ format: "macromate-food-cache-1", products: [], records: [[0, "x", "2026-12-17", 100]] }), /product/);
  assert.throws(() => expand({ format: "unknown", products: [], records: [] }), /cache/);
  assert.throws(() => expand({ format: "macromate-food-cache-1", products: [], records: [{}] }), /record/);
  assert.throws(() => expand({ format: "macromate-food-cache-1",
    products: [["12345678", {}, [1, 2, 3, 4]]], records: [[0, "x", "2026-12-17", 100, { unknown: 1 }]] }), /reference/);
  assert.throws(() => expand({ format: "macromate-food-cache-1",
    products: [["12345678", { amount: 5 }, [1, 2, 3, 4]]], records: [[0, "x", "2026-12-17", 100]] }), /product/);
});
