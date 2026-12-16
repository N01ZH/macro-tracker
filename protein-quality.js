"use strict";

(function exposeProteinQuality(root) {
  const lowerQualitySignals = /\b(?:collagen|gelatin|bcaas?|branched[-\s]?chain amino acids?|(?:added\s+)?(?:free[-\s]?form\s+)?amino acids?(?:\s+(?:blend|complex))?|glycine|taurine|glutamine|leucine)\b/i;
  const completeProteinSignals = /\b(?:whey|casein|milk|dairy|egg|chicken|turkey|beef|pork|fish|salmon|tuna|soy|tofu|tempeh|edamame)\b/i;

  function estimateProteinQuality(product = {}) {
    if (product.override === "low") return { quality: "low", reason: "Marked as lower-quality" };
    if (product.override === "complete") return { quality: "complete", reason: "Marked as complete/high-quality" };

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
