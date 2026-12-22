"use strict";

(function exposeFoodSearch(root) {
  const vocabulary = `arla mjölk mellanmjölk standardmjölk lättmjölk havremjölk havredryck
    kvarg yoghurt yogurt fil filmjölk naturell vanilj jordgubb blåbär hallon banan äpple
    apelsin avokado kyckling kycklingfilé köttfärs nötfärs köttbullar fläskfilé tonfisk
    lax ägg potatis pasta spaghetti havregryn havregrynsgröt gröt knäckebröd fullkorn
    bröd smör bregott keso grädde mjölkchoklad choklad kaffe socker sockerfri
    protein proteinbar proteinpudding proteinpulver proteindryck pudding jordnötssmör
    marabou lindahls pågen oatly barebells gainomax njie propud nocco monster coca cola
    pepsi zero redbull milk chicken cheese chocolate apple banana bread salmon butter
    strawberry vanilla peanut beef rice cereal oatmeal orange coffee sugar`.split(/\s+/);
  const normalize = (text) => text.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

  // One insertion, deletion, replacement or adjacent transposition.
  function near(word, candidate) {
    if (word.length < 4 || word.length > 40 || Math.abs(candidate.length - word.length) > 1
        || !/^[a-z]+$/.test(word) || !/^[a-z]+$/.test(candidate)) return false;
    let i = 0;
    while (i < word.length && word[i] === candidate[i]) i++;
    if (word.length > candidate.length) return word.slice(i + 1) === candidate.slice(i);
    if (word.length < candidate.length) return word.slice(i) === candidate.slice(i + 1);
    return word.slice(i + 1) === candidate.slice(i + 1) ||
      (word[i] === candidate[i + 1] && word[i + 1] === candidate[i] && word.slice(i + 2) === candidate.slice(i + 2));
  }

  function suggest(query, cachedProducts) {
    const candidates = new Map(vocabulary.map((word) => [normalize(word), word]));
    for (const product of cachedProducts) {
      for (const word of `${product.name} ${product.brand || ""}`.match(/\p{L}{4,40}/gu) || []) {
        candidates.set(normalize(word), word);
      }
    }
    const result = query.replace(/[\p{L}\d]+/gu, (token) => {
      const word = normalize(token);
      if (candidates.has(word)) return candidates.get(word);
      const matches = [...candidates.keys()].filter((candidate) => near(word, candidate));
      return matches.length === 1 ? candidates.get(matches[0]) : token;
    });
    return result.toLowerCase() === query.toLowerCase() ? null : result;
  }

  root.MacroTrackerFoodSearch = Object.freeze({ near, suggest });
  if (typeof module !== "undefined") module.exports = root.MacroTrackerFoodSearch;
})(globalThis);
