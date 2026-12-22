"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");
const goalTargets = require("../goal-targets.js");
const proteinQuality = require("../protein-quality.js");
const mealTools = require("../meal-tools.js");

function createProfileTools() {
  const elements = new Map();
  const context = vm.createContext({
    window: {
      MacroMateSupabase: { peekSession: () => null },
      MacroMateGoalTargets: goalTargets,
      MacroTrackerProteinQuality: proteinQuality,
      MacroTrackerMealTools: mealTools,
    },
    localStorage: { getItem: () => null, setItem() {} },
    document: {
      getElementById(id) {
        if (!elements.has(id)) elements.set(id, { hidden: false, textContent: "", style: {}, querySelector: () => ({}) });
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
  return context;
}

test("birthdate calculates age accurately before and on a birthday", () => {
  const context = createProfileTools();
  assert.equal(vm.runInContext('calculateAgeFromBirthDate("1994-06-15", new Date(2024, 5, 14))', context), 29);
  assert.equal(vm.runInContext('calculateAgeFromBirthDate("1994-06-15", new Date(2024, 5, 15))', context), 30);
});

test("rejects invalid and future birthdates and adult estimates for minors", () => {
  const context = createProfileTools();
  assert.equal(vm.runInContext('calculateAgeFromBirthDate("2024-02-31", new Date(2024, 5, 15))', context), null);
  assert.equal(vm.runInContext('calculateAgeFromBirthDate("2025-01-01", new Date(2024, 5, 15))', context), null);
  assert.equal(vm.runInContext(`calculateProfileGoals({
    birthDate: "2010-01-01", sex: "female", heightCm: 165, weightKg: 65,
    activityLevel: "moderate", trainingType: "strength", weightGoal: "maintain"
  }, new Date(2024, 5, 15))`, context), null);
});

test("training type adjusts the estimated protein target", () => {
  const context = createProfileTools();
  const goals = (trainingType) => vm.runInContext(`calculateProfileGoals({
    birthDate: "1994-01-01", sex: "female", heightCm: 165, weightKg: 65,
    activityLevel: "moderate", trainingType: "${trainingType}", weightGoal: "maintain"
  }, new Date(2024, 5, 15))`, context);

  assert.equal(goals("general").protein, 78);
  assert.equal(goals("endurance").protein, 91);
  assert.equal(goals("strength").protein, 130);
  assert.equal(goals("sports").protein, 104);
});

test("recalculates personalized goals automatically when a birthday changes age", () => {
  const context = createProfileTools();
  vm.runInContext(`state.profile = {
    birthDate: "1980-01-01", age: 45, calculatedAge: 45, sex: "female",
    heightCm: 165, weightKg: 65, activityLevel: "moderate",
    trainingType: "strength", weightGoal: "maintain"
  };
  state.goals = { calories: 1, protein: 1, carbs: 1, fat: 1 };
  refreshAgeAdjustedGoals();`, context);

  assert.equal(vm.runInContext("state.profile.calculatedAge", context), new Date().getFullYear() - 1980);
  assert.equal(vm.runInContext("state.goals.protein", context), 130);
});
