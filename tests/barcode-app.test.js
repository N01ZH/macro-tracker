"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");
const foodData = require("../food-data-central.js");

function createApp() {
  const elements = new Map();
  let scan;
  const formats = { EAN_13: 0, EAN_8: 1, UPC_A: 2, UPC_E: 3 };
  class Scanner {
    async start(_camera, _options, callback) { scan = callback; }
  }
  const sandbox = {
    window: { MacroMateSupabase: { peekSession: () => null }, Html5Qrcode: Scanner, Html5QrcodeSupportedFormats: formats, MacroFoodDataCentral: foodData },
    Html5Qrcode: Scanner,
    Html5QrcodeSupportedFormats: formats,
    navigator: { mediaDevices: { getUserMedia() {} } },
    localStorage: { getItem: () => null },
    document: {
      getElementById(id) {
        if (!elements.has(id)) elements.set(id, { hidden: false, textContent: "", value: "", querySelector: () => ({}) });
        return elements.get(id);
      },
    },
    Date,
    Intl,
    console,
    setTimeout,
    clearTimeout,
  };
  const source = fs.readFileSync(path.join(__dirname, "../app.js"), "utf8");
  const end = source.indexOf('byId("add-food-button").addEventListener');
  assert.notEqual(end, -1);
  const context = vm.createContext(sandbox);
  vm.runInContext(`${source.slice(0, end)}
    stopCamera = async () => {};
    globalThis.realLookupBarcode = lookupBarcode;
    lookupBarcode = (barcode, alternate) => { globalThis.lookup = [barcode, alternate]; };
  `, context);
  return { context, getScan: () => scan, formats };
}

test("scanner expands UPC-E using html5-qrcode result metadata", async () => {
  const app = createApp();
  await vm.runInContext("startCamera()", app.context);
  app.getScan()("04252614", { decodedText: "04252614", result: { format: { format: app.formats.UPC_E } } });
  assert.deepEqual(Array.from(app.context.lookup), ["04252614", "042100005264"]);
});

test("scanner does not expand an EAN-8 barcode", async () => {
  const app = createApp();
  await vm.runInContext("startCamera()", app.context);
  app.getScan()("04252614", { result: { format: { format: app.formats.EAN_8 } } });
  assert.deepEqual(Array.from(app.context.lookup), ["04252614", null]);
});

test("Open Food Facts rejects incomplete macros but accepts zero values", () => {
  const app = createApp();
  app.context.product = { product_name: "Food", nutriments: { "energy-kcal_100g": 0, proteins_100g: 0, carbohydrates_100g: 0, fat_100g: 0 } };
  assert.equal(vm.runInContext('productFromOpenFoodFacts({ product }, "123").fat', app.context), 0);
  delete app.context.product.nutriments.fat_100g;
  assert.equal(vm.runInContext('productFromOpenFoodFacts({ product }, "123")', app.context), null);
});

test("barcode lookup tries the expanded code and falls back to the second provider", async () => {
  const app = createApp();
  vm.runInContext(`
    globalThis.calls = [];
    lookupOpenFoodFacts = async (code) => { calls.push("off:" + code); return null; };
    lookupFoodDataCentral = async (code) => { calls.push("usda:" + code); return code === "042100005264" ? { name: "Found" } : null; };
    renderLookupProduct = (product) => { globalThis.found = product.name; };
  `, app.context);
  await vm.runInContext('realLookupBarcode("04252614", "042100005264")', app.context);
  assert.deepEqual(Array.from(app.context.calls), ["off:04252614", "off:042100005264", "usda:04252614", "usda:042100005264"]);
  assert.equal(app.context.found, "Found");
});
