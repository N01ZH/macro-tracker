"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");
const foodData = require("../food-data-central.js");
const mealTools = require("../meal-tools.js");

function createApp({ videoWidth = 0, videoHeight = 0, capabilities = null, focusError = null, startGate = null, focusGate = null, stored = new Map(), failCamera = null } = {}) {
  const cameras = [];
  const elements = new Map();
  let scan;
  let scanOptions;
  let scannerConfig;
  let constraints;
  let scanner;
  const video = { videoWidth, videoHeight };
  const formats = { EAN_13: 0, EAN_8: 1, UPC_A: 2, UPC_E: 3 };
  class Scanner {
    constructor(_element, config) { scannerConfig = config; scanner = this; }
    async start(camera, options, callback) {
      cameras.push(camera);
      if (failCamera && camera === failCamera) throw "Error getting userMedia, error = OverconstrainedError";
      scan = callback; scanOptions = options;
      if (startGate) await startGate;
      this.isScanning = true;
    }
    async stop() { this.isScanning = false; }
    clear() {}
    getRunningTrackCapabilities() { return capabilities; }
    async applyVideoConstraints(value) {
      constraints = value;
      if (focusGate) await focusGate;
      if (focusError) throw focusError;
    }
  }
  const sandbox = {
    window: { MacroMateSupabase: { peekSession: () => null }, Html5Qrcode: Scanner, Html5QrcodeSupportedFormats: formats, MacroFoodDataCentral: foodData, MacroTrackerMealTools: mealTools },
    Html5Qrcode: Scanner,
    Html5QrcodeSupportedFormats: formats,
    navigator: { mediaDevices: { getUserMedia() {} } },
    localStorage: { getItem: (key) => stored.get(key) ?? null, setItem: (key, value) => stored.set(key, value), removeItem: (key) => stored.delete(key) },
    document: {
      getElementById(id) {
        if (!elements.has(id)) elements.set(id, {
          hidden: false, textContent: "", value: "", style: {},
          classList: { add() {}, remove() {} },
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
    globalThis.realStopCamera = stopCamera;
    stopCamera = async () => {};
    globalThis.realLookupBarcode = lookupBarcode;
    lookupBarcode = (barcode, alternate) => { globalThis.lookup = [barcode, alternate]; };
  `, context);
  return {
    context,
    getScan: () => scan,
    getScanOptions: () => scanOptions,
    getScannerConfig: () => scannerConfig,
    getConstraints: () => constraints,
    getScanner: () => scanner,
    cameras,
    formats,
  };
}

test("editing an invalid barcode releases native form validation before the next submit", () => {
  const { context } = createApp();
  const input = context.document.getElementById("barcode-input");
  const form = context.document.getElementById("barcode-form");
  input.addEventListener = form.addEventListener = function (event, handler) { this[event] = handler; };
  input.setCustomValidity = (message) => { input.error = message; };
  form.reportValidity = () => !input.error;
  const source = fs.readFileSync(path.join(__dirname, "../app.js"), "utf8");
  vm.runInContext(source.slice(source.indexOf('byId("barcode-form").addEventListener'),
    source.indexOf('byId("food-mode-search").addEventListener')), context);
  input.value = "4006381333932";
  form.submit({ preventDefault() {}, currentTarget: form });
  assert.ok(input.error);
  assert.equal(context.lookup, undefined);
  input.value = "4006381333931";
  input.input({ currentTarget: input });
  assert.ok(form.reportValidity());
  form.submit({ preventDefault() {}, currentTarget: form });
  assert.equal(context.lookup[0], input.value);
});

test("editing an invalid private product barcode clears its custom validation error", () => {
  const { context } = createApp();
  const form = context.document.getElementById("personal-product-form");
  form.addEventListener = function (event, handler) { this[event] = handler; };
  const source = fs.readFileSync(path.join(__dirname, "../app.js"), "utf8");
  const start = source.indexOf('byId("personal-product-form").addEventListener("input"');
  const end = source.indexOf('byId("recipe-ingredient-form").addEventListener', start);
  vm.runInContext(source.slice(start, end), context);
  const input = {
    name: "barcode",
    error: "Enter a valid product barcode.",
    setCustomValidity(message) { this.error = message; },
  };
  form.input({ target: input });
  assert.equal(input.error, "");
});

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

test("scanner does not force the camera to a fixed aspect ratio", async () => {
  const app = createApp();
  await vm.runInContext("startCamera()", app.context);
  assert.equal(app.getScanOptions().aspectRatio, undefined);
  assert.equal(app.getScanOptions().fps, 15);
});

test("scanner requests continuous focus only when the camera supports it", async () => {
  const supported = createApp({ capabilities: { focusMode: ["manual", "continuous"] } });
  await vm.runInContext("startCamera()", supported.context);
  assert.equal(supported.getConstraints().advanced[0].focusMode, "continuous");
  const unsupported = createApp({ capabilities: { focusMode: ["manual"] } });
  await vm.runInContext("startCamera()", unsupported.context);
  assert.equal(unsupported.getConstraints(), undefined);
});

test("scanner remains usable if continuous focus is rejected", async () => {
  const app = createApp({ capabilities: { focusMode: ["continuous"] }, focusError: new Error("not supported") });
  const warnings = [];
  app.context.console = { warn: (...args) => warnings.push(args), error: console.error };
  await vm.runInContext("startCamera()", app.context);
  assert.match(app.context.document.getElementById("camera-start").textContent, /Camera on/);
  assert.equal(warnings.length, 1);
  assert.equal(typeof app.getScan(), "function");
});

test("scanner ignores preview height changes and small width fluctuations", async () => {
  const app = createApp();
  const frame = app.context.document.getElementById("camera-frame");
  frame.clientWidth = 300;
  frame.clientHeight = 225;
  let observer;
  let scheduled = 0;
  app.context.window.ResizeObserver = class {
    constructor(callback) { this.callback = callback; observer = this; }
    observe(target) { this.target = target; }
    disconnect() {}
  };
  app.context.setTimeout = () => { scheduled += 1; return 1; };
  app.context.clearTimeout = () => {};
  await vm.runInContext("startCamera()", app.context);
  assert.equal(observer.target, frame);
  frame.clientHeight = 450;
  observer.callback();
  frame.clientHeight = 225;
  observer.callback();
  frame.clientWidth = 315;
  observer.callback();
  assert.equal(scheduled, 0);
  assert.equal(app.getScanner().isScanning, true);
});

test("scanner restarts after a substantial preview width change", async () => {
  const app = createApp();
  const frame = app.context.document.getElementById("camera-frame");
  frame.clientWidth = 300;
  frame.clientHeight = 225;
  let observer;
  let timer;
  app.context.window.ResizeObserver = class {
    constructor(callback) { this.callback = callback; observer = this; }
    observe() {}
    disconnect() { this.disconnected = true; }
  };
  app.context.setTimeout = (callback) => { timer = callback; return 1; };
  app.context.clearTimeout = () => {};
  await vm.runInContext("startCamera()", app.context);
  vm.runInContext("stopCamera = realStopCamera; startCamera = () => { globalThis.restarts = (globalThis.restarts || 0) + 1; };", app.context);
  observer.callback();
  assert.equal(timer, undefined);
  frame.clientWidth = 400;
  frame.clientHeight = 300;
  observer.callback();
  await timer();
  assert.equal(observer.disconnected, true);
  assert.equal(app.getScanner().isScanning, false);
  assert.equal(app.context.restarts, 1);
});

test("scanner cancels a restart if the preview width returns to its original size", async () => {
  const app = createApp();
  const frame = app.context.document.getElementById("camera-frame");
  frame.clientWidth = 300;
  let observer;
  let timer;
  app.context.window.ResizeObserver = class {
    constructor(callback) { this.callback = callback; observer = this; }
    observe() {}
    disconnect() {}
  };
  app.context.setTimeout = (callback) => { timer = callback; return 1; };
  app.context.clearTimeout = () => { timer = null; };
  await vm.runInContext("startCamera()", app.context);
  frame.clientWidth = 400;
  observer.callback();
  assert.equal(typeof timer, "function");
  frame.clientWidth = 300;
  observer.callback();
  assert.equal(timer, null);
  assert.equal(app.getScanner().isScanning, true);
});

test("closing the scanner during a resize restart does not reopen it", async () => {
  const app = createApp();
  const frame = app.context.document.getElementById("camera-frame");
  frame.clientWidth = 300;
  frame.clientHeight = 225;
  let observer;
  let timer;
  let release;
  app.context.window.ResizeObserver = class {
    constructor(callback) { this.callback = callback; observer = this; }
    observe() {}
    disconnect() {}
  };
  app.context.setTimeout = (callback) => { timer = callback; return 1; };
  app.context.clearTimeout = () => {};
  await vm.runInContext("startCamera()", app.context);
  app.getScanner().stop = () => new Promise((resolve) => { release = resolve; });
  vm.runInContext("stopCamera = realStopCamera; startCamera = () => { globalThis.restarts = (globalThis.restarts || 0) + 1; };", app.context);
  frame.clientWidth = 400;
  observer.callback();
  const resizing = timer();
  const closing = vm.runInContext("realStopCamera()", app.context);
  release();
  await Promise.all([resizing, closing]);
  assert.equal(app.context.restarts, undefined);
});

test("closing the scanner while the camera starts releases it and restores the button", async () => {
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  const app = createApp({ startGate: gate });
  vm.runInContext("stopCamera = realStopCamera", app.context);
  const starting = vm.runInContext("startCamera()", app.context);
  app.context.document.getElementById("scanner-modal").hidden = true;
  await vm.runInContext("stopCamera()", app.context);
  release();
  await starting;
  assert.equal(app.getScanner().isScanning, false);
  assert.equal(app.context.document.getElementById("camera-start").disabled, false);
  assert.equal(app.context.document.getElementById("camera-start").textContent, "Open camera");
});

test("a failed camera stop reports the error and prevents restarting", async () => {
  const app = createApp();
  app.context.console = { warn() {}, error() {} };
  await vm.runInContext("startCamera()", app.context);
  app.getScanner().stop = async () => { throw new Error("camera busy"); };
  const stopped = await vm.runInContext("realStopCamera()", app.context);
  assert.equal(stopped, false);
  assert.equal(app.context.document.getElementById("camera-start").disabled, true);
  assert.match(app.context.document.getElementById("camera-message").textContent, /Reload/);
  const scanner = app.getScanner();
  await vm.runInContext("startCamera()", app.context);
  assert.equal(app.getScanner(), scanner);
});

test("the camera cannot restart while a previous stop is pending", async () => {
  const app = createApp();
  await vm.runInContext("startCamera()", app.context);
  const scanner = app.getScanner();
  let release;
  scanner.stop = () => new Promise((resolve) => { release = resolve; });
  const stopping = vm.runInContext("realStopCamera()", app.context);
  await vm.runInContext("startCamera()", app.context);
  assert.equal(app.getScanner(), scanner);
  assert.equal(app.context.document.getElementById("camera-start").disabled, true);
  release();
  await stopping;
  assert.equal(app.context.document.getElementById("camera-start").disabled, false);
});

test("finishing autofocus does not re-enable the camera while it is stopping", async () => {
  let releaseFocus;
  const focusGate = new Promise((resolve) => { releaseFocus = resolve; });
  const app = createApp({ capabilities: { focusMode: ["continuous"] }, focusGate });
  const starting = vm.runInContext("startCamera()", app.context);
  await new Promise((resolve) => setImmediate(resolve));
  let releaseStop;
  app.getScanner().stop = () => new Promise((resolve) => { releaseStop = resolve; });
  app.context.document.getElementById("scanner-modal").hidden = true;
  const stopping = vm.runInContext("realStopCamera()", app.context);
  releaseFocus();
  await starting;
  assert.equal(app.context.document.getElementById("camera-start").disabled, true);
  releaseStop();
  await stopping;
  assert.equal(app.context.document.getElementById("camera-start").disabled, false);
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

test("allergy assessment recognizes Swedish ingredients and trace statements", () => {
  const app = createApp();
  app.context.product = { ingredients: "mjölkpulver, äggvita, vetemjöl. Kan innehålla spår av jordnötter" };
  const assessment = vm.runInContext('assessAllergens(product, ["milk", "eggs", "gluten", "peanuts"])', app.context);
  assert.deepEqual(Array.from(assessment.possible), ["Milk", "Eggs", "Peanuts", "Gluten / wheat"]);
  app.context.product.ingredients = "havremjölk, glutenfri havre";
  assert.deepEqual(Array.from(vm.runInContext('assessAllergens(product, ["milk", "gluten"]).possible', app.context)), []);
  app.context.product.ingredients = "mjo\u0308lk";
  assert.deepEqual(Array.from(vm.runInContext('assessAllergens(product, ["milk"]).possible', app.context)), ["Milk"]);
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

test("an older barcode lookup cannot replace a newer result", async () => {
  const app = createApp();
  let releaseFirst;
  app.context.firstLookup = new Promise((resolve) => { releaseFirst = resolve; });
  vm.runInContext(`lookupOpenFoodFacts = (barcode) => barcode === "11111111"
      ? firstLookup : Promise.resolve({ name: "Newer product" });
    lookupFoodDataCentral = async () => null;
    renderLookupProduct = (product) => { globalThis.renderedProduct = product.name; };`, app.context);
  const older = vm.runInContext('realLookupBarcode("11111111")', app.context);
  await vm.runInContext('realLookupBarcode("22222222")', app.context);
  releaseFirst({ name: "Older product" });
  await older;
  assert.equal(app.context.renderedProduct, "Newer product");
  assert.equal(vm.runInContext("activeBarcodeProduct.name", app.context), "Newer product");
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

test("barcode preview flags known Wave water even without ingredient data", () => {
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
  app.context.window.MacroTrackerProteinQuality = require("../protein-quality.js");
  app.context.product = {
    product_name: "Pear & Lime", brands: "Wave",
    nutriments: { "energy-kcal_100g": 24, proteins_100g: 6, carbohydrates_100g: 0, fat_100g: 0 },
  };
  vm.runInContext('renderLookupProduct(productFromOpenFoodFacts({ product }, "7350160440028"))', app.context);
  const info = result.children[0].children[0];
  assert.ok(info.children.some((child) => /Lower-quality protein/.test(child.textContent)));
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

test("a Coke with its bottle size in the name defaults to 330 even if serving data says 100", () => {
  const app = createApp();
  app.context.product = {
    product_name: "Coca-Cola Classic 0,33l", serving_size: "100 ml",
    nutriments: { "energy-kcal_100g": 42, proteins_100g: 0, carbohydrates_100g: 10.6, fat_100g: 0 },
  };
  const product = vm.runInContext('productFromOpenFoodFacts({ product }, "54490703")', app.context);
  assert.equal(product.defaultAmount, 330);
  assert.equal(product.volumeMl, 330);
  assert.equal(product.calories * product.defaultAmount / 100, 138.6);
});

test("a scanned 330 ml Coke previews and logs the full bottle", () => {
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
  app.context.crypto = require("node:crypto").webcrypto;
  app.context.product = {
    product_name: "Coca-Cola Classic 0,33l", serving_size: "100 ml",
    nutriments: { "energy-kcal_100g": 42, proteins_100g: 0, carbohydrates_100g: 10.6, fat_100g: 0 },
  };
  vm.runInContext(`saveState = () => true; render = () => {}; closeModal = () => {};
    showToast = () => {}; showAddedAllergenAlert = () => {};
    renderLookupProduct(productFromOpenFoodFacts({ product }, "54490703"));`, app.context);
  const actions = elements.get("lookup-result").children.find((child) => child.className === "lookup-actions");
  assert.equal(actions.children[0].value, "330");
  actions.children[1].handlers.click();
  assert.equal(vm.runInContext("state.entries[0].amount", app.context), 330);
  assert.equal(vm.runInContext("state.entries[0].calories", app.context), 138.6);
  assert.ok(Math.abs(vm.runInContext("state.entries[0].carbs", app.context) - 34.98) < 1e-10);
});

test("known Coke barcode fills the bottle size when package metadata is missing", () => {
  const app = createApp();
  app.context.product = {
    product_name: "Coca-Cola", serving_size: "100 ml",
    nutriments: { "energy-kcal_100g": 42, proteins_100g: 0, carbohydrates_100g: 10.6, fat_100g: 0 },
  };
  assert.equal(vm.runInContext('productFromOpenFoodFacts({ product }, "54490703").defaultAmount', app.context), 330);
  app.context.product.quantity = "1.5 l";
  assert.equal(vm.runInContext('productFromOpenFoodFacts({ product }, "54490703").defaultAmount', app.context), null);
});

test("small packages default to one portion while large containers stay at 100", () => {
  const app = createApp();
  app.context.product = {
    product_name: "Food", nutriments: { "energy-kcal_100g": 100, proteins_100g: 10, carbohydrates_100g: 5, fat_100g: 2 },
  };
  const convert = (quantity, basis = "100g") => {
    app.context.product.quantity = quantity;
    app.context.product.nutrition_data_per = basis;
    return vm.runInContext('productFromOpenFoodFacts({ product }, "123")', app.context);
  };
  assert.equal(convert("150 g").defaultAmount, 150);
  assert.equal(convert("60 g").defaultAmount, 60);
  assert.equal(convert("33 cl", "100ml").defaultAmount, 330);
  assert.equal(convert("1,5 l", "100ml").defaultAmount, null);
  assert.equal(convert("1000 g").defaultAmount, null);
  assert.equal(convert("150 g", "100ml").defaultAmount, null);
  app.context.product.serving_size = "125 ml";
  assert.equal(convert("150 g", "100ml").defaultAmount, null);
  delete app.context.product.serving_size;
  assert.equal(convert("6 x 50 g").defaultAmount, null);
});

test("drink size uses valid volume metadata without mistaking a multipack for one bottle", () => {
  const app = createApp();
  assert.equal(vm.runInContext('drinkVolumeMl({ product_quantity: 0.33, product_quantity_unit: "l" })', app.context), 330);
  assert.equal(vm.runInContext('drinkVolumeMl({ quantity: "6 x 330 ml", product_quantity: 1980, product_quantity_unit: "ml", serving_size: "330 ml" })', app.context), 330);
  assert.equal(vm.runInContext('drinkVolumeMl({ quantity: "6 x 330 ml", product_quantity: 1980, product_quantity_unit: "ml" })', app.context), null);
  assert.equal(vm.runInContext('drinkVolumeMl({ quantity: "750 g" })', app.context), null);
  assert.equal(vm.runInContext('drinkVolumeMl({ quantity: "6 x 330 ml", product_name: "Coke 330 ml" })', app.context), null);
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

test("scanner uses the remembered camera and falls back when it is unavailable", async () => {
  const stored = new Map([["macromate.barcode-camera", "wide-lens"]]);
  const remembered = createApp({ stored });
  await vm.runInContext("startCamera()", remembered.context);
  assert.deepEqual(remembered.cameras, ["wide-lens"]);

  const missing = createApp({ stored, failCamera: "wide-lens" });
  missing.context.console = { warn() {}, error: console.error };
  await vm.runInContext("startCamera()", missing.context);
  assert.equal(missing.cameras[0], "wide-lens");
  assert.deepEqual(JSON.parse(JSON.stringify(missing.cameras[1])), { facingMode: "environment" });
  assert.equal(stored.has("macromate.barcode-camera"), false);
  assert.match(missing.context.document.getElementById("camera-start").textContent, /Camera on/);
});
