"use strict";

(function exposeGoalTargets(root) {
  const activityFactors = {
    sedentary: 1.2,
    light: 1.375,
    moderate: 1.55,
    high: 1.725,
  };

  function calculateNutritionGoals(profile) {
    const age = Number(profile.age);
    const heightCm = Number(profile.heightCm);
    const weightKg = Number(profile.weightKg);
    const activityFactor = activityFactors[profile.activityLevel];
    if (age < 18 || age > 100 || heightCm < 100 || heightCm > 250 || weightKg < 30 || weightKg > 350 || !activityFactor) {
      return null;
    }

    const sexAdjustment = profile.sex === "male" ? 5 : profile.sex === "female" ? -161 : -78;
    const restingEnergy = (10 * weightKg) + (6.25 * heightCm) - (5 * age) + sexAdjustment;
    const maintenanceCalories = restingEnergy * activityFactor;
    const goalAdjustment = profile.weightGoal === "lose" ? -250 : profile.weightGoal === "gain" ? 250 : 0;
    const calories = Math.round((maintenanceCalories + goalAdjustment) / 50) * 50;
    const protein = Math.round(weightKg * 1.6);
    const fat = Math.round((calories * 0.3) / 9);
    const carbs = Math.max(0, Math.round((calories - (protein * 4) - (fat * 9)) / 4));
    return { calories, protein, carbs, fat };
  }

  root.MacroMateGoalTargets = Object.freeze({ calculateNutritionGoals });
  if (typeof module !== "undefined" && module.exports) {
    module.exports = root.MacroMateGoalTargets;
  }
})(globalThis);
