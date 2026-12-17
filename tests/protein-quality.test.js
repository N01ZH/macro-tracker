"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const { estimateProteinQuality } = require("../protein-quality.js");

test("flags collagen and added amino-acid indicators using product, brand, and ingredient details", () => {
  assert.equal(estimateProteinQuality({
    name: "Protein bar",
    brand: "Collagen Labs",
    ingredients: "whey protein",
  }).quality, "low");
});

test("recognizes common complete protein sources", () => {
  assert.equal(estimateProteinQuality({ name: "Whey protein drink" }).quality, "complete");
});

test("flags added free-form amino acids as a possible amino-spiking signal", () => {
  assert.equal(estimateProteinQuality({
    name: "Protein drink",
    ingredients: "milk protein, added free-form amino acids",
  }).quality, "low");
});

test("allows a user override when automatic product details are incomplete", () => {
  assert.equal(estimateProteinQuality({ name: "Protein drink", override: "low" }).quality, "low");
  assert.equal(estimateProteinQuality({ name: "Protein drink", override: "complete" }).quality, "complete");
  assert.equal(estimateProteinQuality({ name: "Protein drink" }).quality, "unknown");
});

test("detects Swedish ingredient lists", () => {
  assert.equal(estimateProteinQuality({ name: "Ost", ingredients: "pastöriserad mjölk, vassle" }).quality, "complete");
  assert.equal(estimateProteinQuality({ name: "Bar", ingredients: "mjölkprotein, tillsatta aminosyror" }).quality, "low");
});

test("flags protein water made from free amino acids", () => {
  assert.equal(estimateProteinQuality({ name: "Wave Protein Water", ingredients: "Kolsyrat vatten, glycin, BCAA 2:1:1 (leucin, valin, isoleucin), glutamin, L-citrullin, L-taurin, L-lysin" }).quality, "low");
  assert.equal(estimateProteinQuality({ name: "Wave Protein Water", ingredients: "Carbonated water, glycine, l-taurine, l-lysine, l-phenylalanine" }).quality, "low");
});

test("recognizes known Wave waters by barcode when ingredients are missing", () => {
  for (const [name, barcode] of [["Pear & Lime", "7350160440028"], ["Lemon/Lime", "7350160440035"]]) {
    const product = { name, brand: "Wave", barcode, ingredients: "" };
    assert.equal(estimateProteinQuality(product).quality, "low");
    assert.equal(estimateProteinQuality({ ...product, override: "complete" }).quality, "complete");
    assert.equal(estimateProteinQuality({ ...product, barcode: "7350160440029" }).quality, "unknown");
  }
});

test("recognizes similar amino acid mixtures without classifying every protein water as low", () => {
  assert.equal(estimateProteinQuality({ name: "Proteinvatten", ingredients: "vatten, aminosyrablandning" }).quality, "low");
  assert.equal(estimateProteinQuality({ name: "Protein water", ingredients: "water, whey protein" }).quality, "complete");
  assert.equal(estimateProteinQuality({ name: "Protein water", ingredients: "" }).quality, "unknown");
});
