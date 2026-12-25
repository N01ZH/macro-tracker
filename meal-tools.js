(function attachMealTrackerTools(root) {
  "use strict";

  const MACROS = ["calories", "protein", "carbs", "fat"];
  const COLLECTION_KEYS = ["favorites", "products", "recipes", "mealPreps"];
  const TOTAL_LIMITS = { calories: 100000, protein: 10000, carbs: 10000, fat: 10000 };
  const MAX_RECIPE_WEIGHT = 50000;
  const MAX_MEAL_BOXES = 50;

  function validObject(value) {
    return Boolean(value && typeof value === "object" && !Array.isArray(value));
  }

  function validDateKey(value) {
    if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const date = new Date(`${value}T12:00:00Z`);
    return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
  }

  function normalizeProduct(value) {
    if (!validObject(value) || typeof value.name !== "string" || !value.name.trim() || value.name.length > 100) return null;
    const unit = ["g", "ml", "portion"].includes(value.unit) ? value.unit : "g";
    const product = {
      id: typeof value.id === "string" && value.id.trim() ? value.id : "",
      name: value.name.trim(),
      brand: typeof value.brand === "string" ? value.brand.slice(0, 100) : "",
      ingredients: typeof value.ingredients === "string" ? value.ingredients.slice(0, 2000) : "",
      barcode: typeof value.barcode === "string" && /^\d{8,14}$/.test(value.barcode) ? value.barcode : "",
      allergenTags: Array.isArray(value.allergenTags) ? value.allergenTags.filter((tag) => typeof tag === "string") : null,
      traceTags: Array.isArray(value.traceTags) ? value.traceTags.filter((tag) => typeof tag === "string") : null,
      unit,
    };
    for (const key of MACROS) {
      const number = Number(value[key]);
      const max = unit === "portion" ? key === "calories" ? 5000 : 500 : key === "calories" ? 1000 : 100;
      if (!Number.isFinite(number) || number < 0 || number > max) return null;
      product[key] = number;
    }
    if (["auto", "complete", "low"].includes(value.proteinQualityOverride)) {
      product.proteinQualityOverride = value.proteinQualityOverride;
    }
    if (validObject(value.ultraNutrients)) product.ultraNutrients = { ...value.ultraNutrients };
    return product;
  }

  function productFromEntry(entry) {
    if (!validObject(entry) || !Number.isFinite(Number(entry.amount)) || Number(entry.amount) <= 0) return null;
    const amount = Number(entry.amount);
    const scale = entry.unit === "portion" ? amount : amount / 100;
    if (!Number.isFinite(scale) || scale <= 0) return null;
    const product = normalizeProduct({
      ...entry,
      id: "",
      calories: Number(entry.calories) / scale,
      protein: Number(entry.protein) / scale,
      carbs: Number(entry.carbs) / scale,
      fat: Number(entry.fat) / scale,
      unit: entry.unit,
    });
    return product ? { ...product, defaultAmount: entry.unit === "portion" ? 1 : amount } : null;
  }

  function normalizeIngredient(value) {
    if (!validObject(value)) return null;
    const food = normalizeProduct(value.food);
    const amount = Number(value.amount);
    if (!food || !Number.isFinite(amount) || amount <= 0 || amount > 5000) return null;
    return { food, amount };
  }

  function recipeNutrition(ingredients, servings) {
    if (!Array.isArray(ingredients) || !ingredients.length || !Number.isFinite(Number(servings)) || Number(servings) <= 0) return null;
    const total = Object.fromEntries(MACROS.map((key) => [key, 0]));
    for (const item of ingredients) {
      const ingredient = normalizeIngredient(item);
      if (!ingredient) return null;
      const factor = ingredient.amount / (ingredient.food.unit === "portion" ? 1 : 100);
      for (const key of MACROS) total[key] += ingredient.food[key] * factor;
    }
    return Object.fromEntries(MACROS.map((key) => [key, total[key] / Number(servings)]));
  }

  function ingredientTotals(ingredients) {
    if (!Array.isArray(ingredients) || !ingredients.length) return null;
    const total = Object.fromEntries(MACROS.map((key) => [key, 0]));
    let weight = 0;
    for (const item of ingredients) {
      const ingredient = normalizeIngredient(item);
      if (!ingredient) return null;
      const factor = ingredient.amount / (ingredient.food.unit === "portion" ? 1 : 100);
      for (const key of MACROS) total[key] += ingredient.food[key] * factor;
      weight = weight === null || ingredient.food.unit === "portion" ? null : weight + ingredient.amount;
    }
    return { ...total, weight };
  }

  function validTotals(value) {
    if (!validObject(value)) return null;
    const totals = {};
    for (const key of MACROS) {
      const number = Number(value[key]);
      if (!Number.isFinite(number) || number < 0 || number > TOTAL_LIMITS[key]) return null;
      totals[key] = number;
    }
    const weight = value.weight == null || value.weight === "" ? null : Number(value.weight);
    if (weight !== null && (!Number.isFinite(weight) || weight <= 0 || weight > MAX_RECIPE_WEIGHT)) return null;
    totals.weight = weight;
    return totals;
  }

  function recipeTotals(recipe) {
    const computed = ingredientTotals(recipe?.ingredients);
    if (!computed) return null;
    const custom = validTotals(recipe.totals);
    return custom ? { ...custom, custom: true } : { ...computed, custom: false };
  }

  function recipeServing(recipe) {
    const totals = recipeTotals(recipe);
    const servings = Number(recipe?.servings);
    if (!totals || !Number.isFinite(servings) || servings <= 0) return null;
    return Object.fromEntries(MACROS.map((key) => [key, totals[key] / servings]));
  }

  function normalizeMealPrep(value) {
    if (!validObject(value) || typeof value.id !== "string" || !value.id
      || typeof value.name !== "string" || !value.name.trim() || value.name.length > 100) return null;
    const boxes = Number(value.boxes);
    const remaining = Number(value.remaining);
    if (!Number.isInteger(boxes) || boxes < 1 || boxes > MAX_MEAL_BOXES
      || !Number.isInteger(remaining) || remaining < 1 || remaining > boxes) return null;
    const perBox = validTotals({ ...value.perBox, weight: value.boxWeight });
    if (!perBox) return null;
    const { weight, ...macros } = perBox;
    return {
      id: value.id,
      recipeId: typeof value.recipeId === "string" ? value.recipeId : "",
      name: value.name.trim(),
      boxes,
      remaining,
      boxWeight: weight,
      perBox: macros,
    };
  }

  function createMealPrep(recipe, boxes, id, totalPortions = Number(boxes)) {
    const totals = recipeTotals(recipe);
    const count = Number(boxes);
    if (!totals || !Number.isInteger(count) || count < 1 || count > MAX_MEAL_BOXES
      || !Number.isInteger(totalPortions) || totalPortions < count) return null;
    return normalizeMealPrep({
      id,
      recipeId: recipe.id,
      name: recipe.name,
      boxes: count,
      remaining: count,
      boxWeight: totals.weight === null ? null : totals.weight / totalPortions,
      perBox: Object.fromEntries(MACROS.map((key) => [key, totals[key] / totalPortions])),
    });
  }

  function consumeMealPrep(collections, id) {
    const index = collections.mealPreps.findIndex((item) => item.id === id);
    const prep = index === -1 ? null : normalizeMealPrep(collections.mealPreps[index]);
    if (!prep) return null;
    const remaining = prep.remaining - 1;
    const mealPreps = [...collections.mealPreps];
    if (remaining > 0) mealPreps[index] = { ...prep, remaining };
    else mealPreps.splice(index, 1);
    return { collections: { ...collections, mealPreps }, prep, remaining };
  }

  function normalizeCollections(profile) {
    const stored = validObject(profile?.mealTracker) ? profile.mealTracker : {};
    const result = { favorites: [], products: [], recipes: [], mealPreps: [] };
    for (const key of COLLECTION_KEYS) {
      if (!Array.isArray(stored[key])) continue;
      result[key] = stored[key].filter(validObject).map((item) => ({ ...item }));
    }
    return result;
  }

  function mergeCollections(current, incoming) {
    const result = normalizeCollections({ mealTracker: current });
    const addition = normalizeCollections({ mealTracker: incoming });
    for (const key of COLLECTION_KEYS) {
      const items = new Map(result[key].filter((item) => typeof item.id === "string" && item.id)
        .map((item) => [item.id, item]));
      for (const item of addition[key]) {
        if (typeof item.id === "string" && item.id && !items.has(item.id)) items.set(item.id, item);
      }
      result[key] = [...items.values()];
    }
    return result;
  }

  function weeklyTrend(entries, goals, today) {
    if (!validDateKey(today)) throw new Error("A valid local date is required.");
    const totals = new Map();
    for (const entry of entries) {
      if (!validDateKey(entry?.date)) continue;
      const current = totals.get(entry.date) || { calories: 0, protein: 0 };
      current.calories += Number(entry.calories) || 0;
      current.protein += Number(entry.protein) || 0;
      totals.set(entry.date, current);
    }
    const days = [];
    for (let offset = 13; offset >= 0; offset -= 1) {
      const date = new Date(`${today}T12:00:00Z`);
      date.setUTCDate(date.getUTCDate() - offset);
      const key = date.toISOString().slice(0, 10);
      days.push({ date: key, ...(totals.get(key) || { calories: 0, protein: 0 }), logged: totals.has(key) });
    }
    const currentWeek = days.slice(-7);
    const previousWeek = days.slice(0, 7);
    const average = (week, key) => {
      const logged = week.filter((day) => day.logged);
      return logged.length ? logged.reduce((sum, day) => sum + day[key], 0) / logged.length : null;
    };
    return {
      days: currentWeek,
      loggedDays: currentWeek.filter((day) => day.logged).length,
      caloriesAverage: average(currentWeek, "calories"),
      proteinAverage: average(currentWeek, "protein"),
      previousCaloriesAverage: average(previousWeek, "calories"),
      previousProteinAverage: average(previousWeek, "protein"),
      calorieGoal: Number(goals?.calories) || 0,
      proteinGoal: Number(goals?.protein) || 0,
    };
  }

  function validateBackup(data) {
    if (!validObject(data) || !Array.isArray(data.entries) || data.entries.length > 50000) {
      throw new Error("This file is not a supported MacroTracker backup.");
    }
    for (const key of ["goals", "profile"]) {
      if (data[key] != null && !validObject(data[key])) throw new Error(`Backup ${key} data has an unsupported format.`);
    }
    const unique = new Map();
    for (const entry of data.entries) {
      if (!validObject(entry) || typeof entry.id !== "string" || !entry.id.trim()
        || typeof entry.name !== "string" || !entry.name.trim() || entry.name.length > 100
        || !validDateKey(entry.date)) throw new Error("A backup entry is missing a valid ID, name, or date.");
      for (const key of MACROS) {
        const value = Number(entry[key]);
        if (!Number.isFinite(value) || value < 0 || value > 1000000) throw new Error(`A backup entry has an invalid ${key} value.`);
      }
      if (unique.has(entry.id) && JSON.stringify(unique.get(entry.id)) !== JSON.stringify(entry)) {
        throw new Error("The backup contains conflicting duplicate food entries.");
      }
      unique.set(entry.id, entry);
    }
    if (data.goals) {
      for (const key of MACROS) {
        if (data.goals[key] !== undefined && (!Number.isFinite(Number(data.goals[key])) || Number(data.goals[key]) <= 0 || Number(data.goals[key]) > 100000)) {
          throw new Error(`Backup goal ${key} is outside the supported range.`);
        }
      }
    }
    return { ...data, entries: [...unique.values()] };
  }

  root.MacroTrackerMealTools = Object.freeze({
    MAX_MEAL_BOXES,
    consumeMealPrep,
    createMealPrep,
    ingredientTotals,
    mergeCollections,
    normalizeCollections,
    normalizeMealPrep,
    normalizeProduct,
    productFromEntry,
    recipeNutrition,
    recipeServing,
    recipeTotals,
    validTotals,
    validateBackup,
    weeklyTrend,
  });
  if (typeof module !== "undefined" && module.exports) module.exports = root.MacroTrackerMealTools;
})(typeof window === "undefined" ? globalThis : window);
