"use strict";

(function exposeGoalTargets(root) {
  const activityFactors = {
    sedentary: 1.2,
    light: 1.375,
    moderate: 1.55,
    high: 1.725,
  };
  const proteinFactors = { general: 1.2, endurance: 1.4, strength: 2, sports: 1.6 };

  function isValidWeight(weight) {
    return Number.isFinite(weight) && weight >= 30 && weight <= 350;
  }

  function validWeightHistory(profile, throughDate) {
    const history = profile?.weightHistory;
    if (!history || typeof history !== "object" || Array.isArray(history)) return [];
    return Object.entries(history).filter(([date, weight]) => {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date > throughDate || !isValidWeight(weight)) return false;
      const timestamp = Date.parse(`${date}T00:00:00Z`);
      return Number.isFinite(timestamp) && new Date(timestamp).toISOString().slice(0, 10) === date;
    }).sort(([a], [b]) => a.localeCompare(b));
  }

  function recordWeight(profile, date) {
    return { ...profile, weightHistory: { ...Object.fromEntries(validWeightHistory(profile, "9999-12-31")), [date]: profile.weightKg } };
  }

  function weightGoalProgress(profile, date, entries, calorieGoal) {
    const weights = validWeightHistory(profile, date);
    const current = isValidWeight(profile?.weightKg) ? profile.weightKg : null;
    const target = isValidWeight(profile?.targetWeightKg) ? profile.targetWeightKg : null;
    const today = new Date(`${date}T00:00:00Z`);
    today.setUTCDate(today.getUTCDate() - 30);
    const start = today.toISOString().slice(0, 10);
    const caloriesByDay = new Map();
    for (const entry of entries) {
      if (entry && /^\d{4}-\d{2}-\d{2}$/.test(entry.date) && entry.date >= start && entry.date < date
          && Number.isFinite(entry.calories) && entry.calories >= 0) {
        caloriesByDay.set(entry.date, (caloriesByDay.get(entry.date) || 0) + entry.calories);
      }
    }
    const differences = [...caloriesByDay.values()].map((calories) => calories - calorieGoal);
    return {
      weights, current, target,
      change: weights.length > 1 ? weights.at(-1)[1] - weights[0][1] : null,
      remaining: current !== null && target !== null ? target - current : null,
      loggedDays: differences.length,
      daysOver: differences.filter((delta) => delta > 0).length,
      averageDelta: differences.length ? differences.reduce((sum, delta) => sum + delta, 0) / differences.length : null,
    };
  }

  function calculateNutritionGoals(profile) {
    const age = Number(profile.age);
    const heightCm = Number(profile.heightCm);
    const weightKg = Number(profile.weightKg);
    const activityFactor = activityFactors[profile.activityLevel];
    if (!Number.isFinite(age) || !Number.isFinite(heightCm) || age < 18 || age > 100 || heightCm < 100 || heightCm > 250
      || !isValidWeight(weightKg) || !Object.hasOwn(activityFactors, profile.activityLevel)
      || (profile.trainingType !== undefined && !Object.hasOwn(proteinFactors, profile.trainingType))) {
      return null;
    }

    const sexAdjustment = profile.sex === "male" ? 5 : profile.sex === "female" ? -161 : -78;
    const restingEnergy = (10 * weightKg) + (6.25 * heightCm) - (5 * age) + sexAdjustment;
    const maintenanceCalories = restingEnergy * activityFactor;
    const direction = isValidWeight(profile.targetWeightKg)
      ? Math.sign(profile.targetWeightKg - weightKg)
      : profile.weightGoal === "lose" ? -1 : profile.weightGoal === "gain" ? 1 : 0;
    const goalAdjustment = direction * 250;
    const calories = Math.round((maintenanceCalories + goalAdjustment) / 50) * 50;
    const protein = Math.round(weightKg * (proteinFactors[profile.trainingType] ?? 1.6));
    const fat = Math.round((calories * 0.3) / 9);
    const carbs = Math.max(0, Math.round((calories - (protein * 4) - (fat * 9)) / 4));
    return { calories, protein, carbs, fat };
  }

  root.MacroMateGoalTargets = Object.freeze({ calculateNutritionGoals, isValidWeight, recordWeight, weightGoalProgress });
  if (typeof module !== "undefined" && module.exports) {
    module.exports = root.MacroMateGoalTargets;
  }
})(globalThis);
