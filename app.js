"use strict";

const STORAGE_KEY = "macromate.v1";
const GUEST_STORAGE_KEY = "macromate.v1.guest";
const ACCOUNT_STORAGE_PREFIX = "macromate.v1.account.";
const THEME_STORAGE_KEY = "macromate.theme";
const DEFAULT_GOALS = { calories: 2000, protein: 150, carbs: 220, fat: 65 };
const MACROS = ["protein", "carbs", "fat"];
const initialSession = window.MacroMateSupabase.peekSession();
let currentUser = initialSession?.user || null;
let activeStorageKey = currentUser
  ? `${ACCOUNT_STORAGE_PREFIX}${currentUser.id}`
  : (localStorage.getItem(GUEST_STORAGE_KEY) ? GUEST_STORAGE_KEY : STORAGE_KEY);
const state = loadState(activeStorageKey, currentUser ? STORAGE_KEY : null);
let activeBarcodeProduct = null;
let cameraScanner = null;
let cameraStarting = false;
let cameraCancelled = false;
let barcodeFound = false;
let cloudSyncReady = false;
let cloudSyncTimer = null;
let cloudSyncChain = Promise.resolve();
let cloudPastEntries = [];
let localPastEntries = loadPastEntries(activeStorageKey);
let syncInfo = null;
let editCount = 0;
let activationGeneration = 0;
let toastTimer = null;

const byId = (id) => document.getElementById(id);
const modals = ["food-modal", "scanner-modal", "settings-modal"].map(byId);

function loadState(storageKey = STORAGE_KEY, fallbackKey = null) {
  try {
    const raw = localStorage.getItem(storageKey) || (fallbackKey ? localStorage.getItem(fallbackKey) : null);
    const saved = JSON.parse(raw || "{}");
    const today = getLocalDateKey(new Date());
    return {
      goals: { ...DEFAULT_GOALS, ...(saved.goals || {}) },
      entries: Array.isArray(saved.entries) ? saved.entries.filter((entry) => entry.date === today) : [],
      date: today,
      profile: saved.profile || null,
    };
  } catch (error) {
    console.error("Could not load saved food log:", error);
    return { goals: { ...DEFAULT_GOALS }, entries: [], date: getLocalDateKey(new Date()), profile: null };
  }
}

function getLocalDateKey(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function loadPastEntries(storageKey) {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) || "{}");
    const today = getLocalDateKey(new Date());
    return Array.isArray(saved.entries) ? saved.entries.filter((entry) => entry.date !== today) : [];
  } catch (error) {
    console.error("Could not load earlier food entries:", error);
    return [];
  }
}

function serializedState() {
  return JSON.stringify({ ...state, entries: [...localPastEntries, ...state.entries] });
}

function rolloverDate() {
  const today = getLocalDateKey(new Date());
  if (state.date === today) return false;
  const entries = mergeEntries(localPastEntries, state.entries);
  cloudPastEntries = mergeEntries(cloudPastEntries, state.entries).filter((entry) => entry.date !== today);
  state.entries = entries.filter((entry) => entry.date === today);
  localPastEntries = entries.filter((entry) => entry.date !== today);
  state.date = today;
  return true;
}

function refreshDate() {
  if (!rolloverDate()) return;
  saveState();
  render();
}

function saveState() {
  try {
    rolloverDate();
    editCount += 1;
    const serialized = serializedState();
    localStorage.setItem(activeStorageKey, serialized);
    localStorage.setItem(STORAGE_KEY, serialized);
    if (!currentUser) localStorage.setItem(GUEST_STORAGE_KEY, serialized);
    else {
      syncInfo = syncInfo || { revision: null, dirty: true, importedGuestIds: [], pendingGuestIds: [] };
      syncInfo.dirty = true;
      persistSyncInfo();
      scheduleAccountSync();
    }
  } catch (error) {
    console.error("Could not save food log:", error);
    showToast("Couldn't save your changes on this device.");
  }
}

function scheduleAccountSync() {
  if (!currentUser || !cloudSyncReady) return;
  clearTimeout(cloudSyncTimer);
  cloudSyncTimer = setTimeout(() => {
    cloudSyncTimer = null;
    queueAccountSync().catch((error) => {
      console.error("Could not sync MacroMate data:", error);
      if (error.message.startsWith("Sync conflict:")) cloudSyncReady = false;
      const message = error.message.startsWith("Sync conflict:")
        ? "Account data changed on another device. Your local changes are saved here and have not overwritten it."
        : "Your changes are saved on this device, but couldn't be synced. Check your connection.";
      byId("sync-status").textContent = message;
      setAccountMessage(message, true);
    });
  }, 500);
}

function queueAccountSync() {
  const operation = cloudSyncChain.then(syncAccountNow);
  cloudSyncChain = operation.catch(() => {});
  return operation;
}

async function syncAccountNow() {
  refreshDate();
  if (!currentUser || !cloudSyncReady || !syncInfo?.dirty) return;
  const userId = currentUser.id;
  const snapshot = JSON.stringify(state);
  const revision = crypto.randomUUID();
  await window.MacroMateSupabase.saveUserData({
    user_id: userId,
    goals: state.goals,
    entries: [...cloudPastEntries, ...state.entries],
    profile: state.profile,
    revision,
    updated_at: new Date().toISOString(),
  }, syncInfo.revision);
  if (currentUser?.id === userId) {
    syncInfo.revision = revision;
    syncInfo.importedGuestIds = [...new Set([...syncInfo.importedGuestIds, ...syncInfo.pendingGuestIds])];
    syncInfo.pendingGuestIds = [];
    syncInfo.dirty = JSON.stringify(state) !== snapshot;
    persistSyncInfo();
    if (syncInfo.dirty) scheduleAccountSync();
    else byId("sync-status").textContent = "Your data syncs to your account.";
  }
}

function persistSyncInfo() {
  localStorage.setItem(`${activeStorageKey}.sync`, JSON.stringify(syncInfo));
}

function loadSyncInfo() {
  const raw = localStorage.getItem(`${activeStorageKey}.sync`);
  if (!raw) return { revision: null, dirty: false, importedGuestIds: [], pendingGuestIds: [] };
  const info = JSON.parse(raw);
  return {
    revision: typeof info.revision === "string" ? info.revision : null,
    dirty: info.dirty === true,
    importedGuestIds: Array.isArray(info.importedGuestIds) ? info.importedGuestIds : [],
    pendingGuestIds: Array.isArray(info.pendingGuestIds) ? info.pendingGuestIds : [],
  };
}

function mergeEntries(primary = [], additional = []) {
  const merged = new Map();
  for (const entry of [...primary, ...additional]) {
    if (entry?.id) merged.set(entry.id, entry);
  }
  return [...merged.values()];
}

function applyState(nextState) {
  state.goals = { ...DEFAULT_GOALS, ...(nextState.goals || {}) };
  state.entries = Array.isArray(nextState.entries) ? nextState.entries.filter((entry) => entry.date === state.date) : [];
  state.profile = nextState.profile || null;
}

async function activateAccount(user, { guestData = null, bootstrap = false } = {}) {
  const activation = ++activationGeneration;
  if (!bootstrap && !currentUser && guestData) {
    localStorage.setItem(GUEST_STORAGE_KEY, JSON.stringify(guestData));
    localStorage.setItem(STORAGE_KEY, JSON.stringify(guestData));
  }
  currentUser = user;
  activeStorageKey = `${ACCOUNT_STORAGE_PREFIX}${user.id}`;
  localPastEntries = loadPastEntries(activeStorageKey);
  cloudSyncReady = false;
  syncInfo = loadSyncInfo();
  const activationEditCount = editCount;
  const accountCacheExists = localStorage.getItem(activeStorageKey) !== null;
  const accountCache = loadState(activeStorageKey);
  const guestEntries = !bootstrap && guestData
    ? guestData.entries.filter((entry) => !syncInfo.importedGuestIds.includes(entry.id) && !syncInfo.pendingGuestIds.includes(entry.id))
    : [];
  renderAccountPanel();

  let remoteData;
  try {
    remoteData = await window.MacroMateSupabase.getUserData(user.id);
  } catch (error) {
    if (activation !== activationGeneration) return false;
    console.error("Could not load MacroMate account data:", error);
    if (editCount === activationEditCount) {
      if (accountCacheExists) applyState(accountCache);
      else if (guestData && !bootstrap) {
        applyState(guestData);
      }
      state.entries = mergeEntries(state.entries, guestEntries.filter((entry) => entry.date === state.date));
      localPastEntries = mergeEntries(localPastEntries, guestEntries.filter((entry) => entry.date !== state.date));
      syncInfo.pendingGuestIds.push(...guestEntries.map((entry) => entry.id));
      syncInfo.dirty = syncInfo.dirty || guestEntries.length > 0;
      persistSyncInfo();
    }
    render();
    persistActiveState();
    setAccountMessage("Signed in, but cloud data couldn't be loaded. Your device data is safe; check your Supabase setup or connection.", true);
    byId("sync-status").textContent = "Cloud sync is unavailable.";
    renderGoalSetupForm();
    return false;
  }

  if (activation !== activationGeneration) return false;
  if (editCount !== activationEditCount || (syncInfo.dirty && syncInfo.revision !== (remoteData?.revision || null))) {
    if (editCount === activationEditCount && accountCacheExists) applyState(accountCache);
    render();
    setAccountMessage("Account data changed on another device. Your local changes are saved here and have not overwritten it.", true);
    byId("sync-status").textContent = "Sync paused to protect your local changes.";
    return false;
  }
  const remotePastEntries = (remoteData?.entries || []).filter((entry) => entry.date !== state.date);
  cloudPastEntries = syncInfo.dirty ? mergeEntries(remotePastEntries, localPastEntries) : remotePastEntries;
  cloudPastEntries = mergeEntries(cloudPastEntries, guestEntries.filter((entry) => entry.date !== state.date));
  localPastEntries = cloudPastEntries;
  if ((syncInfo.dirty || !remoteData) && accountCacheExists) {
    applyState(accountCache);
  } else {
    applyState({
      goals: remoteData?.goals || (accountCacheExists ? accountCache.goals : guestData?.goals) || DEFAULT_GOALS,
      entries: remoteData?.entries || [],
      profile: remoteData?.profile || (accountCacheExists ? accountCache.profile : guestData?.profile) || null,
    });
  }
  state.entries = mergeEntries(state.entries, guestEntries.filter((entry) => entry.date === state.date));
  syncInfo.revision = remoteData?.revision || null;
  syncInfo.pendingGuestIds.push(...guestEntries.map((entry) => entry.id));
  syncInfo.dirty = syncInfo.dirty || !remoteData || guestEntries.length > 0;
  cloudSyncReady = true;
  render();
  persistActiveState();
  persistSyncInfo();
  renderGoalSetupForm();
  try {
    await queueAccountSync();
  } catch (error) {
    if (activation !== activationGeneration) return false;
    cloudSyncReady = false;
    console.error("Could not save MacroMate account data:", error);
    setAccountMessage("Signed in, but account data could not be synced. Your changes remain on this device.", true);
    byId("sync-status").textContent = "Cloud sync is unavailable.";
    return false;
  }
  if (activation !== activationGeneration) return false;
  setAccountMessage("");
  if (!remoteData && !bootstrap && !guestData?.profile) {
    selectSettingsTab("account");
    byId("goal-setup-form").elements.age.focus();
  }
  return true;
}

function persistActiveState() {
  const serialized = serializedState();
  localStorage.setItem(activeStorageKey, serialized);
  localStorage.setItem(STORAGE_KEY, serialized);
}

function setTheme(isDark) {
  const theme = isDark ? "dark" : "light";
  document.documentElement.dataset.theme = theme;
  localStorage.setItem(THEME_STORAGE_KEY, theme);
  document.querySelector('meta[name="theme-color"]').content = isDark ? "#151c19" : "#f6f7f2";
  const toggle = byId("theme-toggle");
  if (toggle) toggle.checked = isDark;
}

function initializeTheme() {
  const savedTheme = localStorage.getItem(THEME_STORAGE_KEY);
  setTheme(savedTheme === "dark");
}

function setAccountMessage(message, isError = false) {
  const element = byId("account-message");
  element.textContent = message;
  element.classList.toggle("error", isError);
}

function renderAccountPanel() {
  const signedIn = Boolean(currentUser);
  byId("account-signed-out").hidden = signedIn;
  byId("account-signed-in").hidden = !signedIn;
  byId("account-username").textContent = currentUser?.user_metadata?.username || "MacroMate user";
  if (!signedIn && !window.MacroMateSupabase.isConfigured()) {
    setAccountMessage("Add your Supabase project URL and public anon key as described in the README to enable accounts.", true);
  } else if (signedIn && !cloudSyncReady) {
    setAccountMessage("Account sync is unavailable or paused. Changes remain on this device.", true);
  } else {
    setAccountMessage("");
  }
  renderGoalSetupForm();
}

function showAccountAuthPanel(panelName) {
  for (const [name, id] of [
    ["signin", "account-login-panel"],
    ["signup", "account-signup-panel"],
    ["recovery", "account-recovery-panel"],
    ["reset", "account-reset-panel"],
  ]) {
    byId(id).hidden = name !== panelName;
  }
  setAccountMessage("");
}

function renderGoalSetupForm() {
  const form = byId("goal-setup-form");
  if (!form || !currentUser || !state.profile || state.profile.goalSetupSkipped) return;
  for (const key of ["age", "sex", "heightCm", "weightKg", "activityLevel", "weightGoal"]) {
    if (state.profile[key] !== undefined && form.elements[key]) form.elements[key].value = state.profile[key];
  }
}

function selectSettingsTab(name) {
  document.querySelectorAll("[data-settings-tab]").forEach((tab) => {
    const isActive = tab.dataset.settingsTab === name;
    tab.classList.toggle("active", isActive);
    tab.setAttribute("aria-selected", String(isActive));
    tab.tabIndex = isActive ? 0 : -1;
  });
  document.querySelectorAll("[data-settings-panel]").forEach((panel) => {
    panel.hidden = panel.dataset.settingsPanel !== name;
  });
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
    const unit = entry.unit === "ml" ? "ml" : "g";
    row.innerHTML = `
      <div class="food-name"><strong></strong><span>${fmt(entry.amount)} ${unit}${entry.brand ? ` · ${escapeHtml(entry.brand)}` : ""}</span></div>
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
  rolloverDate();
  const ratio = amount / 100;
  state.entries.unshift({
    id: crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`,
    date: state.date,
    name: product.name,
    brand: product.brand || "",
    barcode: product.barcode || "",
    unit: product.unit || "g",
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
  const numberOrNull = (value) => {
    if (value === undefined || value === null || value === "") return null;
    const number = Number(value);
    return Number.isFinite(number) && number >= 0 ? number : null;
  };
  const kj = numberOrNull(nutrients["energy-kj_100g"]);
  const calories = numberOrNull(nutrients["energy-kcal_100g"]) ?? (kj === null ? null : kj / 4.184);
  const protein = numberOrNull(nutrients.proteins_100g);
  const carbs = numberOrNull(nutrients.carbohydrates_100g);
  const fat = numberOrNull(nutrients.fat_100g);
  const productName = product.product_name || product.product_name_en || product.abbreviated_product_name;
  if (!productName || [calories, protein, carbs, fat].some((value) => value === null)) return null;
  return {
    name: productName,
    brand: product.brands ? product.brands.split(",")[0].trim() : "",
    barcode,
    unit: String(product.nutrition_data_per || "").replace(/\s/g, "").toLowerCase() === "100ml" ? "ml" : "g",
    calories,
    protein,
    carbs,
    fat,
    image: product.image_front_small_url || product.image_url || "",
    source: "Open Food Facts",
  };
}

async function lookupOpenFoodFacts(barcode) {
  const response = await fetch(`https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(barcode)}.json?fields=product_name,product_name_en,abbreviated_product_name,brands,nutriments,nutrition_data_per,image_front_small_url,image_url`);
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`Open Food Facts returned ${response.status}.`);
  const data = await response.json();
  if (data.status !== 1) return null;
  if (data.product?.code && !window.MacroFoodDataCentral.barcodeMatches(barcode, data.product.code)) return null;
  return productFromOpenFoodFacts(data, barcode);
}

async function lookupFoodDataCentral(barcode) {
  const url = new URL("https://api.nal.usda.gov/fdc/v1/foods/search");
  url.searchParams.set("api_key", "DEMO_KEY");
  url.searchParams.set("query", barcode);
  url.searchParams.set("dataType", "Branded");
  url.searchParams.set("pageSize", "25");
  const response = await fetch(url);
  if (!response.ok) throw new Error(`USDA FoodData Central returned ${response.status}.`);
  const data = await response.json();
  const food = (data.foods || []).find((candidate) => window.MacroFoodDataCentral.barcodeMatches(barcode, candidate.gtinUpc));
  return window.MacroFoodDataCentral.productFromFoodDataCentral(food, barcode);
}

function renderLookupProduct(product) {
  const result = byId("lookup-result");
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
  if (product.source) {
    const source = document.createElement("span");
    source.textContent = `Data from ${product.source}`;
    info.append(source);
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
  const basis = document.createElement("p");
  basis.className = "form-note lookup-basis";
  basis.textContent = `Nutrition per 100 ${product.unit || "g"}.`;
  result.append(basis);
  const actions = document.createElement("div");
  actions.className = "lookup-actions";
  const amountInput = document.createElement("input");
  amountInput.type = "number";
  amountInput.min = "1";
  amountInput.max = "5000";
  amountInput.step = "1";
  amountInput.value = "100";
  amountInput.setAttribute("aria-label", `Amount in ${product.unit || "g"}`);
  const addButton = document.createElement("button");
  addButton.className = "button button-primary";
  addButton.type = "button";
  addButton.textContent = "Add food";
  addButton.addEventListener("click", () => {
    const amount = Number(amountInput.value);
    if (!Number.isFinite(amount) || amount < 1 || amount > 5000) {
      amountInput.setCustomValidity(`Enter an amount between 1 and 5000 ${product.unit || "g"}.`);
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
}

async function lookupBarcode(barcode, alternateBarcode = null) {
  const error = byId("barcode-error");
  const result = byId("lookup-result");
  error.textContent = "";
  result.hidden = true;
  activeBarcodeProduct = null;
  const submit = byId("barcode-form").querySelector("button");
  submit.disabled = true;
  submit.textContent = "Looking up…";
  const unavailableSources = [];
  try {
    for (const [source, lookup] of [
      ["Open Food Facts", lookupOpenFoodFacts],
      ["USDA FoodData Central", lookupFoodDataCentral],
    ]) {
      try {
        for (const candidate of [barcode, alternateBarcode].filter(Boolean)) {
          activeBarcodeProduct = await lookup(candidate);
          if (activeBarcodeProduct) break;
        }
        if (activeBarcodeProduct) break;
      } catch (caught) {
        console.error(`${source} lookup failed:`, caught);
        unavailableSources.push(source);
      }
    }
    if (activeBarcodeProduct) {
      renderLookupProduct(activeBarcodeProduct);
    } else if (unavailableSources.length === 2) {
      error.textContent = "Couldn't reach Open Food Facts or USDA FoodData Central. Check your connection and try again.";
    } else if (unavailableSources.length) {
      error.textContent = `No match found in the available sources. ${unavailableSources[0]} couldn't be reached. You can add the food manually.`;
    } else {
      error.textContent = "We couldn't find complete nutrition for that barcode. You can add the food manually.";
    }
  } finally {
    submit.disabled = false;
    submit.textContent = "Look up";
  }
}

async function startCamera() {
  const message = byId("camera-message");
  const button = byId("camera-start");
  if (cameraStarting) return;
  if (!window.Html5Qrcode || !window.Html5QrcodeSupportedFormats) {
    message.textContent = "The scanner couldn't load. Check your internet connection or enter the barcode below.";
    showToast("Couldn't load the barcode scanner. You can enter the barcode instead.");
    return;
  }
  if (!navigator.mediaDevices?.getUserMedia) {
    message.textContent = "Camera access needs a secure connection (HTTPS). Enter the barcode number below.";
    return;
  }
  cameraStarting = true;
  cameraCancelled = false;
  barcodeFound = false;
  button.disabled = true;
  button.textContent = "Starting camera…";
  try {
    cameraScanner = new Html5Qrcode("camera-reader", {
      formatsToSupport: [
        Html5QrcodeSupportedFormats.EAN_13,
        Html5QrcodeSupportedFormats.EAN_8,
        Html5QrcodeSupportedFormats.UPC_A,
        Html5QrcodeSupportedFormats.UPC_E,
      ],
      verbose: false,
    });
    byId("camera-placeholder").hidden = true;
    await cameraScanner.start(
      { facingMode: "environment" },
      {
        fps: 10,
        qrbox: (width, height) => ({
          width: Math.min(280, Math.floor(width * 0.88)),
          height: Math.min(110, Math.floor(height * 0.68)),
        }),
        aspectRatio: 1.777778,
        rememberLastUsedCamera: false,
      },
      (decodedText, result) => {
        if (barcodeFound || !/^[0-9]{8,14}$/.test(decodedText)) return;
        barcodeFound = true;
        byId("barcode-input").value = decodedText;
        stopCamera();
        const format = result?.result?.format?.format;
        const expanded = format === Html5QrcodeSupportedFormats.UPC_E
          ? window.MacroFoodDataCentral.expandUpce(decodedText)
          : null;
        lookupBarcode(decodedText, expanded);
      },
      () => {},
    );
    if (cameraCancelled || byId("scanner-modal").hidden) {
      await stopCamera();
      return;
    }
    button.textContent = "Camera on — hold barcode in view";
  } catch (error) {
    console.error("Could not start barcode camera:", error);
    message.textContent = error.name === "NotAllowedError" || error.name === "PermissionDeniedError"
      ? "Camera permission was denied. Allow camera access in your browser settings, then try again."
      : error.name === "NotFoundError"
        ? "No camera was found. You can still type the barcode below."
        : "Couldn't start your camera. Check camera permissions and try again.";
    cameraStarting = false;
    await stopCamera();
  } finally {
    cameraStarting = false;
  }
}

async function stopCamera() {
  cameraCancelled = true;
  if (cameraScanner) {
    const scanner = cameraScanner;
    if (scanner.isScanning || !cameraStarting) {
      cameraScanner = null;
      try {
        if (scanner.isScanning) await scanner.stop();
        scanner.clear();
      } catch (error) {
        console.error("Could not stop barcode camera cleanly:", error);
      }
    }
  }
  byId("camera-placeholder").hidden = false;
  byId("camera-start").disabled = cameraStarting;
  if (!cameraStarting) byId("camera-start").textContent = "Open camera";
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
  byId("theme-toggle").checked = document.documentElement.dataset.theme === "dark";
  selectSettingsTab("goals");
  renderAccountPanel();
  showModal(byId("settings-modal"));
});

document.querySelectorAll("[data-settings-tab]").forEach((tab) => {
  tab.addEventListener("click", () => selectSettingsTab(tab.dataset.settingsTab));
  tab.addEventListener("keydown", (event) => {
    if (!["ArrowLeft", "ArrowRight"].includes(event.key)) return;
    event.preventDefault();
    const tabs = [...document.querySelectorAll("[data-settings-tab]")];
    const currentIndex = tabs.indexOf(tab);
    const direction = event.key === "ArrowRight" ? 1 : -1;
    const next = tabs[(currentIndex + direction + tabs.length) % tabs.length];
    selectSettingsTab(next.dataset.settingsTab);
    next.focus();
  });
});

byId("theme-toggle").addEventListener("change", (event) => setTheme(event.currentTarget.checked));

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

byId("account-auth-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  if (!form.reportValidity()) return;
  if (!window.MacroMateSupabase.isConfigured()) {
    setAccountMessage("Add your Supabase project URL and public anon key as described in the README to enable accounts.", true);
    return;
  }
  const submitButtons = [...form.querySelectorAll("button[type='submit']")];
  submitButtons.forEach((button) => { button.disabled = true; });
  try {
    const values = new FormData(form);
    const username = String(values.get("username")).trim();
    const password = String(values.get("password"));
    await window.MacroMateSupabase.signIn(username, password);
    const session = window.MacroMateSupabase.peekSession();
    if (!session?.user) {
      setAccountMessage("Sign-in didn't return an active session. Check your username, password, and email confirmation.", true);
      return;
    }
    const synced = await activateAccount(session.user, { guestData: JSON.parse(serializedState()) });
    form.reset();
    if (synced) showToast("Signed in. Your food log is synced.");
  } catch (error) {
    console.error("Could not sign in to MacroMate:", error);
    setAccountMessage(error.message || "Couldn't sign in. Check your details and try again.", true);
  } finally {
    submitButtons.forEach((button) => { button.disabled = false; });
  }
});

byId("account-signup-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  if (!form.reportValidity()) return;
  if (!window.MacroMateSupabase.isConfigured()) {
    setAccountMessage("Add your Supabase project URL and public anon key as described in the README to enable accounts.", true);
    return;
  }
  const button = form.querySelector("button[type='submit']");
  button.disabled = true;
  try {
    const values = new FormData(form);
    const username = String(values.get("username")).trim();
    const email = String(values.get("email")).trim();
    const password = String(values.get("password"));
    await window.MacroMateSupabase.signUp(username, email, password);
    const session = window.MacroMateSupabase.peekSession();
    if (!session?.user) {
      form.reset();
      showAccountAuthPanel("signin");
      setAccountMessage("Account created. Check your email to confirm it, then sign in with your username.");
      return;
    }
    const synced = await activateAccount(session.user, { guestData: JSON.parse(serializedState()) });
    form.reset();
    if (synced) setAccountMessage("Account created. Personalize your daily goals below or skip for now.");
  } catch (error) {
    console.error("Could not create a MacroMate account:", error);
    setAccountMessage(error.message || "Couldn't create your account. Check your details and try again.", true);
  } finally {
    button.disabled = false;
  }
});

byId("password-recovery-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  if (!form.reportValidity()) return;
  if (!window.MacroMateSupabase.isConfigured()) {
    setAccountMessage("Add your Supabase project URL and public anon key as described in the README to enable account recovery.", true);
    return;
  }
  const button = form.querySelector("button[type='submit']");
  button.disabled = true;
  try {
    const email = new FormData(form).get("email");
    await window.MacroMateSupabase.recoverPassword(email);
    setAccountMessage("If an account uses that email, a password recovery link will be sent.");
  } catch (error) {
    console.error("Could not send a password recovery email:", error);
    setAccountMessage(error.message || "Couldn't send a recovery email. Try again later.", true);
  } finally {
    button.disabled = false;
  }
});

byId("password-reset-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  if (!form.reportValidity()) return;
  const button = form.querySelector("button[type='submit']");
  button.disabled = true;
  try {
    const password = new FormData(form).get("password");
    await window.MacroMateSupabase.updatePassword(password);
    form.reset();
    showAccountAuthPanel("signin");
    setAccountMessage("Password updated. Sign in with your username and new password.");
  } catch (error) {
    console.error("Could not update the account password:", error);
    setAccountMessage(error.message || "Couldn't update your password. Request a new recovery link.", true);
  } finally {
    button.disabled = false;
  }
});

byId("show-create-account").addEventListener("click", () => showAccountAuthPanel("signup"));
byId("show-sign-in").addEventListener("click", () => showAccountAuthPanel("signin"));
byId("show-password-recovery").addEventListener("click", () => showAccountAuthPanel("recovery"));
byId("back-to-sign-in").addEventListener("click", () => showAccountAuthPanel("signin"));

byId("retry-sync-button").addEventListener("click", async () => {
  const button = byId("retry-sync-button");
  button.disabled = true;
  try {
    if (cloudSyncReady) {
      await queueAccountSync();
      setAccountMessage("");
      byId("sync-status").textContent = "Your data syncs to your account.";
    } else await activateAccount(currentUser, { bootstrap: true });
  } catch (error) {
    console.error("Could not retry MacroMate sync:", error);
    if (error.message.startsWith("Sync conflict:")) {
      cloudSyncReady = false;
      setAccountMessage("Account data changed on another device. Your local changes are saved here and have not overwritten it.", true);
      byId("sync-status").textContent = "Sync paused to protect your local changes.";
    } else {
      setAccountMessage("Sync failed. Your changes remain on this device.", true);
    }
  } finally {
    button.disabled = false;
  }
});

byId("signout-button").addEventListener("click", async () => {
  const button = byId("signout-button");
  button.disabled = true;
  try {
    activationGeneration += 1;
    clearTimeout(cloudSyncTimer);
    if (cloudSyncReady) await cloudSyncNowBeforeSignout();
    await window.MacroMateSupabase.signOut();
    currentUser = null;
    cloudSyncReady = false;
    syncInfo = null;
    cloudPastEntries = [];
    activeStorageKey = localStorage.getItem(GUEST_STORAGE_KEY) ? GUEST_STORAGE_KEY : STORAGE_KEY;
    localPastEntries = loadPastEntries(activeStorageKey);
    applyState(loadState(activeStorageKey));
    render();
    renderAccountPanel();
    showToast("Signed out. Guest mode is ready.");
  } catch (error) {
    console.error("Could not sign out of MacroMate:", error);
    setAccountMessage(error.message || "Couldn't sign out. Please try again.", true);
  } finally {
    button.disabled = false;
  }
});

async function cloudSyncNowBeforeSignout() {
  await queueAccountSync();
}

byId("goal-setup-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  const error = byId("goal-setup-error");
  error.textContent = "";
  if (!form.reportValidity()) return;
  const values = Object.fromEntries(new FormData(form));
  const profile = {
    age: Number(values.age),
    sex: values.sex,
    heightCm: Number(values.heightCm),
    weightKg: Number(values.weightKg),
    activityLevel: values.activityLevel,
    weightGoal: values.weightGoal,
    goalSetupSkipped: false,
  };
  if (profile.age < 18) {
    error.textContent = "Personalized estimates are for adults only. You can skip this and set goals manually.";
    return;
  }
  const goals = window.MacroMateGoalTargets.calculateNutritionGoals(profile);
  if (!goals) {
    error.textContent = "Check your age, height, weight, and activity selections.";
    return;
  }
  state.profile = profile;
  state.goals = goals;
  saveState();
  render();
  showToast("Estimated goals saved. You can edit them any time.");
  setAccountMessage("Your estimated goals are ready. Review them in the Goals tab.", false);
});

byId("skip-goal-setup").addEventListener("click", () => {
  state.profile = { goalSetupSkipped: true };
  saveState();
  setAccountMessage("Setup skipped. You can create or update your goals in the Goals tab.");
  showToast("You can personalize your goals later.");
});

byId("food-list").addEventListener("click", (event) => {
  const button = event.target.closest("[data-entry-id]");
  if (!button) return;
  rolloverDate();
  state.entries = state.entries.filter((entry) => entry.id !== button.dataset.entryId);
  saveState();
  render();
  showToast("Food removed from today's log.");
});

window.addEventListener("focus", refreshDate);
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) refreshDate();
});
setInterval(refreshDate, 60_000);

initializeTheme();
renderAccountPanel();
render();
if (window.MacroMateSupabase.getCallbackError()) {
  setAccountMessage(window.MacroMateSupabase.getCallbackError(), true);
}
if (window.MacroMateSupabase.peekSession()?.type === "recovery") {
  showAccountAuthPanel("reset");
  setAccountMessage("Choose a new password for your account.");
}
if (currentUser) {
  activateAccount(currentUser, { bootstrap: true }).catch((error) => {
    console.error("Could not restore MacroMate account:", error);
    setAccountMessage(error.message || "Couldn't restore your account. Please sign in again.", true);
  });
} else if (initialSession?.access_token && initialSession.type !== "recovery") {
  window.MacroMateSupabase.getCurrentUser()
    .then((session) => {
      if (!session?.user) throw new Error("The confirmed account could not be restored.");
      return activateAccount(session.user, { guestData: JSON.parse(serializedState()) });
    })
    .catch((error) => {
      console.error("Could not restore confirmed MacroMate account:", error);
      setAccountMessage("Couldn't restore your account. Please sign in with your username.", true);
    });
}
