"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const { expandUpce, isValidGtin, productFromFoodDataCentral, volumeFromText } = require("../food-data-central.js");

test("expands valid UPC-E codes and rejects invalid checksums", () => {
  assert.equal(expandUpce("04252614"), "042100005264");
  assert.equal(expandUpce("04252615"), null);
});

test("validates GTIN check digits and accepted barcode lengths", () => {
  for (const code of ["04252614", "4006381333931", "5901234123457", "10012345000017"]) {
    assert.equal(isValidGtin(code), true, `${code} should be valid`);
  }
  for (const code of ["12345678", "4006381333932", "1234567890123", "1234567890"]) {
    assert.equal(isValidGtin(code), false, `${code} should be rejected`);
  }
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

test("normalizes USDA extra nutrients and respects source units", () => {
  const food = {
    description: "Test food", servingSize: 40, servingSizeUnit: "g",
    labelNutrients: {
      calories: { value: 100 }, protein: { value: 4 }, carbohydrates: { value: 10 }, fat: { value: 2 },
      fiber: { value: 2 }, sodium: { value: 80 }, sugars: { value: 0 },
    },
    foodNutrients: [
      { nutrientId: 1162, value: 4, unitName: "MG" },
      { nutrientId: 1106, value: 40, unitName: "UG" },
      { nutrientId: 1095, value: 3, unitName: "IU" },
      { nutrientId: 1057, value: 32, unitName: "MG" },
      { nutrientId: 1235, value: 6, unitName: "G" },
      { nutrientId: 1086, value: 2, unitName: "G" },
      { nutrientId: 1253, value: 5, unitName: "MG" },
    ],
  };
  const product = productFromFoodDataCentral(food, "12345678");
  assert.equal(product.ultraNutrients.fiber, 5);
  assert.equal(product.ultraNutrients.sodium, 0.2);
  assert.equal(product.ultraNutrients.sugars, 0);
  assert.equal(product.ultraNutrients["vitamin-c"], 0.004);
  assert.ok(Math.abs(product.ultraNutrients["vitamin-a"] - 0.00004) < 1e-12);
  assert.equal(product.ultraNutrients.zinc, undefined);
  assert.equal(product.ultraNutrients.caffeine, 0.032);
  assert.equal(product.ultraNutrients["added-sugars"], 6);
  assert.equal(product.ultraNutrients.polyols, 2);
  assert.equal(product.ultraNutrients.cholesterol, 0.005);
  assert.equal(product.ultraNutrients.salt, undefined);
});

test("reads nutrient IDs, values and units from USDA detail response objects", () => {
  const product = productFromFoodDataCentral({
    description: "Test food",
    foodNutrients: [
      { nutrient: { id: 1008, unitName: "KCAL" }, amount: 100 },
      { nutrient: { id: 1003, unitName: "G" }, amount: 10 },
      { nutrient: { id: 1005, unitName: "G" }, amount: 5 },
      { nutrient: { id: 1004, unitName: "G" }, amount: 2 },
      { nutrient: { id: 1178, unitName: "µg" }, amount: 2.4 },
      { nutrient: { id: 1170, unitName: "MG" }, amount: 0.4 },
      { nutrient: { id: 1176, unitName: "UG" }, amount: 3 },
      { nutrient: { id: 1162, unitName: "MG" }, amount: 8 },
    ],
  }, "12345678");
  assert.equal(product.protein, 10);
  assert.equal(product.ultraNutrients["vitamin-b12"], 0.0000024);
  assert.equal(product.ultraNutrients["vitamin-b5"], 0.0004);
  assert.equal(product.ultraNutrients["vitamin-b7"], 0.000003);
  assert.equal(product.ultraNutrients["vitamin-c"], 0.008);
});

test("USDA liquid extra nutrients use serving labels, not gram-based nutrient values", () => {
  const product = productFromFoodDataCentral({
    description: "Test drink", servingSize: 250, servingSizeUnit: "ml",
    labelNutrients: {
      calories: { value: 100 }, protein: { value: 1 }, carbohydrates: { value: 20 }, fat: { value: 0 },
      sodium: { value: 250 },
    },
    foodNutrients: [{ nutrientId: 1162, value: 4, unitName: "MG" }],
  }, "12345678");
  assert.equal(product.ultraNutrients.sodium, 0.1);
  assert.equal(product.ultraNutrients["vitamin-c"], undefined);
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

test("extracts a single volume from product text without guessing multipacks or nutrition bases", () => {
  assert.equal(volumeFromText("Coca-Cola Classic 0,33l"), 330);
  assert.equal(volumeFromText("Drink 33 cl"), 330);
  assert.equal(volumeFromText("Milk 1,5 l"), 1500);
  for (const text of ["6 x 330 ml", "330 ml x 6", "6-pack 330 ml", "Nutrition per 100 ml", "330 ml or 1 l"]) {
    assert.equal(volumeFromText(text), null, text);
  }
});

test("USDA product names and known barcodes supply a small bottle size", () => {
  const food = {
    description: "Coca-Cola Classic 0,33l", servingSize: 100, servingSizeUnit: "g",
    labelNutrients: { calories: { value: 42 }, protein: { value: 0 }, carbohydrates: { value: 10.6 }, fat: { value: 0 } },
  };
  let product = productFromFoodDataCentral(food, "54490703");
  assert.equal(product.defaultAmount, 330);
  assert.equal(product.volumeMl, 330);
  assert.equal(product.calories * product.defaultAmount / 100, 138.6);
  food.description = "Coca-Cola";
  product = productFromFoodDataCentral(food, "54490703");
  assert.equal(product.defaultAmount, 330);
  food.description = "Milk 1,5 l";
  product = productFromFoodDataCentral(food, "123");
  assert.equal(product.defaultAmount, null);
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
