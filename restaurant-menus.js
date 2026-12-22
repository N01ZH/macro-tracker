"use strict";

(function exposeRestaurantMenus(root) {
  const { near } = typeof module !== "undefined" ? require("./food-search.js") : root.MacroTrackerFoodSearch;
  const menus = {
    Max: {
      source: "https://www.max.se/maten/naringsvarden/",
      items: [
        ["Dubbel Original", 714, 36.8, 37.8, 46],
        ["Cheeseburgare", 276.6, 11.8, 19.1, 17.1],
        ["Grand Chili Cheese ’n’ Bacon", 1034, 41, 63, 69],
        ["Grand Chili Cheese Plant Beef", 889, 32, 64, 54],
        ["Chicken nuggets - 4 bitar", 189, 11, 14.6, 9.5, ["kyckling nuggets", "kycklingnuggets"]],
        ["Chicken nuggets - 6 bitar", 283, 16.6, 22, 14.3, ["kyckling nuggets", "kycklingnuggets"]],
        ["Chicken nuggets - 9 bitar", 425, 24.8, 32.9, 21.4, ["kyckling nuggets", "kycklingnuggets"]],
      ],
    },
    "McDonald's": {
      source: "https://www.mcdonalds.com/se/sv-se/naringskalkylatorn.html",
      items: [["Big Mac", 548, 27, 42, 29]],
    },
    "Mr York": {
      source: "https://www.misteryork.se/produktinformation/",
      items: [["Bacon Truffle & Jam"], ["York's Triple Cheese"]],
    },
    KFC: {
      source: "https://nspfilestorage.blob.core.windows.net/nsproot/KFC/KFC_ALLERGENER_900x1500.pdf",
      items: [
        ["Original Recipe (1 st)", 285, 22.9, 18.2, 12.9],
        ["Hot Wings (1 st)", 157, 9.6, 6.7, 10],
        ["Nuggets (1 st)", 40, 3.3, 2.9, 1.6],
        ["Hot Twister", 529, 27, 34.8, 30],
      ],
    },
    ChopChop: {
      source: "https://chopchop.se/produktinformation/",
      items: [
        ["Orange Chicken – Single", 632.5, 27.8, 69, 26.5],
        ["Orange Chicken – Combo (dish only)", 442.8, 19.4, 48.3, 18.6],
        ["Orange Chicken – Kids", 379.5, 16.7, 41.4, 15.9],
        ["Cashew Chicken – Single", 397.5, 32.2, 27.5, 16],
        ["Cashew Chicken – Combo", 235, 19.1, 16.3, 9.4],
        ["Cashew Chicken – Kids", 198.8, 16.1, 13.8, 8],
        ["Spicy Lime Chicken – Single", 662.5, 27.5, 69, 30],
      ],
    },
    "Burger King": {
      source: "https://bkseorderingstorage.blob.core.windows.net/assets/NutritionalInfo.pdf",
      items: [["Whopper", 629, 29, 52, 34]],
    },
  };

  function tokens(value) {
    return value.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().match(/[a-z0-9]+/g) || [];
  }

  function searchRestaurant(restaurant, query) {
    if (!Object.hasOwn(menus, restaurant)) return null;
    const { source, items } = menus[restaurant];
    const words = tokens(query);
    const matches = (fuzzy) => items.filter(([name, , , , , aliases = []]) => {
      const nameWords = tokens([name, ...aliases].join(" "));
      return words.every((word) => nameWords.some((candidate) =>
        candidate.startsWith(word) || (fuzzy && near(word, candidate))));
    });
    const exact = matches(false);
    return {
      source,
      products: (exact.length ? exact : matches(true)).map(([name, calories, protein, carbs, fat]) => ({
        name, calories, protein, carbs, fat,
        brand: restaurant === "Mr York" ? "Mister York" : restaurant,
        ingredients: "", unit: "portion", defaultAmount: 1,
        needsManualNutrition: calories === undefined,
      })),
    };
  }

  root.MacroTrackerRestaurantMenus = Object.freeze({ searchRestaurant });
  if (typeof module !== "undefined" && module.exports) module.exports = root.MacroTrackerRestaurantMenus;
})(globalThis);
