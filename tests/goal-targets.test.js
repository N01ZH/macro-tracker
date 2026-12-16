"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const { calculateNutritionGoals } = require("../goal-targets.js");

test("estimates daily goals from adult body and activity metrics", () => {
  const goals = calculateNutritionGoals({
    age: 30,
    sex: "female",
    heightCm: 165,
    weightKg: 65,
    activityLevel: "moderate",
    weightGoal: "maintain",
  });

  assert.deepEqual(goals, { calories: 2100, protein: 104, carbs: 264, fat: 70 });
});

test("does not estimate personalized goals for users under 18", () => {
  const goals = calculateNutritionGoals({
    age: 17,
    sex: "male",
    heightCm: 170,
    weightKg: 65,
    activityLevel: "moderate",
    weightGoal: "maintain",
  });

  assert.equal(goals, null);
});

test("rejects incomplete or unsupported metric inputs", () => {
  const goals = calculateNutritionGoals({
    age: 30,
    sex: "female",
    heightCm: 165,
    weightKg: 65,
    activityLevel: "unknown",
    weightGoal: "maintain",
  });

  assert.equal(goals, null);
});
