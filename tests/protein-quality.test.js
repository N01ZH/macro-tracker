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
