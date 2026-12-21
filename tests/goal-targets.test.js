"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const { calculateNutritionGoals, recordWeight, weightGoalProgress } = require("../goal-targets.js");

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

  test("target weight determines calorie direction while strength protein uses current weight", () => {
    const profile = { age: 30, sex: "male", heightCm: 180, weightKg: 90, activityLevel: "moderate", trainingType: "strength" };
    const maintenance = calculateNutritionGoals({ ...profile, targetWeightKg: 90 });
    const loss = calculateNutritionGoals({ ...profile, targetWeightKg: 80 });
    const gain = calculateNutritionGoals({ ...profile, targetWeightKg: 95 });
    assert.equal(loss.calories, maintenance.calories - 250);
    assert.equal(gain.calories, maintenance.calories + 250);
    assert.equal(loss.protein, 180);
    assert.ok(loss.carbs < gain.carbs);
  });

  test("weight progress keeps one actual weigh-in a day and ignores today and unlogged days for comparisons", () => {
    let profile = recordWeight({ weightKg: 90, targetWeightKg: 80 }, "2026-11-20");
    profile = recordWeight({ ...profile, weightKg: 88 }, "2026-12-21");
    profile = recordWeight({ ...profile, weightKg: 87.5 }, "2026-12-21");
    const progress = weightGoalProgress(profile, "2026-12-21", [
      { date: "2026-11-20", calories: 9000 },
      { date: "2026-11-21", calories: 1500 },
      { date: "2026-11-21", calories: 800 },
      { date: "2026-12-01", calories: 1900 },
      { date: "2026-12-21", calories: 100 },
    ], 2000);
    assert.deepEqual(progress.weights, [["2026-11-20", 90], ["2026-12-21", 87.5]]);
    assert.equal(progress.change, -2.5);
    assert.equal(progress.remaining, -7.5);
    assert.equal(progress.loggedDays, 2);
    assert.equal(progress.daysOver, 1);
    assert.equal(progress.averageDelta, 100);
    assert.deepEqual(weightGoalProgress({ weightKg: 80 }, "2026-12-21", [], 2000).weights, []);
  });

  assert.equal(goals, null);
});
