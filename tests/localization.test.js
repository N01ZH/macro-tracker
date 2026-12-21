"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const { applyLanguage, languageForCountry, translateText } = require("../localization.js");

function textNode(value, parentElement) {
  return { nodeType: 3, nodeValue: value, parentElement };
}

function element(children = [], userContent = false, tagName = "div", attributes = {}) {
  const node = {
    nodeType: 1,
    tagName: tagName.toUpperCase(),
    childNodes: children,
    attributes: { ...attributes },
    matches(selector) {
      return (userContent && selector.includes("[data-user-content]"))
        || selector.split(",").some((part) => part.trim().toLowerCase() === this.tagName.toLowerCase());
    },
    hasAttribute(name) { return Object.hasOwn(this.attributes, name); },
    getAttribute(name) { return this.attributes[name] ?? null; },
    setAttribute(name, value) { this.attributes[name] = value; },
  };
  node.closest = (selector) => {
    let current = node;
    while (current) {
      if (current.matches(selector)) return current;
      current = current.parentElement;
    }
    return null;
  };
  for (const child of children) child.parentElement = node;
  return node;
}

test("country selection chooses Swedish only for Sweden and English otherwise", () => {
  assert.equal(languageForCountry("Sweden"), "sv");
  assert.equal(languageForCountry("Sverige"), "sv");
  assert.equal(languageForCountry("Norway"), "en");
  assert.equal(languageForCountry(""), "en");
});

test("static text and dynamic product-search messages switch in both directions", () => {
  assert.equal(translateText("Add food", "sv"), "Lägg till mat");
  assert.equal(translateText("Lägg till mat", "en"), "Add food");
  assert.equal(translateText(translateText("Carbs", "sv"), "en"), "Carbs");
  assert.equal(translateText(translateText("Carbohydrates", "sv"), "en"), "Carbohydrates");
  assert.equal(translateText(translateText("Allergy warning", "sv"), "en"), "Allergy warning");
  assert.equal(translateText(translateText("Allergen alert", "sv"), "en"), "Allergen alert");
  assert.equal(
    translateText("Selected Big Mac. Check the suggested amount and nutrition against the package.", "sv"),
    "Valde Big Mac. Kontrollera föreslagen mängd och näring mot förpackningen.",
  );
  assert.equal(
    translateText("Valde Big Mac. Kontrollera föreslagen mängd och näring mot förpackningen.", "en"),
    "Selected Big Mac. Check the suggested amount and nutrition against the package.",
  );
});

test("changing country updates the document language without translating product names", () => {
  const body = element();
  const title = textNode("Add food", body);
  const product = element([], true);
  const productName = textNode("Protein", product);
  body.childNodes.push(title, product);
  product.childNodes.push(productName);
  const document = { body, documentElement: {} };

  applyLanguage(document, "sv");
  assert.equal(document.documentElement.lang, "sv");
  assert.equal(title.nodeValue, "Lägg till mat");
  assert.equal(productName.nodeValue, "Protein");
  applyLanguage(document, "en");
  assert.equal(document.documentElement.lang, "en");
  assert.equal(title.nodeValue, "Add food");
});

test("language changes translate page titles, placeholders, and select labels without changing values", () => {
  const placeholder = element([], false, "input", { placeholder: "Food name" });
  placeholder.value = "Big Mac";
  const optionLabel = textNode("Use midpoint estimate");
  const option = element([optionLabel], false, "option", { value: "unspecified" });
  const select = element([option], false, "select");
  const body = element([placeholder, select]);
  const document = { body, documentElement: {}, title: "MacroTracker — Daily nutrition" };

  applyLanguage(document, "sv");
  assert.equal(document.title, "MacroTracker — Daglig näring");
  assert.equal(placeholder.getAttribute("placeholder"), "Livsmedlets namn");
  assert.equal(placeholder.value, "Big Mac");
  assert.equal(optionLabel.nodeValue, "Använd ett genomsnitt");
  assert.equal(option.getAttribute("value"), "unspecified");

  applyLanguage(document, "en");
  assert.equal(document.title, "MacroTracker — Daily nutrition");
  assert.equal(placeholder.getAttribute("placeholder"), "Food name");
  assert.equal(optionLabel.nodeValue, "Use midpoint estimate");
});
