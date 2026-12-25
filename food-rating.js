"use strict";

(function exposeFoodRating(root) {
  const RANGE_DAYS = { week: 7, month: 30 };
  const MIN_ENERGY_COVERAGE = 0.7;
  const MIN_PROVISIONAL_COVERAGE = 0.25;
  const MIN_DAYS = { week: 3, month: 7, lifetime: 7 };
  const SODIUM_TO_SALT = 2.5;

  // Each factor scores 0–4 points; the first threshold met wins. Reference points are
  // NNR 2023 (fiber ≥3 g/MJ ≈ 12.5 g/1000 kcal, saturated fat <10 E%, salt <6 g/day,
  // here assumed per 2000 kcal = 3 g/1000 kcal). These are app thresholds, not medical advice.
  const FACTORS = Object.freeze([
    Object.freeze({ key: "fiber", unit: "g/1000 kcal", higherIsBetter: true, thresholds: Object.freeze([12.5, 10, 7.5, 5]) }),
    Object.freeze({ key: "saturatedFat", unit: "E%", higherIsBetter: false, thresholds: Object.freeze([10, 12, 14, 16]) }),
    Object.freeze({ key: "salt", unit: "g/1000 kcal", higherIsBetter: false, thresholds: Object.freeze([2.5, 3, 4, 5]) }),
  ]);
  // Minimum total points (0–12) for each grade. With fewer available factors, points are scaled to 12.
  const GRADES = Object.freeze([["A", 11], ["B", 8], ["C", 5], ["D", 2], ["E", 0]]);

  function dayNumber(key) {
    if (typeof key !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(key)) return null;
    const time = Date.parse(`${key}T00:00:00Z`);
    if (!Number.isFinite(time) || new Date(time).toISOString().slice(0, 10) !== key) return null;
    return time / 86400000;
  }

  function keyFromDayNumber(day) {
    return new Date(day * 86400000).toISOString().slice(0, 10);
  }

  function nonNegative(value) {
    if (value === undefined || value === null || value === "" || typeof value === "boolean") return null;
    const number = Number(value);
    return Number.isFinite(number) && number >= 0 ? number : null;
  }

  // Returns grams per entry for fiber, saturated fat and salt, or null for unknown values.
  // Salt is preferred; sodium is converted to salt only when salt is missing, never added to it.
  function entryNutrients(entry, nutrients) {
    const amount = nonNegative(entry?.amount);
    const unit = entry?.unit || "g";
    const known = (value) => (value === null || !amount || !["g", "ml"].includes(unit) ? null : value * amount / 100);
    const salt = nonNegative(nutrients?.salt);
    const sodium = nonNegative(nutrients?.sodium);
    return {
      fiber: known(nonNegative(nutrients?.fiber)),
      saturatedFat: known(nonNegative(nutrients?.["saturated-fat"])),
      salt: known(salt ?? (sodium === null ? null : sodium * SODIUM_TO_SALT)),
    };
  }

  function factorPoints(factor, value) {
    const index = factor.thresholds.findIndex((limit) => (factor.higherIsBetter ? value >= limit : value <= limit));
    return index === -1 ? 0 : factor.thresholds.length - index;
  }

  function gradeForPoints(points, maxPoints = 12) {
    const scaled = points * 12 / maxPoints;
    return GRADES.find(([, minimum]) => scaled >= minimum - 1e-9)[0];
  }

  function periodBounds(range, todayKey, entries) {
    const today = dayNumber(todayKey);
    if (today === null) throw new Error("A valid date for today is required.");
    if (RANGE_DAYS[range]) return { start: today - RANGE_DAYS[range] + 1, end: today };
    if (range !== "lifetime") throw new Error(`Unknown range: ${range}`);
    const days = entries.map((entry) => dayNumber(entry?.date)).filter((day) => day !== null && day <= today);
    return { start: days.length ? Math.min(...days) : today, end: today };
  }

  function rateFoodLog(entries, { range = "week", today, nutrientsFor = (entry) => entry?.ultraNutrients } = {}) {
    const list = Array.isArray(entries) ? entries : [];
    const { start, end } = periodBounds(range, today, list);
    const days = new Map();
    let foods = 0;
    let assessableFoods = 0;
    let energy = 0;
    let assessableEnergy = 0;
    let fiberEnergy = 0;
    const totals = { fiber: 0, saturatedFat: 0, salt: 0 };
    const missing = { fiber: 0, saturatedFat: 0, salt: 0, energy: 0 };

    for (const entry of list) {
      const day = dayNumber(entry?.date);
      if (day === null || day < start || day > end) continue;
      foods += 1;
      const calories = nonNegative(entry.calories);
      const values = entryNutrients(entry, nutrientsFor(entry));
      for (const key of Object.keys(totals)) if (values[key] === null) missing[key] += 1;
      const record = days.get(day) || { energy: 0, assessableFoods: 0, unknownEnergy: false };
      days.set(day, record);
      // Unknown energy makes the coverage share unverifiable, so it is never silently dropped.
      if (calories === null) {
        missing.energy += 1;
        record.unknownEnergy = true;
        continue;
      }
      record.energy += calories;
      energy += calories;
      // Saturated fat and salt are required; fiber is often missing from labels, so it is used only where known.
      if (values.saturatedFat !== null && values.salt !== null) {
        assessableFoods += 1;
        if (calories > 0) record.assessableFoods += 1;
        assessableEnergy += calories;
        totals.saturatedFat += values.saturatedFat;
        totals.salt += values.salt;
        if (values.fiber !== null) {
          totals.fiber += values.fiber;
          fiberEnergy += calories;
        }
      }
    }

    const loggedDays = [...days.values()].filter((record) => record.energy > 0).length;
    // A day counts when it has at least one assessable food; energy coverage applies to the whole period.
    const assessableDays = [...days.values()].filter((record) => !record.unknownEnergy && record.assessableFoods > 0).length;
    const coverage = energy > 0 ? assessableEnergy / energy : 0;
    const fiberCoverage = assessableEnergy > 0 ? fiberEnergy / assessableEnergy : 0;
    const minDays = MIN_DAYS[range];
    const reasons = [];
    if (missing.energy) reasons.push("unknown-energy");
    if (!foods) reasons.push("no-foods");
    else if (energy <= 0) reasons.push("no-energy");
    else {
      if (coverage < MIN_PROVISIONAL_COVERAGE) reasons.push("low-coverage");
      if (assessableDays < minDays) reasons.push("few-days");
    }

    const factors = FACTORS.map((factor) => {
      const basis = factor.key === "fiber" ? fiberEnergy : assessableEnergy;
      let value = null;
      if (basis > 0) {
        value = factor.key === "saturatedFat"
          ? totals.saturatedFat * 9 / basis * 100
          : totals[factor.key] / basis * 1000;
      }
      return { key: factor.key, unit: factor.unit, value, points: value === null ? null : factorPoints(factor, value), maxPoints: 4 };
    });
    const rated = factors.filter((factor) => factor.points !== null);
    const requiredRated = factors[1].points !== null && factors[2].points !== null;
    const maxPoints = rated.length * 4;
    const sufficient = reasons.length === 0 && requiredRated;
    const points = sufficient ? rated.reduce((sum, factor) => sum + factor.points, 0) : null;
    const provisional = sufficient && (coverage < MIN_ENERGY_COVERAGE || factors[0].points === null);

    return {
      range,
      startDate: keyFromDayNumber(start),
      endDate: keyFromDayNumber(end),
      grade: sufficient ? gradeForPoints(points, maxPoints) : null,
      sufficient,
      provisional,
      reasons,
      points,
      maxPoints: sufficient ? maxPoints : 12,
      factors,
      foods,
      assessableFoods,
      missing,
      energy,
      assessableEnergy,
      coverage,
      fiberCoverage,
      minCoverage: MIN_ENERGY_COVERAGE,
      minProvisionalCoverage: MIN_PROVISIONAL_COVERAGE,
      loggedDays,
      assessableDays,
      minDays,
    };
  }

  root.MacroTrackerFoodRating = Object.freeze({ FACTORS, GRADES, MIN_DAYS, MIN_ENERGY_COVERAGE, MIN_PROVISIONAL_COVERAGE, rateFoodLog });
  if (typeof module !== "undefined" && module.exports) {
    module.exports = root.MacroTrackerFoodRating;
  }
})(globalThis);
