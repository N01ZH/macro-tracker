"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");
const proteinQuality = require("../protein-quality.js");
const mealTools = require("../meal-tools.js");
const foodRating = require("../food-rating.js");

test("daily protein goal arm and glow follow the protein total and goal", () => {
  const elements = new Map();
  const element = () => ({
    style: {}, setAttribute(name, value) { this[name] = value; },
    replaceChildren(...children) { this.children = children; },
    append(...children) { this.children ||= []; this.children.push(...children); },
    querySelector() { return { textContent: "" }; },
  });
  const context = vm.createContext({
    window: { MacroMateSupabase: { peekSession: () => null }, MacroTrackerProteinQuality: proteinQuality, MacroTrackerMealTools: mealTools, MacroTrackerFoodRating: foodRating },
    localStorage: { getItem: () => null },
    document: {
      getElementById(id) { if (!elements.has(id)) elements.set(id, element()); return elements.get(id); },
      createElement: element,
    },
    Date, Intl, console, setTimeout, clearTimeout,
  });
  const source = fs.readFileSync(path.join(__dirname, "../app.js"), "utf8");
  vm.runInContext(source.slice(0, source.indexOf('byId("add-food-button").addEventListener')), context);
  vm.runInContext(`state.goals.calories = 2000; state.goals.protein = 150;
    state.entries = [{ id: "1", date: state.date, name: "Food", amount: 100,
      calories: 3000, protein: 149, carbs: 1, fat: 1 }]; render();`, context);
  assert.equal(elements.get("goal-glow").hidden, true);
  assert.equal(elements.get("goal-arm-under").hidden, false);
  assert.equal(elements.get("goal-arm-met").hidden, true);
  assert.equal(elements.get("goal-arm")["aria-label"], "Daily protein goal not yet reached");
  vm.runInContext("state.entries[0].protein = 150; render()", context);
  assert.equal(elements.get("goal-glow").hidden, false);
  assert.equal(elements.get("goal-arm-under").hidden, true);
  assert.equal(elements.get("goal-arm-met").hidden, false);
  assert.equal(elements.get("goal-arm")["aria-label"], "Daily protein goal reached");
  vm.runInContext("state.entries[0].protein = 160; render()", context);
  assert.equal(elements.get("goal-arm-met").hidden, false);
  vm.runInContext("state.goals.protein = 160; render()", context);
  assert.equal(elements.get("goal-glow").hidden, false);
  vm.runInContext("state.goals.protein = 170; render()", context);
  assert.equal(elements.get("goal-arm-under").hidden, false);
  assert.equal(elements.get("goal-arm-met").hidden, true);
  vm.runInContext("state.entries = []; render()", context);
  assert.equal(elements.get("goal-glow").hidden, true);
  assert.equal(elements.get("goal-arm-under").hidden, false);
  vm.runInContext(`state.entries = [{ id: "ultra-food", date: state.date, name: "Vitamin food",
    amount: 100, calories: 100, protein: 1, carbs: 10, fat: 1,
    ultraNutrients: { fiber: 5 } }];
    state.entries[0].ultraBasis = ultraProductBasis(state.entries[0]); render();`, context);
  assert.match(elements.get("ultra-results").innerHTML, /5 g/);
  vm.runInContext("state.entries = []; render()", context);
  assert.doesNotMatch(elements.get("ultra-results").innerHTML, /Vitamin food|5 g/);
  assert.equal(elements.get("ultra-status").textContent, "No foods logged today.");
});

test("food units cannot inject HTML into the food log", () => {
  const elements = new Map();
  const element = () => ({
    style: {},
    setAttribute() {},
    replaceChildren(...children) { this.children = children; },
    append(...children) { this.children ||= []; this.children.push(...children); },
    querySelector() { return { textContent: "" }; },
  });

  const context = vm.createContext({
    window: { MacroMateSupabase: { peekSession: () => null }, MacroTrackerProteinQuality: proteinQuality, MacroTrackerMealTools: mealTools, MacroTrackerFoodRating: foodRating },
    localStorage: { getItem: () => null },
    document: {
      getElementById(id) {
        if (!elements.has(id)) elements.set(id, element());
        return elements.get(id);
      },
      createElement: element,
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
  vm.runInContext(`
    state.entries = [{ id: "1", date: state.date, name: "Food", amount: 100,
      unit: '<img src=x onerror=alert(1)>', calories: 1, protein: 1, carbs: 1, fat: 1 }];
    render();
  `, context);
  const html = elements.get("food-list").children[0].innerHTML;
  assert.doesNotMatch(html, /<img|onerror/);
  assert.match(html, /100 g/);
});

test("food badges only show declared or possible allergen matches", () => {
  const elements = new Map();
  const element = () => ({
    style: {}, setAttribute() {},
    replaceChildren(...children) { this.children = children; },
    append(...children) { this.children ||= []; this.children.push(...children); },
    querySelector() { return { textContent: "" }; },
  });
  const context = vm.createContext({
    window: { MacroMateSupabase: { peekSession: () => null }, MacroTrackerProteinQuality: proteinQuality, MacroTrackerMealTools: mealTools, MacroTrackerFoodRating: foodRating },
    localStorage: { getItem: () => null },
    document: {
      getElementById(id) { if (!elements.has(id)) elements.set(id, element()); return elements.get(id); },
      createElement: element,
    },
    Date, Intl, console, setTimeout, clearTimeout,
  });
  const source = fs.readFileSync(path.join(__dirname, "../app.js"), "utf8");
  vm.runInContext(source.slice(0, source.indexOf('byId("add-food-button").addEventListener')), context);
  vm.runInContext(`state.entries = [
    { id: "1", date: state.date, name: "Food", amount: 100, calories: 1, protein: 1, carbs: 1, fat: 1,
      allergenTags: ["en:milk"], traceTags: ["en:peanuts"], ingredients: "soy" }
  ]; state.profile = { allergies: ["milk"] }; render();`, context);
  const html = () => elements.get("food-list").children[0].innerHTML;
  assert.match(html(), />Allergic</);
  vm.runInContext('state.profile.allergies = ["milk", "peanuts"]; render()', context);
  assert.match(html(), />Allergic</);
  assert.match(html(), />Possible allergen</);
  vm.runInContext('state.profile.allergies = ["peanuts"]; render()', context);
  assert.match(html(), />Possible allergen</);
  assert.doesNotMatch(html(), />Allergic</);
  vm.runInContext('state.profile.allergies = ["soybeans"]; render()', context);
  assert.match(html(), />Possible allergen</);
  vm.runInContext('state.profile.allergies = ["eggs"]; render()', context);
  assert.doesNotMatch(html(), />Safety unknown</);
  vm.runInContext('state.entries[0] = { ...state.entries[0], allergenTags: null, traceTags: null, ingredients: "" }; render()', context);
  assert.doesNotMatch(html(), />Safety unknown</);
  vm.runInContext('state.profile.allergies = []; render()', context);
  assert.doesNotMatch(html(), /allergen-badge/);
});

test("protein quality is not shown for foods with no protein", () => {
  const elements = new Map();
  const element = () => ({
    style: {}, setAttribute() {},
    replaceChildren(...children) { this.children = children; },
    append(...children) { this.children ||= []; this.children.push(...children); },
    querySelector() { return { textContent: "" }; },
  });
  const context = vm.createContext({
    window: { MacroMateSupabase: { peekSession: () => null }, MacroTrackerProteinQuality: proteinQuality, MacroTrackerMealTools: mealTools, MacroTrackerFoodRating: foodRating },
    localStorage: { getItem: () => null },
    document: {
      getElementById(id) { if (!elements.has(id)) elements.set(id, element()); return elements.get(id); },
      createElement: element,
    },
    Date, Intl, console, setTimeout, clearTimeout,
  });
  const source = fs.readFileSync(path.join(__dirname, "../app.js"), "utf8");
  vm.runInContext(source.slice(0, source.indexOf('byId("add-food-button").addEventListener')), context);
  vm.runInContext(`state.entries = [
    { id: "1", date: state.date, name: "Cola", amount: 330, calories: 139, protein: 0, carbs: 35, fat: 0 }
  ]; state.profile = { allergies: [] }; render();`, context);
  const html = elements.get("food-list").children[0].innerHTML;
  assert.doesNotMatch(html, /protein quality unverified|lower-quality estimate/);
});

test("existing logged Wave water displays its barcode-based protein estimate", () => {
  const elements = new Map();
  const element = () => ({
    style: {}, setAttribute() {},
    replaceChildren(...children) { this.children = children; },
    append(...children) { this.children ||= []; this.children.push(...children); },
    querySelector() { return { textContent: "" }; },
  });
  const context = vm.createContext({
    window: { MacroMateSupabase: { peekSession: () => null }, MacroTrackerProteinQuality: proteinQuality, MacroTrackerMealTools: mealTools, MacroTrackerFoodRating: foodRating },
    localStorage: { getItem: () => null },
    document: {
      getElementById(id) { if (!elements.has(id)) elements.set(id, element()); return elements.get(id); },
      createElement: element,
    },
    Date, Intl, console, setTimeout, clearTimeout,
  });
  const source = fs.readFileSync(path.join(__dirname, "../app.js"), "utf8");
  vm.runInContext(source.slice(0, source.indexOf('byId("add-food-button").addEventListener')), context);
  vm.runInContext(`state.entries = [
    { id: "1", date: state.date, name: "Pear & Lime", brand: "Wave", barcode: "7350160440028",
      ingredients: "", amount: 330, calories: 79.2, protein: 19.8, carbs: 0, fat: 0 }
  ]; render();`, context);
  assert.match(elements.get("food-list").children[0].innerHTML, /Lower-quality protein estimate/);
  assert.match(elements.get("protein-quality-summary").textContent, /20 g estimated lower-quality/);
  vm.runInContext(`state.entries[0] = { ...state.entries[0], name: "Lemon/Lime", barcode: "7350160440035" }; render();`, context);
  assert.match(elements.get("food-list").children[0].innerHTML, /Lower-quality protein estimate/);
  assert.match(elements.get("protein-quality-summary").textContent, /20 g estimated lower-quality/);
});

test("daily pace markers align to the expected position on all macro bars", () => {
  const elements = new Map();
  const element = () => ({
    style: {}, setAttribute() {},
    replaceChildren() {},
    append(...children) { this.children ||= []; this.children.push(...children); },
    querySelector() { return { textContent: "" }; },
  });
  const context = vm.createContext({
    window: { MacroMateSupabase: { peekSession: () => null }, MacroTrackerProteinQuality: proteinQuality, MacroTrackerMealTools: mealTools, MacroTrackerFoodRating: foodRating },
    localStorage: { getItem: () => null },
    document: {
      getElementById(id) { if (!elements.has(id)) elements.set(id, element()); return elements.get(id); },
      createElement: element,
    },
    Date, Intl, console, setTimeout, clearTimeout,
  });
  const source = fs.readFileSync(path.join(__dirname, "../app.js"), "utf8");
  vm.runInContext(source.slice(0, source.indexOf('byId("add-food-button").addEventListener')), context);
  vm.runInContext(`dayProgress = () => 0.5;
    renderPace({ calories: 1000, protein: 75, carbs: 110, fat: 32 });`, context);
  for (const key of ["calories", "protein", "carbs", "fat"]) {
    assert.equal(elements.get(`${key}-pace-marker`).style.left, "50%");
  }
});
