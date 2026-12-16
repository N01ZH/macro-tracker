"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");
const proteinQuality = require("../protein-quality.js");

test("food units cannot inject HTML into the food log", () => {
  const elements = new Map();
  const element = () => ({
    style: {},
    setAttribute() {},
    replaceChildren(...children) { this.children = children; },
    querySelector() { return { textContent: "" }; },
  });
  const context = vm.createContext({
    window: { MacroMateSupabase: { peekSession: () => null }, MacroTrackerProteinQuality: proteinQuality },
    localStorage: { getItem: () => null },
    document: {
      getElementById(id) {
        if (!elements.has(id)) elements.set(id, element());
        return elements.get(id);
      },
      createElement: element,
    },
    Date,
    Intl,
    console,
    setTimeout,
    clearTimeout,
  });
  const source = fs.readFileSync(path.join(__dirname, "../app.js"), "utf8");
  const end = source.indexOf('byId("add-food-button").addEventListener');
  assert.notEqual(end, -1);
  vm.runInContext(source.slice(0, end), context);
  vm.runInContext(`
    state.entries = [{ id: "1", date: state.date, name: "Food", amount: 100,
      unit: '<img src=x onerror=alert(1)>', calories: 1, protein: 1, carbs: 1, fat: 1 }];
    render();
  `, context);
  const html = elements.get("food-list").children[0].innerHTML;
  assert.doesNotMatch(html, /<img|onerror/);
  assert.match(html, /100 g/);
});
