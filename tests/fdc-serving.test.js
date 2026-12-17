"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const { expandUpce, productFromFoodDataCentral } = require("../food-data-central.js");

test("expands valid UPC-E codes and rejects invalid checksums", () => {
  assert.equal(expandUpce("04252614"), "042100005264");
  assert.equal(expandUpce("04252615"), null);
});

test("keeps USDA food nutrient values on their per-100-gram basis", () => {
  const product = productFromFoodDataCentral({
    description: "Test snack",
    gtinUpc: "123456789012",
    servingSize: 40,
    servingSizeUnit: "G",
    foodNutrients: [
      { nutrientId: 1008, value: 550 },
      { nutrientId: 1003, value: 10 },
      { nutrientId: 1005, value: 70 },
      { nutrientId: 1004, value: 30 },
    ],
  }, "0123456789012");

  assert.deepEqual(
    { calories: product.calories, protein: product.protein, carbs: product.carbs, fat: product.fat, unit: product.unit },
    { calories: 550, protein: 10, carbs: 70, fat: 30, unit: "g" },
  );
});

test("normalizes label nutrients from a 40 gram serving", () => {
  const product = productFromFoodDataCentral({
    description: "Test snack",
    gtinUpc: "123456789012",
    servingSize: 40,
    servingSizeUnit: "G",
    labelNutrients: {
      calories: { value: 220 },
      protein: { value: 4 },
      carbohydrates: { value: 28 },
      fat: { value: 12 },
    },
  }, "0123456789012");
  assert.deepEqual(
    { calories: product.calories, protein: product.protein, carbs: product.carbs, fat: product.fat, unit: product.unit },
    { calories: 550, protein: 10, carbs: 70, fat: 30, unit: "g" },
  );
});
test("uses label nutrients and normalizes a milliliter serving to per-100-milliliter values", () => {
  const product = productFromFoodDataCentral({
    description: "Test drink",
    gtinUpc: "5901234123457",
    servingSize: 250,
    servingSizeUnit: "ml",
    labelNutrients: {
      calories: { value: 105 },
      carbohydrates: { value: 26.5 },
      protein: { value: 0 },
      fat: { value: 0 },
    },
  }, "5901234123457");

  assert.equal(product.calories, 42);
  assert.equal(product.protein, 0);
  assert.ok(Math.abs(product.carbs - 10.6) < 1e-10);
  assert.equal(product.fat, 0);
  assert.equal(product.unit, "ml");
  assert.equal(product.defaultAmount, 250);
  assert.equal(product.volumeMl, 250);
});

test("does not default to implausible USDA serving volumes", () => {
  const product = productFromFoodDataCentral({
    description: "Test drink", servingSize: 6000, servingSizeUnit: "ml",
    labelNutrients: { calories: { value: 120 }, protein: { value: 12 }, carbohydrates: { value: 0 }, fat: { value: 0 } },
  }, "5901234123457");
  assert.equal(product.defaultAmount, null);
});

test("uses a small USDA serving in grams without defaulting to a large one", () => {
  const food = {
    description: "Food", servingSize: 60, servingSizeUnit: "g",
    labelNutrients: { calories: { value: 100 }, protein: { value: 5 }, carbohydrates: { value: 10 }, fat: { value: 2 } },
  };
  assert.equal(productFromFoodDataCentral(food, "123").defaultAmount, 60);
  food.servingSize = 1000;
  assert.equal(productFromFoodDataCentral(food, "123").defaultAmount, null);
});

test("rejects incomplete milliliter nutrition rather than assuming missing macros are zero", () => {
  const product = productFromFoodDataCentral({
    description: "Test drink",
    gtinUpc: "5901234123457",
    servingSize: 250,
    servingSizeUnit: "ml",
    labelNutrients: { calories: { value: 100 } },
    foodNutrients: [{ nutrientId: 1008, value: 80 }],
  }, "5901234123457");

  assert.equal(product, null);
});

test("uses complete per-100-gram nutrients without a serving-size unit", () => {
  const product = productFromFoodDataCentral({
    description: "Unmeasurable portion",
    gtinUpc: "5901234123457",
    servingSize: 1,
    servingSizeUnit: "piece",
    foodNutrients: [
      { nutrientId: 1008, value: 100 },
      { nutrientId: 1003, value: 1 },
      { nutrientId: 1005, value: 2 },
      { nutrientId: 1004, value: 0 },
    ],
  }, "5901234123457");

  assert.equal(product.calories, 100);
  assert.equal(product.unit, "g");
});
