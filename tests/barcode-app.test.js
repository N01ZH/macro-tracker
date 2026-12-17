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
  let scannerConfig;
  const video = { videoWidth, videoHeight };
  const formats = { EAN_13: 0, EAN_8: 1, UPC_A: 2, UPC_E: 3 };
  class Scanner {
    constructor(_element, config) { scannerConfig = config; }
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
  return {
    context,
    getScan: () => scan,
    getScanOptions: () => scanOptions,
    getScannerConfig: () => scannerConfig,
    formats,
  };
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

test("scanner viewport stays stable after the scan overlay is initialized", async () => {
  const app = createApp({ videoWidth: 1920, videoHeight: 1080 });
  await vm.runInContext("startCamera()", app.context);
  assert.equal(app.context.document.getElementById("camera-frame").style.aspectRatio, undefined);
});

test("scanner gives EAN-13 barcodes a wide scan region", async () => {
  const app = createApp();
  await vm.runInContext("startCamera()", app.context);
  const box = app.getScanOptions().qrbox(400, 300);
  assert.equal(box.width, 360);
  assert.equal(box.height, 180);
});

test("scanner passes a Swedish GS1 EAN-13 barcode to lookup unchanged", async () => {
  const app = createApp();
  await vm.runInContext("startCamera()", app.context);
  const barcode = "7312345678909";
  assert.ok(app.getScannerConfig().formatsToSupport.includes(app.formats.EAN_13));
  app.getScan()(barcode, { result: { format: { format: app.formats.EAN_13 } } });
  assert.deepEqual(Array.from(app.context.lookup), [barcode, null]);
  assert.equal(app.context.document.getElementById("barcode-input").value, barcode);
});

test("Open Food Facts rejects incomplete macros but accepts zero values", () => {
  const app = createApp();
  app.context.product = { product_name: "Food", nutriments: { "energy-kcal_100g": 0, proteins_100g: 0, carbohydrates_100g: 0, fat_100g: 0 } };
  assert.equal(vm.runInContext('productFromOpenFoodFacts({ product }, "123").fat', app.context), 0);
  delete app.context.product.nutriments.fat_100g;
  assert.equal(vm.runInContext('productFromOpenFoodFacts({ product }, "123")', app.context), null);
});

test("allergy assessment reports declared and trace tags and keeps ingredient matches tentative", () => {
  const app = createApp();
  app.context.product = {
    allergenTags: ["en:milk"], traceTags: ["en:peanuts"],
    ingredients: "soy flour, may contain traces of almonds",
  };
  const assessment = vm.runInContext('assessAllergens(product, ["milk", "peanuts", "soybeans", "nuts"])', app.context);
  assert.deepEqual(Array.from(assessment.declared), ["Milk"]);
  assert.deepEqual(Array.from(assessment.possible), ["Peanuts", "Tree nuts", "Soy"]);
});

test("allergy assessment does not invent a match for unavailable data", () => {
  const app = createApp();
  const assessment = vm.runInContext('assessAllergens({}, ["milk"])', app.context);
  assert.equal(assessment.declared.length, 0);
  assert.equal(assessment.possible.length, 0);
});

test("Open Food Facts allergen and trace metadata are retained for warnings", () => {
  const app = createApp();
  app.context.product = {
    product_name: "Food", allergens_tags: ["en:milk"], traces_tags: ["en:peanuts"],
    nutriments: { "energy-kcal_100g": 100, proteins_100g: 5, carbohydrates_100g: 10, fat_100g: 2 },
  };
  const assessment = vm.runInContext('assessAllergens(productFromOpenFoodFacts({ product }, "123"), ["milk", "peanuts"])', app.context);
  assert.deepEqual(Array.from(assessment.declared), ["Milk"]);
  assert.deepEqual(Array.from(assessment.possible), ["Peanuts"]);
});

test("a failed lookup tells users with allergies that safety is unknown", async () => {
  const app = createApp();
  vm.runInContext(`state.profile = { allergies: ["milk"] };
    lookupOpenFoodFacts = async () => null;
    lookupFoodDataCentral = async () => null;`, app.context);
  await vm.runInContext('realLookupBarcode("12345678")', app.context);
  assert.match(app.context.document.getElementById("barcode-error").textContent, /safety is unknown/i);
});

test("scanner warns only on a match and reminds users that product data may be incomplete", () => {
  const app = createApp();
  function element() {
    return {
      children: [], textContent: "", append(...items) { this.children.push(...items); },
      replaceChildren() { this.children = []; }, setAttribute() {}, addEventListener() {},
      setCustomValidity() {},
    };
  }
  const result = element();
  app.context.document.getElementById = () => result;
  app.context.document.createElement = element;
  app.context.document.createTextNode = (text) => ({ textContent: text });
  app.context.window.MacroTrackerProteinQuality = { estimateProteinQuality: () => ({ reason: "unknown" }) };
  vm.runInContext(`state.profile = { allergies: ["milk"] };
    renderLookupProduct({ name: "Food", calories: 1, protein: 1, carbs: 1, fat: 1 });`, app.context);
  assert.equal(result.children.find((child) => child.className === "allergy-warning"), undefined);
  assert.match(result.children.find((child) => child.className === "form-note lookup-allergen-note").textContent, /check the package/i);
  vm.runInContext(`renderLookupProduct({ name: "Food", allergenTags: ["en:peanuts"], calories: 1, protein: 1, carbs: 1, fat: 1 });`, app.context);
  assert.equal(result.children.find((child) => child.className === "allergy-warning"), undefined);
  vm.runInContext(`renderLookupProduct({ name: "Food", allergenTags: ["en:milk"], calories: 1, protein: 1, carbs: 1, fat: 1 });`, app.context);
  const warning = result.children.find((child) => child.className === "allergy-warning");
  assert.match(warning.children.map((child) => child.textContent).join(" "), /Declared allergens: Milk/);
});

test("adding a scanned product opens an alert for declared and possible allergen matches", () => {
  const app = createApp();
  const elements = new Map();
  function element() {
    return {
      children: [], textContent: "", append(...items) { this.children.push(...items); },
      replaceChildren() { this.children = []; }, setAttribute() {},
      addEventListener(type, handler) { this.handlers ||= {}; this.handlers[type] = handler; },
      setCustomValidity() {},
    };
  }
  app.context.document.getElementById = (id) => {
    if (!elements.has(id)) elements.set(id, element());
    return elements.get(id);
  };
  app.context.document.createElement = element;
  app.context.document.createTextNode = (text) => ({ textContent: text });
  app.context.window.MacroTrackerProteinQuality = { estimateProteinQuality: () => ({ reason: "unknown" }) };
  vm.runInContext(`state.profile = { allergies: ["milk", "peanuts"] };
    globalThis.events = []; addEntry = () => events.push("added");
    closeModal = () => events.push("closed"); showToast = () => {};
    showModal = () => events.push("alert");
    renderLookupProduct({ name: "Food", allergenTags: ["en:milk"], traceTags: ["en:peanuts"],
      calories: 1, protein: 1, carbs: 1, fat: 1 });`, app.context);
  const actions = elements.get("lookup-result").children.find((child) => child.className === "lookup-actions");
  actions.children[1].handlers.click();
  assert.deepEqual(Array.from(app.context.events), ["added", "closed", "alert"]);
  assert.match(elements.get("allergen-alert-details").textContent, /Declared allergens: Milk/);
  assert.match(elements.get("allergen-alert-details").textContent, /Possible allergen or trace: Peanuts/);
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
