"use strict";

(function exposeThemes() {
  const themes = [
    { id: "starter", name: "Daybreak", rarity: "starter", swatches: ["#f8f7f0", "#fffefa", "#176665"] },
    { id: "c01", name: "Black & Ember", rarity: "common", swatches: ["#11110f", "#1c1b18", "#ff9a35"] },
    { id: "c02", name: "Girly Pop · Bloom", rarity: "common", swatches: ["#fff5fa", "#fffafd", "#b33d83"] },
    { id: "c03", name: "Nordic Air", rarity: "common", swatches: ["#f2f7f4", "#fff", "#397e69"] },
    { id: "c04", name: "Tuscan Table", rarity: "common", swatches: ["#f8f2e9", "#fffaf2", "#bb4b35"] },
    { id: "c05", name: "Matcha Ritual", rarity: "common", swatches: ["#f3f5e9", "#fcfdf5", "#728b3e"] },
    { id: "c06", name: "Atlantic Tide", rarity: "common", swatches: ["#eff6f8", "#fff", "#237d91"] },
    { id: "c07", name: "Desert Clay", rarity: "common", swatches: ["#f6eee5", "#fffaf4", "#c15f43"] },
    { id: "c08", name: "Retro Pulse", rarity: "common", swatches: ["#17172a", "#22223a", "#63d5ce"] },
    { id: "c09", name: "Citrus Grove", rarity: "common", swatches: ["#f7f5e8", "#fffef7", "#82923a"] },
    { id: "c10", name: "Alpine Glacier", rarity: "common", swatches: ["#f0f5f8", "#fff", "#467d9a"] },
    { id: "c11", name: "Herbarium No. 7", rarity: "common", swatches: ["#f3f2e8", "#fffdf5", "#447a52"] },
    { id: "c12", name: "Midnight Plum", rarity: "common", swatches: ["#201824", "#2b2132", "#c485dc"] },
    { id: "r01", name: "Inkwyrm", rarity: "rare", swatches: ["#1b1017", "#291925", "#f18193"] },
    { id: "r02", name: "Porcelain Vow", rarity: "rare", swatches: ["#e5ebfd", "#fafbff", "#344db3"] },
    { id: "r03", name: "Briar Oracle", rarity: "rare", swatches: ["#10261e", "#1a362a", "#afe092"] },
    { id: "r04", name: "Amber Wayfarer", rarity: "rare", swatches: ["#f1e1b9", "#fff7df", "#8b4e09"] },
    { id: "r05", name: "Astral Compass", rarity: "rare", swatches: ["#19212d", "#242e3d", "#d0deef"] },
    { id: "l01", name: "Golden Ascension", rarity: "legendary", swatches: ["#1c1722", "#2c2330", "#ffd16d"] },
    { id: "l02", name: "Abyssal Crown", rarity: "legendary", swatches: ["#102c3b", "#173d4d", "#73e8d1"] },
    { id: "l03", name: "Glass Sanctum", rarity: "legendary", swatches: ["#efe7f4", "#fffbff", "#714899"] },
  ];

  if (typeof window !== "undefined") window.MacroTrackerThemes = themes;
  if (typeof module !== "undefined" && module.exports) module.exports = themes;
})();
