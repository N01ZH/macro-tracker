"use strict";

(function exposeProteinQuality(root) {
  const lowerQualitySignals = /\b(?:collagen|gelatin|bcaas?|branched[-\s]?chain amino acids?|(?:added\s+)?(?:free[-\s]?form\s+)?amino acids?(?:\s+(?:blend|complex))?|(?:l-)?(?:glycine?|taurine?|glutamine?|leucine?|isoleucine?|valine?|arginine?|citrulline?|lysine?|phenylalanine?|fenylalanin|threonine?|treonin|histidine?|methionine?|metionin|asparagine?|aspartic acid|asparaginsyra|tryptophan|tryptofan|ornithine?)|arginin-?akg|kollagen|aminosyror?|aminosyrablandning(?:en|ar)?|aminos[äa]uren?|acides? amin[ée]s?|amino[áa]cidos?)\b/i;
  const completeProteinSignals = /\b(?:whey|casein|milk|dairy|egg|chicken|turkey|beef|pork|fish|salmon|tuna|soy|tofu|tempeh|edamame|vassle|m[öo]lk|mj[öo]lk|[äa]gg|kyckling|n[öo]t|fl[äe]sk|fisk|lax|kalkon|milch|molke|lait|lactos[ée]rum|leche|suero)\b/i;
  const knownLowerQualityBarcodes = new Set(["7350160440028", "7350160440035"]);

  function estimateProteinQuality(product = {}) {
    if (product.override === "low") return { quality: "low", reason: "Marked as lower-quality" };
    if (product.override === "complete") return { quality: "complete", reason: "Marked as complete/high-quality" };

    if (knownLowerQualityBarcodes.has(String(product.barcode || ""))) {
      return { quality: "low", reason: "Known product with added amino acids; check the current label" };
    }
    const details = [product.name, product.brand, product.ingredients].filter(Boolean).join(" ");
    if (lowerQualitySignals.test(details)) {
      return { quality: "low", reason: "Possible collagen, gelatin, or added amino acids" };
    }
    if (completeProteinSignals.test(details)) {
      return { quality: "complete", reason: "Complete protein source detected" };
    }
    return { quality: "unknown", reason: "Protein source could not be estimated" };
  }

  root.MacroTrackerProteinQuality = Object.freeze({ estimateProteinQuality });
  if (typeof module !== "undefined" && module.exports) {
    module.exports = root.MacroTrackerProteinQuality;
  }
})(globalThis);
