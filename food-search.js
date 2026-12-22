"use strict";

(function exposeFoodSearch(root) {
  const vocabulary = `arla mjölk mellanmjölk standardmjölk lättmjölk havremjölk havredryck
    kvarg yoghurt yogurt fil filmjölk naturell vanilj jordgubb blåbär hallon banan äpple
    apelsin avokado kyckling kycklingfilé köttfärs nötfärs köttbullar fläskfilé tonfisk
    lax ägg potatis pasta spaghetti havregryn havregrynsgröt gröt knäckebröd fullkorn
    bröd smör bregott keso kokos kokosgrädde kokosmjölk kokosvatten grädde matlagningsgrädde
    vispgrädde havregrädde sojagrädde mandelmjölk crème cremefraiche mjölkchoklad choklad kaffe socker sockerfri
    protein proteinbar proteinpudding proteinpulver proteindryck pudding jordnötssmör
    marabou lindahls pågen oatly barebells gainomax njie propud nocco monster coca cola
    pepsi zero redbull milk chicken cheese chocolate apple banana bread salmon butter
    strawberry vanilla peanut beef rice cereal oatmeal orange coffee sugar coconut cream
    coconutcream coconutmilk oatmilk almondmilk`.split(/\s+/);
  const compounds = new Set(`kokosgrädde kokosmjölk kokosvatten havremjölk havredryck havregrädde
    sojagrädde mandelmjölk matlagningsgrädde vispgrädde cremefraiche jordnötssmör
    mjölkchoklad havregrynsgröt proteinpudding proteinbar proteinpulver proteindryck
    coconutcream coconutmilk oatmilk almondmilk`.split(/\s+/).map((word) => word.normalize("NFD")
    .replace(/\p{Diacritic}/gu, "").toLowerCase()));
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

  function searchAlternatives(query, cachedProducts = []) {
    const result = [];
    const seen = new Set([query.trim().toLocaleLowerCase()]);
    const add = (term, corrected) => {
      const key = term.trim().toLocaleLowerCase();
      if (!key || seen.has(key)) return;
      seen.add(key);
      result.push({ query: term, corrected });
    };

    const corrected = suggest(query, cachedProducts);
    if (corrected) add(corrected, true);

    const words = query.trim().split(/\s+/);
    if (words.length > 1) {
      const compact = words.join("");
      const correctedCompact = suggest(compact, cachedProducts);
      if (correctedCompact) add(correctedCompact, true);
      else if (compounds.has(normalize(compact))) add(compact, false);
    }

    return result;
  }

  root.MacroTrackerFoodSearch = Object.freeze({ near, searchAlternatives, suggest });
  if (typeof module !== "undefined") module.exports = root.MacroTrackerFoodSearch;
})(globalThis);
