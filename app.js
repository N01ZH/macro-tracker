"use strict";

const STORAGE_KEY = "macromate.v1";
const DEFAULT_GOALS = { calories: 2000, protein: 150, carbs: 220, fat: 65 };
const MACROS = ["protein", "carbs", "fat"];
const state = loadState();
let activeBarcodeProduct = null;
let cameraStream = null;
let barcodeDetector = null;
let scanFrame = null;
let toastTimer = null;

const byId = (id) => document.getElementById(id);
const modals = ["food-modal", "scanner-modal", "settings-modal"].map(byId);

function loadState() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}");
    const today = getLocalDateKey(new Date());
    return {
      goals: { ...DEFAULT_GOALS, ...(saved.goals || {}) },
      entries: Array.isArray(saved.entries) ? saved.entries.filter((entry) => entry.date === today) : [],
      date: today,
    };
  } catch (error) {
    console.error("Could not load saved food log:", error);
    return { goals: { ...DEFAULT_GOALS }, entries: [], date: getLocalDateKey(new Date()) };
  }
}

function getLocalDateKey(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function saveState() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch (error) {
    console.error("Could not save food log:", error);
    showToast("Couldn't save your changes on this device.");
  }
}

function fmt(value) {
  return Math.round(value).toLocaleString();
}

function dateLabel(date, options) {
  return new Intl.DateTimeFormat(undefined, options).format(date);
}

function render() {
  const date = new Date(`${state.date}T12:00:00`);
  byId("today-label").textContent = `Today, ${dateLabel(date, { month: "short", day: "numeric" })}`;
  byId("date-full").textContent = dateLabel(date, { weekday: "short", month: "short", day: "numeric" });

  const totals = state.entries.reduce((sum, entry) => {
    for (const key of ["calories", ...MACROS]) sum[key] += Number(entry[key]) || 0;
    return sum;
  }, { calories: 0, protein: 0, carbs: 0, fat: 0 });

  for (const key of ["calories", ...MACROS]) {
    const goal = Number(state.goals[key]) || DEFAULT_GOALS[key];
    const total = totals[key];
    const percent = Math.min(100, (total / goal) * 100);
    byId(`${key}-total`).textContent = fmt(total);
    byId(`${key}-goal`).textContent = fmt(goal);
    byId(`${key}-bar`).style.width = `${percent}%`;
    const progress = byId(`${key}-progress`);
    progress.setAttribute("aria-valuemax", String(goal));
    progress.setAttribute("aria-valuenow", String(Math.round(total)));
    if (key === "calories") byId("calories-remaining").textContent = fmt(Math.max(0, goal - total));
  }

  byId("food-count").textContent = `${state.entries.length} ${state.entries.length === 1 ? "item" : "items"}`;
  const list = byId("food-list");
  if (!state.entries.length) {
    list.innerHTML = `<div class="empty-state"><span class="empty-icon" aria-hidden="true">＋</span><strong>Nothing on your plate just yet</strong><p>Add your first food to start tracking today's nutrition.</p></div>`;
    return;
  }

  list.replaceChildren(...state.entries.map((entry) => {
    const row = document.createElement("div");
    row.className = "food-entry";
    row.innerHTML = `
      <div class="food-name"><strong></strong><span>${fmt(entry.amount)} g${entry.brand ? ` · ${escapeHtml(entry.brand)}` : ""}</span></div>
      <div class="food-stat"><strong>${fmt(entry.calories)}</strong><span>kcal</span></div>
      <div class="food-stat"><strong>${fmt(entry.protein)} g</strong><span>protein</span></div>
      <div class="food-stat"><strong>${fmt(entry.carbs)} g</strong><span>carbs</span></div>
      <div class="food-stat"><strong>${fmt(entry.fat)} g</strong><span>fat</span></div>
      <button class="icon-button remove-food" type="button" aria-label="Remove ${escapeHtml(entry.name)}" data-entry-id="${escapeHtml(entry.id)}">×</button>`;
    row.querySelector(".food-name strong").textContent = entry.name;
    return row;
  }));
}

function escapeHtml(text) {
  return String(text).replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[char]);
}

function showModal(modal) {
  modals.forEach((item) => { item.hidden = item !== modal; });
  modal.querySelector("input, button")?.focus();
}

function closeModal(modal) {
  modal.hidden = true;
  if (modal === byId("scanner-modal")) stopCamera();
}

function showToast(message) {
  const toast = byId("toast");
  toast.textContent = message;
  toast.classList.add("visible");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove("visible"), 2800);
}

function addEntry(product, amount) {
  const ratio = amount / 100;
  state.entries.unshift({
    id: crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`,
    date: state.date,
    name: product.name,
    brand: product.brand || "",
    barcode: product.barcode || "",
    amount,
    calories: product.calories * ratio,
    protein: product.protein * ratio,
    carbs: product.carbs * ratio,
    fat: product.fat * ratio,
  });
  saveState();
  render();
}

function resetFormError(id) {
  byId(id).textContent = "";
}

function productFromOpenFoodFacts(data, barcode) {
  const product = data.product || {};
  const nutrients = product.nutriments || {};
  const calories = Number(nutrients["energy-kcal_100g"])
    || (Number(nutrients["energy-kj_100g"]) ? Number(nutrients["energy-kj_100g"]) / 4.184 : 0);
  const productName = product.product_name || product.product_name_en || product.abbreviated_product_name;
  if (!productName) throw new Error("This barcode wasn't found in Open Food Facts.");
  return {
    name: productName,
    brand: product.brands ? product.brands.split(",")[0].trim() : "",
    barcode,
    calories,
    protein: Number(nutrients.proteins_100g) || 0,
    carbs: Number(nutrients.carbohydrates_100g) || 0,
    fat: Number(nutrients.fat_100g) || 0,
    image: product.image_front_small_url || product.image_url || "",
  };
}

async function lookupBarcode(barcode) {
  const error = byId("barcode-error");
  const result = byId("lookup-result");
  error.textContent = "";
  result.hidden = true;
  activeBarcodeProduct = null;
  const submit = byId("barcode-form").querySelector("button");
  submit.disabled = true;
  submit.textContent = "Looking up…";
  try {
    const response = await fetch(`https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(barcode)}.json?fields=product_name,product_name_en,abbreviated_product_name,brands,nutriments,image_front_small_url,image_url`, {
      headers: { "User-Agent": "MacroMate/1.0 (food diary)" },
    });
    if (!response.ok) throw new Error("Product lookup failed. Check your connection and try again.");
    const data = await response.json();
    if (data.status !== 1) throw new Error("We couldn't find that barcode. You can add the food manually.");
    activeBarcodeProduct = productFromOpenFoodFacts(data, barcode);
    const product = activeBarcodeProduct;
    result.replaceChildren();
    const title = document.createElement("div");
    title.className = "lookup-product";
    if (product.image) {
      const image = document.createElement("img");
      image.src = product.image;
      image.alt = "";
      image.loading = "lazy";
      title.append(image);
    }
    const info = document.createElement("div");
    const name = document.createElement("strong");
    name.textContent = product.name;
    info.append(name);
    if (product.brand) {
      const brand = document.createElement("span");
      brand.textContent = product.brand;
      info.append(brand);
    }
    title.append(info);
    result.append(title);
    const facts = document.createElement("div");
    facts.className = "lookup-macros";
    for (const [label, value, unit] of [
      ["Calories", product.calories, "kcal"], ["Protein", product.protein, "g"],
      ["Carbs", product.carbs, "g"], ["Fat", product.fat, "g"],
    ]) {
      const fact = document.createElement("div");
      const amount = document.createElement("strong");
      amount.textContent = `${fmt(value)} ${unit}`;
      fact.append(amount, document.createTextNode(label));
      facts.append(fact);
    }
    result.append(facts);
    const actions = document.createElement("div");
    actions.className = "lookup-actions";
    const amountInput = document.createElement("input");
    amountInput.type = "number";
    amountInput.min = "1";
    amountInput.max = "5000";
    amountInput.step = "1";
    amountInput.value = "100";
    amountInput.setAttribute("aria-label", "Amount in grams");
    const addButton = document.createElement("button");
    addButton.className = "button button-primary";
    addButton.type = "button";
    addButton.textContent = "Add food";
    addButton.addEventListener("click", () => {
      const amount = Number(amountInput.value);
      if (!Number.isFinite(amount) || amount < 1 || amount > 5000) {
        amountInput.setCustomValidity("Enter an amount between 1 and 5000 grams.");
        amountInput.reportValidity();
        return;
      }
      addEntry(product, amount);
      closeModal(byId("scanner-modal"));
      byId("barcode-input").value = "";
      result.hidden = true;
      showToast(`${product.name} added to today's log.`);
    });
    actions.append(amountInput, addButton);
    result.append(actions);
    result.hidden = false;
  } catch (caught) {
    error.textContent = caught instanceof TypeError
      ? "Couldn't reach Open Food Facts. Check your internet connection and try again."
      : caught.message;
  } finally {
    submit.disabled = false;
    submit.textContent = "Look up";
  }
}

async function startCamera() {
  const message = byId("camera-message");
  const video = byId("camera-video");
  const frame = byId("camera-frame");
  const button = byId("camera-start");
  if (!("BarcodeDetector" in window)) {
    message.textContent = "This browser can't scan barcodes yet. Enter the barcode number below instead.";
    showToast("Camera barcode scanning isn't supported in this browser.");
    return;
  }
  if (!navigator.mediaDevices?.getUserMedia) {
    message.textContent = "Camera access needs a secure connection (HTTPS). Enter the barcode number below.";
    return;
  }
  try {
    const formats = await BarcodeDetector.getSupportedFormats();
    const supportedFormats = ["ean_13", "ean_8", "upc_a", "upc_e"].filter((format) => formats.includes(format));
    if (!supportedFormats.length) {
      message.textContent = "Barcode scanning isn't available here. Enter the barcode number below.";
      return;
    }
    barcodeDetector = new BarcodeDetector({ formats: supportedFormats });
    cameraStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false });
    video.srcObject = cameraStream;
    video.classList.add("active");
    frame.classList.add("scanning");
    byId("camera-placeholder").hidden = true;
    button.textContent = "Camera on — hold barcode in view";
    button.disabled = true;
    await video.play();
    scanFrame = requestAnimationFrame(scanForBarcode);
  } catch (error) {
    console.error("Could not start barcode camera:", error);
    message.textContent = error.name === "NotAllowedError"
      ? "Camera permission was denied. You can still type the barcode below."
      : "Couldn't start your camera. You can still type the barcode below.";
    stopCamera();
  }
}

async function scanForBarcode() {
  const video = byId("camera-video");
  if (!cameraStream || video.readyState < 2) {
    scanFrame = requestAnimationFrame(scanForBarcode);
    return;
  }
  try {
    const detections = await barcodeDetector.detect(video);
    const barcode = detections.find((detection) => /^[0-9]{8,14}$/.test(detection.rawValue));
    if (barcode) {
      byId("barcode-input").value = barcode.rawValue;
      stopCamera();
      await lookupBarcode(barcode.rawValue);
      return;
    }
  } catch (error) {
    console.error("Barcode scan failed:", error);
    byId("camera-message").textContent = "Couldn't read this barcode. Try typing its number below.";
    stopCamera();
    return;
  }
  scanFrame = requestAnimationFrame(scanForBarcode);
}

function stopCamera() {
  if (scanFrame !== null) cancelAnimationFrame(scanFrame);
  scanFrame = null;
  if (cameraStream) cameraStream.getTracks().forEach((track) => track.stop());
  cameraStream = null;
  const video = byId("camera-video");
  video.pause();
  video.srcObject = null;
  video.classList.remove("active");
  byId("camera-frame").classList.remove("scanning");
  byId("camera-placeholder").hidden = false;
  byId("camera-start").disabled = false;
  byId("camera-start").textContent = "Open camera";
}

byId("add-food-button").addEventListener("click", () => {
  byId("food-form").reset();
  byId("food-form").elements.amount.value = "100";
  resetFormError("food-form-error");
  showModal(byId("food-modal"));
});

byId("scan-button").addEventListener("click", () => {
  resetFormError("barcode-error");
  byId("lookup-result").hidden = true;
  byId("camera-message").textContent = "Your camera is ready when you are.";
  showModal(byId("scanner-modal"));
});

byId("settings-button").addEventListener("click", () => {
  const form = byId("goals-form");
  for (const key of ["calories", ...MACROS]) form.elements[key].value = state.goals[key];
  showModal(byId("settings-modal"));
});

document.querySelectorAll("[data-close]").forEach((button) => {
  button.addEventListener("click", () => closeModal(button.closest(".modal-backdrop")));
});

modals.forEach((modal) => {
  modal.addEventListener("click", (event) => {
    if (event.target === modal) closeModal(modal);
  });
});

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") modals.forEach((modal) => { if (!modal.hidden) closeModal(modal); });
});

byId("food-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  const values = Object.fromEntries(new FormData(form));
  const amount = Number(values.amount);
  const nutrition = Object.fromEntries(["calories", ...MACROS].map((key) => [key, Number(values[key])]));
  if (!form.reportValidity()) return;
  if (amount < 1 || amount > 5000 || Object.values(nutrition).some((value) => !Number.isFinite(value) || value < 0)) {
    byId("food-form-error").textContent = "Check your serving amount and nutrition values.";
    return;
  }
  addEntry({ name: values.name.trim(), ...nutrition }, amount);
  closeModal(byId("food-modal"));
  showToast(`${values.name.trim()} added to today's log.`);
});

byId("barcode-form").addEventListener("submit", (event) => {
  event.preventDefault();
  if (!event.currentTarget.reportValidity()) return;
  lookupBarcode(new FormData(event.currentTarget).get("barcode").trim());
});

byId("camera-start").addEventListener("click", startCamera);

byId("goals-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  if (!form.reportValidity()) return;
  const goals = Object.fromEntries(["calories", ...MACROS].map((key) => [key, Number(form.elements[key].value)]));
  if (Object.values(goals).some((goal) => !Number.isFinite(goal) || goal <= 0)) return;
  state.goals = goals;
  saveState();
  render();
  closeModal(byId("settings-modal"));
  showToast("Daily goals updated.");
});

byId("food-list").addEventListener("click", (event) => {
  const button = event.target.closest("[data-entry-id]");
  if (!button) return;
  state.entries = state.entries.filter((entry) => entry.id !== button.dataset.entryId);
  saveState();
  render();
  showToast("Food removed from today's log.");
});

render();
