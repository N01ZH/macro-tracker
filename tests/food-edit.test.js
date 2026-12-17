"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");
const goalTargets = require("../goal-targets.js");
const proteinQuality = require("../protein-quality.js");
const foodData = require("../food-data-central.js");

function createApp() {
  const elements = new Map();
  const field = () => ({
    value: "", handlers: {},
    addEventListener(type, handler) { this.handlers[type] = handler; },
  });
  const element = () => ({
    hidden: false, textContent: "", style: {}, children: [], handlers: {},
    querySelector: () => ({ focus() {} }),
    replaceChildren(...children) { this.children = children; },
    append(child) { this.children.push(child); },
    addEventListener(type, handler) { this.handlers[type] = handler; },
  });
  const form = {
    elements: {
      name: field(), brand: field(), ingredients: field(), proteinQuality: field(), amount: field(),
      calories: field(), protein: field(), carbs: field(), fat: field(),
    },
    values: {},
    reportValidity: () => true,
    addEventListener(type, handler) { this.handlers ||= {}; this.handlers[type] = handler; },
    reset() {},
  };
  elements.set("food-form", form);
  const foodList = { addEventListener(type, handler) { this.handlers ||= {}; this.handlers[type] = handler; } };
  elements.set("food-list", foodList);
  const context = vm.createContext({
    window: {
      MacroMateSupabase: { peekSession: () => null },
      MacroMateGoalTargets: goalTargets,
      MacroTrackerProteinQuality: proteinQuality,
      MacroFoodDataCentral: foodData,
    },
    localStorage: { getItem: () => null, setItem() {} },
    document: {
      getElementById(id) {
        if (!elements.has(id)) elements.set(id, element());
        return elements.get(id);
      },
      querySelectorAll: () => [],
      createElement: element,
    },
    FormData: class {
      constructor(target) { this.values = target.values; }
      [Symbol.iterator]() { return Object.entries(this.values)[Symbol.iterator](); }
    },
    URL,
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
  return { context, elements, form, foodList, source };
}

test("name search lets the user choose a product and preserves its allergen and barcode data", async () => {
  const app = createApp();
  app.form.elements.name.value = "Abba Tonfisk";
  app.context.fetch = async (url) => {
    assert.equal(url.searchParams.get("search_terms"), "Abba Tonfisk");
    return { ok: true, json: async () => ({ products: [{
      code: "1234567890123", product_name: "Tonfisk i vatten", brands: "Abba", quantity: "150 g",
      allergens_tags: ["en:fish"], traces_tags: ["en:milk"],
      nutriments: { "energy-kcal_100g": 100, proteins_100g: 23, carbohydrates_100g: 0, fat_100g: 1 },
    }] }) };
  };
  await vm.runInContext("searchFoodProducts()", app.context);
  const option = app.elements.get("food-search-results").children[0];
  assert.match(option.textContent, /Tonfisk i vatten · Abba · 150 g/);
  option.handlers.click();
  assert.equal(app.form.elements.amount.value, "150");
  assert.equal(app.form.elements.protein.value, "23");
  vm.runInContext(`addEntry = (product, amount) => { globalThis.addedProduct = product; globalThis.addedAmount = amount; };
    closeModal = () => {}; showAddedAllergenAlert = () => {};`, app.context);
  const start = app.source.indexOf('byId("food-form").addEventListener("submit"');
  const end = app.source.indexOf('byId("barcode-form").addEventListener', start);
  vm.runInContext(app.source.slice(start, end), app.context);
  app.form.values = Object.fromEntries(Object.entries(app.form.elements).map(([name, field]) => [name, field.value]));
  app.form.handlers.submit({ preventDefault() {}, currentTarget: app.form });
  assert.equal(app.context.addedAmount, 150);
  assert.equal(app.context.addedProduct.barcode, "1234567890123");
  assert.deepEqual(Array.from(app.context.addedProduct.allergenTags), ["en:fish"]);
  assert.deepEqual(Array.from(app.context.addedProduct.traceTags), ["en:milk"]);
});

test("name search ignores stale responses and reports unavailable providers", async () => {
  const app = createApp();
  app.form.elements.name.value = "Food";
  let release;
  app.context.fetch = () => new Promise((resolve) => { release = resolve; });
  const pending = vm.runInContext("searchFoodProducts()", app.context);
  vm.runInContext("resetFoodProductSearch()", app.context);
  release({ ok: true, json: async () => ({ products: [] }) });
  await pending;
  assert.equal(app.elements.get("food-search-status").textContent, "");
  app.context.console = { error() {} };
  app.context.fetch = async () => { throw new Error("offline"); };
  await vm.runInContext("searchFoodProducts()", app.context);
  assert.match(app.elements.get("food-search-status").textContent, /couldn't search/i);
});

test("name search falls back to USDA when Open Food Facts is unavailable", async () => {
  const app = createApp();
  app.context.console = { error() {} };
  app.form.elements.name.value = "Coca Cola";
  app.context.fetch = async (url) => {
    if (url.hostname === "world.openfoodfacts.org") return { ok: false, status: 503 };
    assert.equal(url.hostname, "api.nal.usda.gov");
    assert.equal(url.searchParams.get("query"), "Coca Cola");
    return { ok: true, json: async () => ({ foods: [{
      description: "Coca-Cola Classic 0,33l", gtinUpc: "54490703",
      servingSize: 100, servingSizeUnit: "g",
      labelNutrients: { calories: { value: 42 }, protein: { value: 0 }, carbohydrates: { value: 10.6 }, fat: { value: 0 } },
    }] }) };
  };
  await vm.runInContext("searchFoodProducts()", app.context);
  assert.match(app.elements.get("food-search-status").textContent, /showing USDA results/i);
  app.elements.get("food-search-results").children[0].handlers.click();
  assert.equal(app.form.elements.amount.value, "330");
  assert.equal(app.form.elements.calories.value, "42");
  assert.equal(vm.runInContext("selectedManualProduct.source", app.context), "USDA FoodData Central");
});

test("a stale failed name search does not start the USDA fallback", async () => {
  const app = createApp();
  app.form.elements.name.value = "Coca Cola";
  let release;
  let calls = 0;
  app.context.fetch = () => { calls++; return new Promise((resolve) => { release = resolve; }); };
  const pending = vm.runInContext("searchFoodProducts()", app.context);
  vm.runInContext("resetFoodProductSearch()", app.context);
  release({ ok: false, status: 503 });
  await pending;
  assert.equal(calls, 1);
  assert.equal(app.elements.get("food-search-status").textContent, "");
});

test("USDA fallback uses search nutrients and reports an empty result accurately", async () => {
  const app = createApp();
  app.context.console = { error() {} };
  app.form.elements.name.value = "Tuna";
  let foods = [{
    description: "Tuna", gtinUpc: "123", servingSize: 85, servingSizeUnit: "g",
    foodNutrients: [
      { nutrientId: 1008, value: 100 }, { nutrientId: 1003, value: 23 },
      { nutrientId: 1005, value: 0 }, { nutrientId: 1004, value: 1 },
    ],
  }];
  app.context.fetch = async (url) => url.hostname === "world.openfoodfacts.org"
    ? { ok: false, status: 503 } : { ok: true, json: async () => ({ foods }) };
  await vm.runInContext("searchFoodProducts()", app.context);
  app.elements.get("food-search-results").children[0].handlers.click();
  assert.equal(app.form.elements.protein.value, "23");
  foods = [];
  await vm.runInContext("searchFoodProducts()", app.context);
  assert.match(app.elements.get("food-search-status").textContent, /USDA found no products/i);
});

test("editing a selected product clears its identity without changing its nutrition unit", () => {
  const app = createApp();
  app.context.product = {
    name: "Drink", brand: "Brand", ingredients: "", unit: "ml", barcode: "123",
    allergenTags: ["en:milk"], defaultAmount: 330, calories: 10, protein: 1, carbs: 2, fat: 0,
  };
  vm.runInContext("selectFoodSearchProduct(product)", app.context);
  const start = app.source.indexOf('byId("food-search-button").addEventListener');
  const end = app.source.indexOf('byId("camera-start").addEventListener', start);
  vm.runInContext(app.source.slice(start, end), app.context);
  app.form.elements.name.value = "Different drink";
  app.form.elements.name.handlers.input();
  assert.equal(vm.runInContext("selectedManualProduct", app.context), null);
  assert.equal(app.elements.get("food-amount-label").textContent, "Amount (ml)");
  assert.match(app.elements.get("food-search-status").textContent, /selection cleared/i);
});

test("editing a food recalculates macros from its per-100-unit values", () => {
  const app = createApp();
  const entry = {
    id: "food-1", barcode: "123", unit: "ml", amount: 100,
    calories: 80, protein: 10, carbs: 4, fat: 2,
  };
  const product = {
    name: "Updated drink", brand: "Example", ingredients: "milk",
    proteinQualityOverride: "complete", calories: 75, protein: 9, carbs: 3, fat: 1.5,
  };
  const updated = vm.runInContext("updateFoodEntry", app.context)(entry, product, 200);

  assert.deepEqual(JSON.parse(JSON.stringify(updated)), {
    id: "food-1", barcode: "123", unit: "ml", amount: 200,
    name: "Updated drink", brand: "Example", ingredients: "milk",
    proteinQualityOverride: "complete", calories: 150, protein: 18, carbs: 6, fat: 3,
  });
});

test("edit form preloads portion nutrition and preserves milliliter units", () => {
  const app = createApp();
  const entry = {
    id: "food-1", name: "Drink", brand: "Brand", ingredients: "milk",
    proteinQualityOverride: "complete", unit: "ml", amount: 200,
    calories: 160, protein: 20, carbs: 8, fat: 4,
  };
  vm.runInContext("openEditFoodForm", app.context)(entry);

  assert.equal(app.form.elements.amount.value, 200);
  assert.equal(app.form.elements.calories.value, "80.0");
  assert.equal(app.form.elements.protein.value, "10.0");
  assert.equal(app.elements.get("food-amount-label").textContent, "Amount (ml)");
  assert.equal(app.elements.get("food-modal-title").textContent, "Edit food");
});

test("food-list edit click and form submit update the in-memory entry without removing it", () => {
  const app = createApp();
  const entry = {
    id: "food-1", date: vm.runInContext("state.date", app.context), name: "Drink",
    brand: "Brand", ingredients: "milk", proteinQualityOverride: "auto",
    unit: "ml", amount: 200, calories: 160, protein: 20, carbs: 8, fat: 4,
  };
  app.context.entry = entry;
  vm.runInContext("state.entries = [entry]; saveState = () => {}; render = () => {}; closeModal = () => {}; showToast = () => {}", app.context);

  const clickStart = app.source.indexOf('byId("food-list").addEventListener("click"');
  const clickEnd = app.source.indexOf("\n});", clickStart) + 4;
  const submitStart = app.source.indexOf('byId("food-form").addEventListener("submit"');
  const submitEnd = app.source.indexOf('byId("barcode-form").addEventListener', submitStart);
  assert.ok(clickStart >= 0 && clickEnd > clickStart && submitStart >= 0 && submitEnd > submitStart);
  vm.runInContext(`${app.source.slice(submitStart, submitEnd)}\n${app.source.slice(clickStart, clickEnd)}`, app.context);

  const editButton = {
    dataset: { entryId: "food-1" },
    classList: { contains: (name) => name === "edit-food" },
  };
  app.foodList.handlers.click({ target: { closest: () => editButton } });
  assert.equal(app.form.elements.name.value, "Drink");
  assert.equal(app.form.elements.amount.value, 200);

  app.form.values = {
    name: "Updated drink", brand: "New brand", ingredients: "milk, collagen",
    proteinQuality: "low", amount: "250", calories: "75", protein: "10", carbs: "4", fat: "2",
  };
  app.form.handlers.submit({ preventDefault() {}, currentTarget: app.form });

  assert.equal(entry.name, "Updated drink");
  assert.equal(entry.amount, 250);
  assert.equal(entry.unit, "ml");
  assert.equal(entry.calories, 187.5);
  assert.equal(entry.protein, 25);
  assert.equal(entry.proteinQualityOverride, "low");
  assert.equal(vm.runInContext("state.entries.length", app.context), 1);
});

test("adding a manual food opens an allergen alert only for matching ingredients", () => {
  const app = createApp();
  vm.runInContext(`state.profile = { allergies: ["milk"] };
    addEntry = () => {}; closeModal = () => {}; showToast = () => {};
    globalThis.shown = []; showModal = (modal) => shown.push(modal);`, app.context);
  const start = app.source.indexOf('byId("food-form").addEventListener("submit"');
  const end = app.source.indexOf('byId("barcode-form").addEventListener', start);
  vm.runInContext(app.source.slice(start, end), app.context);
  app.form.values = { name: "Food", ingredients: "milk", amount: "100", calories: "1", protein: "1", carbs: "1", fat: "1" };
  app.form.handlers.submit({ preventDefault() {}, currentTarget: app.form });
  assert.equal(app.context.shown.length, 1);
  assert.equal(app.context.shown[0], app.elements.get("allergen-alert-modal"));
  assert.match(app.elements.get("allergen-alert-details").textContent, /Possible allergen or trace: Milk/);
  app.form.values.ingredients = "water";
  app.form.handlers.submit({ preventDefault() {}, currentTarget: app.form });
  assert.equal(app.context.shown.length, 1);
});

test("a storage failure is not replaced by a success message when adding food", () => {
  const app = createApp();
  app.context.crypto = require("node:crypto").webcrypto;
  app.context.console = { error() {} };
  app.context.localStorage.setItem = () => { throw new Error("storage full"); };
  vm.runInContext(`render = () => {}; closeModal = () => {}; showAddedAllergenAlert = () => {};
    globalThis.messages = []; showToast = (message) => messages.push(message);`, app.context);
  const start = app.source.indexOf('byId("food-form").addEventListener("submit"');
  const end = app.source.indexOf('byId("barcode-form").addEventListener', start);
  vm.runInContext(app.source.slice(start, end), app.context);
  app.form.values = { name: "Food", amount: "100", calories: "1", protein: "1", carbs: "1", fat: "1" };
  app.form.handlers.submit({ preventDefault() {}, currentTarget: app.form });
  assert.equal(app.context.messages.length, 1);
  assert.match(app.context.messages[0], /couldn't save/i);
  assert.equal(app.elements.get("storage-error").hidden, false);
  assert.equal(vm.runInContext("state.entries.length", app.context), 1);
  app.context.localStorage.setItem = () => {};
  assert.equal(vm.runInContext("saveState()", app.context), true);
  assert.equal(app.elements.get("storage-error").hidden, true);
});

test("storage failure still marks account changes dirty and schedules sync", () => {
  const app = createApp();
  app.context.console = { error() {} };
  app.context.localStorage.setItem = () => { throw new Error("storage full"); };
  vm.runInContext(`currentUser = { id: "user-1" }; syncInfo = null;
    showToast = () => {}; globalThis.syncScheduled = false;
    scheduleAccountSync = () => { syncScheduled = true; };`, app.context);
  assert.equal(vm.runInContext("saveState()", app.context), false);
  assert.equal(vm.runInContext("syncInfo.dirty", app.context), true);
  assert.equal(app.context.syncScheduled, true);
});
