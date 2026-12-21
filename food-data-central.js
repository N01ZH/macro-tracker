"use strict";

(function exposeFoodDataCentral(root) {
  const knownDrinkVolumesMl = { "54490703": 330, "7350160440035": 330 };

  function hasMultipack(text) {
    const value = String(text || "");
    const before = value.match(/\b(\d+)\s*(?:[x×]\s*\d|[-\s]*(?:pack|pcs|cans?|bottles?|burkar|flaskor)\b)/i);
    const after = value.match(/\b\d+(?:[.,]\d+)?\s*(?:ml|cl|l)\s*[x×]\s*(\d+)\b/i);
    return Boolean((before && Number(before[1]) > 1) || (after && Number(after[1]) > 1));
  }

  function volumeFromText(text) {
    const value = String(text || "");
    if (hasMultipack(value)) return null;
    const matches = [...value.matchAll(/(?:^|[^\p{L}\p{N}.,])(\d+(?:[.,]\d+)?)\s*(ml|cl|l)(?![\p{L}\p{N}])/giu)];
    if (matches.length !== 1) return null;
    const match = matches[0];
    const prefix = value.slice(0, match.index + match[0].indexOf(match[1]));
    if (/(?:\/|\bper)\s*$/i.test(prefix)) return null;
    const volume = Number(match[1].replace(",", ".")) * { ml: 1, cl: 10, l: 1000 }[match[2].toLowerCase()];
    return Number.isFinite(volume) && volume >= 1 && volume <= 5000 ? Math.round(volume * 1000) / 1000 : null;
  }

  function knownDrinkVolumeMl(barcode) {
    return knownDrinkVolumesMl[String(barcode)] ?? null;
  }

  function barcodeMatches(expected, candidate) {
    const actual = String(candidate || "").replace(/\D/g, "");
    return actual === expected
      || (expected.length === 12 && actual === `0${expected}`)
      || (actual.length === 12 && expected === `0${actual}`);
  }

  function expandUpce(code) {
    if (!/^[01][0-9]{7}$/.test(code)) return null;
    const [system, a, b, c, d, e, last, check] = code;
    let manufacturer;
    let product;
    if (last <= "2") {
      manufacturer = `${a}${b}${last}00`;
      product = `00${c}${d}${e}`;
    } else if (last === "3") {
      manufacturer = `${a}${b}${c}00`;
      product = `000${d}${e}`;
    } else if (last === "4") {
      manufacturer = `${a}${b}${c}${d}0`;
      product = `0000${e}`;
    } else {
      manufacturer = `${a}${b}${c}${d}${e}`;
      product = `0000${last}`;
    }
    const expanded = `${system}${manufacturer}${product}${check}`;
    const total = [...expanded.slice(0, 11)].reduce((sum, digit, index) => sum + Number(digit) * (index % 2 === 0 ? 3 : 1), 0);
    return (10 - total % 10) % 10 === Number(check) ? expanded : null;
  }

  function isValidGtin(code) {
    const digits = String(code || "");
    if (!/^(?:\d{8}|\d{12,14})$/.test(digits)) return false;
    if (digits.length === 8 && expandUpce(digits)) return true;
    const body = digits.slice(0, -1);
    let total = 0;
    let weight = 3;
    for (let index = body.length - 1; index >= 0; index -= 1) {
      total += Number(body[index]) * weight;
      weight = weight === 3 ? 1 : 3;
    }
    return (10 - total % 10) % 10 === Number(digits.at(-1));
  }

  function servingBasis(food) {
    const servingSize = Number(food.servingSize);
    if (!Number.isFinite(servingSize) || servingSize <= 0) return null;

    const servingUnit = String(food.servingSizeUnit || "").toLowerCase().replace(/[\s.]/g, "");
    if (["g", "gram", "grams"].includes(servingUnit)) return { amount: servingSize, unit: "g" };
    if (["ml", "milliliter", "milliliters", "millilitre", "millilitres"].includes(servingUnit)) {
      return { amount: servingSize, unit: "ml" };
    }
    if (["oz", "ounce", "ounces"].includes(servingUnit)) {
      return { amount: servingSize * 28.349523125, unit: "g" };
    }
    if (["floz", "fluidounce", "fluidounces"].includes(servingUnit)) {
      return { amount: servingSize * 29.5735295625, unit: "ml" };
    }
    if (["kg", "kilogram", "kilograms"].includes(servingUnit)) {
      return { amount: servingSize * 1000, unit: "g" };
    }
    if (["lb", "lbs", "pound", "pounds"].includes(servingUnit)) {
      return { amount: servingSize * 453.59237, unit: "g" };
    }
    return null;
  }

  function numericValue(value) {
    if (value === undefined || value === null || value === "") return null;
    const number = Number(value);
    return Number.isFinite(number) && number >= 0 ? number : null;
  }

  function nutrientById(food, id) {
    return (food.foodNutrients || []).find((item) => Number(item.nutrientId ?? item.nutrient?.id) === id);
  }

  function extraNutrients(food, basis) {
    const definitions = [
      ["caffeine", 1057, null, "mg"], ["sugars", 2000, "sugars", "g"],
      ["added-sugars", 1235, null, "g"], ["polyols", 1086, null, "g"],
      ["fiber", 1079, "fiber", "g"], ["saturated-fat", 1258, "saturatedFat", "g"],
      ["cholesterol", 1253, "cholesterol", "mg"], ["sodium", 1093, "sodium", "mg"],
      ["potassium", 1092, "potassium", "mg"], ["calcium", 1087, "calcium", "mg"],
      ["iron", 1089, "iron", "mg"], ["magnesium", 1090, null, "mg"],
      ["phosphorus", 1091, null, "mg"], ["zinc", 1095, null, "mg"],
      ["vitamin-a", 1106, null, "ug"], ["vitamin-c", 1162, null, "mg"],
      ["vitamin-d", 1114, null, "ug"], ["vitamin-e", 1109, null, "mg"],
      ["vitamin-k", 1185, null, "ug"], ["vitamin-b1", 1165, null, "mg"],
      ["vitamin-b2", 1166, null, "mg"], ["vitamin-pp", 1167, null, "mg"],
      ["vitamin-b5", 1170, null, "mg"], ["vitamin-b7", 1176, null, "ug"],
      ["vitamin-b6", 1175, null, "mg"], ["vitamin-b9", 1177, null, "ug"],
      ["vitamin-b12", 1178, null, "ug"],
    ];
    const inGrams = { g: 1, mg: 0.001, ug: 0.000001 };
    const result = {};
    for (const [key, id, label, unit] of definitions) {
      const labelValue = label && basis ? numericValue(food.labelNutrients?.[label]?.value) : null;
      if (labelValue !== null) {
        result[key] = labelValue * 100 / basis.amount * inGrams[unit];
        continue;
      }
      if (basis?.unit === "ml") continue;
      const nutrient = nutrientById(food, id);
      const value = numericValue(nutrient?.value ?? nutrient?.amount);
      const actualUnit = String(nutrient?.unitName || nutrient?.nutrient?.unitName || "").toLowerCase().replace("µ", "u").replace("μ", "u").replace("mcg", "ug");
      if (value !== null && actualUnit === unit) result[key] = value * inGrams[unit];
    }
    return result;
  }

  function productFromFoodDataCentral(food, barcode) {
    if (!food?.description || (food.gtinUpc && !barcodeMatches(barcode, food.gtinUpc))) return null;
    const basis = servingBasis(food);
    const nutrientIds = { calories: 1008, protein: 1003, carbs: 1005, fat: 1004 };
    const labelNames = { calories: "calories", protein: "protein", carbs: "carbohydrates", fat: "fat" };
    const nutrientsPerHundred = Object.fromEntries(Object.entries(nutrientIds).map(([key, nutrientId]) => {
      const labelValue = numericValue(food.labelNutrients?.[labelNames[key]]?.value);
      if (labelValue !== null && basis) return [key, labelValue * 100 / basis.amount];
      if (basis?.unit === "ml") return [key, null];
      const nutrient = nutrientById(food, nutrientId);
      return [key, numericValue(nutrient?.value ?? nutrient?.amount)];
    }));
    if (Object.values(nutrientsPerHundred).some((value) => value === null)) return null;

    const perHundred = (key) => nutrientsPerHundred[key];
    const multiple = hasMultipack(`${food.packageWeight || ""} ${food.description}`);
    const volumeMl = multiple ? null
      : volumeFromText(food.packageWeight) ?? volumeFromText(food.description) ?? knownDrinkVolumeMl(barcode);
    const suggestedAmount = volumeMl ?? basis?.amount ?? null;
    const ultraNutrients = extraNutrients(food, basis);
    return {
      name: food.description,
      brand: food.brandOwner || food.brandName || "",
      ingredients: food.ingredients || food.ingredientsText || "",
      barcode: food.gtinUpc || barcode,
      unit: basis?.unit || "g",
      defaultAmount: suggestedAmount >= 1 && suggestedAmount <= 500 ? suggestedAmount : null,
      volumeMl: volumeMl ?? (basis?.unit === "ml" && basis.amount >= 1 && basis.amount <= 5000 ? basis.amount : null),
      calories: perHundred("calories"),
      protein: perHundred("protein"),
      carbs: perHundred("carbs"),
      fat: perHundred("fat"),
      ...(Object.keys(ultraNutrients).length ? { ultraNutrients } : {}),
      source: "USDA FoodData Central",
    };
  }

  const api = Object.freeze({
    barcodeMatches,
    expandUpce,
    hasMultipack,
    isValidGtin,
    knownDrinkVolumeMl,
    productFromFoodDataCentral,
    volumeFromText,
  });
  root.MacroFoodDataCentral = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(globalThis);
