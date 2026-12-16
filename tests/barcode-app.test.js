"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");
const foodData = require("../food-data-central.js");

function createApp({ videoWidth = 0, videoHeight = 0 } = {}) {
  const elements = new Map();
  let scan;
  let scanOptions;
  const video = { videoWidth, videoHeight };
  const formats = { EAN_13: 0, EAN_8: 1, UPC_A: 2, UPC_E: 3 };
  class Scanner {
    async start(_camera, options, callback) { scan = callback; scanOptions = options; }
  }
  const sandbox = {
    window: { MacroMateSupabase: { peekSession: () => null }, Html5Qrcode: Scanner, Html5QrcodeSupportedFormats: formats, MacroFoodDataCentral: foodData },
    Html5Qrcode: Scanner,
    Html5QrcodeSupportedFormats: formats,
    navigator: { mediaDevices: { getUserMedia() {} } },
    localStorage: { getItem: () => null },
    document: {
      getElementById(id) {
        if (!elements.has(id)) elements.set(id, {
          hidden: false, textContent: "", value: "", style: {},
          querySelector: () => id === "camera-reader" ? video : {},
        });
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
  return { context, getScan: () => scan, getScanOptions: () => scanOptions, formats };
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

test("scanner requests a camera preview aspect ratio that avoids phone letterboxing", async () => {
  const app = createApp();
  await vm.runInContext("startCamera()", app.context);
  assert.equal(app.getScanOptions().aspectRatio, 1.333333);
});

test("camera preview frame follows the actual video dimensions", async () => {
  const app = createApp({ videoWidth: 1920, videoHeight: 1080 });
  await vm.runInContext("startCamera()", app.context);
  assert.equal(app.context.document.getElementById("camera-frame").style.aspectRatio, "1920 / 1080");
});

test("Open Food Facts rejects incomplete macros but accepts zero values", () => {
  const app = createApp();
  app.context.product = { product_name: "Food", nutriments: { "energy-kcal_100g": 0, proteins_100g: 0, carbohydrates_100g: 0, fat_100g: 0 } };
  assert.equal(vm.runInContext('productFromOpenFoodFacts({ product }, "123").fat', app.context), 0);
  delete app.context.product.nutriments.fat_100g;
  assert.equal(vm.runInContext('productFromOpenFoodFacts({ product }, "123")', app.context), null);
});

test("drink package volume defaults to a whole bottle and scales its macros", () => {
  const app = createApp();
  app.context.product = {
    product_name: "Protein drink", quantity: "33 cl", nutrition_data_per: "100ml",
    nutriments: { "energy-kcal_100g": 24, proteins_100g: 5.8, carbohydrates_100g: 0, fat_100g: 0 },
  };
  const product = vm.runInContext('productFromOpenFoodFacts({ product }, "7350160440035")', app.context);
  assert.equal(product.defaultAmount, 330);
  assert.equal(product.unit, "ml");
  assert.equal(product.protein * product.defaultAmount / 100, 19.14);
});

test("drink size uses valid volume metadata without mistaking a multipack for one bottle", () => {
  const app = createApp();
  assert.equal(vm.runInContext('drinkVolumeMl({ product_quantity: 0.33, product_quantity_unit: "l" })', app.context), 330);
  assert.equal(vm.runInContext('drinkVolumeMl({ quantity: "6 x 330 ml", product_quantity: 1980, product_quantity_unit: "ml", serving_size: "330 ml" })', app.context), 330);
  assert.equal(vm.runInContext('drinkVolumeMl({ quantity: "6 x 330 ml", product_quantity: 1980, product_quantity_unit: "ml" })', app.context), null);
  assert.equal(vm.runInContext('drinkVolumeMl({ quantity: "750 g" })', app.context), null);
});

test("the specified 33 cl drink retains its bottle size when package data is missing", () => {
  const app = createApp();
  app.context.product = {
    product_name: "Protein drink",
    nutriments: { "energy-kcal_100g": 24, proteins_100g: 5.8, carbohydrates_100g: 0, fat_100g: 0 },
  };
  assert.equal(vm.runInContext('productFromOpenFoodFacts({ product }, "7350160440035").defaultAmount', app.context), 330);
  assert.equal(vm.runInContext('productFromOpenFoodFacts({ product }, "7350160440036").defaultAmount', app.context), null);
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
