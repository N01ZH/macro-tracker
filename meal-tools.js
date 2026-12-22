(function attachMealTrackerTools(root) {
  "use strict";

  const MACROS = ["calories", "protein", "carbs", "fat"];
  const COLLECTION_KEYS = ["favorites", "products", "recipes", "groceries"];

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

  function normalizeCollections(profile) {
    const stored = validObject(profile?.mealTracker) ? profile.mealTracker : {};
    const result = { favorites: [], products: [], recipes: [], plan: {}, groceries: [], groceryChecks: {} };
    for (const key of COLLECTION_KEYS) {
      if (!Array.isArray(stored[key])) continue;
      result[key] = stored[key].filter(validObject).map((item) => ({ ...item }));
    }
    if (validObject(stored.plan)) {
      for (const [date, meals] of Object.entries(stored.plan)) {
        if (!validDateKey(date) || !Array.isArray(meals)) continue;
        result.plan[date] = meals.filter((meal) => validObject(meal)
          && typeof meal.id === "string" && typeof meal.recipeId === "string"
          && Number.isFinite(Number(meal.servings)) && Number(meal.servings) > 0)
          .map((meal) => ({ ...meal }));
      }
    }
    if (validObject(stored.groceryChecks)) {
      result.groceryChecks = Object.fromEntries(Object.entries(stored.groceryChecks)
        .filter(([key, value]) => typeof key === "string" && typeof value === "boolean"));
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
    result.plan = { ...result.plan };
    for (const [date, meals] of Object.entries(addition.plan)) {
      const existing = new Map((result.plan[date] || []).map((meal) => [meal.id, meal]));
      for (const meal of meals) if (!existing.has(meal.id)) existing.set(meal.id, meal);
      result.plan[date] = [...existing.values()];
    }
    result.groceryChecks = { ...result.groceryChecks, ...addition.groceryChecks };
    return result;
  }

  function shoppingList(collections) {
    const recipes = new Map(collections.recipes.map((recipe) => [recipe.id, recipe]));
    const items = new Map();
    for (const meals of Object.values(collections.plan)) {
      for (const meal of meals) {
        const recipe = recipes.get(meal.recipeId);
        const servings = Number(meal.servings);
        if (!recipe || !Number.isFinite(servings) || servings <= 0 || !Number.isFinite(Number(recipe.servings)) || recipe.servings <= 0) continue;
        for (const rawIngredient of recipe.ingredients || []) {
          const ingredient = normalizeIngredient(rawIngredient);
          if (!ingredient) continue;
          const key = `${ingredient.food.name.trim().toLocaleLowerCase()}|${ingredient.food.unit}`;
          const amount = ingredient.amount * servings / Number(recipe.servings);
          const current = items.get(key) || { name: ingredient.food.name, unit: ingredient.food.unit, amount: 0 };
          current.amount += amount;
          items.set(key, current);
        }
      }
    }
    return [...items.values()].map((item) => ({
      ...item,
      key: `${item.name.trim().toLocaleLowerCase()}|${item.unit}`,
      amount: Math.round(item.amount * 100) / 100,
    })).sort((a, b) => a.name.localeCompare(b.name));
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
    mergeCollections,
    normalizeCollections,
    normalizeProduct,
    productFromEntry,
    recipeNutrition,
    shoppingList,
    validateBackup,
    weeklyTrend,
  });
  if (typeof module !== "undefined" && module.exports) module.exports = root.MacroTrackerMealTools;
})(typeof window === "undefined" ? globalThis : window);
