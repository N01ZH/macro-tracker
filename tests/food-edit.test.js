"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");
const goalTargets = require("../goal-targets.js");
const proteinQuality = require("../protein-quality.js");
const foodData = require("../food-data-central.js");
const restaurantMenus = require("../restaurant-menus.js");
const mealTools = require("../meal-tools.js");

function createApp() {
  const elements = new Map();
  const field = () => ({
    value: "", handlers: {},
    addEventListener(type, handler) { this.handlers[type] = handler; },
  });
  const element = () => ({
    hidden: false, textContent: "", style: {}, children: [], handlers: {}, dataset: {},
    querySelector: () => ({ focus() {} }),
    setAttribute(name, value) { this[name] = value; },
    replaceChildren(...children) { this.children = children; },
    append(...children) { this.children.push(...children); },
    addEventListener(type, handler) { this.handlers[type] = handler; },
  });
  const form = {
    elements: {
      name: field(), brand: field(), ingredients: field(), proteinQuality: field(), amount: field(), restaurant: field(),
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
      MacroTrackerRestaurantMenus: restaurantMenus,
      MacroTrackerFoodSearch: require("../food-search.js"),
      MacroTrackerMealTools: mealTools,
    },
    navigator: { mediaDevices: { enumerateDevices: async () => [] } },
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
  vm.runInContext('setFoodFormMode("search")', context);
  return { context, elements, form, foodList, source };
}

test("add-food modes show the right fields and keep the portion editable", () => {
  const app = createApp();
  vm.runInContext("openAddFoodForm()", app.context);
  assert.equal(app.form.elements.amount.value, "100");
  assert.equal(app.elements.get("food-amount-field").hidden, true);
  assert.equal(app.elements.get("food-name-fields").disabled, true);
  assert.equal(app.elements.get("food-nutrition-fields").disabled, true);
  assert.equal(app.elements.get("food-submit-button").hidden, true);

  app.form.elements.amount.value = "250";
  vm.runInContext('setFoodFormMode("search")', app.context);
  assert.equal(app.form.elements.amount.value, "250");
  assert.equal(app.elements.get("food-name-fields").hidden, false);
  assert.equal(app.elements.get("food-search-section").hidden, false);
  assert.equal(app.elements.get("food-amount-field").hidden, true);
  assert.equal(app.elements.get("food-custom-details").hidden, true);
  assert.equal(app.elements.get("food-nutrition-fields").disabled, true);

  vm.runInContext('setFoodFormMode("custom")', app.context);
  assert.equal(app.form.elements.amount.value, "250");
  assert.equal(app.elements.get("food-search-section").hidden, true);
  assert.equal(app.elements.get("food-amount-field").hidden, false);
  assert.equal(app.elements.get("food-custom-details").hidden, false);
  assert.equal(app.elements.get("food-nutrition-fields").disabled, false);
  assert.equal(app.elements.get("food-submit-button").hidden, false);
});

function createRecipeSave(boxes, saveOk = true, setup = "") {
  const app = createApp();
  app.context.crypto = require("node:crypto").webcrypto;
  app.context.writes = [];
  app.context.messages = [];
  app.context.saveOk = saveOk;
  vm.runInContext(setup, app.context);
  vm.runInContext(`recipeDraft = [{
    food: { name: "Ingredient", unit: "g", calories: 160, protein: 8, carbs: 12, fat: 4 },
    amount: 1500,
  }];
  saveState = () => {
    if (saveOk) writes.push(JSON.parse(serializedState()));
    return saveOk;
  };
  render = renderMeals = () => {};
  showToast = (message) => messages.push(message);`, app.context);
  const start = app.source.indexOf('byId("recipe-form").addEventListener("submit"');
  const end = app.source.indexOf('byId("meals-panel").addEventListener("click"', start);
  vm.runInContext(app.source.slice(start, end), app.context);
  const form = {
    elements: { name: { value: "Chili" }, servings: { value: "6" }, boxes: { value: boxes } },
    reportValidity: () => true,
    reset() {},
  };
  app.elements.get("recipe-form").handlers.submit({ currentTarget: form, preventDefault() {} });
  return app.context;
}

test("free accounts keep three recipes and three meal boxes while Plus has no limit", () => {
  const free = 'currentUser = { id: "user-1" }; rewards = { role: () => "free", plus: () => false };';
  const withSaved = (key) => `const baseCollections = mealCollections;
    mealCollections = () => Object.assign(baseCollections(), { ${key}: [{ id: "a" }, { id: "b" }, { id: "c" }] });`;
  const recipes = createRecipeSave("", true, `${free} ${withSaved("recipes")}`);
  assert.equal(recipes.writes.length, 0);
  assert.match(recipes.messages.at(-1), /3 recipes/);
  const boxes = createRecipeSave("2", true, `${free} ${withSaved("mealPreps")}`);
  assert.equal(boxes.writes.length, 0);
  assert.match(boxes.messages.at(-1), /3 meal boxes/);
  const saveOnly = createRecipeSave("", true, `${free} ${withSaved("mealPreps")}`);
  assert.equal(saveOnly.writes.length, 1, "a recipe without boxes is not blocked by the box limit");
  const plus = createRecipeSave("2", true, 'currentUser = { id: "user-1" }; rewards = { role: () => "free", plus: () => true };'
    + withSaved("recipes"));
  assert.equal(plus.writes.length, 1);
});

test("saving a recipe allocates today's servings and meal boxes in a single save", () => {
  const { writes } = createRecipeSave("4");
  assert.equal(writes.length, 1);
  const [saved] = writes;
  const { recipes, mealPreps } = saved.profile.mealTracker;
  assert.equal(recipes[0].servings, 6);
  assert.equal(mealPreps[0].recipeId, recipes[0].id);
  assert.equal(mealPreps[0].remaining, 4);
  assert.equal(mealPreps[0].boxWeight, 250);
  assert.equal(mealPreps[0].perBox.calories, 400);
  assert.equal(saved.entries[0].amount, 2);
  assert.equal(saved.entries[0].unit, "portion");
  assert.equal(saved.entries[0].calories, 800);
});

test("recipe save distinguishes a blank box count, zero boxes, and all boxes", () => {
  for (const [input, servings, boxes] of [["", 0, 0], ["0", 6, 0], ["6", 0, 6]]) {
    const [saved] = createRecipeSave(input).writes;
    assert.equal(saved.profile.mealTracker.recipes.length, 1);
    assert.equal(saved.profile.mealTracker.mealPreps[0]?.remaining || 0, boxes);
    assert.equal(saved.entries[0]?.amount || 0, servings);
  }
});

test("recipe save rejects excess boxes and retains the draft without a partial split when storage fails", () => {
  const invalid = createRecipeSave("7");
  assert.equal(invalid.writes.length, 0);
  assert.match(invalid.messages[0], /between 0 and 6/);
  const failed = createRecipeSave("4", false);
  assert.equal(vm.runInContext("mealCollections().recipes.length", failed), 0);
  assert.equal(vm.runInContext("mealCollections().mealPreps.length", failed), 0);
  assert.equal(vm.runInContext("state.entries.length", failed), 0);
  assert.equal(vm.runInContext("recipeDraft.length", failed), 1);
});

test("meal-box mode lists all remaining boxes and uses the selected box", () => {
  const app = createApp();
  vm.runInContext(`state.profile = { mealTracker: { mealPreps: [
    { id: "prep-1", name: "Chili", boxes: 3, remaining: 2, boxWeight: 500,
      perBox: { calories: 600, protein: 40, carbs: 50, fat: 20 } },
    { id: "prep-2", name: "Oats", boxes: 2, remaining: 1, boxWeight: 350,
      perBox: { calories: 400, protein: 15, carbs: 60, fat: 10 } },
  ] } }; setFoodFormMode("meal-preps");`, app.context);

  const results = app.elements.get("food-meal-preps-results");
  assert.equal(app.elements.get("food-meal-preps-section").hidden, false);
  assert.equal(app.elements.get("food-name-fields").hidden, true);
  assert.equal(results.children.length, 2);
  assert.equal(results.children[0].children[0].children[0].textContent, "Chili");
  assert.match(results.children[0].children[0].children[1].textContent, /2 of 3 boxes left/);
  assert.equal(results.children[1].children[0].children[0].textContent, "Oats");

  vm.runInContext(`logMealPrepBox = (id) => { globalThis.selectedPrep = id; return true; };
    closeModal = () => { globalThis.foodModalClosed = true; };`, app.context);
  results.children[1].handlers.click();
  assert.equal(app.context.selectedPrep, "prep-2");
  assert.equal(app.context.foodModalClosed, true);
});

test("favorite matching recognizes saved foods by barcode or name and brand", () => {
  const app = createApp();
  const byBarcode = vm.runInContext(`isFavoriteEntry(
    { name: "Different label", brand: "Brand", barcode: "1234567890123" },
    [{ name: "Original label", brand: "Other", barcode: "1234567890123" }])`, app.context);
  const byName = vm.runInContext(`isFavoriteEntry(
    { name: "Greek Yogurt", brand: "Farm", barcode: "" },
    [{ name: "greek yogurt", brand: "farm", barcode: "" }])`, app.context);
  const differentBrand = vm.runInContext(`isFavoriteEntry(
    { name: "Greek Yogurt", brand: "Farm", barcode: "" },
    [{ name: "Greek Yogurt", brand: "Other", barcode: "" }])`, app.context);
  assert.equal(byBarcode, true);
  assert.equal(byName, true);
  assert.equal(differentBrand, false);
});

test("recipe editor exposes separate totals and ingredient modes", () => {
  const app = createApp();
  const recipe = {
    id: "recipe-1", name: "Oat bowl", servings: 2,
    ingredients: [{ food: { id: "oats", name: "Oats", unit: "g", calories: 380, protein: 13, carbs: 68, fat: 7 }, amount: 100 }],
  };
  vm.runInContext(`state.profile = { mealTracker: { favorites: [
    { id: "yogurt", name: "Yogurt", unit: "g", calories: 60, protein: 5, carbs: 4, fat: 2 },
  ] } };`, app.context);
  app.context.recipeForTest = recipe;
  vm.runInContext(`recipeEdit = { id: "recipe-1", mode: "choose", values: {},
    ingredients: recipeForTest.ingredients.map((item) => ({
      food: { ...window.MacroTrackerMealTools.normalizeProduct(item.food) }, amount: item.amount,
    })) }`, app.context);
  const choices = vm.runInContext("recipeEditFields(recipeForTest)", app.context);
  assert.match(choices, /Edit total macros/);
  assert.match(choices, /Edit ingredients/);

  vm.runInContext('recipeEdit.mode = "ingredients"', app.context);
  const ingredients = vm.runInContext("recipeEditFields(recipeForTest)", app.context);
  assert.match(ingredients, /data-mode="ingredients"/);
  assert.match(ingredients, /Save ingredients/);
  assert.match(ingredients, /data-recipe-ingredient-amount="0"/);
  assert.match(ingredients, /value="yogurt"/);

  vm.runInContext('recipeEdit.mode = "totals"', app.context);
  const totals = vm.runInContext("recipeEditFields(recipeForTest)", app.context);
  assert.match(totals, /data-mode="totals"/);
  assert.match(totals, /Save totals/);
});

test("camera picker retains only one labeled front-facing camera", async () => {
  const app = createApp();
  app.context.navigator.mediaDevices.enumerateDevices = async () => [
    { kind: "videoinput", deviceId: "rear", label: "Back Camera" },
    { kind: "videoinput", deviceId: "front-1", label: "Front Camera" },
    { kind: "videoinput", deviceId: "front-2", label: "Selfie Camera" },
    { kind: "videoinput", deviceId: "unknown", label: "USB Camera" },
    { kind: "audioinput", deviceId: "mic", label: "Microphone" },
  ];
  await vm.runInContext("renderCameraChoices(null)", app.context);
  const select = app.elements.get("camera-select");
  assert.deepEqual(select.children.map((option) => option.value), ["", "rear", "front-1", "unknown"]);
  assert.equal(app.elements.get("camera-choice").hidden, false);
});

test("dialogs follow the visual viewport and keep focused fields visible", () => {
  const app = createApp();
  const modal = app.elements.get("food-modal");
  const properties = {};
  const settingsProperties = {};
  for (const id of ["food-modal", "scanner-modal", "settings-modal", "allergen-alert-modal", "rewards-modal", "plus-trial-modal"]) {
    const target = id === "food-modal" ? properties : id === "settings-modal" ? settingsProperties : {};
    app.elements.get(id).style.setProperty = (name, value) => { target[name] = value; };
  }
  app.context.window.visualViewport = { offsetTop: 80, height: 360 };
  vm.runInContext("updateModalViewport()", app.context);
  assert.equal(properties["--modal-viewport-top"], "80px");
  assert.equal(properties["--modal-viewport-height"], "360px");
  assert.equal(settingsProperties["--modal-viewport-height"], "360px");
  let scrolled = false;
  const input = { matches: () => true, scrollIntoView: () => { scrolled = true; } };
  for (const id of ["scanner-modal", "settings-modal", "allergen-alert-modal", "rewards-modal", "plus-trial-modal"]) app.elements.get(id).hidden = true;
  modal.contains = (target) => target === input;
  modal.hidden = false;
  app.context.document.activeElement = input;
  vm.runInContext("keepModalFieldVisible()", app.context);
  assert.equal(scrolled, true);
  scrolled = false;
  modal.hidden = true;
  vm.runInContext("keepModalFieldVisible()", app.context);
  assert.equal(scrolled, false);
});

test("dialogs close only for a deliberate backdrop press and keep unsaved input", () => {
  const app = createApp();
  const documentHandlers = {};
  app.context.document.addEventListener = (type, handler) => { (documentHandlers[type] ||= []).push(handler); };
  const ids = ["food-modal", "scanner-modal", "settings-modal", "allergen-alert-modal", "rewards-modal", "plus-trial-modal"];
  const listeners = Object.fromEntries(ids.map((id) => [id, {}]));
  for (const id of ids) {
    app.elements.get(id).addEventListener = (type, handler) => { (listeners[id][type] ||= []).push(handler); };
  }
  const el = (id) => app.context.document.getElementById(id);
  el("account-reset-panel").hidden = true;
  vm.runInContext("closeModal = (modal) => { modal.hidden = true; globalThis.closed = (globalThis.closed || 0) + 1; };", app.context);
  const start = app.source.indexOf("let backdropPressModal = null;");
  const end = app.source.indexOf('byId("food-form").addEventListener("submit"', start);
  vm.runInContext(app.source.slice(start, end), app.context);
  const fire = (id, type, target) => listeners[id][type].forEach((handler) => handler({ target }));
  const press = (id, downTarget, upTarget = app.elements.get(id)) => {
    fire(id, "pointerdown", downTarget);
    fire(id, "click", upTarget);
  };
  const closed = () => app.context.closed || 0;
  const food = app.elements.get("food-modal");
  const field = { closest: () => ({}) };

  press("food-modal", field);
  assert.equal(closed(), 0, "a drag that starts inside the dialog must not close it");
  fire("food-modal", "click", food);
  assert.equal(closed(), 0, "a click without a backdrop press must not close it");
  fire("food-modal", "input", field);
  press("food-modal", food);
  assert.equal(closed(), 0, "typed input is protected from backdrop taps");
  for (const id of ids) app.elements.get(id).hidden = id !== "food-modal";
  documentHandlers.keydown.forEach((handler) => handler({ key: "Escape" }));
  assert.equal(closed(), 0, "typed input is protected from Escape");
  fire("food-modal", "reset", food);
  press("food-modal", food);
  assert.equal(closed(), 1, "a deliberate backdrop press closes a dialog without unsaved input");

  el("account-reset-panel").hidden = false;
  press("settings-modal", app.elements.get("settings-modal"));
  assert.equal(closed(), 1, "an unfinished password reset is protected");
  el("account-reset-panel").hidden = true;
  press("settings-modal", app.elements.get("settings-modal"));
  assert.equal(closed(), 2);

  const alert = app.elements.get("allergen-alert-modal");
  press("allergen-alert-modal", alert);
  assert.equal(closed(), 2, "the allergen warning ignores backdrop taps");
  for (const id of ids) app.elements.get(id).hidden = id !== "allergen-alert-modal";
  documentHandlers.keydown.forEach((handler) => handler({ key: "Escape" }));
  assert.equal(closed(), 3, "the allergen warning still closes with Escape");
});

test("viewport resizing updates the food dialog and reveals the focused field", () => {
  const app = createApp();
  const modal = app.elements.get("food-modal");
  const properties = {};
  const handlers = {};
  for (const id of ["scanner-modal", "settings-modal", "allergen-alert-modal", "rewards-modal", "plus-trial-modal"]) {
    app.elements.get(id).style.setProperty = () => {};
  }
  modal.style.setProperty = (name, value) => { properties[name] = value; };
  app.context.window.visualViewport = {
    offsetTop: 70, height: 320,
    addEventListener(name, handler) { handlers[name] = handler; },
  };
  app.context.setTimeout = (handler) => handler();
  let scrolled = false;
  const input = { matches: () => true, scrollIntoView: () => { scrolled = true; } };
  modal.contains = (target) => target === input;
  app.context.document.activeElement = input;
  const start = app.source.indexOf("if (window.visualViewport) {");
  const end = app.source.indexOf('byId("camera-start").addEventListener', start);
  vm.runInContext(app.source.slice(start, end), app.context);
  handlers.resize();
  assert.equal(properties["--modal-viewport-height"], "320px");
  assert.equal(properties["--modal-viewport-top"], "70px");
  assert.equal(scrolled, true);
});

test("name search lets the user choose a product and preserves its allergen and barcode data", async () => {
  const app = createApp();
  app.form.elements.name.value = "Abba Tonfisk";
  app.context.fetch = async (url) => {
    assert.equal(url.searchParams.get("search_terms"), "Abba Tonfisk");
    assert.equal(url.searchParams.get("tagtype_0"), "countries");
    assert.equal(url.searchParams.get("tag_0"), "sweden");
    assert.match(url.searchParams.get("fields"), /countries_tags/);
    return { ok: true, json: async () => ({ products: [{
      code: "1234567890123", product_name: "Tonfisk i vatten", brands: "Abba", quantity: "150 g",
      countries_tags: ["en:sweden"], image_front_small_url: "https://images.openfoodfacts.org/tuna.jpg",
      allergens_tags: ["en:fish"], traces_tags: ["en:milk"],
      nutriments: { "energy-kcal_100g": 100, proteins_100g: 23, carbohydrates_100g: 0, fat_100g: 1,
        sodium_100g: 0.1, "vitamin-c_100g": 0.00005, fiber_100g: 0,
        caffeine_100g: 0.032, sugars_100g: 3, "added-sugars_100g": 2, polyols_100g: 1, salt_100g: 0.2 },
    }] }) };
  };
  await vm.runInContext("searchFoodProducts()", app.context);
  const option = app.elements.get("food-search-results").children[0];
  assert.equal(option.children[0].children[0].src, "https://images.openfoodfacts.org/tuna.jpg");
  option.children[0].children[0].handlers.error();
  assert.equal(option.children[0].children[0].hidden, true);
  assert.equal(option.children[1].children[0].textContent, "Tonfisk i vatten");
  assert.equal(option.children[1].children[1].textContent, "Abba · 150 g");
  assert.match(option.children[1].children[2].textContent, /Protein quality unknown/i);
  option.handlers.click();
  assert.equal(app.elements.get("food-amount-field").hidden, false);
  assert.equal(app.elements.get("food-nutrition-fields").disabled, false);
  assert.equal(app.elements.get("food-custom-details").hidden, true);
  assert.equal(app.form.elements.amount.value, "150");
  assert.equal(app.form.elements.protein.value, "23");
  app.form.elements.amount.value = "225";
  vm.runInContext(`addEntry = (product, amount) => { globalThis.addedProduct = product; globalThis.addedAmount = amount; };
    closeModal = () => {}; showAddedAllergenAlert = () => {};`, app.context);
  const start = app.source.indexOf('byId("food-form").addEventListener("submit"');
  const end = app.source.indexOf('byId("barcode-form").addEventListener', start);
  vm.runInContext(app.source.slice(start, end), app.context);
  app.form.values = Object.fromEntries(Object.entries(app.form.elements).map(([name, field]) => [name, field.value]));
  app.form.handlers.submit({ preventDefault() {}, currentTarget: app.form });
  assert.equal(app.context.addedAmount, 225);
  assert.equal(app.context.addedProduct.barcode, "1234567890123");
  assert.deepEqual(Array.from(app.context.addedProduct.allergenTags), ["en:fish"]);
  assert.deepEqual(Array.from(app.context.addedProduct.traceTags), ["en:milk"]);
  assert.equal(app.context.addedProduct.ultraNutrients.sodium, 0.1);
  assert.equal(app.context.addedProduct.ultraNutrients["vitamin-c"], 0.00005);
  assert.equal(app.context.addedProduct.ultraNutrients.fiber, 0);
  assert.equal(app.context.addedProduct.ultraNutrients.caffeine, 0.032);
  assert.equal(app.context.addedProduct.ultraNutrients.sugars, 3);
  assert.equal(app.context.addedProduct.ultraNutrients["added-sugars"], 2);
  assert.equal(app.context.addedProduct.ultraNutrients.polyols, 1);
  assert.equal(app.context.addedProduct.ultraNutrients.salt, 0.2);
  app.form.values.protein = "25";
  app.form.handlers.submit({ preventDefault() {}, currentTarget: app.form });
  assert.equal(app.context.addedProduct.ultraNutrients, undefined);
});

test("Open Food Facts Ultra nutrients use milliliter and declared serving bases", () => {
  const app = createApp();
  const perHundredMl = vm.runInContext(`productFromOpenFoodFacts({ product: {
    code: "1234567890123", product_name: "Synthetic drink", nutrition_data_per: "100ml",
    nutriments: { "energy-kcal_100g": 40, proteins_100g: 1, carbohydrates_100g: 8, fat_100g: 0,
      fiber_100ml: 0.4, caffeine_100ml: 0.012, sugars_100ml: 6, "vitamin-b3_100ml": 0.00002 }
  } }, "1234567890123")`, app.context);
  assert.equal(perHundredMl.unit, "ml");
  assert.equal(perHundredMl.ultraNutrients.fiber, 0.4);
  assert.equal(perHundredMl.ultraNutrients.caffeine, 0.012);
  assert.equal(perHundredMl.ultraNutrients["vitamin-pp"], 0.00002);

  const perServing = vm.runInContext(`productFromOpenFoodFacts({ product: {
    code: "1234567890123", product_name: "Synthetic snack", nutrition_data_per: "serving", serving_size: "30 g",
    nutriments: { "energy-kcal_100g": 300, proteins_100g: 10, carbohydrates_100g: 40, fat_100g: 5,
      fiber_serving: 3, caffeine_serving: 0.006, sugars_serving: 4 }
  } }, "1234567890123")`, app.context);
  assert.equal(perServing.ultraNutrients.fiber, 10);
  assert.equal(perServing.ultraNutrients.caffeine, 0.02);
  assert.equal(perServing.ultraNutrients.sugars, 13.333333333333334);
});

test("Open Food Facts liquid vitamins fall back to the normalized 100 g field and recognize B5 and biotin", () => {
  const app = createApp();
  const product = vm.runInContext(`productFromOpenFoodFacts({ product: {
    code: "1234567890123", product_name: "Synthetic drink", nutrition_data_per: "100ml",
    nutriments: { "energy-kcal_100g": 40, proteins_100g: 1, carbohydrates_100g: 8, fat_100g: 0,
      "pantothenic-acid_100g": 0.0004, "biotin_100g": 0.000003 }
  } }, "1234567890123")`, app.context);
  assert.equal(product.unit, "ml");
  assert.equal(product.ultraNutrients["vitamin-b5"], 0.0004);
  assert.equal(product.ultraNutrients["vitamin-b7"], 0.000003);
  const preferred = vm.runInContext(`productFromOpenFoodFacts({ product: {
    code: "1234567890123", product_name: "Synthetic drink", nutrition_data_per: "100ml",
    nutriments: { "energy-kcal_100g": 40, proteins_100g: 1, carbohydrates_100g: 8, fat_100g: 0,
      "pantothenic-acid_100g": 0.0004, "pantothenic-acid_100ml": 0.0005 }
  } }, "1234567890123")`, app.context);
  assert.equal(preferred.ultraNutrients["vitamin-b5"], 0.0005);
});

test("USDA barcode lookup fetches detailed nutrients only for sparse verified matches", async () => {
  const app = createApp();
  const calls = [];
  app.context.fetch = async (input) => {
    const url = new URL(String(input));
    calls.push(url);
    if (url.pathname.endsWith("/foods/search")) {
      return { ok: true, json: async () => ({ foods: [{
        fdcId: 123, gtinUpc: "1234567890123", description: "Synthetic cereal",
        servingSize: 100, servingSizeUnit: "g",
        foodNutrients: [
          { nutrientId: 1008, value: 300, unitName: "KCAL" },
          { nutrientId: 1003, value: 10, unitName: "G" },
          { nutrientId: 1005, value: 50, unitName: "G" },
          { nutrientId: 1004, value: 5, unitName: "G" },
        ],
      }] }) };
    }
    return { ok: true, json: async () => ({
      fdcId: 123, gtinUpc: "1234567890123", description: "Synthetic cereal",
      servingSize: 100, servingSizeUnit: "g",
      foodNutrients: [
        { nutrientId: 1008, value: 999, unitName: "KCAL" },
        { nutrientId: 1003, value: 10, unitName: "G" },
        { nutrientId: 1005, value: 50, unitName: "G" },
        { nutrientId: 1004, value: 5, unitName: "G" },
        { nutrientId: 1079, value: 8, unitName: "G" },
        { nutrientId: 1093, value: 125, unitName: "MG" },
        { nutrient: { id: 1162, unitName: "MG" }, amount: 4 },
      ],
    }) };
  };
  const product = await vm.runInContext('lookupFoodDataCentral("1234567890123")', app.context);
  assert.equal(calls.length, 2);
  assert.equal(calls[0].pathname, "/fdc/v1/foods/search");
  assert.equal(calls[1].pathname, "/fdc/v1/food/123");
  assert.equal(product.ultraNutrients.fiber, 8);
  assert.equal(product.ultraNutrients.sodium, 0.125);
  assert.equal(product.ultraNutrients["vitamin-c"], 0.004);
  assert.equal(product.calories, 300);
});

test("USDA avoids the detail request when all tracked vitamins are present", async () => {
  const app = createApp();
  const calls = [];
  app.context.fetch = async (input) => {
    calls.push(new URL(String(input)));
    const nutrients = [
      [1008, 300, "KCAL"], [1003, 10, "G"], [1005, 50, "G"], [1004, 5, "G"],
      [1079, 8, "G"], [1258, 2, "G"], [1253, 5, "MG"], [1093, 125, "MG"],
      [1092, 200, "MG"], [1087, 100, "MG"], [1089, 2, "MG"], [1090, 40, "MG"],
      [1091, 150, "MG"], [1095, 3, "MG"], [1106, 40, "UG"], [1162, 4, "MG"],
      [1114, 2, "UG"],
      [1109, 1, "MG"], [1185, 1, "UG"], [1165, 1, "MG"], [1166, 1, "MG"],
      [1167, 1, "MG"], [1170, 1, "MG"], [1175, 1, "MG"], [1176, 1, "UG"],
      [1177, 1, "UG"], [1178, 1, "UG"],
    ].map(([nutrientId, value, unitName]) => ({ nutrientId, value, unitName }));
    return { ok: true, json: async () => ({ foods: [{
      fdcId: 321, gtinUpc: "1234567890123", description: "Synthetic cereal",
      servingSize: 100, servingSizeUnit: "g", foodNutrients: nutrients,
    }] }) };
  };
  const product = await vm.runInContext('lookupFoodDataCentral("1234567890123")', app.context);
  assert.equal(calls.length, 1);
  assert.equal(product.ultraNutrients.fiber, 8);
  assert.equal(product.ultraNutrients["vitamin-c"], 0.004);
});

test("USDA nutrient detail failure keeps the verified product and reports missing enrichment", async () => {
  const app = createApp();
  app.context.console = { ...console, warn() {} };
  app.context.fetch = async (input) => {
    if (new URL(String(input)).pathname.endsWith("/foods/search")) {
      return { ok: true, json: async () => ({ foods: [{
        fdcId: 123, gtinUpc: "1234567890123", description: "Synthetic cereal",
        servingSize: 100, servingSizeUnit: "g",
        foodNutrients: [
          { nutrientId: 1008, value: 300 }, { nutrientId: 1003, value: 10 },
          { nutrientId: 1005, value: 50 }, { nutrientId: 1004, value: 5 },
        ],
      }] }) };
    }
    return { ok: false, status: 429 };
  };
  const product = await vm.runInContext('lookupFoodDataCentral("1234567890123")', app.context);
  assert.equal(product.name, "Synthetic cereal");
  assert.equal(product.calories, 300);
  assert.equal(product.ultraDetailsUnavailable, true);
});

test("barcode nutrition snapshots survive portion edits but not product edits", () => {
  const app = createApp();
  app.context.crypto = { randomUUID: () => "food-1" };
  vm.runInContext(`saveState = () => true; render = () => {}; rolloverDate = () => {};
    const product = productFromOpenFoodFacts({ product: { product_name: "Food", nutriments: {
      "energy-kcal_100g": 100, proteins_100g: 10, carbohydrates_100g: 20, fat_100g: 2,
      fiber_100g: 3, sodium_100g: 0, iron_100g: -1, "vitamin-c_100g": null
    } } }, "12345678");
    addEntry(product, 100);
    globalThis.savedEntry = JSON.parse(JSON.stringify(state.entries[0]));`, app.context);
  const entry = JSON.parse(JSON.stringify(app.context.savedEntry));
  assert.deepEqual(entry.ultraNutrients, { fiber: 3, sodium: 0 });
  const product = { name: "Food", brand: "", ingredients: "", unit: "g", proteinQualityOverride: "auto",
    calories: 100, protein: 10, carbs: 20, fat: 2 };
  const update = vm.runInContext("updateFoodEntry", app.context);
  assert.deepEqual(update(entry, product, 200).ultraNutrients, { fiber: 3, sodium: 0 });
  assert.equal(update(entry, { ...product, protein: 11 }, 200).ultraNutrients, undefined);
  assert.equal(update(entry, { ...product, name: "Different food" }, 200).ultraNutrients, undefined);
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
  assert.match(app.elements.get("food-search-status").textContent, /couldn't search|Neither product database/i);
});

test("name search checks USDA candidates against Swedish Open Food Facts listings", async () => {
  const app = createApp();
  app.context.console = { error() {} };
  app.form.elements.name.value = "Coca Cola";
  app.context.fetch = async (url) => {
    const address = new URL(url);
    if (address.pathname === "/cgi/search.pl") return { ok: false, status: 503 };
    if (address.hostname === "api.nal.usda.gov") {
      assert.equal(address.searchParams.get("query"), "Coca Cola");
      return { ok: true, json: async () => ({ foods: [{ gtinUpc: "54490703" }, { gtinUpc: "12345678" }] }) };
    }
    const swedish = address.pathname.includes("54490703");
    return { ok: true, json: async () => ({ status: 1, product: {
      code: swedish ? "54490703" : "12345678", product_name: "Coca-Cola Classic 0,33l",
      countries_tags: [swedish ? "en:sweden" : "en:united-states"],
      nutriments: { "energy-kcal_100g": 42, proteins_100g: 0, carbohydrates_100g: 10.6, fat_100g: 0 },
    } }) };
  };
  await vm.runInContext("searchFoodProducts()", app.context);
  assert.match(app.elements.get("food-search-status").textContent, /Swedish-listed products found through USDA/i);
  assert.equal(app.elements.get("food-search-results").children.length, 1);
  app.elements.get("food-search-results").children[0].handlers.click();
  assert.equal(app.form.elements.amount.value, "330");
  assert.equal(app.form.elements.calories.value, "42");
  assert.equal(vm.runInContext("selectedManualProduct.source", app.context), "Open Food Facts");
});

test("fast-food search uses restaurant menus without contacting barcode providers and logs fractions of a portion", async () => {
  const app = createApp();
  vm.runInContext('setFoodFormMode("fast-food")', app.context);
  app.form.elements.name.value = "Big Mac";
  app.context.fetch = () => assert.fail("restaurant lookup must not call a provider");
  await vm.runInContext("searchFoodProducts()", app.context);
  assert.match(app.elements.get("food-search-status").textContent, /Choose a restaurant/);
  app.form.elements.restaurant.value = "Burger King";
  await vm.runInContext("searchFoodProducts()", app.context);
  assert.equal(app.elements.get("food-search-results").children.length, 0);
  app.form.elements.restaurant.value = "McDonald's";
  await vm.runInContext("searchFoodProducts()", app.context);
  const results = app.elements.get("food-search-results").children;
  assert.equal(results.length, 1);
  assert.equal(results[0].children[1].children[0].textContent, "Big Mac");
  results[0].handlers.click();
  assert.equal(app.elements.get("food-amount-field").hidden, false);
  assert.equal(app.form.elements.brand.value, "McDonald's");
  assert.equal(app.form.elements.amount.value, "1");
  assert.equal(app.form.elements.calories.value, "548");
  app.context.crypto = { randomUUID: () => "menu-entry" };
  vm.runInContext(`saveState = () => true; render = () => {};
    addEntry(selectedManualProduct, 0.5);`, app.context);
  assert.equal(vm.runInContext("state.entries[0].calories", app.context), 274);
  assert.equal(vm.runInContext("state.entries[0].barcode", app.context), "");
  assert.equal(vm.runInContext("state.entries[0].unit", app.context), "portion");
  assert.equal(vm.runInContext("updateFoodEntry(state.entries[0], selectedManualProduct, 2).calories", app.context), 1096);
});

test("menu items without published nutrition do not prefill zero macros", async () => {
  const app = createApp();
  vm.runInContext('setFoodFormMode("fast-food")', app.context);
  app.form.elements.restaurant.value = "Mr York";
  await vm.runInContext("searchFoodProducts()", app.context);
  app.elements.get("food-search-results").children[0].handlers.click();
  assert.equal(app.form.elements.calories.value, "");
  assert.equal(app.elements.get("food-custom-details").hidden, false);
});

test("MAX nuggets are searchable in English and Swedish and use portion nutrition", async () => {
  const app = createApp();
  vm.runInContext('setFoodFormMode("fast-food")', app.context);
  app.form.elements.restaurant.value = "Max";
  app.form.elements.name.value = "chicken nuggets";
  app.context.fetch = () => assert.fail("restaurant lookup must not call a provider");
  await vm.runInContext("searchFoodProducts()", app.context);
  const results = app.elements.get("food-search-results").children;
  assert.deepEqual(results.map((result) => result.children[1].children[0].textContent),
    ["Chicken nuggets - 4 bitar", "Chicken nuggets - 6 bitar", "Chicken nuggets - 9 bitar"]);
  results[1].handlers.click();
  assert.equal(app.form.elements.amount.value, "1");
  assert.deepEqual(["calories", "protein", "carbs", "fat"].map((key) => app.form.elements[key].value),
    ["283", "16.6", "22", "14.3"]);
  assert.equal(restaurantMenus.searchRestaurant("Max", "kycklingnuggets 9").products[0].calories, 425);
});

test("one corrected search keeps Swedish nutrition checks and caches the real product", async () => {
  const app = createApp();
  const queries = [];
  app.form.elements.name.value = "Arla mjölkk";
  app.context.fetch = async (url) => {
    const term = url.searchParams.get("search_terms");
    queries.push(term);
    const food = { product_name: "Arla mjölk", countries_tags: ["en:sweden"],
      nutriments: { "energy-kcal_100g": 44, proteins_100g: 3.5, carbohydrates_100g: 4, fat_100g: 1.5 } };
    return { ok: true, json: async () => ({ products: term === "arla mjölk" ? [
      food, { ...food, countries_tags: ["en:denmark"] }, { ...food, nutriments: {} },
    ] : [] }) };
  };
  await vm.runInContext("searchFoodProducts()", app.context);
  await vm.runInContext("searchFoodProducts()", app.context);
  assert.deepEqual(queries, ["Arla mjölkk", "arla mjölk"]);
  assert.match(app.elements.get("food-search-status").textContent, /Similar spelling: arla mjölk/);
  const results = app.elements.get("food-search-results").children;
  assert.equal(results.length, 1);
  results[0].handlers.click();
  assert.equal(app.form.elements.name.value, "Arla mjölk");
  assert.equal(app.form.elements.calories.value, "44");
});

test("spelling suggestions stay bounded, ignore numbers, and work on local menus", () => {
  const { suggest } = require("../food-search.js");
  assert.equal(suggest("kyckilng", []), "kyckling");
  assert.equal(suggest("mjolk", []), "mjölk");
  assert.equal(suggest("kokus grädde", []), "kokos grädde");
  assert.equal(suggest("kokusgrädde", []), "kokosgrädde");
  assert.equal(suggest("flakex", [{ name: "Flakes" }]), "Flakes");
  assert.equal(suggest("12345678 30g", []), null);
  assert.equal(suggest("ris", []), null);
  assert.equal(suggest("testa", [{ name: "testo testu" }]), null);
  const { searchAlternatives } = require("../food-search.js");
  assert.deepEqual(searchAlternatives("kokus grädde", []), [
    { query: "kokos grädde", corrected: true },
    { query: "kokosgrädde", corrected: true },
  ]);
  assert.deepEqual(searchAlternatives("kokos grädde", []), [
    { query: "kokosgrädde", corrected: false },
  ]);
  assert.equal(restaurantMenus.searchRestaurant("Burger King", "whoppre").products[0].name, "Whopper");
  assert.equal(restaurantMenus.searchRestaurant("McDonald's", "bog").products.length, 0);
});

test("misspelled split compound searches can find a joined Swedish product name", async () => {
  const app = createApp();
  const queries = [];
  app.form.elements.name.value = "kokus grädde";
  app.context.fetch = async (input) => {
    const url = new URL(String(input));
    if (url.pathname !== "/cgi/search.pl") assert.fail(`Unexpected provider request: ${url.pathname}`);
    const term = url.searchParams.get("search_terms");
    queries.push(term);
    return {
      ok: true,
      json: async () => ({
        products: term === "kokosgrädde" ? [{
          code: "7340083491955",
          product_name: "Ekologisk Kokosgrädde, 22%",
          brands: "Garant",
          countries_tags: ["en:sweden"],
          nutriments: {
            "energy-kcal_100g": 219,
            proteins_100g: 2.2,
            carbohydrates_100g: 3,
            fat_100g: 22,
          },
        }] : [],
      }),
    };
  };
  await vm.runInContext("searchFoodProducts()", app.context);
  assert.deepEqual(queries, ["kokus grädde", "kokos grädde", "kokosgrädde"]);
  assert.equal(app.elements.get("food-search-results").children.length, 1);
  assert.match(app.elements.get("food-search-status").textContent, /Similar spelling: kokosgrädde/);
});

test("a superseded spelling correction cannot replace results or start USDA", async () => {
  const app = createApp();
  app.form.elements.name.value = "kyckilng";
  let calls = 0;
  app.context.fetch = async () => {
    calls++;
    if (calls === 2) vm.runInContext("resetFoodProductSearch()", app.context);
    return { ok: true, json: async () => ({ products: [] }) };
  };
  await vm.runInContext("searchFoodProducts()", app.context);
  assert.equal(calls, 2);
  assert.equal(app.elements.get("food-search-status").textContent, "");
});

test("empty Open Food Facts results fall back to USDA on the first search and cache successful results", async () => {
  const app = createApp();
  app.form.elements.name.value = "Coca Cola";
  let calls = 0;
  app.context.fetch = async (input) => {
    calls += 1;
    const url = new URL(String(input));
    if (url.pathname === "/cgi/search.pl") return { ok: true, json: async () => ({ products: [] }) };
    if (url.pathname === "/fdc/v1/foods/search") {
      return { ok: true, json: async () => ({ foods: [{ gtinUpc: "54490703" }] }) };
    }
    return { ok: true, json: async () => ({ status: 1, product: {
      code: "54490703", product_name: "Coca-Cola Classic", brands: "Coca-Cola",
      countries_tags: ["en:sweden"],
      nutriments: { "energy-kcal_100g": 42, proteins_100g: 0, carbohydrates_100g: 10.6, fat_100g: 0 },
    } }) };
  };
  await vm.runInContext("searchFoodProducts()", app.context);
  assert.equal(calls, 3);
  assert.equal(app.elements.get("food-search-results").children.length, 1);
  assert.match(app.elements.get("food-search-status").textContent, /found through USDA/i);
  await vm.runInContext("searchFoodProducts()", app.context);
  assert.equal(calls, 3);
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

test("switching to custom mode ignores a pending name search", async () => {
  const app = createApp();
  app.form.elements.name.value = "Food";
  let release;
  app.context.fetch = () => new Promise((resolve) => { release = resolve; });
  const pending = vm.runInContext("searchFoodProducts()", app.context);
  vm.runInContext('setFoodFormMode("custom")', app.context);
  release({ ok: true, json: async () => ({ products: [] }) });
  await pending;
  assert.equal(app.elements.get("food-search-status").textContent, "");
  assert.equal(app.elements.get("food-custom-details").hidden, false);
  assert.equal(app.elements.get("food-nutrition-fields").disabled, false);
});

test("USDA fallback reports no Swedish results and cannot show unverified products", async () => {
  const app = createApp();
  app.context.console = { error() {} };
  app.form.elements.name.value = "Tuna";
  let foods = [{ gtinUpc: "12345678" }];
  app.context.fetch = async (url) => {
    const address = new URL(url);
    if (address.pathname === "/cgi/search.pl") return { ok: false, status: 503 };
    if (address.hostname === "api.nal.usda.gov") return { ok: true, json: async () => ({ foods }) };
    return { ok: true, json: async () => ({ status: 1, product: {
      code: "12345678", product_name: "Tuna", countries_tags: ["en:france"],
      nutriments: { "energy-kcal_100g": 100, proteins_100g: 23, carbohydrates_100g: 0, fat_100g: 1 },
    } }) };
  };
  await vm.runInContext("searchFoodProducts()", app.context);
  assert.equal(app.elements.get("food-search-results").children.length, 0);
  assert.match(app.elements.get("food-search-status").textContent, /No Swedish-listed products/i);
  foods = [];
  await vm.runInContext("searchFoodProducts()", app.context);
  assert.match(app.elements.get("food-search-status").textContent, /No Swedish-listed products/i);
});

test("name search excludes products without a Swedish listing and shows missing details", async () => {
  const app = createApp();
  app.form.elements.name.value = "Food";
  const nutrients = { "energy-kcal_100g": 100, proteins_100g: 1, carbohydrates_100g: 1, fat_100g: 1 };
  app.context.fetch = async () => ({ ok: true, json: async () => ({ products: [
    { product_name: "Swedish food", countries_tags: ["en:sweden"], nutriments: nutrients },
    { product_name: "Other food", countries_tags: ["en:france"], nutriments: nutrients },
    { product_name: "Unknown country", nutriments: nutrients },
  ] }) });
  await vm.runInContext("searchFoodProducts()", app.context);
  const results = app.elements.get("food-search-results").children;
  assert.equal(results.length, 1);
  assert.equal(results[0].children[0].textContent, "No image");
  assert.equal(results[0].children[1].children[1].textContent, "Brand unavailable · Size unavailable");
});

test("fallback reports a failure when Swedish product listings cannot be verified", async () => {
  const app = createApp();
  app.context.console = { error() {} };
  app.form.elements.name.value = "Food";
  app.context.fetch = async (url) => {
    const address = new URL(url);
    if (address.hostname === "api.nal.usda.gov") return { ok: true, json: async () => ({ foods: [{ gtinUpc: "4006381333931" }] }) };
    return { ok: false, status: 503 };
  };
  await vm.runInContext("searchFoodProducts()", app.context);
  assert.equal(app.elements.get("food-search-results").children.length, 0);
  assert.match(app.elements.get("food-search-status").textContent, /couldn't search or verify|Neither product database/i);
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
    ultraNutrients: { fiber: 3 },
  };
  app.context.entry = entry;
  vm.runInContext("state.entries = [entry]; saveState = () => {}; render = () => {}; closeModal = () => {}; showToast = () => {}", app.context);

  const firstClick = app.source.indexOf('byId("food-list").addEventListener("click"');
  const clickStart = app.source.indexOf('byId("food-list").addEventListener("click"', firstClick + 1);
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
  assert.equal(entry.ultraNutrients, undefined);
  assert.equal(vm.runInContext("state.entries.length", app.context), 1);
});

test("adding a manual food opens an allergen alert only for matching ingredients", () => {
  const app = createApp();
  vm.runInContext('setFoodFormMode("custom")', app.context);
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

test("custom product nutrition scales to the chosen amount", () => {
  const app = createApp();
  app.context.crypto = require("node:crypto").webcrypto;
  vm.runInContext(`setFoodFormMode("custom"); render = () => {}; closeModal = () => {};
    showToast = () => {}; showAddedAllergenAlert = () => {};`, app.context);
  const start = app.source.indexOf('byId("food-form").addEventListener("submit"');
  const end = app.source.indexOf('byId("barcode-form").addEventListener', start);
  vm.runInContext(app.source.slice(start, end), app.context);
  app.form.values = { name: "Oats", brand: "Brand", ingredients: "oats", amount: "250",
    calories: "100", protein: "8", carbs: "20", fat: "2" };
  app.form.handlers.submit({ preventDefault() {}, currentTarget: app.form });
  const entry = vm.runInContext("state.entries[0]", app.context);
  assert.equal(entry.amount, 250);
  assert.equal(entry.calories, 250);
  assert.equal(entry.protein, 20);
  assert.equal(entry.carbs, 50);
  assert.equal(entry.fat, 5);
  assert.equal(entry.ingredients, "oats");
});

test("custom product nutrition accepts a comma or a period as the decimal separator", () => {
  const app = createApp();
  app.context.crypto = require("node:crypto").webcrypto;
  vm.runInContext(`setFoodFormMode("custom"); render = () => {}; closeModal = () => {};
    showToast = () => {}; showAddedAllergenAlert = () => {};`, app.context);
  const start = app.source.indexOf('byId("food-form").addEventListener("submit"');
  const end = app.source.indexOf('byId("barcode-form").addEventListener', start);
  vm.runInContext(app.source.slice(start, end), app.context);
  app.form.values = { name: "Oats", amount: "50,5", calories: "100.5", protein: "8,2", carbs: "20", fat: ",5" };
  app.form.handlers.submit({ preventDefault() {}, currentTarget: app.form });
  const entry = vm.runInContext("state.entries[0]", app.context);
  assert.equal(entry.amount, 50.5);
  assert.ok(Math.abs(entry.protein - 8.2 * 0.505) < 1e-9);
  assert.ok(Math.abs(entry.fat - 0.5 * 0.505) < 1e-9);
  app.form.values = { name: "Oats", amount: "1,2,3", calories: "1", protein: "1", carbs: "1", fat: "1" };
  app.form.handlers.submit({ preventDefault() {}, currentTarget: app.form });
  assert.equal(vm.runInContext("state.entries.length", app.context), 1);
  assert.match(app.elements.get("food-form-error").textContent, /Check your serving amount/);
});

test("decimal fields parse comma and period but keep their min, max, and step limits", () => {
  const app = createApp();
  const parse = (value) => app.context.parseDecimal(value);
  assert.equal(parse("12,5"), 12.5);
  assert.equal(parse("12.5"), 12.5);
  assert.equal(parse(" ,5 "), 0.5);
  assert.equal(parse("7,"), 7);
  for (const invalid of ["", "1,2,3", "1.2,3", "1e3", "12,5 g", "abc", "."]) assert.ok(Number.isNaN(parse(invalid)), invalid);
  const error = (value, attributes) => app.context.decimalInputError({ value, getAttribute: (name) => attributes[name] ?? null });
  const weight = { min: "30", max: "350", step: "0.1" };
  assert.equal(error("72,5", weight), "");
  assert.equal(error("72.5", weight), "");
  assert.equal(error("", weight), "");
  assert.equal(error("72,55", weight), "Enter a number in steps of 0.1.");
  assert.equal(error("29,9", weight), "Enter a number between 30 and 350.");
  assert.equal(error("7O", weight), "Enter a number.");
  const calories = { min: "500", max: "10000", step: "50" };
  assert.equal(error("2050", calories), "");
  assert.equal(error("2025", calories), "Enter a number in steps of 50.");
  assert.equal(error("0,01", { min: "0.01", max: "5000", step: "any" }), "");
  vm.runInContext('state.profile = { country: "Sweden" }', app.context);
  app.context.window.MacroTrackerLocalization = require("../localization.js");
  assert.equal(error("72,55", weight), "Ange ett tal i steg om 0,1.");
  assert.equal(error("400", weight), "Ange ett tal mellan 30 och 350.");
});

test("a storage failure is not replaced by a success message when adding food", () => {
  const app = createApp();
  vm.runInContext('setFoodFormMode("custom")', app.context);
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
