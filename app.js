"use strict";

const STORAGE_KEY = "macromate.v1";
const GUEST_STORAGE_KEY = "macromate.v2.guest";
const ACCOUNT_STORAGE_PREFIX = "macromate.v2.account.";
const THEME_STORAGE_KEY = "macromate.theme";
const SUPABASE_SESSION_STORAGE_KEY = "macromate.supabase.session";
const DEFAULT_GOALS = { calories: 2000, protein: 150, carbs: 220, fat: 65 };
const MACROS = ["protein", "carbs", "fat"];
const OPEN_FOOD_FACTS_FIELDS = "code,product_name,product_name_en,abbreviated_product_name,brands,countries_tags,ingredients_text,ingredients_text_en,ingredients_text_sv,ingredients_text_de,ingredients_text_fr,ingredients_text_es,ingredients_text_it,ingredients_text_nl,ingredients_text_da,ingredients_text_fi,ingredients_text_nb,ingredients_tags,allergens_tags,traces_tags,nutriments,nutrition_data_per,quantity,product_quantity,product_quantity_unit,serving_size,image_front_small_url,image_url";
const ALLERGENS = [
  { id: "milk", label: "Milk", tags: ["en:milk"], words: /\b(milk|whey|casein|lactose)\b/i },
  { id: "eggs", label: "Eggs", tags: ["en:eggs"], words: /\beggs?\b/i },
  { id: "peanuts", label: "Peanuts", tags: ["en:peanuts"], words: /\bpeanuts?\b/i },
  { id: "nuts", label: "Tree nuts", tags: ["en:nuts"], words: /\b(almonds?|hazelnuts?|walnuts?|cashews?|pecans?|pistachios?|macadamias?|brazil nuts?)\b/i },
  { id: "soybeans", label: "Soy", tags: ["en:soybeans"], words: /\b(soy|soya|soybeans?)\b/i },
  { id: "gluten", label: "Gluten / wheat", tags: ["en:gluten"], words: /\b(gluten|wheat|barley|rye)\b/i },
  { id: "fish", label: "Fish", tags: ["en:fish"], words: /\b(fish|salmon|tuna|cod|anchov(?:y|ies))\b/i },
  { id: "shellfish", label: "Shellfish", tags: ["en:crustaceans", "en:molluscs"], words: /\b(shellfish|shrimp|prawns?|crab|lobster|mussels?|oysters?|clams?)\b/i },
  { id: "sesame", label: "Sesame", tags: ["en:sesame-seeds"], words: /\bsesame\b/i },
  { id: "celery", label: "Celery", tags: ["en:celery"], words: /\bcelery\b/i },
  { id: "mustard", label: "Mustard", tags: ["en:mustard"], words: /\bmustard\b/i },
  { id: "lupin", label: "Lupin", tags: ["en:lupin"], words: /\blupin\b/i },
  { id: "sulfites", label: "Sulfites", tags: ["en:sulphur-dioxide-and-sulphites"], words: /\bsul(?:f|ph)ites?\b/i },
];
const SWEDISH_ALLERGEN_WORDS = {
  milk: /(?:^|[^\p{L}])(?:mjölk(?:protein|pulver|fett|produkter|choklad)?|vassle(?:protein|pulver)?|grädde|smör)(?=$|[^\p{L}])/iu,
  eggs: /(?:^|[^\p{L}])(?:ägg|äggvita|äggula|äggpulver)(?=$|[^\p{L}])/iu,
  peanuts: /(?:^|[^\p{L}])(?:jordnöt|jordnötter|jordnötssmör|jordnötsolja)(?=$|[^\p{L}])/iu,
  nuts: /(?:^|[^\p{L}])(?:nötter|mandel|mandlar|hasselnöt(?:ter)?|valnöt(?:ter)?|cashewnöt(?:ter)?|pistaschnöt(?:ter)?)(?=$|[^\p{L}])/iu,
  soybeans: /(?:^|[^\p{L}])(?:soja|sojabönor|sojaprotein|sojamjöl)(?=$|[^\p{L}])/iu,
  gluten: /(?:^|[^\p{L}])(?:gluten|vete|vetemjöl|vetestärkelse|råg|rågmjöl|korn|kornmalt)(?=$|[^\p{L}])/iu,
  fish: /(?:^|[^\p{L}])(?:fisk|lax|torsk|tonfisk|ansjovis)(?=$|[^\p{L}])/iu,
  shellfish: /(?:^|[^\p{L}])(?:skaldjur|räka|räkor|krabba|hummer|musslor)(?=$|[^\p{L}])/iu,
  sesame: /(?:^|[^\p{L}])(?:sesam|sesamfrön|sesamfrö)(?=$|[^\p{L}])/iu,
  celery: /(?:^|[^\p{L}])(?:selleri|rotselleri)(?=$|[^\p{L}])/iu,
  mustard: /(?:^|[^\p{L}])(?:senap|senapsfrön|senapsfrö)(?=$|[^\p{L}])/iu,
  lupin: /(?:^|[^\p{L}])(?:lupin|lupinmjöl)(?=$|[^\p{L}])/iu,
  sulfites: /(?:^|[^\p{L}])(?:sulfit|sulfiter|svaveldioxid)(?=$|[^\p{L}])/iu,
};
const ANALYTICS_METRICS = {
  calories: { label: "Calories", unit: "kcal" },
  protein: { label: "Protein", unit: "g" },
  carbs: { label: "Carbohydrates", unit: "g" },
  fat: { label: "Fat", unit: "g" },
};

function compactFoodEntries(entries) {
  if (!Array.isArray(entries)) throw new Error("Food entries must be an array.");
  const products = [];
  const productIndexes = new Map();
  const records = entries.map((entry) => {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)
      || typeof entry.id !== "string" || typeof entry.date !== "string"
      || typeof entry.barcode !== "string" || !/^\d{8,14}$/.test(entry.barcode)
      || typeof entry.amount !== "number" || !Number.isFinite(entry.amount) || entry.amount <= 0
      || ["calories", ...MACROS].some((key) => typeof entry[key] !== "number" || !Number.isFinite(entry[key]) || entry[key] < 0)) {
      return [entry];
    }
    const metadata = { ...entry };
    for (const key of ["id", "date", "barcode", "amount", "calories", ...MACROS]) delete metadata[key];
    const basis = ["calories", ...MACROS].map((key) => Number((entry[key] * 100 / entry.amount).toPrecision(12)));
    if (basis.some((value) => !Number.isFinite(value))) return [entry];
    const product = [entry.barcode, metadata, basis];
    const identity = JSON.stringify(product);
    let index = productIndexes.get(identity);
    if (index === undefined) {
      index = products.length;
      products.push(product);
      productIndexes.set(identity, index);
    }
    const record = [index, entry.id, entry.date, entry.amount];
    const overrides = {};
    for (let i = 0; i < basis.length; i += 1) {
      const key = ["calories", ...MACROS][i];
      if (basis[i] * entry.amount / 100 !== entry[key]) overrides[key] = entry[key];
    }
    if (Object.keys(overrides).length) record.push(overrides);
    return record;
  });
  const packed = { format: "macromate-food-cache-1", products, records };
  return JSON.stringify(packed).length < JSON.stringify(entries).length ? packed : entries;
}

function expandFoodEntries(stored) {
  if (Array.isArray(stored)) return stored;
  if (!stored || typeof stored !== "object" || stored.format !== "macromate-food-cache-1"
    || !Array.isArray(stored.products) || !Array.isArray(stored.records)) {
    throw new Error("Unsupported or damaged food cache.");
  }
  return stored.records.map((record) => {
    if (!Array.isArray(record)) throw new Error("Invalid food cache record.");
    if (record.length === 1) return record[0];
    const [index, id, date, amount, overrides] = record;
    if ((record.length !== 4 && record.length !== 5) || !Number.isSafeInteger(index) || index < 0
      || typeof id !== "string" || typeof date !== "string"
      || typeof amount !== "number" || !Number.isFinite(amount) || amount <= 0
      || (overrides !== undefined && (!overrides || typeof overrides !== "object" || Array.isArray(overrides)
        || Object.keys(overrides).some((key) => !["calories", ...MACROS].includes(key))))) {
      throw new Error("Invalid food cache reference.");
    }
    const product = stored.products[index];
    if (!Array.isArray(product) || product.length !== 3 || typeof product[0] !== "string" || !/^\d{8,14}$/.test(product[0])
      || !product[1] || typeof product[1] !== "object" || Array.isArray(product[1])
      || ["id", "date", "barcode", "amount", "calories", ...MACROS].some((key) => Object.prototype.hasOwnProperty.call(product[1], key))
      || !Array.isArray(product[2]) || product[2].length !== 4
      || product[2].some((value) => typeof value !== "number" || !Number.isFinite(value) || value < 0)) {
      throw new Error("Missing or invalid food cache product.");
    }
    const entry = { ...product[1], id, date, barcode: product[0], amount };
    for (let i = 0; i < product[2].length; i += 1) {
      const key = ["calories", ...MACROS][i];
      const value = overrides && Object.prototype.hasOwnProperty.call(overrides, key) ? overrides[key] : product[2][i] * amount / 100;
      if (typeof value !== "number" || !Number.isFinite(value) || value < 0) throw new Error("Invalid food cache nutrition.");
      entry[key] = value;
    }
    return entry;
  });
}

const unreadableStorageKeys = new Set();
const conflictingStorageKeys = new Set();
const initialSession = window.MacroMateSupabase.peekSession();
let currentUser = initialSession?.user || null;
let activeStorageKey = currentUser
  ? `${ACCOUNT_STORAGE_PREFIX}${currentUser.id}`
  : GUEST_STORAGE_KEY;
const state = loadState(activeStorageKey);
let activeBarcodeProduct = null;
let barcodeLookupGeneration = 0;
let foodSearchGeneration = 0;
const foodSearchCache = new Map();
let selectedManualProduct = null;
let foodFormMode = null;
let foodFormUnit = "g";
let cameraScanner = null;
let cameraStarting = false;
let cameraStopping = null;
let cameraCancelled = false;
let barcodeFound = false;
let cameraResizeObserver = null;
let cameraResizeTimer = null;
let cameraStopVersion = 0;
let cloudSyncReady = false;
let cloudSyncTimer = null;
let cloudSyncChain = Promise.resolve();
let cloudPastEntries = [];
let localPastEntries = loadPastEntries(activeStorageKey);
let guestStorageBaseline = localStorage.getItem(GUEST_STORAGE_KEY);
let accountStorageBaseline = currentUser ? localStorage.getItem(activeStorageKey) : null;
let accountSyncBaseline = currentUser ? localStorage.getItem(`${activeStorageKey}.sync`) : null;
let syncInfo = null;
let editCount = 0;
let activationGeneration = 0;
let toastTimer = null;
let storageWriteFailed = false;
let editingEntryId = null;
let editingGoalProfile = false;
let editingAllergies = false;
let analyticsRange = "week";
let analyticsMetric = "all";
let analyticsView = "standard";
let foodRatingRange = "week";
let summaryScope = null;
let summaryValid = false;
let summaryUltraSignature = null;
let legacyRecoveryPreview = null;
let countryProfileBeforeEdit = null;
let recipeDraft = [];
let recipeSearchProducts = [];
let recipeSearchGeneration = 0;
let recipeEdit = null;
let backupImportPreview = null;

const byId = (id) => document.getElementById(id);
const modals = ["food-modal", "scanner-modal", "settings-modal", "allergen-alert-modal", "rewards-modal", "plus-trial-modal"].map(byId);
const modalsWithUnsavedInput = new Set();

function loadState(storageKey = GUEST_STORAGE_KEY, fallbackKey = null) {
  try {
    const raw = getStoredState(storageKey) ?? (fallbackKey ? getStoredState(fallbackKey) : null);
    const saved = parseStoredState(raw);
    const today = getLocalDateKey(new Date());
    return {
      goals: { ...DEFAULT_GOALS, ...(saved.goals || {}) },
      entries: Array.isArray(saved.entries) ? saved.entries.filter((entry) => entry.date === today) : [],
      date: today,
      profile: saved.profile || null,
    };
  } catch (error) {
    console.error("Could not load saved food log:", error);
    unreadableStorageKeys.add(storageKey);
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
    const saved = parseStoredState(getStoredState(storageKey));
    const today = getLocalDateKey(new Date());
    return Array.isArray(saved.entries) ? saved.entries.filter((entry) => entry.date !== today) : [];
  } catch (error) {
    console.error("Could not load earlier food entries:", error);
    unreadableStorageKeys.add(storageKey);
    return [];
  }
}

function parseStoredState(raw) {
  const saved = JSON.parse(raw === null ? "{}" : raw);
  if (!saved || typeof saved !== "object" || Array.isArray(saved)) throw new Error("Invalid saved state.");
  return { ...saved, entries: saved.entries === undefined ? [] : expandFoodEntries(saved.entries) };
}

function packedState(saved) {
  return JSON.stringify({ ...saved, entries: compactFoodEntries(saved.entries) });
}

function getStoredState(key) {
  const current = localStorage.getItem(key);
  if (current !== null) return current;
  const previous = key === GUEST_STORAGE_KEY ? "macromate.v1.guest"
    : key.startsWith(ACCOUNT_STORAGE_PREFIX) ? `macromate.v1.account.${key.slice(ACCOUNT_STORAGE_PREFIX.length)}` : null;
  if (!previous) return null;
  const raw = localStorage.getItem(previous);
  if (raw === null) return null;
  const migrated = packedState(parseStoredState(raw));
  try {
    const oldSync = localStorage.getItem(`${previous}.sync`);
    if (oldSync !== null) {
      JSON.parse(oldSync);
      localStorage.setItem(`${key}.sync`, oldSync);
    }
    localStorage.setItem(key, migrated);
  } catch (error) {
    console.error("Could not migrate device data:", error);
    unreadableStorageKeys.add(key);
    return raw;
  }
  return migrated;
}

function assertStorageReadable(key) {
  if (unreadableStorageKeys.has(key)) {
    throw new Error("Saved data could not be read or migrated. The original data has not been overwritten.");
  }
}

function assertGuestStorageUnchanged() {
  if (localStorage.getItem(GUEST_STORAGE_KEY) !== guestStorageBaseline) {
    throw new Error("Guest data changed in another tab. Download any unsaved changes before reloading.");
  }
}

function assertAccountStorageUnchanged() {
  if (!currentUser) return;
  if (conflictingStorageKeys.has(activeStorageKey)
    || localStorage.getItem(activeStorageKey) !== accountStorageBaseline
    || localStorage.getItem(`${activeStorageKey}.sync`) !== accountSyncBaseline) {
    conflictingStorageKeys.add(activeStorageKey);
    cloudSyncReady = false;
    storageWriteFailed = true;
    const message = "Account data changed in another tab. Download any unsaved changes before reloading.";
    const warning = byId("storage-error");
    if (warning) {
      warning.hidden = false;
      warning.textContent = message;
    }
    throw new Error(message);
  }
}

function canonicalJson(value) {
  return JSON.stringify(value, (key, item) => {
    if (!item || typeof item !== "object" || Array.isArray(item)) return item;
    return Object.fromEntries(Object.keys(item).sort().map((name) => [name, item[name]]));
  });
}

function serializedState() {
  return JSON.stringify({ ...state, entries: [...localPastEntries, ...state.entries] });
}

function legacyRecoveryAllowed() {
  return !currentUser && activeStorageKey === GUEST_STORAGE_KEY && !window.MacroMateSupabase.peekSession();
}

function readLegacyRecoveryData() {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (raw === null) throw new Error("Old device data is no longer available.");
  let data;
  try {
    data = JSON.parse(raw);
  } catch {
    throw new Error("Old device data cannot be read. The original has not been changed.");
  }
  if (!data || typeof data !== "object" || Array.isArray(data) || !Array.isArray(data.entries)) {
    throw new Error("Old device data has an unsupported format. The original has not been changed.");
  }
  const unique = new Map();
  for (const entry of data.entries) {
    if (!entry || typeof entry !== "object" || Array.isArray(entry) || typeof entry.id !== "string" || !entry.id.trim()) {
      throw new Error("An old entry is missing a valid ID. Nothing was restored; the original is unchanged.");
    }
    if (typeof entry.name !== "string" || !entry.name.trim() || !validSummaryDate(entry.date)) {
      throw new Error("An old entry is missing a valid name or date. Nothing was restored; the original is unchanged.");
    }
    if (unique.has(entry.id) && JSON.stringify(unique.get(entry.id)) !== JSON.stringify(entry)) {
      throw new Error("Old entries contain conflicting IDs. Nothing was restored; the original is unchanged.");
    }
    unique.set(entry.id, entry);
  }
  for (const key of ["goals", "profile"]) {
    if (data[key] != null && (typeof data[key] !== "object" || Array.isArray(data[key]))) {
      throw new Error("Old settings have an unsupported format. Nothing was restored; the original is unchanged.");
    }
  }
  return { raw, data, entries: [...unique.values()] };
}

function guestStorageMatchesMemory(raw) {
  let saved;
  try {
    saved = parseStoredState(raw);
  } catch {
    return false;
  }
  if (!saved || typeof saved !== "object" || Array.isArray(saved)) return false;
  if (saved.entries !== undefined && !Array.isArray(saved.entries)) return false;
  const memory = JSON.parse(serializedState());
  const entries = (items) => items.map(canonicalJson).sort();
  return JSON.stringify(entries(saved.entries || [])) === JSON.stringify(entries(memory.entries))
    && JSON.stringify({ ...DEFAULT_GOALS, ...(saved.goals || {}) }) === JSON.stringify(memory.goals)
    && JSON.stringify(saved.profile || null) === JSON.stringify(memory.profile);
}

function reviewLegacyRecovery() {
  legacyRecoveryPreview = null;
  byId("legacy-review").hidden = true;
  byId("legacy-restore-profile").checked = false;
  const message = byId("legacy-recovery-message");
  message.textContent = "";
  try {
    if (!legacyRecoveryAllowed()) throw new Error("Sign out before reviewing old device data.");
    if (storageWriteFailed) throw new Error("Your latest changes are not saved. Resolve the storage warning before restoring old data.");
    const guestRaw = localStorage.getItem(GUEST_STORAGE_KEY);
    if (!guestStorageMatchesMemory(guestRaw)) {
      throw new Error("The guest log changed in another tab or could not be read. Resolve unsaved changes and reload before restoring.");
    }
    const legacy = readLegacyRecoveryData();
    const currentIds = new Set(JSON.parse(serializedState()).entries.map((entry) => entry.id));
    const matching = legacy.entries.filter((entry) => currentIds.has(entry.id)).length;
    const examples = legacy.entries.slice(-3).map((entry) =>
      `${typeof entry.name === "string" && entry.name.trim() ? entry.name : "Unnamed food"} (${typeof entry.date === "string" ? entry.date : "date unknown"})`);
    byId("legacy-preview").textContent = [
      `${legacy.entries.length} old food ${legacy.entries.length === 1 ? "entry" : "entries"}.`,
      matching ? `${matching} matching ID(s) will keep the current guest version.` : "",
      examples.length ? `Examples: ${examples.join("; ")}.` : "",
      legacy.data.goals || legacy.data.profile ? "Old goals or profile are available." : "No old goals or profile are available.",
    ].filter(Boolean).join(" ");
    legacyRecoveryPreview = { ...legacy, guestRaw, guestState: serializedState() };
    byId("legacy-review").hidden = false;
  } catch (error) {
    console.error("Could not review old device data:", error);
    message.textContent = error.message || "Couldn't review old device data. The original is unchanged.";
  }
}

function restoreLegacyRecovery() {
  const message = byId("legacy-recovery-message");
  let restoredMessage;
  try {
    const preview = legacyRecoveryPreview;
    if (!preview || !legacyRecoveryAllowed()) throw new Error("Review the old data in guest mode before restoring it.");
    if (storageWriteFailed || localStorage.getItem(STORAGE_KEY) !== preview.raw
      || localStorage.getItem(GUEST_STORAGE_KEY) !== preview.guestRaw || serializedState() !== preview.guestState) {
      throw new Error("Device data changed since the preview. Review it again before restoring.");
    }
    const before = {
      goals: state.goals, entries: state.entries, profile: state.profile, date: state.date,
      localPastEntries, cloudPastEntries,
    };
    const existing = JSON.parse(serializedState()).entries;
    const existingIds = new Set(existing.map((entry) => entry.id));
    const added = preview.entries.filter((entry) => !existingIds.has(entry.id));
    const combined = [...existing, ...added];
    state.entries = combined.filter((entry) => entry.date === state.date);
    localPastEntries = combined.filter((entry) => entry.date !== state.date);
    if (byId("legacy-restore-profile").checked) {
      if (preview.data.goals) state.goals = { ...DEFAULT_GOALS, ...preview.data.goals };
      if (preview.data.profile) state.profile = preview.data.profile;
    }
    if (!saveState()) {
      state.goals = before.goals;
      state.entries = before.entries;
      state.profile = before.profile;
      state.date = before.date;
      localPastEntries = before.localPastEntries;
      cloudPastEntries = before.cloudPastEntries;
      throw new Error("Couldn't save the restored data. Nothing was restored; the original is unchanged.");
    }
    legacyRecoveryPreview = null;
    byId("legacy-review").hidden = true;
    byId("legacy-restore-profile").checked = false;
    restoredMessage = `Restored ${added.length} food ${added.length === 1 ? "entry" : "entries"}. ${preview.entries.length - added.length} matching ID(s) kept the current guest version. The original remains on this device.`;
  } catch (error) {
    console.error("Could not restore old device data:", error);
    message.textContent = error.message || "Couldn't restore old device data. The original is unchanged.";
    return;
  }
  try {
    render();
    renderGoalSetupForm();
    message.textContent = restoredMessage;
  } catch (error) {
    console.error("Restored data was saved, but the display could not be refreshed:", error);
    message.textContent = `${restoredMessage} The display could not refresh; reload this page.`;
  }
}

function downloadDeviceData() {
  const blob = new Blob([JSON.stringify(JSON.parse(serializedState()), null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `macrotracker-device-data-${state.date}.json`;
  try {
    link.click();
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }
}

function previewBackupFile(file) {
  const preview = byId("backup-import-preview");
  const status = byId("backup-import-status");
  backupImportPreview = null;
  preview.hidden = true;
  status.textContent = "";
  if (!file) return;
  if (file.size > 10 * 1024 * 1024) {
    status.textContent = "This backup is larger than 10 MB and was not opened.";
    return;
  }
  file.text().then((text) => {
    const data = window.MacroTrackerMealTools.validateBackup(JSON.parse(text));
    const collections = window.MacroTrackerMealTools.normalizeCollections(data.profile);
    backupImportPreview = { data, fileName: file.name };
    byId("backup-preview-summary").textContent = `${file.name}: ${data.entries.length} food entries, ${collections.favorites.length} favorites, ${collections.products.length} private products, ${collections.recipes.length} recipes and ${collections.mealPreps.length} meal boxes. ${data.goals ? "Goals included." : "No goals included."}`;
    preview.hidden = false;
  }).catch((error) => {
    console.error("Could not preview MacroTracker backup:", error);
    status.textContent = error instanceof SyntaxError
      ? "This file is not valid JSON. Your current data has not changed."
      : `${error.message || "This backup could not be opened."} Your current data has not changed.`;
  });
}

function importBackup(replace) {
  const preview = backupImportPreview;
  const status = byId("backup-import-status");
  if (!preview) {
    status.textContent = "Choose and review a backup file first.";
    return;
  }
  if (replace && !window.confirm("Replace all current food logs, goals, profile, favorites, products, recipes and meal boxes with this backup? Download a backup first if you may need the current data.")) return;
  const previous = {
    goals: state.goals,
    entries: state.entries,
    profile: state.profile,
    localPastEntries,
    cloudPastEntries,
  };
  try {
    const currentEntries = JSON.parse(serializedState()).entries;
    let importedEntries;
    if (replace) {
      state.goals = { ...DEFAULT_GOALS, ...(preview.data.goals || {}) };
      state.profile = preview.data.profile || null;
      importedEntries = preview.data.entries;
    } else {
      const byEntryId = new Map(currentEntries.map((entry) => [entry.id, entry]));
      for (const entry of preview.data.entries) if (!byEntryId.has(entry.id)) byEntryId.set(entry.id, entry);
      importedEntries = [...byEntryId.values()];
      const mealTracker = window.MacroTrackerMealTools.mergeCollections(
        mealCollections(),
        preview.data.profile?.mealTracker,
      );
      state.profile = { ...(state.profile || {}), mealTracker: { ...(state.profile?.mealTracker || {}), ...mealTracker } };
    }
    state.entries = importedEntries.filter((entry) => entry.date === state.date);
    localPastEntries = importedEntries.filter((entry) => entry.date !== state.date);
    cloudPastEntries = [...localPastEntries];
    if (!saveState()) throw new Error("The backup could not be saved. Your previous data was restored.");
    backupImportPreview = null;
    byId("backup-import-preview").hidden = true;
    byId("backup-file-input").value = "";
    status.textContent = replace
      ? `Restored ${importedEntries.length} food entries and the selected backup's settings.`
      : `Merged backup. Current goals and profile settings were kept; food entries and saved meal tools were added without replacing matching items.`;
  } catch (error) {
    state.goals = previous.goals;
    state.entries = previous.entries;
    state.profile = previous.profile;
    localPastEntries = previous.localPastEntries;
    cloudPastEntries = previous.cloudPastEntries;
    status.textContent = error.message || "The backup could not be imported. Current data was not changed.";
    return;
  }
  render();
  renderGoalSetupForm();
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
  const rolledOver = rolloverDate();
  const age = state.profile?.birthDate ? calculateAgeFromBirthDate(state.profile.birthDate) : null;
  const ageChanged = age !== null && age !== state.profile.calculatedAge;
  if (!rolledOver && !ageChanged) return;
  if (rolledOver) saveState();
  render();
}

function saveState() {
  rolloverDate();
  editCount += 1;
  if (currentUser) {
    updateRewardGoals();
    syncInfo = syncInfo || { revision: null, dirty: true, importedGuestIds: [], pendingGuestIds: [] };
    syncInfo.dirty = true;
  }
  try {
    assertStorageReadable(activeStorageKey);
    if (!currentUser) assertGuestStorageUnchanged();
    else assertAccountStorageUnchanged();
    const serialized = packedState(JSON.parse(serializedState()));
    if (currentUser) persistSyncInfo();
    localStorage.setItem(activeStorageKey, serialized);
    if (currentUser) accountStorageBaseline = serialized;
    if (!currentUser && activeStorageKey !== GUEST_STORAGE_KEY) localStorage.setItem(GUEST_STORAGE_KEY, serialized);
    if (!currentUser) guestStorageBaseline = serialized;
    const warning = byId("storage-error");
    if (warning) warning.hidden = true;
    storageWriteFailed = false;
    return true;
  } catch (error) {
    console.error("Could not save food log:", error);
    storageWriteFailed = true;
    const message = error.message.startsWith("Guest data changed") || error.message.startsWith("Account data changed")
      ? error.message
      : unreadableStorageKeys.has(activeStorageKey)
      ? "Saved data could not be read or migrated. The original data has not been overwritten. Contact support before changing or reloading this device."
      : "Couldn't save changes on this device. They may be lost if you close or reload this tab.";
    const warning = byId("storage-error");
    if (warning) {
      warning.textContent = message;
      warning.hidden = false;
    }
    showToast(message);
    return false;
  } finally {
    if (currentUser && !unreadableStorageKeys.has(activeStorageKey)) scheduleAccountSync();
  }
}

function scheduleAccountSync() {
  if (!currentUser || !cloudSyncReady) return;
  clearTimeout(cloudSyncTimer);
  cloudSyncTimer = setTimeout(() => {
    cloudSyncTimer = null;
    queueAccountSync().catch((error) => {
      console.error("Could not sync MacroTracker data:", error);
      if (error.message.startsWith("Sync conflict:")) cloudSyncReady = false;
      const message = error.message.startsWith("Account data changed in another tab")
        ? error.message
        : error.message.startsWith("Sync conflict:")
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

function queueAccountRefresh() {
  const operation = cloudSyncChain.then(refreshAccountNow);
  cloudSyncChain = operation.catch(() => {});
  return operation;
}

async function refreshAccountNow() {
  if (!currentUser || !cloudSyncReady || !syncInfo || syncInfo.dirty || settingsOrGoalsOpen()) return;
  assertAccountStorageUnchanged();
  const userId = currentUser.id;
  const generation = activationGeneration;
  const startingEditCount = editCount;
  const storageKey = activeStorageKey;
  const storedState = localStorage.getItem(storageKey);
  const storedSync = localStorage.getItem(`${storageKey}.sync`);
  if (loadSyncInfo().dirty) return;
  const remoteData = await getExpandedAccountData(userId);
  if (generation !== activationGeneration || currentUser?.id !== userId || !cloudSyncReady || settingsOrGoalsOpen()
    || syncInfo.dirty || editCount !== startingEditCount || activeStorageKey !== storageKey
    || storedState !== localStorage.getItem(storageKey)
    || storedSync !== localStorage.getItem(`${storageKey}.sync`)) return;
  assertAccountStorageUnchanged();
  if (!remoteData) throw new Error("Account data was not found. Your local data has been preserved.");
  applyState(remoteData);
  cloudPastEntries = (remoteData.entries || []).filter((entry) => entry.date !== state.date);
  localPastEntries = cloudPastEntries;
  syncInfo.revision = remoteData.revision;
  syncInfo.base = goalsProfileSnapshot();
  syncInfo.dirty = remoteData.storageNeedsCompaction;
  persistActiveState();
  persistSyncInfo();
  if (syncInfo.dirty) scheduleAccountSync();
  render();
  renderGoalSetupForm();
  byId("sync-status").textContent = "Your data syncs to your account.";
}

let accountReactivating = false;

function settingsOrGoalsOpen() {
  return !byId("settings-modal").hidden || !byId("goals-panel").hidden;
}

function refreshAccountInBackground() {
  if (!currentUser || storageWriteFailed) return;
  let task;
  if (!cloudSyncReady) {
    // Sync was paused or failed earlier; retry so devices don't stay out of sync.
    if (accountReactivating || settingsOrGoalsOpen()) return;
    accountReactivating = true;
    task = activateAccount(currentUser, { bootstrap: true }).finally(() => { accountReactivating = false; });
  } else if (syncInfo?.dirty) {
    task = queueAccountSync();
  } else {
    task = queueAccountRefresh();
  }
  task.catch((error) => {
    console.error("Could not refresh MacroTracker account data:", error);
    byId("sync-status").textContent = error.message.startsWith("Account data changed in another tab")
      ? error.message
      : "Couldn't refresh account data. Your device data is safe; check your connection.";
  });
}

function goalsProfileSnapshot() {
  return JSON.stringify({ goals: state.goals, profile: state.profile });
}

// Combines account data saved by another device with local unsynced edits.
// Food entries are merged by id; goals and profile follow the remote copy
// unless they were changed locally since the last sync.
function mergeRemoteData(remoteData) {
  const remoteEntries = remoteData.entries || [];
  if (hasEntryConflicts(remoteEntries, [
    ...localPastEntries,
    ...cloudPastEntries,
    ...state.entries,
  ])) return false;
  if (syncInfo.base && syncInfo.base === goalsProfileSnapshot()) {
    state.goals = { ...DEFAULT_GOALS, ...(remoteData.goals || {}) };
    state.profile = remoteData.profile || null;
  }
  state.entries = mergeEntries(remoteEntries.filter((entry) => entry.date === state.date), state.entries);
  cloudPastEntries = mergeEntries(remoteEntries.filter((entry) => entry.date !== state.date), cloudPastEntries);
  localPastEntries = cloudPastEntries;
  syncInfo.revision = remoteData.revision || null;
  return true;
}

function hasEntryConflicts(remoteEntries, localEntries) {
  const localById = new Map(localEntries.filter((entry) => entry?.id).map((entry) => [entry.id, entry]));
  return remoteEntries.some((entry) => {
    if (!entry?.id || !localById.has(entry.id)) return false;
    return canonicalJson(entry) !== canonicalJson(localById.get(entry.id));
  });
}

async function getExpandedAccountData(userId) {
  const data = await window.MacroMateSupabase.getUserData(userId);
  if (!data) return null;
  const entries = expandFoodEntries(data.entries);
  const storageNeedsCompaction = Boolean(window.MacroMateSupabase.compactStorageEnabled?.()
    && Array.isArray(data.entries) && !Array.isArray(compactFoodEntries(entries)));
  return { ...data, entries, storageNeedsCompaction };
}

async function syncAccountNow(retryOnConflict = true) {
  refreshDate();
  if (!currentUser || !cloudSyncReady || !syncInfo?.dirty) return;
  assertStorageReadable(activeStorageKey);
  assertAccountStorageUnchanged();
  const userId = currentUser.id;
  const snapshot = JSON.stringify(state);
  const snapshotState = JSON.parse(snapshot);
  const pastEntriesSnapshot = JSON.parse(JSON.stringify(cloudPastEntries));
  const baseSnapshot = goalsProfileSnapshot();
  const revision = crypto.randomUUID();
  try {
    await window.MacroMateSupabase.saveUserData({
      user_id: userId,
      goals: snapshotState.goals,
      entries: window.MacroMateSupabase.compactStorageEnabled?.()
        ? compactFoodEntries([...pastEntriesSnapshot, ...snapshotState.entries])
        : [...pastEntriesSnapshot, ...snapshotState.entries],
      profile: snapshotState.profile,
      revision,
      updated_at: new Date().toISOString(),
    }, syncInfo.revision);
  } catch (error) {
    if (!retryOnConflict || !error.message.startsWith("Sync conflict:")) throw error;
    const remoteData = await getExpandedAccountData(userId);
    if (currentUser?.id !== userId) return;
    if (remoteData) {
      if (!mergeRemoteData(remoteData)) {
        throw new Error("Sync conflict: the same food entry changed on another device. Your local changes are preserved here; sync is paused.");
      }
    } else syncInfo.revision = null;
    persistActiveState();
    persistSyncInfo();
    render();
    if (!settingsOrGoalsOpen()) renderGoalSetupForm();
    return syncAccountNow(false);
  }
  if (currentUser?.id === userId) {
    syncInfo.revision = revision;
    syncInfo.base = baseSnapshot;
    syncInfo.importedGuestIds = [...new Set([...syncInfo.importedGuestIds, ...syncInfo.pendingGuestIds])];
    syncInfo.pendingGuestIds = [];
    syncInfo.dirty = JSON.stringify(state) !== snapshot;
    persistSyncInfo();
    if (syncInfo.dirty) scheduleAccountSync();
    else {
      byId("sync-status").textContent = "Your data syncs to your account.";
      rewards?.refresh();
    }
  }
}

function persistSyncInfo() {
  assertAccountStorageUnchanged();
  const serialized = JSON.stringify(syncInfo);
  localStorage.setItem(`${activeStorageKey}.sync`, serialized);
  accountSyncBaseline = serialized;
}

function loadSyncInfo() {
  const raw = localStorage.getItem(`${activeStorageKey}.sync`);
  if (!raw) return { revision: null, dirty: false, base: null, importedGuestIds: [], pendingGuestIds: [] };
  const info = JSON.parse(raw);
  return {
    revision: typeof info.revision === "string" ? info.revision : null,
    dirty: info.dirty === true,
    base: typeof info.base === "string" ? info.base : null,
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
  if (!byId("settings-modal").hidden) renderCountrySettings();
}

async function activateAccount(user, { guestData = null, bootstrap = false } = {}) {
  if (currentUser) assertStorageReadable(activeStorageKey);
  if (currentUser && storageWriteFailed) {
    throw new Error("Unsaved device changes must be resolved before reconnecting the account.");
  }
  if (currentUser?.id === user.id) assertAccountStorageUnchanged();
  const activation = ++activationGeneration;
  if (!bootstrap && !currentUser && guestData) {
    assertStorageReadable(GUEST_STORAGE_KEY);
    assertGuestStorageUnchanged();
    const serialized = packedState(guestData);
    localStorage.setItem(GUEST_STORAGE_KEY, serialized);
    guestStorageBaseline = serialized;
  }
  if (!user.created_at && typeof window.MacroMateSupabase.getCurrentUser === "function") {
    // Charts start on the account creation day, so every device needs the same value.
    try {
      const full = (await window.MacroMateSupabase.getCurrentUser())?.user;
      if (full?.id === user.id) user = { ...user, ...full };
    } catch (error) {
      console.warn("Could not load the account creation date:", error);
    }
    if (activation !== activationGeneration) return false;
  }
  if (currentUser?.id !== user.id) clearSummaryPreview();
  currentUser = user;
  rewards?.switchUser(user.id);
  achievements?.switchUser(user.id);
  activeStorageKey = `${ACCOUNT_STORAGE_PREFIX}${user.id}`;
  localPastEntries = loadPastEntries(activeStorageKey);
  cloudSyncReady = false;
  syncInfo = loadSyncInfo();
  const activationEditCount = editCount;
  const accountCacheExists = localStorage.getItem(activeStorageKey) !== null;
  const accountCache = loadState(activeStorageKey);
  assertStorageReadable(activeStorageKey);
  accountStorageBaseline = localStorage.getItem(activeStorageKey);
  accountSyncBaseline = localStorage.getItem(`${activeStorageKey}.sync`);
  const guestEntries = !bootstrap && guestData
    ? guestData.entries.filter((entry) => !syncInfo.importedGuestIds.includes(entry.id) && !syncInfo.pendingGuestIds.includes(entry.id))
    : [];
  renderAccountPanel();

  let remoteData;
  try {
    remoteData = await getExpandedAccountData(user.id);
  } catch (error) {
    if (activation !== activationGeneration) return false;
    assertAccountStorageUnchanged();
    console.error("Could not load MacroTracker account data:", error);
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
  assertAccountStorageUnchanged();
  const diverged = Boolean(remoteData) && syncInfo.dirty && syncInfo.revision !== remoteData.revision;
  if (editCount !== activationEditCount) {
    if (editCount === activationEditCount && accountCacheExists) applyState(accountCache);
    render();
    setAccountMessage("Account data changed on another device. Your local changes are saved here and have not overwritten it.", true);
    byId("sync-status").textContent = "Sync paused to protect your local changes.";
    return false;
  }
  const remoteEntries = remoteData?.entries || [];
  const dirtyCacheConflict = diverged && accountCacheExists && syncInfo.dirty
    && hasEntryConflicts(remoteEntries, [...accountCache.entries, ...localPastEntries]);
  const guestConflict = hasEntryConflicts(remoteEntries, guestEntries);
  if (dirtyCacheConflict || guestConflict) {
    if (accountCacheExists && syncInfo.dirty) applyState(accountCache);
    else if (!bootstrap && guestData) applyState(guestData);
    syncInfo.pendingGuestIds = [...new Set([...syncInfo.pendingGuestIds, ...guestEntries.map((entry) => entry.id)])];
    syncInfo.dirty = syncInfo.dirty || guestEntries.length > 0;
    cloudSyncReady = false;
    render();
    persistActiveState();
    persistSyncInfo();
    renderGoalSetupForm();
    setAccountMessage("An account entry conflicts with local food data. Your changes are preserved here; sync is paused to avoid overwriting either version.", true);
    byId("sync-status").textContent = "Sync paused to protect changed food entries.";
    return false;
  }
  const remotePastEntries = (remoteData?.entries || []).filter((entry) => entry.date !== state.date);
  cloudPastEntries = syncInfo.dirty ? mergeEntries(remotePastEntries, localPastEntries) : remotePastEntries;
  cloudPastEntries = mergeEntries(cloudPastEntries, guestEntries.filter((entry) => entry.date !== state.date));
  localPastEntries = cloudPastEntries;
  if (!bootstrap && guestData && !(accountCacheExists && syncInfo.dirty)) {
    const remoteGoals = remoteData?.goals && Object.keys(remoteData.goals).length > 0
      ? remoteData.goals
      : guestData.goals;
    applyState({
      goals: remoteGoals || (accountCacheExists ? accountCache.goals : DEFAULT_GOALS),
      entries: remoteData?.entries || [],
      profile: remoteData?.profile || (accountCacheExists ? accountCache.profile : guestData.profile) || null,
    });
  } else if ((syncInfo.dirty || !remoteData) && accountCacheExists) {
    applyState(accountCache);
  } else {
    applyState({
      goals: remoteData?.goals || (accountCacheExists ? accountCache.goals : guestData?.goals) || DEFAULT_GOALS,
      entries: remoteData?.entries || [],
      profile: remoteData?.profile || (accountCacheExists ? accountCache.profile : guestData?.profile) || null,
    });
    if (remoteData && !guestData) syncInfo.base = goalsProfileSnapshot();
  }
  state.entries = mergeEntries(state.entries, guestEntries.filter((entry) => entry.date === state.date));
  if (diverged && !mergeRemoteData(remoteData)) {
    cloudSyncReady = false;
    syncInfo.dirty = true;
    render();
    persistActiveState();
    persistSyncInfo();
    renderGoalSetupForm();
    setAccountMessage("An account entry also changed on another device. Your local changes are preserved here; sync is paused to avoid overwriting either version.", true);
    byId("sync-status").textContent = "Sync paused to protect changed food entries.";
    return false;
  }
  syncInfo.revision = remoteData?.revision || null;
  syncInfo.pendingGuestIds.push(...guestEntries.map((entry) => entry.id));
  syncInfo.dirty = syncInfo.dirty || !remoteData || guestEntries.length > 0 || remoteData.storageNeedsCompaction;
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
    console.error("Could not save MacroTracker account data:", error);
    setAccountMessage("Signed in, but account data could not be synced. Your changes remain on this device.", true);
    byId("sync-status").textContent = "Cloud sync is unavailable.";
    return false;
  }
  if (activation !== activationGeneration) return false;
  rewards?.refresh();
  setAccountMessage("");
  if (!remoteData && !bootstrap && !guestData?.profile) {
    closeModal(byId("settings-modal"));
    byId("main-tab-goals").click();
    byId("goal-setup-form").elements.birthDate.focus();
  }
  return true;
}

function persistActiveState() {
  assertStorageReadable(activeStorageKey);
  assertAccountStorageUnchanged();
  if (currentUser && syncInfo) persistSyncInfo();
  const serialized = packedState(JSON.parse(serializedState()));
  localStorage.setItem(activeStorageKey, serialized);
  if (currentUser) accountStorageBaseline = serialized;
}

let rewards = null;
let achievements = null;

function updateRewardGoals() {
  const weight = state.profile?.weightKg;
  const target = state.profile?.targetWeightKg;
  const direction = Number.isFinite(weight) && Number.isFinite(target)
    ? target < weight ? "lose" : target > weight ? "gain" : "maintain"
    : ["lose", "gain"].includes(state.profile?.weightGoal) ? state.profile.weightGoal : "maintain";
  const { calories, protein } = state.goals;
  const today = rewards?.day() || state.date;
  for (const entry of state.entries) {
    if (!Array.isArray(entry.rewardGoal)) continue;
    const [kcal, grams, mode, , day = entry.date] = entry.rewardGoal;
    if (entry.rewardGoal.length && day !== today) continue;
    if (kcal !== calories || grams !== protein || mode !== direction) {
      // Keep repeated barcode metadata shareable unless goals or the local date differ.
      const goal = [calories, protein, direction];
      if (entry.rewardGoal.length || today !== entry.date) goal.push(entry.rewardGoal.length ? Date.now() : null);
      if (today !== entry.date) goal.push(today);
      entry.rewardGoal = goal;
    }
  }
}

function setTheme(theme) {
  if (rewards) return rewards.select(theme);
  if (!["light", "girly", "plain"].includes(theme)) theme = "light";
  document.documentElement.dataset.theme = theme;
  localStorage.setItem(THEME_STORAGE_KEY, theme);
  document.querySelector('meta[name="theme-color"]').content = { light: "#111110", girly: "#fff5fb", plain: "#111110" }[theme];
  document.querySelectorAll('input[name="theme"]').forEach((input) => { input.checked = input.value === theme; });
}

function initializeTheme() {
  if (window.MacroTrackerRewards) {
    if (window.MacroTrackerAchievements) {
      achievements = window.MacroTrackerAchievements.init({ byId, appText });
      achievements.switchUser(currentUser?.id ?? null);
      byId("rewards-button").addEventListener("click", () => achievements.refresh());
    }
    rewards = window.MacroTrackerRewards.init({
      byId, appText, showModal, closeModal, showToast, onRoleChange: updatePlusAccess,
      onPrize: () => achievements?.refresh(),
    });
    rewards.switchUser(currentUser?.id ?? null);
    return;
  }
  const savedTheme = localStorage.getItem(THEME_STORAGE_KEY);
  setTheme(savedTheme);
}

const PAID_ROLES = ["goat", "ultra_instinkt"];
const FREE_RECIPE_LIMIT = 3;
const FREE_MEAL_PREP_LIMIT = 3;
const PLUS_FEATURES = [
  "Ultra macro: vitamins, minerals and other nutrients",
  "Full food rating: points per factor, coverage, month and lifetime",
  "Lifetime nutrition analytics",
  "Calorie comparison in weight goals",
  "ChatGPT summaries",
  "Unlimited recipes and meal boxes (Free: 3 of each)",
];

// Plus is Goat, Ultra instinkt or an active one-day test period from the server.
function hasPlus() {
  if (!currentUser || !rewards) return false;
  return rewards.plus ? rewards.plus() : PAID_ROLES.includes(rewards.role());
}

function plusLockedNote(text) {
  return `<p class="analytics-note plus-note">🔒 ${appText(text)}</p>`;
}

function showPlusTrialNotice() {
  if (!currentUser || !rewards?.trialEndsAt || PAID_ROLES.includes(rewards.role())) return;
  const end = rewards.trialEndsAt();
  if (!end) return;
  // Never cover a form the user is filling in; closeModal retries afterwards.
  if (modals.some((modal) => !modal.hidden && (modalHasUnsavedInput(modal)
    || !["settings-modal", "rewards-modal"].includes(modal.id)))) return;
  const active = end > Date.now();
  const key = `macromate.plus-trial-${active ? "started" : "ended"}.${currentUser.id}`;
  try {
    if (localStorage.getItem(key)) return;
    localStorage.setItem(key, "1");
  } catch (error) {
    return;
  }
  const endLabel = dateLabel(new Date(end), { dateStyle: "medium", timeStyle: "short" });
  byId("plus-trial-eyebrow").textContent = appText(active ? "TEST PERIOD" : "TEST PERIOD OVER");
  byId("plus-trial-title").textContent = appText(active ? "You're testing Plus for 1 day" : "Your Plus test period has ended");
  byId("plus-trial-text").textContent = active
    ? `${appText("This is a free test period, not a subscription. Plus is unlocked until")} ${endLabel}. ${appText("After that your account goes back to Free automatically. Nothing is charged and nothing you saved is deleted.")}`
    : appText("Your account is back on Free. Everything you saved is kept, but these Plus features are locked again:");
  byId("plus-trial-features").innerHTML = PLUS_FEATURES.map((feature) => `<li>${appText(feature)}</li>`).join("");
  showModal(byId("plus-trial-modal"));
}

function updatePlusAccess() {
  updateTabLocks();
  const plus = hasPlus();
  document.querySelectorAll("[data-plus]").forEach((element) => {
    element.classList.toggle("plus-locked", !plus);
    element.title = plus ? "" : appText("Part of Plus");
  });
  if (!plus) {
    if (analyticsView === "ultra") selectAnalyticsView("standard");
    if (analyticsRange === "lifetime") document.querySelector('[data-analytics-range="week"]')?.click();
    if (foodRatingRange !== "week") document.querySelector('[data-food-rating-range="week"]')?.click();
  }
  if (analyticsView === "weight") renderWeightProgress();
  if (analyticsView === "rating") renderFoodRating();
  showPlusTrialNotice();
}

function tabLockReason(name) {
  if (name === "meals" && !currentUser) return "Sign in to use Meals.";
  if (name === "chatgpt" && !hasPlus()) {
    return currentUser ? "ChatGPT summaries are part of Plus." : "Sign in to try Plus and ChatGPT summaries.";
  }
  return "";
}

function updateTabLocks() {
  for (const name of ["meals", "chatgpt"]) {
    const tab = byId(`main-tab-${name}`);
    const reason = tabLockReason(name);
    byId(`${name}-tab-lock`).hidden = !reason;
    tab.classList.toggle("locked", Boolean(reason));
    tab.setAttribute("aria-disabled", String(Boolean(reason)));
    tab.title = reason ? appText(reason) : "";
    if (reason && tab.getAttribute("aria-selected") === "true") selectMainTab(byId("main-tab-today"));
  }
}

function setAccountMessage(message, isError = false) {
  const element = byId("account-message");
  element.textContent = message;
  element.classList.toggle("error", isError);
}

function renderAccountPanel() {
  rewards?.render();
  const signedIn = Boolean(currentUser);
  byId("account-signed-out").hidden = signedIn;
  byId("account-signed-in").hidden = !signedIn;
  byId("account-signed-in-actions").hidden = !signedIn;
  byId("sync-tools").hidden = !signedIn;
  try {
    byId("legacy-recovery").hidden = !legacyRecoveryAllowed() || localStorage.getItem(STORAGE_KEY) === null;
    if (!byId("legacy-recovery").hidden) byId("data-tools").open = true;
  } catch (error) {
    console.error("Could not check for old device data:", error);
    byId("legacy-recovery").hidden = true;
  }
  if (signedIn) {
    legacyRecoveryPreview = null;
    byId("legacy-review").hidden = true;
  }
  byId("account-username").textContent = currentUser?.user_metadata?.username || "MacroTracker user";
  if (!signedIn && !window.MacroMateSupabase.isConfigured()) {
    setAccountMessage("Add your Supabase project URL and public anon key as described in the README to enable accounts.", true);
  } else if (signedIn && !cloudSyncReady) {
    setAccountMessage("Account sync is unavailable or paused. Changes remain on this device.", true);
  } else {
    setAccountMessage("");
  }
  if (byId("goals-panel").hidden) renderGoalSetupForm();
  updateTabLocks();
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

function showAuthCallbackResult() {
  const error = window.MacroMateSupabase.getCallbackError();
  const recovering = window.MacroMateSupabase.peekSession()?.type === "recovery";
  if (!error && !recovering) return;
  selectSettingsTab("account");
  if (error) {
    showAccountAuthPanel("signin");
    setAccountMessage(error, true);
  } else {
    showAccountAuthPanel("reset");
    setAccountMessage("Choose a new password for your account.");
  }
  renderCountrySettings();
  showModal(byId("settings-modal"));
  if (!error) byId("password-reset-form").querySelector('input[name="password"]')?.focus();
}

function renderGoalSetupForm() {
  const form = byId("goal-setup-form");
  if (!form) return;
  const profile = state.profile;
  const hasSavedProfile = Boolean(profile && !profile.goalSetupSkipped && (profile.birthDate || profile.age || profile.weightKg));
  const showForm = editingGoalProfile || (!hasSavedProfile && !profile?.goalSetupSkipped);
  const setupSection = byId("goal-setup-section");
  if (setupSection.parentElement) {
    if (hasSavedProfile || profile?.goalSetupSkipped) {
      if (setupSection.nextElementSibling) setupSection.parentElement.append(setupSection);
    } else if (setupSection.nextElementSibling !== byId("goals-form")) {
      setupSection.parentElement.insertBefore(setupSection, byId("goals-form"));
    }
  }
  form.hidden = !showForm;
  byId("goal-profile-summary").hidden = !hasSavedProfile || editingGoalProfile;
  byId("goal-profile-change").hidden = !hasSavedProfile || editingGoalProfile;
  byId("goal-setup-open").hidden = !profile?.goalSetupSkipped || editingGoalProfile;
  byId("cancel-goal-profile-edit").hidden = !editingGoalProfile;
  byId("skip-goal-setup").hidden = hasSavedProfile;
  byId("weight-section").hidden = !hasSavedProfile;
  if (hasSavedProfile) {
    byId("current-weight").textContent = `${appText("Current weight")}: ${formatWeight(profile.weightKg)}`;
    byId("target-weight").textContent = `${appText("Target weight")}: ${formatWeight(profile.targetWeightKg)}`;
  }
  byId("weight-form").hidden = true;
  byId("change-weight").hidden = false;
  renderAllergySettings();
  if (showForm && profile) {
    for (const key of ["birthDate", "sex", "heightCm", "weightKg", "targetWeightKg", "activityLevel", "trainingType"]) {
      if (profile[key] !== undefined && form.elements[key]) form.elements[key].value = profile[key];
    }
  }
  const birthDateInput = form.elements.birthDate;
  birthDateInput.max = getLocalDateKey(new Date());
  if (hasSavedProfile && !editingGoalProfile) {
    const age = profile.birthDate ? calculateAgeFromBirthDate(profile.birthDate) : profile.age;
    const sexLabel = appText({ female: "Female", male: "Male", unspecified: "Use midpoint estimate" }[profile.sex] || "not set");
    const trainingLabel = {
      general: "No structured training",
      endurance: "Endurance training",
      strength: "Gym / weight lifting",
      sports: "Sports / team training",
    }[profile.trainingType] || "not set";
    byId("goal-profile-summary").textContent = [
      profile.birthDate
        ? `${appText("Date of birth")}: ${profile.birthDate} (${appText("age")} ${age ?? appText("unknown")})`
        : `${appText("Age")}: ${profile.age || appText("not set")} (${appText("add a birthdate to update automatically")})`,
      `${appText("Sex")}: ${sexLabel}`,
      `${appText("Height")}: ${profile.heightCm || appText("not set")} cm`,
      `${appText("Training")}: ${appText(trainingLabel)}`,
    ].join(" · ");
  }
}

function renderAllergySettings() {
  const selected = Array.isArray(state.profile?.allergies) ? state.profile.allergies : [];
  const labels = ALLERGENS.filter((allergen) => selected.includes(allergen.id)).map((allergen) => allergen.label);
  byId("allergy-summary").textContent = labels.length ? labels.join(" · ") : "No allergies selected.";
  byId("allergy-summary").hidden = editingAllergies;
  byId("change-allergies").hidden = editingAllergies;
  byId("allergy-form").hidden = !editingAllergies;
  byId("allergy-options").querySelectorAll('input[type="checkbox"]').forEach((input) => {
    input.checked = selected.includes(input.value);
  });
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

function renderCountrySettings() {
  const country = typeof state.profile?.country === "string" ? state.profile.country : "";
  byId("profile-country").value = country;
  byId("country-summary").textContent = country || "Not set";
  byId("country-summary").hidden = false;
  byId("change-country").textContent = country ? "Change country" : "Set country";
  byId("change-country").hidden = false;
  byId("profile-form").hidden = true;
}

function populateCountrySuggestions() {
  const list = byId("country-suggestions");
  if (list.children.length) return;
  const codes = "AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW";
  const displayNames = typeof Intl.DisplayNames === "function" ? new Intl.DisplayNames(["en"], { type: "region" }) : null;
  const names = displayNames
    ? codes.split(" ").map((code) => displayNames.of(code))
    : ["Denmark", "Finland", "Iceland", "Norway", "Sweden"];
  for (const name of names.sort((a, b) => a.localeCompare(b))) {
    const option = document.createElement("option");
    option.value = name;
    list.append(option);
  }
}

function fmt(value) {
  return Math.round(value).toLocaleString(appLocale());
}

function appLanguage() {
  return window.MacroTrackerLocalization?.languageForCountry(state.profile?.country) || "en";
}

function appLocale() {
  return appLanguage() === "sv" ? "sv-SE" : "en-US";
}

function appText(text) {
  return window.MacroTrackerLocalization?.translateText(text, appLanguage()) || text;
}

// Decimal fields are text inputs so both "12.5" and "12,5" can be typed on every keyboard.
const DECIMAL_TEXT = /^-?(?:\d+(?:[.,]\d*)?|[.,]\d+)$/;

function normalizeDecimalText(value) {
  const text = String(value ?? "").trim();
  return DECIMAL_TEXT.test(text) ? text.replace(",", ".") : text;
}

function parseDecimal(value) {
  const text = normalizeDecimalText(value);
  return DECIMAL_TEXT.test(text) ? Number(text) : NaN;
}

function decimalInputError(input) {
  const text = String(input.value ?? "").trim();
  if (!text) return "";
  const value = parseDecimal(text);
  if (!Number.isFinite(value)) return appText("Enter a number.");
  const limit = (name) => {
    const raw = input.getAttribute(name);
    return raw === null || raw === "" || !Number.isFinite(Number(raw)) ? null : Number(raw);
  };
  const label = (number) => number.toLocaleString(appLocale(), { maximumFractionDigits: 3, useGrouping: false });
  const min = limit("min");
  const max = limit("max");
  if ((min !== null && value < min) || (max !== null && value > max)) {
    return appText(`Enter a number between ${label(min ?? -Infinity)} and ${label(max ?? Infinity)}.`);
  }
  const step = limit("step");
  if (step > 0) {
    const steps = (value - (min ?? 0)) / step;
    if (Math.abs(steps - Math.round(steps)) > 1e-6) return appText(`Enter a number in steps of ${label(step)}.`);
  }
  return "";
}

function syncDecimalValidity(root = document) {
  root.querySelectorAll("input[data-decimal]").forEach((input) => input.setCustomValidity(decimalInputError(input)));
}

function applyCountryLanguage() {
  window.MacroTrackerLocalization?.applyLanguage(document, appLanguage());
}

function dateLabel(date, options) {
  return new Intl.DateTimeFormat(appLocale(), options).format(date);
}

function calculateAgeFromBirthDate(birthDate, today = new Date()) {
  if (typeof birthDate !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(birthDate)) return null;
  const [year, month, day] = birthDate.split("-").map(Number);
  const birth = new Date(year, month - 1, day);
  if (birth.getFullYear() !== year || birth.getMonth() !== month - 1 || birth.getDate() !== day) return null;
  const current = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  if (birth > current) return null;
  return current.getFullYear() - year - (
    current.getMonth() < month - 1 || (current.getMonth() === month - 1 && current.getDate() < day) ? 1 : 0
  );
}

function calculateProfileGoals(profile, today = new Date()) {
  const age = calculateAgeFromBirthDate(profile.birthDate, today);
  if (age === null || age < 18) return null;
  return window.MacroMateGoalTargets.calculateNutritionGoals({ ...profile, age });
}

function refreshAgeAdjustedGoals() {
  if (!state.profile?.birthDate) return;
  const age = calculateAgeFromBirthDate(state.profile.birthDate);
  if (age === null || age === state.profile.calculatedAge) return;
  const goals = calculateProfileGoals(state.profile);
  if (!goals) return;
  state.profile.calculatedAge = age;
  state.profile.age = age;
  state.goals = goals;
  saveState();
}

function allFoodEntries() {
  return mergeEntries(mergeEntries(cloudPastEntries, localPastEntries), state.entries);
}

function dateFromKey(key) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(key || ""))) return null;
  const date = new Date(`${key}T12:00:00`);
  return Number.isNaN(date.getTime()) ? null : date;
}

function keyFromDate(date) {
  return getLocalDateKey(date);
}

function validSummaryDate(key) {
  const date = dateFromKey(key);
  return date && keyFromDate(date) === key;
}

const ULTRA_NUTRIENTS = [
  ["caffeine", "Caffeine", "mg", 1000], ["sugars", "Sugars", "g", 1],
  ["added-sugars", "Added sugars", "g", 1], ["polyols", "Sugar alcohols", "g", 1],
  ["fiber", "Fiber", "g", 1], ["saturated-fat", "Saturated fat", "g", 1],
  ["cholesterol", "Cholesterol", "mg", 1000], ["salt", "Salt", "g", 1],
  ["sodium", "Sodium", "mg", 1000],
  ["potassium", "Potassium", "mg", 1000], ["calcium", "Calcium", "mg", 1000],
  ["iron", "Iron", "mg", 1000], ["magnesium", "Magnesium", "mg", 1000],
  ["phosphorus", "Phosphorus", "mg", 1000], ["zinc", "Zinc", "mg", 1000],
  ["vitamin-a", "Vitamin A", "µg", 1000000], ["vitamin-c", "Vitamin C", "mg", 1000],
  ["vitamin-d", "Vitamin D", "µg", 1000000], ["vitamin-e", "Vitamin E", "mg", 1000],
  ["vitamin-k", "Vitamin K", "µg", 1000000], ["vitamin-b1", "Vitamin B1", "mg", 1000],
  ["vitamin-b2", "Vitamin B2", "mg", 1000], ["vitamin-pp", "Vitamin B3", "mg", 1000],
  ["vitamin-b5", "Vitamin B5", "mg", 1000], ["vitamin-b6", "Vitamin B6", "mg", 1000],
  ["vitamin-b7", "Vitamin B7 (Biotin)", "µg", 1000000], ["vitamin-b9", "Vitamin B9", "µg", 1000000],
  ["vitamin-b12", "Vitamin B12", "µg", 1000000],
];

function openFoodFactsServingBasis(product, unit) {
  const nutritionBasis = String(product.nutrition_data_per || "").replace(/\s/g, "").toLowerCase();
  if (nutritionBasis !== "serving") return null;
  const match = String(product.serving_size || "").trim().match(/^(\d+(?:[.,]\d+)?)\s*(g|kg|ml|cl|l)$/i);
  if (!match) return null;
  const amount = Number(match[1].replace(",", "."))
    * { g: 1, kg: 1000, ml: 1, cl: 10, l: 1000 }[match[2].toLowerCase()];
  const servingUnit = /^(?:g|kg)$/i.test(match[2]) ? "g" : "ml";
  return servingUnit === unit && Number.isFinite(amount) && amount > 0 ? amount : null;
}

function extractUltraNutrients(nutriments, product = {}) {
  const result = {};
  const unit = String(product.nutrition_data_per || "").replace(/\s/g, "").toLowerCase() === "100ml" ? "ml" : "g";
  const suffixes = unit === "ml" ? ["100ml", "100g"] : ["100g"];
  const servingAmount = openFoodFactsServingBasis(product, unit);
  const aliases = {
    "vitamin-pp": ["vitamin-pp", "vitamin-b3"],
    "vitamin-b5": ["pantothenic-acid", "vitamin-b5"],
    "vitamin-b7": ["biotin", "vitamin-b7"],
  };
  for (const [key] of ULTRA_NUTRIENTS) {
    const nutrientKeys = aliases[key] || [key];
    let value = suffixes.flatMap((suffix) => nutrientKeys.map((name) => nutriments?.[`${name}_${suffix}`]))
      .find((candidate) => candidate !== undefined && candidate !== null && candidate !== "");
    if (value === undefined && servingAmount !== null) {
      const perServing = nutrientKeys.map((name) => nutriments?.[`${name}_serving`])
        .find((candidate) => candidate !== undefined && candidate !== null && candidate !== "");
      const number = Number(perServing);
      if (Number.isFinite(number) && number >= 0) value = number * 100 / servingAmount;
    }
    if ((typeof value === "number" || (typeof value === "string" && value.trim()))
        && Number.isFinite(Number(value)) && Number(value) >= 0) result[key] = Number(value);
  }
  return result;
}

function ultraSignature() {
  return JSON.stringify([activeStorageKey, state.date, state.entries, driReferences(state.profile)]);
}

function ultraProductBasis(entry) {
  const amount = Number(entry.amount);
  if (!Number.isFinite(amount) || amount <= 0) return null;
  const values = ["calories", ...MACROS].map((key) => Number(entry[key]) * 100 / amount);
  if (values.some((value) => !Number.isFinite(value) || value < 0)) return null;
  return JSON.stringify([entry.name, entry.brand || "", entry.ingredients || "", entry.unit || "g",
    ...values.map((value) => Number(value.toFixed(1)))]);
}

function ultraTotals(entries) {
  return ULTRA_NUTRIENTS.map(([key, label, unit, multiplier]) => {
    let total = 0;
    let covered = 0;
    for (const entry of entries) {
      const value = entry.ultraBasis && entry.ultraBasis === ultraProductBasis(entry)
        ? entry.ultraNutrients?.[key] : undefined;
      const amount = Number(entry.amount);
      if ((typeof value !== "number" && (typeof value !== "string" || !value.trim()))
          || !Number.isFinite(Number(value)) || Number(value) < 0 || !Number.isFinite(amount) || amount <= 0) continue;
      total += Number(value) * amount / 100 * multiplier;
      covered += 1;
    }
    return { key, label, unit, total, covered, count: entries.length };
  });
}

function currentUltraTotals() {
  return ultraTotals(state.entries);
}

// EU 1169/2011 Annex XIII and NNR 2023 tables 12–15; units match ULTRA_NUTRIENTS.
function driReferences(profile) {
  const age = profile?.birthDate ? calculateAgeFromBirthDate(profile.birthDate) : profile?.age;
  if (age != null && age < 18) return {};
  const band = age >= 18 && age < 25 ? 0 : age > 70 ? 3 : age > 50 ? 2 : 1;
  const reference = (eu, women, men = women) => {
    const nordic = profile?.sex === "female" ? women : profile?.sex === "male" ? men : (women + men) / 2;
    return (eu + nordic) / 2;
  };
  return {
    potassium: reference(2000, 3500), calcium: reference(800, band === 0 ? 1000 : 950),
    iron: reference(14, [15, 15, 8, 7][band], 9), magnesium: reference(375, 300, 350),
    phosphorus: reference(700, band === 0 ? 550 : 520),
    zinc: reference(10, [9.7, 9.7, 9.5, 9.3][band], [12.7, 12.7, 12.4, 12.1][band]),
    "vitamin-a": reference(800, band === 3 ? 650 : 700, band === 3 ? 750 : 800),
    "vitamin-c": reference(80, 95, 110), "vitamin-d": reference(5, age >= 75 ? 20 : 10),
    "vitamin-e": reference(12, band >= 2 ? 9 : 10, 11), "vitamin-k": reference(75, 65, 75),
    "vitamin-b1": reference(1.1, [0.94, 0.9, 0.83, 0.82][band], [1.2, 1.1, 1, 1][band]),
    "vitamin-b2": reference(1.4, 1.6),
    "vitamin-pp": reference(16, [15, 14.4, 13.3, 13.1][band], [18.9, 18.1, 16.5, 16.2][band]),
    "vitamin-b5": reference(6, 5), "vitamin-b6": reference(1.4, 1.6, band === 3 ? 1.7 : 1.8),
    "vitamin-b7": reference(50, 40), "vitamin-b9": reference(200, 330), "vitamin-b12": reference(2.5, 4),
  };
}

function driText(item, references) {
  if (!item.covered || !references[item.key]) return "";
  const percent = 100 * item.total / references[item.key];
  return `${percent > 0 && percent < 1 ? "<1" : Math.round(percent)} % DRI`;
}

function driReferenceText(item, references, locale) {
  const value = references[item.key].toLocaleString(locale, { maximumFractionDigits: 4 });
  return `${value} ${item.unit}`;
}

function ultraValue({ total, covered, count, unit }) {
  if (!covered) return "Not available";
  const amount = Number(total.toPrecision(4));
  return `${amount} ${unit}${covered < count ? " (partial)" : ""}`;
}

function renderUltra() {
  const references = driReferences(state.profile);
  const logged = Object.entries(ANALYTICS_METRICS).map(([key, { label, unit }]) => {
    const values = state.entries.map((entry) => entry[key]).filter((value) =>
      value !== null && value !== undefined && value !== "" && Number.isFinite(Number(value)) && Number(value) >= 0);
    return { key, label, unit, total: values.reduce((sum, value) => sum + Number(value), 0), covered: values.length, count: state.entries.length };
  });
  const results = [...logged, ...currentUltraTotals()];
  byId("ultra-results").innerHTML = results.map((item) => {
    const foods = state.entries.filter((entry) => {
      const value = Object.hasOwn(ANALYTICS_METRICS, item.key) ? entry[item.key]
        : entry.ultraBasis && entry.ultraBasis === ultraProductBasis(entry) ? entry.ultraNutrients?.[item.key] : undefined;
      return value !== null && value !== undefined && value !== "" && Number.isFinite(Number(value)) && Number(value) > 0;
    });
    const content = foods.length
      ? `<ul>${foods.map((entry) => `<li data-user-content>${escapeHtml(entry.name || appText("Unnamed food"))}</li>`).join("")}</ul>`
      : `<p>${appText("No foods with a known positive amount.")}</p>`;
    const percent = driText(item, references);
    const reference = percent ? `<p><span>${appText("100 % DRI equals")}</span> ${driReferenceText(item, references, appLocale())}</p>` : "";
    return `<details class="analytics-stat ultra-stat"><summary><span>${item.label}</span><strong>${ultraValue(item)}</strong><span>${item.covered} of ${item.count} foods have data</span>${percent ? `<b class="dri-value">${escapeHtml(percent)}${item.covered < item.count ? ` (${appText("partial")})` : ""}</b>` : ""}</summary>${reference}${content}</details>`;
  }).join("");
  const message = !state.entries.length ? "No foods logged today."
    : "Additional nutrients come from saved Open Food Facts or USDA product details. Existing logs are not refreshed automatically; older, custom, or edited foods may lack details. Missing values are excluded.";
  byId("ultra-status").textContent = message;
  byId("summary-ultra-status").textContent = message;
}

const FOOD_RATING_FACTORS = {
  fiber: { label: "Fiber", unit: "g per 1,000 kcal" },
  saturatedFat: { label: "Saturated fat", unit: "% of calories" },
  salt: { label: "Salt", unit: "g per 1,000 kcal" },
};
const FOOD_RATING_REASONS = {
  "no-foods": "No foods are logged in this period.",
  "no-energy": "Foods in this period have no calories to compare.",
  "unknown-energy": "Some foods in this period are missing calories, so the share with details cannot be checked.",
  "low-coverage": "Less than 25% of logged calories come from foods with saturated fat and salt details.",
};

function foodRatingNumber(value, unit = "") {
  const number = value.toLocaleString(appLocale(), { maximumFractionDigits: 1 });
  if (unit.startsWith("%")) return `${number}${appLanguage() === "sv" ? " " : ""}${appText(unit)}`;
  return unit ? `${number} ${appText(unit)}` : number;
}

function rateFoods(range) {
  return window.MacroTrackerFoodRating.rateFoodLog(allFoodEntries(), {
    range,
    today: state.date,
    // Edited foods no longer match their saved product details, as in Ultra macro.
    nutrientsFor: (entry) => (entry?.ultraBasis && entry.ultraBasis === ultraProductBasis(entry) ? entry.ultraNutrients : null),
  });
}

function renderTodayFoodRating() {
  const button = byId("today-food-rating");
  const rating = rateFoods("week");
  button.hidden = !rating.grade;
  if (!rating.grade) return;
  const gradeClass = `food-rating-grade grade-${rating.grade.toLowerCase()}${rating.provisional ? " provisional" : ""}`;
  const label = rating.provisional ? appText("Provisional grade") : appText("Grade");
  button.setAttribute("aria-label", `${appText("Food rating this week")}: ${label} ${rating.grade}`);
  button.innerHTML = `<span>${appText("Food rating this week")}</span><span class="${gradeClass}" aria-hidden="true">${rating.grade}</span>`;
}

function renderFoodRating() {
  const rating = rateFoods(foodRatingRange);
  const dateOptions = { month: "short", day: "numeric", year: "numeric" };
  const period = `${dateLabel(dateFromKey(rating.startDate), dateOptions)} – ${dateLabel(dateFromKey(rating.endDate), dateOptions)}`;
  let result;
  if (rating.grade) {
    const notes = [];
    if (rating.coverage < rating.minCoverage) notes.push("Less than 70% of logged calories could be assessed, so this grade is provisional.");
    if (rating.factors[0].points === null) notes.push("No assessed food has fiber details, so fiber is not included.");
    else if (rating.fiberCoverage < 1) notes.push("Fiber is based only on the assessed foods that list it.");
    const label = rating.provisional ? `${appText("Provisional grade")} ${rating.grade}` : `${appText("Grade")} ${rating.grade}`;
    const gradeClass = `food-rating-grade grade-${rating.grade.toLowerCase()}${rating.provisional ? " provisional" : ""}`;
    result = `<span class="${gradeClass}" aria-hidden="true">${rating.grade}</span>`
      + `<div><strong>${label}</strong><span>${rating.points} / ${rating.maxPoints} ${appText("points")}</span>`
      + `<span>${period}</span></div>`;
    byId("food-rating-notes").innerHTML = ["Applies only to the assessed foods, not to you or your whole diet.", ...notes]
      .map((note) => `<li>${appText(note)}</li>`).join("");
  } else {
    const reasons = rating.reasons.map((reason) => appText(reason === "few-days"
      ? (rating.minDays === 3 ? "Fewer than 3 days have a food with these details." : "Fewer than 7 days have a food with these details.")
      : FOOD_RATING_REASONS[reason]));
    result = `<div><strong>${appText("Not enough data for a grade")}</strong><span>${period}</span>`
      + `<ul>${reasons.map((reason) => `<li>${reason}</li>`).join("")}</ul></div>`;
    byId("food-rating-notes").innerHTML = "";
  }
  byId("food-rating-result").innerHTML = result;
  if (!hasPlus()) {
    byId("food-rating-factors").innerHTML = plusLockedNote("Points per factor, coverage, month and lifetime are part of Plus.");
    byId("food-rating-coverage").innerHTML = "";
    return;
  }
  byId("food-rating-factors").innerHTML = rating.factors.map((factor) => {
    const { label, unit } = FOOD_RATING_FACTORS[factor.key];
    const value = factor.value === null ? appText("Not available") : foodRatingNumber(factor.value, unit);
    const points = rating.grade && factor.points !== null ? `<span>${factor.points} / ${factor.maxPoints} ${appText("points")}</span>` : "";
    return `<article class="analytics-stat"><span>${appText(label)}</span><strong>${value}</strong>${points}</article>`;
  }).join("");
  const coverage = Math.floor(rating.coverage * 100);
  byId("food-rating-coverage").innerHTML = [
    ["Calories from assessed foods", foodRatingNumber(coverage, "%")],
    ["Days with an assessed food", String(rating.assessableDays)],
    ["Assessed foods", `${rating.assessableFoods} / ${rating.foods}`],
    ["Days with food logged", String(rating.loggedDays)],
  ].map(([label, value]) => `<article class="analytics-stat"><span>${appText(label)}</span><strong>${value}</strong></article>`).join("");
}

function selectAnalyticsView(view) {
  analyticsView = view;
  for (const name of ["standard", "ultra", "weight", "rating"]) {
    const active = name === view;
    byId(`analytics-${name}-view`).hidden = !active;
    const button = byId(`analytics-${name}-button`);
    button.classList.toggle("active", active);
    button.setAttribute("aria-pressed", String(active));
  }
  if (view === "ultra") renderUltra();
  if (view === "weight") renderWeightProgress();
  if (view === "rating") renderFoodRating();
}

function formatWeight(weight, signed = false) {
  return Number.isFinite(weight)
    ? `${weight.toLocaleString(appLocale(), { maximumFractionDigits: 1, signDisplay: signed ? "exceptZero" : "auto" })} kg`
    : "—";
}

function renderWeightProgress() {
  const { weights, current, target, change, remaining, loggedDays, daysOver, averageDelta } =
    window.MacroMateGoalTargets.weightGoalProgress(state.profile, state.date, allFoodEntries(), state.goals.calories);
  const stats = (items) => items.map(([label, value]) =>
    `<article class="analytics-stat"><span>${appText(label)}</span><strong>${value}</strong></article>`).join("");
  byId("weight-progress-summary").innerHTML = stats([
    ["Current weight", formatWeight(current)],
    ["Target weight", formatWeight(target)],
    ["Change since first weigh-in", formatWeight(change, true)],
    ["Change needed to reach target", formatWeight(remaining, true)],
  ]);
  byId("weight-calorie-summary").innerHTML = !hasPlus() ? plusLockedNote("The calorie comparison is part of Plus.") : stats([
    ["Days with food logged", fmt(loggedDays)],
    ["Days over calorie goal", loggedDays ? fmt(daysOver) : "—"],
    ["Average daily difference from goal", averageDelta === null ? "—"
      : `${Math.round(averageDelta).toLocaleString(appLocale(), { signDisplay: "exceptZero" })} kcal`],
  ]);
  byId("weight-history-details").hidden = !weights.length;
  byId("weight-history-list").innerHTML = weights.slice().reverse().map(([date, weight]) =>
    `<li>${dateLabel(dateFromKey(date), { dateStyle: "medium" })} · ${formatWeight(weight)}</li>`).join("");
  const chart = byId("weight-progress-chart");
  if (!weights.length) {
    chart.textContent = appText("Log your first weigh-in to start the chart.");
    return;
  }
  const [lowest, highest] = weights.reduce(([low, high], [, weight]) =>
    [Math.min(low, weight), Math.max(high, weight)], [Infinity, -Infinity]);
  const padding = Math.max(0.25, (highest - lowest) * 0.15);
  const step = [0.25, 0.5, 1, 2, 5, 10, 20, 25, 50, 100, 200]
    .find((size) => size >= (highest - lowest + 2 * padding) / 5);
  const low = Math.floor((lowest - padding) / step) * step;
  const high = Math.ceil((highest + padding) / step) * step;
  const ticks = Array.from({ length: (high - low) / step + 1 }, (_, index) => low + index * step);
  const position = (weight) => (weight - low) / (high - low) * 100;
  const level = (weight) => `--weight-level:${position(weight)}%`;
  const targetVisible = target !== null && target >= low && target <= high;
  const startMarker = `<svg class="weight-start-arrow" viewBox="0 0 22 12" aria-hidden="true"><path d="M1 6h19m-5-4 5 4-5 4"/></svg>`;
  const chartLabel = escapeHtml(appText("Weight history chart"));
  chart.innerHTML = `<ul class="weight-chart-key" id="weight-chart-key">
      <li>${startMarker}<span>${appText("Starting weight")}: <strong>${formatWeight(weights[0][1])}</strong></span></li>
      ${target === null ? "" : `<li>${targetVisible ? '<span class="weight-key-target" aria-hidden="true"></span>' : ""}<span>${appText("Target weight")}: <strong>${formatWeight(target)}</strong>${targetVisible ? "" : ` (${appText("outside chart range")})`}</span></li>`}
    </ul>
    <p class="weight-chart-note" id="weight-chart-scale">${appText("The scale zooms in on logged weights. The solid line connects weigh-ins; exact values are under View weigh-ins.")}</p>
    <div class="weight-chart-frame">
      <div class="weight-chart-axis" aria-hidden="true">${ticks.map((tick) =>
        `<span style="${level(tick)}">${tick.toLocaleString(appLocale(), { maximumFractionDigits: 2 })}</span>`).join("")}</div>
      <div class="weight-chart-scroll" role="region" aria-label="${chartLabel}" aria-describedby="weight-chart-key weight-chart-scale"${weights.length > 3 ? ' tabindex="0"' : ""}>
        <div class="weight-chart" style="--weight-count:${weights.length}" aria-hidden="true">
          <div class="weight-chart-grid">${ticks.map((tick) =>
            `<span class="weight-grid-line${tick === low ? " weight-baseline" : ""}" style="${level(tick)}"></span>`).join("")}</div>
          ${weights.map(([date, weight], index) => {
            const day = dateFromKey(date);
            const reading = formatWeight(weight);
            const title = escapeHtml(`${dateLabel(day, { dateStyle: "medium" })} · ${reading}`);
            const next = weights[index + 1];
            const trend = next ? `<svg class="weight-trend" viewBox="0 0 100 100" preserveAspectRatio="none"><line x1="0" y1="${100 - position(weight)}" x2="100" y2="${100 - position(next[1])}" vector-effect="non-scaling-stroke"/></svg>` : "";
            return `<div class="weight-column" style="${level(weight)}" title="${title}">
              <div class="weight-bar-track"><span class="weight-bar"></span>${trend}${index === 0 ? startMarker : ""}</div>
              <div class="weight-reading"><span>${dateLabel(day, { month: "short", day: "numeric" })}</span><strong>${reading}</strong></div>
            </div>`;
          }).join("")}
          ${targetVisible ? `<div class="weight-target-track"><span class="weight-target-line" style="${level(target)}"></span></div>` : ""}
        </div>
      </div>
    </div>`;
}

function buildChatGPTSummary() {
  const profile = state.profile || {};
  const age = profile.birthDate ? calculateAgeFromBirthDate(profile.birthDate) : profile.age;
  const value = (item) => item === undefined || item === null || item === "" ? "not recorded" : String(item);
  const number = (item) => {
    if (typeof item !== "number" && (typeof item !== "string" || !item.trim())) return null;
    const parsed = Number(item);
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
  };
  const quantity = (item) => {
    const parsed = number(item);
    if (parsed === null) return "unknown";
    if (parsed > 0 && parsed < 0.005) return "<0.01";
    return parsed.toLocaleString("en-US", { maximumFractionDigits: 2 });
  };
  const labels = {
    sedentary: "less than once a week", light: "1–2 times a week", moderate: "3–4 times a week", high: "5 or more times a week",
    general: "no structured training", endurance: "endurance", strength: "strength training", sports: "sports",
    maintain: "maintain weight", lose: "lose weight", gain: "gain weight", unspecified: "unspecified",
  };
  const describe = (item) => labels[item] || value(item);
  const allergies = Array.isArray(profile.allergies)
    ? (profile.allergies.length ? profile.allergies.map((id) => ALLERGENS.find((item) => item.id === id)?.label || id).join(", ") : "none selected")
    : "not recorded";
  const metrics = [["calories", "kcal"], ["protein", "g protein"], ["carbs", "g carbs"], ["fat", "g fat"]];
  const lines = [
    "Please assess my nutrition and give practical, general guidance, not a medical diagnosis.",
    "Today's log may be incomplete. Missing values are unknown, not zero. Allergy and protein-quality data may be incomplete; never assume a food is safe from missing information.",
    "",
    "PROFILE",
    `Age: ${value(age)}; date of birth: ${value(profile.birthDate)}; sex used for estimates: ${describe(profile.sex)}.`,
    `Height: ${quantity(profile.heightCm)} cm; weight: ${quantity(profile.weightKg)} kg.`,
    `Training frequency: ${describe(profile.activityLevel)}; training: ${describe(profile.trainingType)}; ${Number.isFinite(profile.targetWeightKg)
      ? `target weight: ${quantity(profile.targetWeightKg)} kg` : `goal: ${describe(profile.weightGoal)}`}.`,
    `Selected allergies: ${allergies}.`,
    "",
    "DAILY GOALS",
    metrics.map(([key, unit]) => `${quantity(state.goals[key])} ${unit}`).join(" | "),
    "",
  ];
  let entries = allFoodEntries();
  if (summaryScope === "lifetime") {
    const dated = entries.filter((entry) => validSummaryDate(entry.date));
    const dates = new Set(dated.map((entry) => entry.date));
    lines.push("LIFETIME STATISTICS (all available history)",
      `Food entries: ${entries.length}; logged days with a valid date: ${dates.size}.`);
    const undatedCount = entries.length - dated.length;
    if (undatedCount) lines.push(`${undatedCount} ${undatedCount === 1 ? "entry has" : "entries have"} no valid date and ${undatedCount === 1 ? "is" : "are"} included in the totals.`);
    if (!entries.length) lines.push("No food logged.");
    else lines.push(`Total: ${nutritionTotals(entries)}`);
    return lines.join("\n");
  }
  const end = summaryScope === "custom" ? byId("summary-end").value : state.date;
  const weekStart = dateFromKey(state.date);
  weekStart.setDate(weekStart.getDate() - 6);
  const start = summaryScope === "custom" ? byId("summary-start").value
    : summaryScope === "today-ultra" ? state.date : keyFromDate(weekStart);
  entries = entries.filter((entry) => validSummaryDate(entry.date) && entry.date >= start && entry.date <= end);
  lines.push(`FOOD LOG (${start} to ${end}, inclusive)`);
  const byDate = new Map();
  for (const entry of entries) {
    const date = entry.date;
    if (!byDate.has(date)) byDate.set(date, []);
    byDate.get(date).push(entry);
  }
  if (!byDate.size) lines.push("No food logged.");
  function nutritionTotals(foodEntries) {
    return metrics.map(([key, unit]) => {
      const amounts = foodEntries.map((entry) => number(entry[key]));
      const recorded = amounts.filter((amount) => amount !== null);
      if (!recorded.length) return `unknown ${unit}`;
      const total = recorded.reduce((sum, amount) => sum + amount, 0);
      return `${quantity(total)} ${unit}${recorded.length < foodEntries.length ? " (partial)" : ""}`;
    }).join(" | ");
  }
  for (const [date, dayEntries] of [...byDate.entries()].sort(([a], [b]) => a.localeCompare(b))) {
    lines.push("", `${date}${date === state.date ? " (today; log may be incomplete)" : ""}`, `Daily total: ${nutritionTotals(dayEntries)}`);
    for (const entry of dayEntries) {
      const name = value(entry.name);
      const brand = entry.brand ? ` (${entry.brand})` : "";
      const portion = number(entry.amount) === null ? "amount unknown" : `${quantity(entry.amount)} ${entry.unit || "(unit not recorded)"}`;
      const nutrition = metrics.map(([key, unit]) => `${quantity(entry[key])} ${unit}`).join(" | ");
      lines.push(`- ${name}${brand}, ${portion}: ${nutrition}`);
      if (entry.ingredients) lines.push(`  Ingredients: ${entry.ingredients}`);
      if (Array.isArray(entry.allergenTags) && entry.allergenTags.length) lines.push(`  Declared allergen tags: ${entry.allergenTags.join(", ")}`);
      if (Array.isArray(entry.traceTags) && entry.traceTags.length) lines.push(`  Possible trace tags: ${entry.traceTags.join(", ")}`);
      if (entry.barcode) lines.push(`  Barcode: ${entry.barcode}`);
      if (entry.proteinQualityOverride && entry.proteinQualityOverride !== "auto") lines.push(`  Protein-quality override: ${entry.proteinQualityOverride}`);
    }
  }
  if (summaryScope === "today-ultra") {
    const references = driReferences(profile);
    lines.push("", "TODAY ULTRA MACROS",
      "% DRI compares known amounts with the mean of EU and Nordic adult references, not an official target.",
      "Additional nutrients use saved Open Food Facts or USDA product details. Older, custom, or edited foods may be missing; missing values are unknown, not zero.");
    for (const item of currentUltraTotals()) {
      const percent = driText(item, references);
      lines.push(`${item.label}: ${ultraValue(item)}; ${item.covered} of ${item.count} foods have data.${percent ? ` ${percent} (100 % DRI equals ${driReferenceText(item, references, "en-US")})` : ""}`);
    }
  }
  return lines.join("\n");
}

function clearSummaryPreview() {
  if (!summaryScope) return;
  summaryScope = summaryUltraSignature = null;
  summaryValid = false;
  byId("analytics-copy-fallback").value = "";
  byId("analytics-copy-status").textContent = "";
  byId("summary-start").value = byId("summary-end").value = "";
  byId("summary-result").hidden = byId("summary-dates").hidden = byId("summary-ultra-controls").hidden = true;
  for (const button of document.querySelectorAll("[data-summary-scope][aria-pressed=true]")) {
    button.classList.remove("active");
    button.setAttribute("aria-pressed", "false");
  }
}

function refreshChatGPTSummary() {
  if (!summaryScope) return;
  const start = byId("summary-start").value;
  const end = byId("summary-end").value;
  summaryValid = summaryScope !== "custom" || (validSummaryDate(start) && validSummaryDate(end) && start <= end);
  byId("copy-analytics-summary").setAttribute("aria-disabled", String(!summaryValid));
  if (!summaryValid) {
    byId("analytics-copy-fallback").value = "";
    byId("analytics-copy-status").textContent = "Choose valid dates with the start on or before the end.";
    return;
  }
  byId("analytics-copy-fallback").value = buildChatGPTSummary();
  byId("analytics-copy-status").textContent = "";
  if (summaryScope === "today-ultra") summaryUltraSignature = ultraSignature();
}

function renderAnalytics() {
  renderWeeklyTrend();
  const entries = allFoodEntries();
  const today = dateFromKey(state.date) || new Date();
  const todayKey = keyFromDate(today);
  const validDates = entries.map((entry) => dateFromKey(entry.date)).filter((date) => date && date <= today);
  const earliest = validDates.length
    ? new Date(Math.min(...validDates.map((date) => date.getTime())))
    : today;
  const createdAt = currentUser?.created_at ? new Date(currentUser.created_at) : null;
  const accountStart = createdAt && !Number.isNaN(createdAt.getTime()) && createdAt <= new Date()
    ? createdAt : earliest;
  const firstDay = new Date(accountStart.getFullYear(), accountStart.getMonth(), accountStart.getDate());
  const end = today;
  const daysBack = analyticsRange === "week" ? 6 : 29;
  const rollingStart = new Date(end.getFullYear(), end.getMonth(), end.getDate() - daysBack);
  const start = analyticsRange === "lifetime"
    ? firstDay
    : new Date(Math.max(firstDay.getTime(), rollingStart.getTime()));
  const endKey = keyFromDate(end);
  const totalsByDate = new Map();
  for (const entry of entries) {
    const date = dateFromKey(entry.date);
    if (!date || date < start || entry.date > endKey) continue;
    const totals = totalsByDate.get(entry.date) || { calories: 0, protein: 0, carbs: 0, fat: 0 };
    for (const key of ["calories", ...MACROS]) totals[key] += Number(entry[key]) || 0;
    totalsByDate.set(entry.date, totals);
  }

  const loggedDays = [...totalsByDate.entries()].sort(([a], [b]) => a.localeCompare(b));
  const metrics = analyticsMetric === "all" ? Object.keys(ANALYTICS_METRICS) : [analyticsMetric];
  const goals = Object.fromEntries(metrics.map((key) => [key, Number(state.goals[key]) || DEFAULT_GOALS[key]]));
  const includesToday = loggedDays.some(([date]) => date === todayKey);
  const averageGoalFraction = loggedDays.length
    ? (loggedDays.length - (includesToday ? 1 - dayProgress() : 0)) / loggedDays.length : 0;
  const summaryHtml = metrics.map((key) => {
    const average = loggedDays.length ? loggedDays.reduce((sum, [, totals]) => sum + totals[key], 0) / loggedDays.length : 0;
    const delta = averageGoalFraction > 0 ? Math.round((average / (goals[key] * averageGoalFraction) - 1) * 100) : null;
    const targetLabel = includesToday ? "expected pace" : "goal";
    const deltaLabel = !loggedDays.length ? "No logs yet" : delta === null ? "Today's expected goal starts at 07:00" : delta === 0 ? `At ${targetLabel}` : `${delta > 0 ? "+" : ""}${delta}% ${delta > 0 ? "over" : "under"} ${targetLabel}`;
    return `<article class="analytics-stat"><span>${ANALYTICS_METRICS[key].label} average per logged day</span><strong>${loggedDays.length ? `${fmt(average)} ${ANALYTICS_METRICS[key].unit}` : "—"}</strong><span>${deltaLabel}</span></article>`;
  }).join("") + `<article class="analytics-stat"><span>Days with food logged</span><strong>${loggedDays.length}</strong></article>`;
  if (byId("analytics-summary").innerHTML !== summaryHtml) byId("analytics-summary").innerHTML = summaryHtml;

  let chartRecords;
  let chartTitle;
  if (analyticsRange === "lifetime") {
    const recordsByMonth = new Map();
    const firstMonth = new Date(start.getFullYear(), start.getMonth(), 1);
    for (let month = new Date(firstMonth); month <= today; month.setMonth(month.getMonth() + 1)) {
      const monthKey = `${month.getFullYear()}-${String(month.getMonth() + 1).padStart(2, "0")}`;
      recordsByMonth.set(monthKey, { totals: Object.fromEntries(metrics.map((key) => [key, 0])), days: 0 });
    }
    for (const [date, totals] of loggedDays) {
      const key = date.slice(0, 7);
      const record = recordsByMonth.get(key);
      if (record) {
        for (const key of metrics) record.totals[key] += totals[key];
        record.days += 1;
      }
    }
    chartRecords = [...recordsByMonth].map(([key, record]) => ({
      label: dateLabel(new Date(`${key}-01T12:00:00`), { month: "short", year: "2-digit" }),
      percents: record.days ? Object.fromEntries(metrics.map((metric) => [metric, record.totals[metric] / record.days / goals[metric] * 100])) : null,
      detail: record.days ? `${record.days} logged day${record.days === 1 ? "" : "s"}` : "No food logged",
    }));
    chartTitle = `Monthly average ${analyticsMetric === "all" ? "nutrition" : ANALYTICS_METRICS[analyticsMetric].label.toLowerCase()}`;
  } else {
    chartRecords = [];
    for (let date = new Date(start); date <= end; date.setDate(date.getDate() + 1)) {
      const key = keyFromDate(date);
      const totals = totalsByDate.get(key);
      chartRecords.push({
        label: key === todayKey ? "Today" : analyticsRange === "week"
          ? dateLabel(date, { weekday: "short" })
          : dateLabel(date, { day: "numeric" }),
        percents: totals ? Object.fromEntries(metrics.map((metric) => [metric, totals[metric] / goals[metric] * 100])) : null,
        detail: dateLabel(date, { month: "short", day: "numeric" }),
        goalPercent: key === todayKey ? dayProgress() * 100 : 100,
        isToday: key === todayKey,
      });
    }
    chartTitle = `Daily ${analyticsMetric === "all" ? "nutrition" : ANALYTICS_METRICS[analyticsMetric].label.toLowerCase()}`;
  }

  byId("analytics-chart-title").textContent = chartTitle;
  const chart = byId("analytics-chart");
  {
    const maximum = Math.max(120, Math.ceil(Math.max(0, ...chartRecords.flatMap((record) => Object.values(record.percents || {}))) / 20) * 20);
    chart.innerHTML = chartRecords.map((record) => {
      const detail = record.percents ? metrics.map((key) => `${ANALYTICS_METRICS[key].label}: ${Math.round(record.percents[key])}%`).join(", ") : "no log";
      const goalPercent = record.goalPercent ?? 100;
      const goalPosition = Math.min(100, (goalPercent / maximum) * 100);
      const goalLabel = record.isToday ? `expected by now: ${Math.round(goalPercent)}% of daily goal` : "daily goal: 100%";
      const bars = metrics.map((key) => {
        const percent = record.percents?.[key];
        const height = percent === undefined ? 0 : Math.min(100, percent / maximum * 100);
        return `<span class="chart-bar chart-bar-${key}" style="height:${height}%" title="${ANALYTICS_METRICS[key].label}: ${percent === undefined ? "no log" : `${Math.round(percent)}% of goal`}"></span>`;
      }).join("");
      return `<div class="chart-column" title="${record.detail}: ${detail}; ${goalLabel}">
        <span class="chart-value">${record.percents ? (metrics.length === 1 ? `${Math.round(record.percents[metrics[0]])}%` : "") : "—"}</span>
        <div class="chart-plot"><span class="chart-goal-line" style="bottom:${goalPosition}%"></span><span class="chart-bars">${bars}</span></div>
        <span class="chart-label">${record.label}</span>
      </div>`;
    }).join("");
    const accessibleRecords = chartRecords.map((record) => {
      const description = record.percents
        ? metrics.map((key) => `${ANALYTICS_METRICS[key].label} ${Math.round(record.percents[key])}%`).join(", ")
        : "no log";
      const goal = record.isToday ? `, expected by now ${Math.round(record.goalPercent)}% of daily goal` : "";
      return `${record.label}: ${description}${goal}`;
    }).join("; ");
    chart.setAttribute("aria-label", `${chartTitle}, percentages of current daily goal. Today's goal line shows expected progress by now. ${accessibleRecords}`);
  }

  const periodEntries = entries.filter((entry) => {
    const date = dateFromKey(entry.date);
    return date && date >= start && entry.date <= endKey;
  });
  const periodProtein = periodEntries.reduce((sum, entry) => sum + (Number(entry.protein) || 0), 0);
  const lowerQualityProtein = periodEntries.reduce((sum, entry) => {
    const estimate = window.MacroTrackerProteinQuality.estimateProteinQuality({
      name: entry.name,
      brand: entry.brand,
      ingredients: entry.ingredients,
      barcode: entry.barcode,
      override: entry.proteinQualityOverride,
    });
    return sum + (estimate.quality === "low" ? Number(entry.protein) || 0 : 0);
  }, 0);
  const lowQualityPercent = periodProtein ? Math.round((lowerQualityProtein / periodProtein) * 100) : 0;
  byId("analytics-quality").innerHTML = `<strong>Protein source estimate</strong><span>${fmt(lowerQualityProtein)} g flagged as potentially lower-quality (${lowQualityPercent}% of logged protein).</span>`;
}

async function copyAnalyticsSummary(event) {
  if (!summaryValid) {
    event?.preventDefault();
    return;
  }
  const fallback = byId("analytics-copy-fallback");
  const status = byId("analytics-copy-status");
  try {
    const clipboard = globalThis.navigator?.clipboard;
    if (!clipboard?.writeText) throw new Error("Clipboard access is unavailable.");
    await clipboard.writeText(fallback.value);
    status.textContent = "Summary copied. Paste it into ChatGPT if you want to share it.";
  } catch {
    fallback.focus();
    fallback.select();
    status.textContent = "Clipboard access is unavailable. Copy the selected summary manually, then paste it into ChatGPT.";
  }
}

const PACE_START_HOUR = 7;
const PACE_END_HOUR = 22;

function dayProgress(now = new Date()) {
  const hour = now.getHours() + now.getMinutes() / 60;
  return Math.min(1, Math.max(0, (hour - PACE_START_HOUR) / (PACE_END_HOUR - PACE_START_HOUR)));
}

function paceText(total, goal, unit) {
  const expected = goal * dayProgress();
  const diff = Math.round(total - expected);
  if (dayProgress() >= 1) return total >= goal * 0.95 ? "Goal reached for the day" : `${fmt(goal - total)} ${unit} short of goal`;
  if (Math.abs(diff) <= goal * 0.08) return `On pace (about ${fmt(expected)} ${unit} expected by now)`;
  return diff > 0
    ? `Ahead of pace by ${fmt(diff)} ${unit} (${fmt(expected)} expected by now)`
    : `Behind pace by ${fmt(-diff)} ${unit} (${fmt(expected)} expected by now)`;
}

function renderWeeklyTrend() {
  const trend = window.MacroTrackerMealTools.weeklyTrend(allFoodEntries(), state.goals, state.date);
  const formatAverage = (value, unit) => value === null ? "—" : `${fmt(value)} ${unit}`;
  const caloriesChange = trend.caloriesAverage !== null && trend.previousCaloriesAverage !== null
    ? ` · ${trend.caloriesAverage > trend.previousCaloriesAverage ? "+" : ""}${fmt(trend.caloriesAverage - trend.previousCaloriesAverage)} kcal vs previous week`
    : "";
  byId("weekly-trend-summary").textContent = `${trend.loggedDays}/7 days logged · average ${formatAverage(trend.caloriesAverage, "kcal")} and ${formatAverage(trend.proteinAverage, "g protein")}${caloriesChange}`;
  const goal = trend.calorieGoal || 1;
  byId("weekly-trend-chart").innerHTML = trend.days.map((day) => {
    const height = day.logged ? Math.max(3, Math.min(100, day.calories / goal * 100)) : 0;
    const label = dateLabel(new Date(`${day.date}T12:00:00`), { weekday: "short" });
    const title = `${label}, ${day.logged ? `${fmt(day.calories)} kcal, ${fmt(day.protein)} g protein` : "no food logged"}`;
    return `<div class="weekly-trend-day" title="${escapeHtml(title)}"><span class="weekly-trend-value">${day.logged ? fmt(day.calories) : "—"}</span><span class="weekly-trend-track"><i style="--trend-height:${height}%"></i></span><span>${escapeHtml(label)}</span></div>`;
  }).join("");
}

function renderPace(totals) {
  const units = { calories: "kcal", protein: "g", carbs: "g", fat: "g" };
  const progress = dayProgress();
  for (const key of Object.keys(units)) {
    const goal = Number(state.goals[key]) || DEFAULT_GOALS[key];
    const el = byId(`${key}-pace`);
    if (el) el.textContent = paceText(totals[key], goal, units[key]);
    const marker = byId(`${key}-pace-marker`);
    if (marker) {
      marker.style.left = `${progress * 100}%`;
      marker.title = `${fmt(goal * progress)} ${units[key]} expected by now`;
    }
  }
}

function renderAdvice() {
  const progress = dayProgress();
  const metrics = Object.keys(ANALYTICS_METRICS);
  const totals = Object.fromEntries(metrics.map((key) => [key, state.entries.reduce((sum, entry) => sum + (Number(entry[key]) || 0), 0)]));
  const behind = metrics.filter((key) => {
    const goal = Number(state.goals[key]) || DEFAULT_GOALS[key];
    return goal * progress - totals[key] > goal * 0.08;
  });
  const calorieGoal = Number(state.goals.calories) || DEFAULT_GOALS.calories;
  let headline = "On track";
  let emoji = "✅";
  let text = "Your logged nutrients are on pace for today.";
  if (!state.entries.length) {
    headline = "No food logged";
    emoji = "📝";
    text = "Nothing logged yet today. Add a meal to get advice.";
  } else if (behind.length) {
    headline = behind.includes("calories") ? "Starvmaxing" : "Behind pace";
    emoji = "🥗";
    text = `${behind.map((key) => {
      const goal = Number(state.goals[key]) || DEFAULT_GOALS[key];
      return `${ANALYTICS_METRICS[key].label}: ${fmt(goal * progress - totals[key])} ${ANALYTICS_METRICS[key].unit} behind`;
    }).join("; ")}. You can catch up throughout the day.`;
  } else if (totals.calories > calorieGoal * 1.1) {
    headline = "Fatmaxing";
    emoji = "🍔📈";
    text = `Calories are ${fmt(totals.calories - calorieGoal)} kcal above today's goal.`;
  }
  const adviceHtml = `<strong>${emoji} ${headline}</strong><span>${text}</span>`;
  if (byId("analytics-advice").innerHTML !== adviceHtml) byId("analytics-advice").innerHTML = adviceHtml;
}

function render() {
  applyCountryLanguage();
  rewards?.render();
  achievements?.render();
  renderMeals();
  if (unreadableStorageKeys.has(activeStorageKey)) {
    const warning = byId("storage-error");
    warning.hidden = false;
    warning.textContent = "Saved data could not be read or migrated. The original data has not been overwritten. Contact support before changing or reloading this device.";
  }
  refreshAgeAdjustedGoals();
  if (analyticsView === "weight") renderWeightProgress();
  if (analyticsView === "rating") renderFoodRating();
  renderTodayFoodRating();
  renderAdvice();
  const date = new Date(`${state.date}T12:00:00`);
  byId("today-label").textContent = `Today, ${dateLabel(date, { month: "short", day: "numeric" })}`;
  byId("date-full").textContent = dateLabel(date, { weekday: "short", month: "short", day: "numeric" });

  const totals = state.entries.reduce((sum, entry) => {
    for (const key of ["calories", ...MACROS]) sum[key] += Number(entry[key]) || 0;
    return sum;
  }, { calories: 0, protein: 0, carbs: 0, fat: 0 });
  const proteinGoalReached = totals.protein >= (Number(state.goals.protein) || DEFAULT_GOALS.protein);
  byId("goal-glow").hidden = !proteinGoalReached;
  byId("goal-arm-under").hidden = proteinGoalReached;
  byId("goal-arm-met").hidden = !proteinGoalReached;
  byId("goal-arm").setAttribute("aria-label", appText(proteinGoalReached ? "Daily protein goal reached" : "Daily protein goal not yet reached"));
  const lowerQualityProtein = state.entries.reduce((sum, entry) => {
    const estimate = window.MacroTrackerProteinQuality.estimateProteinQuality({
      name: entry.name,
      brand: entry.brand,
      ingredients: entry.ingredients,
      barcode: entry.barcode,
      override: entry.proteinQualityOverride,
    });
    return sum + (estimate.quality === "low" ? Number(entry.protein) || 0 : 0);
  }, 0);

  renderPace(totals);

  for (const key of ["calories", ...MACROS]) {
    const goal = Number(state.goals[key]) || DEFAULT_GOALS[key];
    const total = totals[key];
    const percent = Math.min(100, (total / goal) * 100);
    byId(`${key}-total`).textContent = fmt(total);
    byId(`${key}-goal`).textContent = fmt(goal);
    byId(`${key}-bar`).style.width = `${percent}%`;
    if (key === "protein") {
      const totalPercent = total > 0 ? Math.min(100, percent) : 0;
      const lowPercent = total > 0 ? Math.min(totalPercent, (lowerQualityProtein / total) * totalPercent) : 0;
      byId("protein-low-quality-bar").style.width = `${lowPercent}%`;
      byId("protein-bar").style.width = `${Math.max(0, totalPercent - lowPercent)}%`;
      byId("protein-quality-summary").textContent = `${fmt(lowerQualityProtein)} g estimated lower-quality protein`;
    }
    const progress = byId(`${key}-progress`);
    progress.setAttribute("aria-valuemax", String(goal));
    progress.setAttribute("aria-valuenow", String(Math.round(total)));
    if (key === "calories") byId("calories-remaining").textContent = fmt(Math.max(0, goal - total));
  }

  byId("food-count").textContent = `${state.entries.length} ${state.entries.length === 1 ? "item" : "items"}`;
  const list = byId("food-list");
  if (!state.entries.length) {
    list.innerHTML = `<div class="empty-state"><span class="empty-icon" aria-hidden="true">＋</span><strong>Nothing on your plate just yet</strong><p>Add your first food to start tracking today's nutrition.</p><p>${appText("A new day starts at midnight. Earlier foods are in ChatGPT under Last 7 days.")}</p></div>`;
    renderAnalytics();
    renderUltra();
    if (summaryScope === "today-ultra" && summaryUltraSignature !== ultraSignature()) refreshChatGPTSummary();
    return;
  }

  const favorites = mealCollections().favorites;
  list.replaceChildren(...state.entries.map((entry) => {
    const row = document.createElement("div");
    row.className = "food-entry";
    const isFavorite = isFavoriteEntry(entry, favorites);
    const unit = entry.unit === "portion" ? appText("portions") : entry.unit === "ml" ? "ml" : "g";
    const amount = entry.unit === "portion" ? Number(entry.amount).toLocaleString(appLocale(), { maximumFractionDigits: 2 }) : fmt(entry.amount);
    const quality = window.MacroTrackerProteinQuality.estimateProteinQuality({
      name: entry.name,
      brand: entry.brand,
      ingredients: entry.ingredients,
      barcode: entry.barcode,
      override: entry.proteinQualityOverride,
    });
    const selections = Array.isArray(state.profile?.allergies) ? state.profile.allergies : [];
    const assessment = assessAllergens(entry, selections);
    let badge = "";
    if (selections.length) {
      if (assessment.declared.length) badge += '<span class="allergen-badge allergen-badge-declared" title="Declared allergen match. Check the package.">Allergic</span>';
      if (assessment.possible.length) badge += '<span class="allergen-badge allergen-badge-possible" title="Possible ingredient or trace match. Check the package.">Possible allergen</span>';
    }
    row.innerHTML = `
      <div class="food-name"><strong data-user-content="true"></strong><span>${amount} ${unit}${entry.brand ? ` · ${escapeHtml(entry.brand)}` : ""}${quality.quality === "low" ? ` · <em class="quality-warning" title="${escapeHtml(quality.reason)}">Lower-quality protein estimate</em>` : quality.quality === "complete" ? ` · <em class="quality-complete" title="${escapeHtml(quality.reason)}">Complete protein source estimate</em>` : Number(entry.protein) > 0 ? ` · <em class="quality-unknown" title="${escapeHtml(quality.reason)}">Protein quality unknown</em>` : ""}</span>${badge}</div>
      <div class="food-stat"><strong>${fmt(entry.calories)}</strong><span>kcal</span></div>
      <div class="food-stat"><strong>${fmt(entry.protein)} g</strong><span>protein</span></div>
      <div class="food-stat"><strong>${fmt(entry.carbs)} g</strong><span>carbs</span></div>
      <div class="food-stat"><strong>${fmt(entry.fat)} g</strong><span>fat</span></div>
      <div class="food-actions">
        <button class="icon-button favorite-food${isFavorite ? " is-favorite" : ""}" type="button" aria-label="${escapeHtml(appText(isFavorite ? `Already saved as a favorite: ${entry.name}` : `Save ${entry.name} as a favorite`))}" aria-pressed="${isFavorite}" data-save-favorite="${escapeHtml(entry.id)}">★</button>
        <button class="icon-button edit-food" type="button" aria-label="Edit ${escapeHtml(entry.name)}" data-entry-id="${escapeHtml(entry.id)}">Edit</button>
        <button class="icon-button remove-food" type="button" aria-label="Remove ${escapeHtml(entry.name)}" data-entry-id="${escapeHtml(entry.id)}">×</button>
      </div>`;
    row.querySelector(".food-name strong").textContent = entry.name;
    return row;
  }));
  renderAnalytics();
  renderUltra();
  if (summaryScope === "today-ultra" && summaryUltraSignature !== ultraSignature()) refreshChatGPTSummary();
}

function isFavoriteEntry(entry, favorites) {
  return favorites.some((item) =>
    (entry.barcode && item.barcode === entry.barcode)
    || (item.name.toLocaleLowerCase() === entry.name.toLocaleLowerCase()
      && (item.brand || "").toLocaleLowerCase() === (entry.brand || "").toLocaleLowerCase()));
}

function escapeHtml(text) {
  return String(text).replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[char]);
}

function showModal(modal) {
  modals.forEach((item) => { item.hidden = item !== modal; });
  modalsWithUnsavedInput.delete(modal);
  updateModalViewport();
  modal.scrollTop = 0;
  modal.querySelector("input, button")?.focus();
}

function closeModal(modal) {
  modal.hidden = true;
  modalsWithUnsavedInput.delete(modal);
  if (modal === byId("rewards-modal")) byId("rewards-button").focus();
  if (modal === byId("scanner-modal")) stopCamera();
  if (modal === byId("food-modal")) foodSearchGeneration += 1;
  if (modal !== byId("plus-trial-modal")) showPlusTrialNotice();
}

// Backdrop taps and Escape must not discard typing or an unfinished password reset; the close button always works.
function modalHasUnsavedInput(modal) {
  if (modal === byId("settings-modal") && !byId("account-reset-panel").hidden) return true;
  return modalsWithUnsavedInput.has(modal);
}

function dismissModalFromBackdrop(modal) {
  if (modal === byId("allergen-alert-modal") || modalHasUnsavedInput(modal)) return;
  closeModal(modal);
}

function updateModalViewport() {
  const viewport = window.visualViewport;
  if (!viewport) return;
  for (const modal of modals) {
    modal.style.setProperty("--modal-viewport-top", `${viewport.offsetTop}px`);
    modal.style.setProperty("--modal-viewport-height", `${viewport.height}px`);
  }
}

function keepModalFieldVisible() {
  const modal = modals.find((item) => !item.hidden);
  const active = document.activeElement;
  if (modal && active && modal.contains(active) && active.matches("input, textarea, select")) {
    active.scrollIntoView({ block: "nearest", inline: "nearest" });
  }
}

function resetGoalsForm() {
  const form = byId("goals-form");
  for (const key of ["calories", ...MACROS]) {
    form.elements[key].value = state.goals[key];
    byId(`summary-${key}`).textContent = fmt(state.goals[key]);
  }
  byId("goals-fields").disabled = true;
  byId("goals-fields").hidden = true;
  byId("goals-summary").hidden = false;
  byId("change-goals").hidden = false;
  byId("goals-edit-actions").hidden = true;
}

function assessAllergens(product, selections) {
  const tags = Array.isArray(product.allergenTags) ? product.allergenTags : [];
  const traces = Array.isArray(product.traceTags) ? product.traceTags : [];
  const ingredients = typeof product.ingredients === "string" ? product.ingredients.normalize("NFC") : "";
  const traceStart = ingredients.search(/\b(may contain|might contain|traces? of|shared (?:equipment|facility))\b/i);
  const ingredientText = traceStart < 0 ? ingredients : ingredients.slice(0, traceStart);
  const traceText = traceStart < 0 ? "" : ingredients.slice(traceStart);
  const declared = [];
  const possible = [];
  for (const allergen of ALLERGENS) {
    if (!selections.includes(allergen.id)) continue;
    if (allergen.tags.some((tag) => tags.includes(tag))) declared.push(allergen.label);
    else if (allergen.tags.some((tag) => traces.includes(tag)) || allergen.words.test(traceText)
      || allergen.words.test(ingredientText) || SWEDISH_ALLERGEN_WORDS[allergen.id]?.test(ingredients)) possible.push(allergen.label);
  }
  return { declared, possible };
}

function showAddedAllergenAlert(product) {
  const selections = Array.isArray(state.profile?.allergies) ? state.profile.allergies : [];
  const assessment = assessAllergens(product, selections);
  if (!assessment.declared.length && !assessment.possible.length) return;
  const messages = [];
  if (assessment.declared.length) messages.push(`Declared allergens: ${assessment.declared.join(", ")}.`);
  if (assessment.possible.length) messages.push(`Possible allergen or trace: ${assessment.possible.join(", ")}.`);
  byId("allergen-alert-details").textContent = messages.join(" ");
  showModal(byId("allergen-alert-modal"));
}

function showToast(message) {
  const toast = byId("toast");
  toast.textContent = message;
  toast.classList.add("visible");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove("visible"), 2800);
}

function makeFoodEntry(product, amount) {
  const ratio = amount / (product.unit === "portion" ? 1 : 100);
  const entry = {
    id: crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`,
    date: state.date,
    name: product.name,
    brand: product.brand || "",
    ingredients: product.ingredients || "",
    allergenTags: Array.isArray(product.allergenTags) ? product.allergenTags.filter((tag) => typeof tag === "string") : null,
    traceTags: Array.isArray(product.traceTags) ? product.traceTags.filter((tag) => typeof tag === "string") : null,
    barcode: product.barcode || "",
    unit: product.unit || "g",
    proteinQualityOverride: product.proteinQualityOverride || "auto",
    ...(product.ultraNutrients ? { ultraNutrients: { ...product.ultraNutrients } } : {}),
    amount,
    calories: product.calories * ratio,
    protein: product.protein * ratio,
    carbs: product.carbs * ratio,
    fat: product.fat * ratio,
  };
  if (entry.ultraNutrients) entry.ultraBasis = ultraProductBasis(entry);
  if (currentUser) entry.rewardGoal = [];
  return entry;
}

function addEntry(product, amount) {
  rolloverDate();
  state.entries.unshift(makeFoodEntry(product, amount));
  const saved = saveState();
  render();
  return saved;
}

function mealCollections() {
  return window.MacroTrackerMealTools.normalizeCollections(state.profile);
}

function saveMealCollections(collections, log = null) {
  rolloverDate();
  const previousProfile = state.profile;
  const entry = log ? makeFoodEntry(log.product, log.amount) : null;
  const stored = state.profile?.mealTracker && typeof state.profile.mealTracker === "object" ? state.profile.mealTracker : {};
  state.profile = { ...(state.profile || {}), mealTracker: { ...stored, ...collections } };
  if (entry) state.entries.unshift(entry);
  if (!saveState()) {
    state.profile = previousProfile;
    if (entry) state.entries = state.entries.filter((item) => item.id !== entry.id);
    renderMeals();
    return false;
  }
  render();
  return true;
}

function mealFoodGroups() {
  const collections = mealCollections();
  const seen = new Set();
  const group = (label, items) => ({ label, items: items.filter((item) => item && !seen.has(item.id) && seen.add(item.id)) });
  const saved = (product) => {
    const normalized = window.MacroTrackerMealTools.normalizeProduct(product);
    return normalized && normalized.id ? { ...product, ...normalized } : null;
  };
  return [
    group("Product search", recipeSearchProducts.map((product, index) => {
      const normalized = window.MacroTrackerMealTools.normalizeProduct({ ...product, id: `search:${index}` });
      return normalized ? { ...normalized, defaultAmount: product.defaultAmount } : null;
    })),
    group("Favorites", collections.favorites.map(saved)),
    group("My barcode products", collections.products.map(saved)),
    group("Logged foods", state.entries.map((entry) => {
      const product = window.MacroTrackerMealTools.productFromEntry(entry);
      return product ? { ...product, id: `entry:${entry.id}` } : null;
    })),
  ];
}

function mealFoodOptions() {
  return mealFoodGroups().flatMap((group) => group.items);
}

function fillMealSelect(select, groups, emptyLabel, filter = "") {
  const previous = select.value;
  const query = filter.trim().toLocaleLowerCase();
  const visible = groups.map((group) => ({
    ...group,
    items: query && group.label !== "Product search"
      ? group.items.filter((item) => `${item.name} ${item.brand || ""}`.toLocaleLowerCase().includes(query))
      : group.items,
  })).filter((group) => group.items.length);
  select.replaceChildren();
  if (!visible.length) {
    const option = document.createElement("option");
    option.value = "";
    option.textContent = appText(query ? "No saved foods match. Search products instead." : emptyLabel);
    select.append(option);
    select.disabled = true;
    return;
  }
  select.disabled = false;
  for (const group of visible) {
    const optgroup = document.createElement("optgroup");
    optgroup.label = appText(group.label);
    for (const item of group.items) {
      const option = document.createElement("option");
      option.value = item.id;
      option.setAttribute("data-user-content", "true");
      option.textContent = `${item.name}${item.brand ? ` · ${item.brand}` : ""}`;
      optgroup.append(option);
    }
    select.append(optgroup);
  }
  if (visible.some((group) => group.items.some((item) => item.id === previous))) select.value = previous;
}

function updateRecipeAmountLabel() {
  const product = mealFoodOptions().find((item) => item.id === byId("recipe-food").value);
  const unit = product?.unit || "g";
  byId("recipe-amount-label").textContent = appText(unit === "portion" ? "Amount (portions)" : `Amount (${unit})`);
}

function mealPrepLines(prep) {
  const parts = [`${fmt(prep.perBox.calories)} kcal`, `${fmt(prep.perBox.protein)} g protein`];
  if (prep.boxWeight) parts.unshift(`${fmt(prep.boxWeight)} g`);
  return [`${prep.remaining} of ${prep.boxes} boxes left`, `${parts.join(" · ")} per box`];
}

function recipeEditFields(recipe) {
  const totals = window.MacroTrackerMealTools.recipeTotals(recipe);
  if (!totals) return null;
  if (recipeEdit?.mode === "choose") {
    return `<div class="recipe-edit-form recipe-edit-choices" data-recipe-id="${escapeHtml(recipe.id)}">
      <p class="form-note">Choose what to edit. Changing ingredients recalculates the recipe's nutrition totals.</p>
      <div class="account-actions">
        <button class="button button-secondary" type="button" data-meal-action="edit-recipe-mode" data-item-id="${escapeHtml(recipe.id)}" data-edit-mode="totals">Edit total macros</button>
        <button class="button button-secondary" type="button" data-meal-action="edit-recipe-mode" data-item-id="${escapeHtml(recipe.id)}" data-edit-mode="ingredients">Edit ingredients</button>
        <button class="text-button" type="button" data-meal-action="cancel-recipe-edit">Cancel</button>
      </div>
    </div>`;
  }
  if (recipeEdit?.mode === "ingredients") {
    const ingredients = Array.isArray(recipeEdit.ingredients) ? recipeEdit.ingredients : [];
    const groups = mealFoodGroups();
    const options = groups.map((group) => `<optgroup label="${escapeHtml(appText(group.label))}">${group.items.map((item) =>
      `<option value="${escapeHtml(item.id)}">${escapeHtml(`${item.name}${item.brand ? ` · ${item.brand}` : ""}`)}</option>`).join("")}</optgroup>`).join("");
    return `<form class="recipe-edit-form meal-form" data-recipe-id="${escapeHtml(recipe.id)}" data-mode="ingredients">
      <p class="form-note">Saving ingredient changes recalculates the recipe totals from its ingredients.</p>
      <ul class="recipe-edit-ingredient-list">${ingredients.map((ingredient, index) => {
        const unit = ingredient.food.unit === "portion" ? "portions" : ingredient.food.unit;
        return `<li><span data-user-content>${escapeHtml(ingredient.food.name)}</span>
          <label>Amount (${escapeHtml(unit)})<input name="ingredient-amount-${index}" data-recipe-ingredient-amount="${index}" type="text" inputmode="decimal" data-decimal min="0.01" max="5000" step="any" required value="${escapeHtml(ingredient.amount)}"></label>
          <button class="text-button" type="button" data-meal-action="remove-edit-ingredient" data-item-id="${index}">Remove</button></li>`;
      }).join("")}</ul>
      <div class="recipe-edit-add-ingredient">
        <label>Ingredient<select name="food" class="app-select">${options || `<option value="">${escapeHtml(appText("No saved foods match. Search products instead."))}</option>`}</select></label>
        <label>Amount<input name="new-ingredient-amount" type="text" inputmode="decimal" data-decimal min="0.01" max="5000" step="any" value="100"></label>
        <button class="button button-secondary" type="button" data-meal-action="add-edit-ingredient" data-item-id="${escapeHtml(recipe.id)}">Add ingredient</button>
      </div>
      <div class="account-actions">
        <button class="button button-primary" type="submit">Save ingredients</button>
        <button class="text-button" type="button" data-meal-action="cancel-recipe-edit">Cancel</button>
      </div>
    </form>`;
  }
  const draft = recipeEdit?.id === recipe.id ? recipeEdit.values : null;
  const value = (key, fallback) => escapeHtml(draft?.[key] ?? fallback);
  const rounded = (number) => number === null || number === undefined ? "" : String(Math.round(number * 10) / 10);
  return `<form class="recipe-edit-form meal-form" data-recipe-id="${escapeHtml(recipe.id)}" data-mode="totals">
      <button class="text-button recipe-edit-back" type="button" data-meal-action="back-to-recipe-edit-choices" data-item-id="${escapeHtml(recipe.id)}">Back to edit choices</button>
      <p class="form-note">Change the cooked totals if they differ from the ingredients, for example after water loss. Leave weight empty if unknown.</p>
      <div class="form-grid recipe-total-grid">
        <label>Total weight (g)<input name="weight" type="text" inputmode="decimal" data-decimal min="1" max="50000" step="any" value="${value("weight", rounded(totals.weight))}"></label>
        <label>Calories<input name="calories" type="text" inputmode="decimal" data-decimal min="0" max="100000" step="any" required value="${value("calories", rounded(totals.calories))}"></label>
        <label>Protein (g)<input name="protein" type="text" inputmode="decimal" data-decimal min="0" max="10000" step="any" required value="${value("protein", rounded(totals.protein))}"></label>
        <label>Carbs (g)<input name="carbs" type="text" inputmode="decimal" data-decimal min="0" max="10000" step="any" required value="${value("carbs", rounded(totals.carbs))}"></label>
        <label>Fat (g)<input name="fat" type="text" inputmode="decimal" data-decimal min="0" max="10000" step="any" required value="${value("fat", rounded(totals.fat))}"></label>
        <label>Servings<input name="servings" type="number" min="1" max="100" step="1" required value="${value("servings", recipe.servings)}"></label>
      </div>
      <div class="account-actions">
        <button class="button button-primary" type="submit">Save totals</button>
        <button class="button button-secondary" type="button" data-meal-action="reset-recipe-totals" data-item-id="${escapeHtml(recipe.id)}">Use ingredient totals</button>
        <button class="text-button" type="button" data-meal-action="cancel-recipe-edit">Cancel</button>
      </div>
      <div class="recipe-split">
        <label>Split into meal boxes<input name="boxes" type="number" min="1" max="${window.MacroTrackerMealTools.MAX_MEAL_BOXES}" step="1" value="${value("boxes", "3")}"></label>
        <button class="button button-secondary" type="button" data-meal-action="split-recipe" data-item-id="${escapeHtml(recipe.id)}">Create meal boxes</button>
      </div>
      <p class="form-note recipe-split-preview" data-split-preview></p>
    </form>`;
}

function recipeEditValues(form) {
  const values = Object.fromEntries(new FormData(form));
  const totals = { ...values };
  for (const key of ["weight", "calories", ...MACROS]) {
    if (key in totals) totals[key] = normalizeDecimalText(totals[key]);
  }
  return {
    totals: window.MacroTrackerMealTools.validTotals(totals),
    servings: Number(values.servings),
    boxes: Number(values.boxes),
    raw: values,
  };
}

function updateSplitPreview(form) {
  const preview = form.querySelector("[data-split-preview]");
  if (!preview) return;
  const { totals, boxes } = recipeEditValues(form);
  if (!totals || !Number.isInteger(boxes) || boxes < 1 || boxes > window.MacroTrackerMealTools.MAX_MEAL_BOXES) {
    preview.textContent = appText("Enter valid totals and a whole number of boxes.");
    return;
  }
  const parts = [`${fmt(totals.calories / boxes)} kcal`, `${fmt(totals.protein / boxes)} g protein`];
  if (totals.weight) parts.unshift(`${fmt(totals.weight / boxes)} g`);
  preview.textContent = `${boxes} × ${parts.join(" · ")}`;
}

function renderMeals() {
  const collections = mealCollections();
  byId("meal-favorites").innerHTML = collections.favorites.length
    ? collections.favorites.map((product) => `<div class="meal-item">
        <span><strong data-user-content>${escapeHtml(product.name)}</strong><small data-user-content>${escapeHtml(product.brand || "")}</small></span>
        <div><button class="button button-secondary" type="button" data-meal-action="add-favorite" data-item-id="${escapeHtml(product.id)}">Add today</button>
        <button class="text-button" type="button" data-meal-action="delete-favorite" data-item-id="${escapeHtml(product.id)}">Remove</button></div>
      </div>`).join("")
    : '<p class="meal-empty">No favorites yet. Star a food in today’s log to save it here.</p>';
  byId("meal-products").innerHTML = collections.products.length
    ? collections.products.map((product) => `<div class="meal-item">
        <span><strong data-user-content>${escapeHtml(product.name)}</strong><small data-user-content>${escapeHtml(product.brand || "")}${product.barcode ? ` · ${escapeHtml(product.barcode)}` : ""}</small></span>
        <div><button class="text-button" type="button" data-meal-action="favorite-product" data-item-id="${escapeHtml(product.id)}">Favorite</button>
        <button class="text-button" type="button" data-meal-action="delete-product" data-item-id="${escapeHtml(product.id)}">Remove</button></div>
      </div>`).join("")
    : '<p class="meal-empty">No private products saved yet.</p>';
  const recipes = collections.recipes.filter((recipe) => typeof recipe.id === "string" && typeof recipe.name === "string");
  if (recipeEdit && !recipes.some((recipe) => recipe.id === recipeEdit.id)) recipeEdit = null;
  const focused = recipeEdit && document.activeElement?.closest?.(".recipe-edit-form") ? document.activeElement : null;
  const focusName = focused?.name;
  const focusSelection = focused && typeof focused.selectionStart === "number" ? [focused.selectionStart, focused.selectionEnd] : null;
  byId("meal-recipes").innerHTML = recipes.length
    ? recipes.map((recipe) => {
      const serving = window.MacroTrackerMealTools.recipeServing(recipe);
      const totals = window.MacroTrackerMealTools.recipeTotals(recipe);
      if (!serving || !totals) return "";
      const editing = recipeEdit?.id === recipe.id;
      return `<div class="meal-recipe${editing ? " editing" : ""}"><div class="meal-item">
        <span><strong data-user-content>${escapeHtml(recipe.name)}</strong><small>${fmt(serving.calories)} kcal · ${fmt(serving.protein)} g protein per serving</small>
        <small>${totals.weight ? `${fmt(totals.weight)} g · ` : ""}${fmt(totals.calories)} kcal total${totals.custom ? " (edited)" : ""}</small></span>
        <div><button class="button button-secondary" type="button" data-meal-action="add-recipe" data-item-id="${escapeHtml(recipe.id)}">Add today</button>
        <button class="text-button" type="button" data-meal-action="edit-recipe" data-item-id="${escapeHtml(recipe.id)}" aria-expanded="${editing}">Edit</button>
        <button class="text-button" type="button" data-meal-action="delete-recipe" data-item-id="${escapeHtml(recipe.id)}">Remove</button></div>
      </div>${editing ? recipeEditFields(recipe) || "" : ""}</div>`;
    }).join("")
    : '<p class="meal-empty">Build a recipe from saved foods or today’s log.</p>';
  if (recipeEdit?.mode === "totals") byId("meal-recipes").querySelectorAll(".recipe-edit-form").forEach(updateSplitPreview);
  if (focusName) {
    const restored = byId("meal-recipes").querySelector(`.recipe-edit-form [name="${focusName}"]`);
    restored?.focus({ preventScroll: true });
    if (restored && focusSelection) {
      try {
        restored.setSelectionRange(...focusSelection);
      } catch (error) {
        // Number inputs do not support text selection.
      }
    }
  }
  const preps = collections.mealPreps.map(window.MacroTrackerMealTools.normalizeMealPrep).filter(Boolean);
  byId("meal-preps").innerHTML = preps.length
    ? preps.map((prep) => {
      const [left, detail] = mealPrepLines(prep);
      return `<div class="meal-item">
        <span><strong data-user-content>${escapeHtml(prep.name)}</strong><small>${escapeHtml(left)}</small><small>${escapeHtml(detail)}</small></span>
        <div><button class="button button-secondary" type="button" data-meal-action="eat-meal-prep" data-item-id="${escapeHtml(prep.id)}">Eat one box</button>
        <button class="text-button" type="button" data-meal-action="delete-meal-prep" data-item-id="${escapeHtml(prep.id)}">Discard</button></div>
      </div>`;
    }).join("")
    : '<p class="meal-empty">No meal boxes. Edit a recipe to split it into boxes.</p>';
  byId("recipe-draft-list").innerHTML = recipeDraft.map((ingredient, index) =>
    `<li><span data-user-content>${escapeHtml(ingredient.food.name)}</span> · ${fmt(ingredient.amount)} ${escapeHtml(ingredient.food.unit === "portion" ? "portion(s)" : ingredient.food.unit)}
      <button class="text-button" type="button" data-meal-action="remove-draft-ingredient" data-item-id="${index}">Remove</button></li>`).join("");
  fillMealSelect(byId("recipe-food"), mealFoodGroups(), "Save a favorite, product or log a food first", byId("recipe-search").value);
  updateRecipeAmountLabel();
}

async function searchRecipeProducts() {
  const query = byId("recipe-search").value.trim();
  const status = byId("recipe-search-status");
  const button = byId("recipe-product-search");
  const generation = ++recipeSearchGeneration;
  const isCurrent = () => generation === recipeSearchGeneration;
  if (query.length < 2) {
    status.textContent = appText("Enter at least two characters to search.");
    return;
  }
  button.disabled = true;
  try {
    const response = await fetchProductSearch(query, { isCurrent, onStatus: (message) => { status.textContent = appText(message); } });
    if (!response || !isCurrent()) return;
    recipeSearchProducts = response.products.slice(0, 10);
    status.textContent = appText(recipeSearchProducts.length
      ? "Products found. Choose one under Product search in the list."
      : "No Swedish-listed products with complete nutrition were found. Try another name or enter the food manually.");
    renderMeals();
    if (recipeSearchProducts.length) {
      const first = mealFoodOptions().find((item) => item.id.startsWith("search:"));
      if (first) {
        byId("recipe-food").value = first.id;
        byId("recipe-ingredient-form").elements.amount.value = String(first.defaultAmount || (first.unit === "portion" ? 1 : 100));
        updateRecipeAmountLabel();
      }
    }
  } catch (error) {
    if (!isCurrent()) return;
    console.error("Could not search products for a recipe:", error);
    status.textContent = appText(error.searchMessage || "Couldn't search or verify Swedish products. Check your connection or enter the food manually.");
  } finally {
    if (isCurrent()) button.disabled = false;
  }
}

function logMealPrepBox(id) {
  const collections = mealCollections();
  const result = window.MacroTrackerMealTools.consumeMealPrep(collections, id);
  if (!result) {
    showToast("This meal box is no longer available.");
    return false;
  }
  const { prep, remaining } = result;
  const product = prep.boxWeight
    ? { name: prep.name, unit: "g", ...Object.fromEntries(["calories", ...MACROS].map((key) => [key, prep.perBox[key] * 100 / prep.boxWeight])) }
    : { name: prep.name, unit: "portion", ...prep.perBox };
  state.profile = { ...(state.profile || {}), mealTracker: { ...(state.profile?.mealTracker || {}), ...result.collections } };
  if (!addEntry(product, prep.boxWeight || 1)) return false;
  showToast(remaining ? `${prep.name}: meal box logged. ${remaining} left.` : `${prep.name}: last meal box logged.`);
  return true;
}

function saveFavoriteFromEntry(entry) {
  const product = window.MacroTrackerMealTools.productFromEntry(entry);
  if (!product) {
    showToast("This food cannot be saved as a favorite because its serving details are incomplete.");
    return;
  }
  const collections = mealCollections();
  const duplicate = collections.favorites.some((item) =>
    (product.barcode && item.barcode === product.barcode)
    || (item.name.toLocaleLowerCase() === product.name.toLocaleLowerCase()
      && (item.brand || "").toLocaleLowerCase() === product.brand.toLocaleLowerCase()));
  if (duplicate) {
    showToast("That food is already in your favorites.");
    return;
  }
  collections.favorites.push({ ...product, id: crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}` });
  if (saveMealCollections(collections)) showToast(`${product.name} saved to favorites.`);
}

function addFavoriteToLog(product) {
  const amount = Number(product.defaultAmount) || (product.unit === "portion" ? 1 : 100);
  if (addEntry(product, amount)) showToast(`${product.name} added to today's log.`);
}

function addRecipeToLog(recipe) {
  const nutrition = window.MacroTrackerMealTools.recipeServing(recipe);
  if (!nutrition) {
    showToast("This recipe has invalid ingredients and cannot be added.");
    return;
  }
  if (addEntry({ name: recipe.name, unit: "portion", ...nutrition }, 1)) {
    showToast(`${recipe.name} added as one serving.`);
  }
}

function openAddFoodForm() {
  editingEntryId = null;
  resetFoodProductSearch();
  const form = byId("food-form");
  form.reset();
  setFoodFormMode(null);
  form.elements.amount.value = "100";
  byId("food-amount-label").textContent = "Amount (g)";
  byId("food-modal-title").textContent = "Add a food";
  byId("food-submit-button").textContent = "Add to today's log";
  resetFormError("food-form-error");
  showModal(byId("food-modal"));
}

function openEditFoodForm(entry) {
  editingEntryId = entry.id;
  resetFoodProductSearch();
  const form = byId("food-form");
  form.reset();
  setFoodFormMode("edit");
  form.elements.name.value = entry.name;
  form.elements.brand.value = entry.brand || "";
  form.elements.ingredients.value = entry.ingredients || "";
  form.elements.proteinQuality.value = entry.proteinQualityOverride || "auto";
  form.elements.amount.value = entry.amount;
  setFoodFormUnit(["ml", "portion"].includes(entry.unit) ? entry.unit : "g");
  const basis = foodFormUnit === "portion" ? 1 : 100;
  for (const key of ["calories", ...MACROS]) {
    form.elements[key].value = (Number(entry[key]) * basis / Number(entry.amount)).toFixed(1);
  }
  byId("food-modal-title").textContent = "Edit food";
  byId("food-submit-button").textContent = "Save changes";
  resetFormError("food-form-error");
  showModal(byId("food-modal"));
}

function updateFoodEntry(entry, product, amount) {
  const basis = product.unit === "portion" ? 1 : 100;
  const updated = {
    ...entry,
    name: product.name,
    brand: product.brand,
    ingredients: product.ingredients,
    proteinQualityOverride: product.proteinQualityOverride,
    amount,
  };
  const sameProduct = entry.name === product.name
    && (entry.brand || "") === (product.brand || "")
    && (entry.ingredients || "") === (product.ingredients || "")
    && (entry.unit || "g") === (product.unit || "g")
    && Number(entry.amount) > 0
    && ["calories", ...MACROS].every((key) =>
      Number(product[key]) === Number((Number(entry[key]) * basis / Number(entry.amount)).toFixed(1)));
  if (!sameProduct) {
    delete updated.ultraNutrients;
    delete updated.ultraBasis;
  }
  for (const key of ["calories", ...MACROS]) updated[key] = product[key] * amount / basis;
  return updated;
}

function resetFormError(id) {
  byId(id).textContent = "";
}

function resetFoodProductSearch() {
  foodSearchGeneration += 1;
  selectedManualProduct = null;
  byId("food-search-results").replaceChildren();
  byId("food-search-status").textContent = "";
  byId("food-search-button").disabled = false;
  setFoodFormUnit("g");
}

function updateFoodFormVisibility() {
  const hasNameMode = ["search", "fast-food", "custom", "edit", "favorites"].includes(foodFormMode);
  const showNutrition = foodFormMode === "custom" || foodFormMode === "edit" ||
    (["search", "fast-food", "favorites"].includes(foodFormMode) && Boolean(selectedManualProduct));
  const isFastFood = foodFormMode === "fast-food";
  const isFavorites = foodFormMode === "favorites";
  const isMealPreps = foodFormMode === "meal-preps";
  const showSearch = foodFormMode === "search" || isFastFood;
  byId("food-mode-choices").hidden = foodFormMode === "edit";
  byId("food-mode-search").setAttribute("aria-pressed", String(foodFormMode === "search"));
  byId("food-mode-custom").setAttribute("aria-pressed", String(foodFormMode === "custom"));
  byId("food-mode-fast-food").setAttribute("aria-pressed", String(isFastFood));
  byId("food-mode-favorites").setAttribute("aria-pressed", String(isFavorites));
  byId("food-mode-meal-preps").setAttribute("aria-pressed", String(isMealPreps));
  byId("food-favorites-section").hidden = !isFavorites;
  byId("food-meal-preps-section").hidden = !isMealPreps;
  byId("food-form").elements.name.placeholder = appText(isFavorites ? "Search your favorites" : "e.g. Greek yogurt");
  byId("food-fast-food-fields").hidden = !isFastFood;
  byId("food-fast-food-fields").disabled = !isFastFood;
  byId("food-name-fields").hidden = !hasNameMode;
  byId("food-name-fields").disabled = !hasNameMode;
  byId("food-search-section").hidden = !showSearch;
  byId("product-search-note").hidden = isFastFood;
  byId("menu-search-note").hidden = !isFastFood;
  byId("food-search-button").textContent = appText(isFastFood ? "Search menu" : "Search products");
  byId("food-amount-field").hidden = !showNutrition;
  byId("food-form").elements.amount.disabled = !showNutrition;
  byId("food-custom-details").hidden = foodFormMode !== "custom" && foodFormMode !== "edit" && !selectedManualProduct?.needsManualNutrition;
  byId("food-nutrition-fields").hidden = !showNutrition;
  byId("food-nutrition-fields").disabled = !showNutrition;
  byId("food-submit-button").hidden = !showNutrition;
}

function setFoodFormMode(mode) {
  foodSearchGeneration += 1;
  selectedManualProduct = null;
  foodFormMode = mode;
  byId("food-search-results").replaceChildren();
  byId("food-search-status").textContent = "";
  byId("food-search-button").disabled = false;
  byId("menu-source").hidden = true;
  byId("menu-custom").hidden = true;
  byId("food-form").elements.restaurant.value = "";
  setFoodFormUnit("g");
  resetFormError("food-form-error");
  updateFoodFormVisibility();
  if (mode === "favorites") renderFoodFavorites();
  if (mode === "meal-preps") renderFoodMealPreps();
}

const FAVORITE_PICKER_LIMIT = 5;

function renderFoodFavorites() {
  const results = byId("food-favorites-results");
  const status = byId("food-favorites-status");
  results.replaceChildren();
  if (foodFormMode !== "favorites" || selectedManualProduct) {
    status.textContent = "";
    return;
  }
  const favorites = mealCollections().favorites
    .map((item) => ({ ...item, ...window.MacroTrackerMealTools.normalizeProduct(item) }))
    .filter((item) => item.name);
  const query = byId("food-form").elements.name.value.trim().toLocaleLowerCase();
  const matches = query
    ? favorites.filter((item) => `${item.name} ${item.brand || ""}`.toLocaleLowerCase().includes(query))
    : favorites;
  const shown = matches.slice(0, query ? 20 : FAVORITE_PICKER_LIMIT);
  if (!favorites.length) status.textContent = appText("No favorites yet. Star a food in today's log to save it.");
  else if (!matches.length) status.textContent = appText("No favorites match your search.");
  else if (!query && favorites.length > shown.length) status.textContent = appText("Showing your first 5 favorites. Search to find the rest.");
  else status.textContent = "";
  for (const product of shown) {
    const option = document.createElement("button");
    option.type = "button";
    option.className = "food-search-option favorite-option";
    const details = document.createElement("span");
    details.className = "food-search-details";
    const name = document.createElement("strong");
    name.dataset.userContent = "true";
    name.textContent = `★ ${product.name}`;
    const description = document.createElement("span");
    description.dataset.userContent = "true";
    const basis = product.unit === "portion" ? appText("per portion") : `/ 100 ${product.unit}`;
    description.textContent = `${product.brand ? `${product.brand} · ` : ""}${fmt(product.calories)} kcal · ${fmt(product.protein)} g protein ${basis}`;
    details.append(name, description);
    option.append(details);
    option.addEventListener("click", () => {
      selectFoodSearchProduct(product);
      byId("food-form").elements.proteinQuality.value = product.proteinQualityOverride || "auto";
      renderFoodFavorites();
      byId("food-favorites-status").textContent = appText(`Selected ${product.name}. Check the amount before adding.`);
    });
    results.append(option);
  }
}

function renderFoodMealPreps() {
  const results = byId("food-meal-preps-results");
  const status = byId("food-meal-preps-status");
  results.replaceChildren();
  if (foodFormMode !== "meal-preps") {
    status.textContent = "";
    return;
  }
  const preps = mealCollections().mealPreps.map(window.MacroTrackerMealTools.normalizeMealPrep).filter(Boolean);
  if (!preps.length) {
    status.textContent = appText("No meal boxes available. Split a recipe into boxes first.");
    return;
  }
  status.textContent = "";
  for (const prep of preps) {
    const option = document.createElement("button");
    option.type = "button";
    option.className = "food-search-option meal-prep-option";
    const details = document.createElement("span");
    details.className = "food-search-details";
    const name = document.createElement("strong");
    name.dataset.userContent = "true";
    name.textContent = prep.name;
    const description = document.createElement("span");
    const [remaining, macros] = mealPrepLines(prep);
    description.textContent = `${appText(remaining)} · ${appText(macros)}`;
    details.append(name, description);
    const action = document.createElement("span");
    action.className = "meal-prep-option-action";
    action.textContent = appText("Eat one box");
    option.append(details, action);
    option.addEventListener("click", () => {
      if (logMealPrepBox(prep.id)) closeModal(byId("food-modal"));
    });
    results.append(option);
  }
}

function setFoodFormUnit(unit) {
  foodFormUnit = unit;
  const portion = unit === "portion";
  byId("food-amount-label").textContent = appText(portion ? "Amount (portions)" : `Amount (${unit})`);
  byId("food-nutrition-note").textContent = appText(portion
    ? "Enter nutrition values for one portion. We'll adjust them to the amount you ate."
    : "Enter nutrition values per 100 g or 100 ml as shown. We'll adjust them to your portion.");
  const fields = byId("food-form").elements;
  fields.amount.min = portion ? "0.01" : "1";
  fields.amount.max = portion ? "100" : "5000";
  fields.calories.max = portion ? "5000" : "1000";
  for (const key of MACROS) fields[key].max = portion ? "500" : "100";
  document.querySelectorAll("[data-food-basis]").forEach((label) => {
    label.textContent = portion ? ` ${appText("per portion")}` : ` / 100 ${unit}`;
  });
}

function renderFoodSearchOptions(products) {
  const results = byId("food-search-results");
  for (const product of products) {
    const option = document.createElement("button");
    option.type = "button";
    option.className = "food-search-option";
    const thumbnail = document.createElement("span");
    thumbnail.className = "food-search-thumbnail";
    thumbnail.textContent = appText("No image");
    if (product.image) {
      const image = document.createElement("img");
      image.src = product.image;
      image.alt = "";
      image.loading = "lazy";
      image.addEventListener("error", () => { image.hidden = true; });
      thumbnail.append(image);
    }
    const details = document.createElement("span");
    details.className = "food-search-details";
    const name = document.createElement("strong");
    name.dataset.userContent = "true";
    name.textContent = product.name;
    const description = document.createElement("span");
    description.dataset.userContent = "true";
    description.textContent = product.unit === "portion"
      ? product.needsManualNutrition ? appText("Nutrition must be entered manually") : `${fmt(product.calories)} kcal ${appText("per portion")}`
      : `${product.brand || appText("Brand unavailable")} · ${product.packageLabel || appText("Size unavailable")}`;
    const estimate = window.MacroTrackerProteinQuality.estimateProteinQuality(product);
    const quality = document.createElement("span");
    quality.textContent = `${appText(estimate.quality === "low" ? "Lower-quality protein estimate" : estimate.quality === "complete" ? "Complete protein source estimate" : "Protein quality unknown")}: ${appText(estimate.reason)}`;
    quality.className = `protein-quality-result protein-quality-${estimate.quality}`;
    details.append(name, description, quality);
    option.append(thumbnail, details);
    option.addEventListener("click", () => selectFoodSearchProduct(product));
    results.append(option);
  }
}

function displayFoodSearchResponse(response) {
  const status = byId("food-search-status");
  const products = response.products || [];
  if (!products.length) {
    status.textContent = appText("No Swedish-listed products with complete nutrition were found. Try another name or enter the food manually.");
    return;
  }
  status.textContent = appText(response.fallback
    ? `Showing Swedish-listed products found through USDA.${response.incomplete ? " Some listings could not be checked." : ""} Check the package and allergens.`
    : "Showing products listed for Sweden. Check the package and allergens.");
  if (response.correction) status.textContent = `${appText("Similar spelling")}: ${response.correction}. ${status.textContent}`;
  else if (response.searchVariant) status.textContent = `${appText("Also searched as")}: ${response.searchVariant}. ${status.textContent}`;
  renderFoodSearchOptions(products);
}

function selectFoodSearchProduct(product) {
  const form = byId("food-form");
  selectedManualProduct = product;
  form.elements.name.value = product.name;
  form.elements.brand.value = product.brand;
  form.elements.ingredients.value = product.ingredients;
  form.elements.proteinQuality.value = "auto";
  form.elements.amount.value = String(product.defaultAmount || 100);
  for (const key of ["calories", ...MACROS]) form.elements[key].value = String(product[key] ?? "");
  setFoodFormUnit(product.unit || "g");
  updateFoodFormVisibility();
  byId("food-search-results").replaceChildren();
  if (product.unit === "portion") {
    byId("food-search-status").textContent = appText(product.needsManualNutrition
      ? "Enter nutrition per portion from the restaurant before adding." : "Check the number of portions before adding.");
    return;
  }
  const approximate = product.unit === "g" && product.volumeMl && product.defaultAmount
    ? " Volume is approximated as 1 g/ml." : "";
  byId("food-search-status").textContent = product.defaultAmount
    ? appText(`Selected ${product.name}. Check the suggested amount and nutrition against the package.${approximate}`)
    : appText(`Selected ${product.name}. No single-portion amount was identified; enter your amount.`);
}

function searchRestaurantMenu() {
  const form = byId("food-form");
  const results = byId("food-search-results");
  const status = byId("food-search-status");
  const source = byId("menu-source");
  const manual = byId("menu-custom");
  selectedManualProduct = null;
  updateFoodFormVisibility();
  results.replaceChildren();
  const menu = window.MacroTrackerRestaurantMenus?.searchRestaurant(form.elements.restaurant.value, form.elements.name.value.trim());
  source.hidden = manual.hidden = !menu;
  if (!menu) {
    status.textContent = appText(window.MacroTrackerRestaurantMenus ? "Choose a restaurant first." : "The restaurant menu could not load. Use a custom product instead.");
    return;
  }
  source.href = menu.source;
  status.textContent = appText(menu.products.length ? "Choose a menu item or enter it manually." : "No matching menu items. Try another name or enter it manually.");
  renderFoodSearchOptions(menu.products);
}

async function searchSwedishProducts(query) {
  const url = new URL("https://world.openfoodfacts.org/cgi/search.pl");
  for (const [key, value] of Object.entries({
    search_terms: query, search_simple: "1", action: "process", json: "1", page_size: "10", fields: OPEN_FOOD_FACTS_FIELDS,
    tagtype_0: "countries", tag_contains_0: "contains", tag_0: "sweden",
  })) url.searchParams.set(key, value);
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Open Food Facts returned ${response.status}.`);
  const data = await response.json();
  if (!Array.isArray(data.products)) throw new Error("Open Food Facts returned an invalid search response.");
  return data.products
    .filter((product) => Array.isArray(product?.countries_tags) && product.countries_tags.includes("en:sweden"))
    .map((product) => productFromOpenFoodFacts({ product }, String(product.code || "")))
    .filter(Boolean);
}

async function fetchProductSearch(query, { isCurrent, onStatus }) {
  const cacheKey = query.toLocaleLowerCase();
  const cached = foodSearchCache.get(cacheKey);
  if (cached && Date.now() - cached.fetchedAt < 120000) return cached;
  onStatus("Searching Open Food Facts…");
  let openFoodFactsError = null;
  try {
    let products = [];
    let fallback = false;
    let incomplete = false;
    let correction = null;
    let searchVariant = null;
    try {
      products = await searchSwedishProducts(query);
      if (!isCurrent()) return null;
      if (!products.length) {
        const recent = [...foodSearchCache.values()].filter((item) => Date.now() - item.fetchedAt < 120000);
        const alternatives = window.MacroTrackerFoodSearch.searchAlternatives(
          query,
          recent.flatMap((item) => item.products),
        );
        for (const alternative of alternatives) {
          if (!isCurrent()) return null;
          products = await searchSwedishProducts(alternative.query);
          if (!isCurrent()) return null;
          if (alternative.corrected) correction = alternative.query;
          else searchVariant = alternative.query;
          if (products.length) break;
        }
      }
    } catch (error) {
      if (!isCurrent()) return null;
      console.error("Could not search Open Food Facts:", error);
      openFoodFactsError = error;
    }
    if (!products.length) {
      fallback = true;
      onStatus("Searching USDA and checking Swedish product listings…");
      const url = new URL("https://api.nal.usda.gov/fdc/v1/foods/search");
      url.searchParams.set("api_key", "DEMO_KEY");
      url.searchParams.set("query", correction || searchVariant || query);
      url.searchParams.set("dataType", "Branded");
      url.searchParams.set("pageSize", "10");
      const response = await fetch(url);
      if (!response.ok) throw new Error(`USDA FoodData Central returned ${response.status}.`);
      const data = await response.json();
      if (!isCurrent()) return null;
      if (!Array.isArray(data.foods)) throw new Error("USDA FoodData Central returned an invalid search response.");
      const barcodes = [...new Set(data.foods.map((food) => String(food?.gtinUpc || ""))
        .filter((code) => window.MacroFoodDataCentral.isValidGtin(code)))];
      const lookups = await Promise.allSettled(barcodes.map((barcode) => lookupOpenFoodFacts(barcode)));
      if (!isCurrent()) return null;
      const failures = lookups.filter((result) => result.status === "rejected");
      if (failures.length) console.error("Could not verify some Swedish product listings:", failures.map((result) => result.reason));
      incomplete = failures.length > 0;
      products = lookups.filter((result) => result.status === "fulfilled" && result.value?.countryTags?.includes("en:sweden"))
        .map((result) => result.value);
      if (failures.length && !products.length) throw new Error("Could not verify Swedish product listings.");
    }
    if (!isCurrent()) return null;
    const searchResponse = { products, fallback, incomplete, correction, searchVariant, fetchedAt: Date.now() };
    if (products.length) {
      if (foodSearchCache.size >= 20) foodSearchCache.delete(foodSearchCache.keys().next().value);
      foodSearchCache.set(cacheKey, searchResponse);
    }
    return searchResponse;
  } catch (error) {
    error.searchMessage = openFoodFactsError
      ? "Neither product database could return a verified match. Check your connection, try again, or add the food manually."
      : "Couldn't search or verify Swedish products. Check your connection or enter the food manually.";
    throw error;
  }
}

async function searchFoodProducts() {
  if (foodFormMode === "fast-food") return searchRestaurantMenu();
  const form = byId("food-form");
  const query = form.elements.name.value.trim();
  const generation = ++foodSearchGeneration;
  const button = byId("food-search-button");
  const results = byId("food-search-results");
  const status = byId("food-search-status");
  selectedManualProduct = null;
  updateFoodFormVisibility();
  results.replaceChildren();
  if (query.length < 2) {
    status.textContent = appText("Enter at least two characters to search.");
    return;
  }
  const isCurrent = () => generation === foodSearchGeneration;
  button.disabled = true;
  try {
    const response = await fetchProductSearch(query, { isCurrent, onStatus: (message) => { status.textContent = appText(message); } });
    if (response && isCurrent()) displayFoodSearchResponse(response);
  } catch (error) {
    if (!isCurrent()) return;
    console.error("Could not search or verify Swedish products:", error);
    status.textContent = appText(error.searchMessage || "Couldn't search or verify Swedish products. Check your connection or enter the food manually.");
  } finally {
    if (isCurrent()) button.disabled = false;
  }
}

function drinkVolumeMl(product, barcode = "") {
  const parseVolume = (text) => {
    const match = String(text || "").trim().match(/^(\d+(?:[.,]\d+)?)\s*(ml|cl|l)\.?$/i);
    if (!match) return null;
    const amount = Number(match[1].replace(",", "."));
    const multiplier = { ml: 1, cl: 10, l: 1000 }[match[2].toLowerCase()];
    const volume = amount * multiplier;
    return Number.isFinite(volume) && volume >= 1 && volume <= 5000 ? volume : null;
  };
  const isMultipack = window.MacroFoodDataCentral.hasMultipack(`${product.quantity || ""} ${product.product_name || ""}`);
  return parseVolume(product.quantity)
    ?? (isMultipack ? null : parseVolume(`${product.product_quantity || ""} ${product.product_quantity_unit || ""}`))
    ?? (isMultipack ? null : window.MacroFoodDataCentral.volumeFromText(product.product_name || product.product_name_en || product.abbreviated_product_name))
    ?? (isMultipack ? null : window.MacroFoodDataCentral.knownDrinkVolumeMl(barcode))
    ?? parseVolume(product.serving_size);
}

function smallPackageAmount(product, volumeMl, unit) {
  const small = (amount) => Number.isFinite(amount) && amount >= 1 && amount <= 500 ? amount : null;
  const parseMass = (text) => {
    const match = String(text || "").trim().match(/^(\d+(?:[.,]\d+)?)\s*(g|kg)\.?$/i);
    return match ? Number(match[1].replace(",", ".")) * (match[2].toLowerCase() === "kg" ? 1000 : 1) : null;
  };
  const isMultipack = /\d\s*[x×]\s*\d/i.test(String(product.quantity || ""));
  const packageMass = parseMass(product.quantity)
    ?? (isMultipack ? null : parseMass(`${product.product_quantity || ""} ${product.product_quantity_unit || ""}`));
  if (packageMass !== null) return unit === "g" ? small(packageMass) : null;
  if (volumeMl !== null) return small(volumeMl);
  return unit === "g" ? small(parseMass(product.serving_size)) : null;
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
  const volumeMl = drinkVolumeMl(product, barcode);
  const unit = String(product.nutrition_data_per || "").replace(/\s/g, "").toLowerCase() === "100ml" ? "ml" : "g";
  const defaultAmount = smallPackageAmount(product, volumeMl, unit);
  const ultraNutrients = extractUltraNutrients(nutrients, product);
  return {
    name: productName,
    brand: product.brands ? product.brands.split(",")[0].trim() : "",
    ingredients: [
      product.ingredients_text || product.ingredients_text_en
        || Object.entries(product).find(([key, value]) => key.startsWith("ingredients_text_") && value)?.[1] || "",
      Array.isArray(product.ingredients_tags) ? product.ingredients_tags.map((tag) => String(tag).replace(/^[a-z]{2}:/, "").replace(/-/g, " ")).join(", ") : "",
    ].filter(Boolean).join(". "),
    allergenTags: product.allergens_tags,
    traceTags: product.traces_tags,
    countryTags: product.countries_tags,
    barcode,
    unit,
    defaultAmount: unit === "ml" && !volumeMl ? null : defaultAmount,
    volumeMl,
    packageLabel: typeof product.quantity === "string" && product.quantity.trim()
      ? product.quantity.trim()
      : product.product_quantity && product.product_quantity_unit
        ? `${product.product_quantity} ${product.product_quantity_unit}` : "",
    calories,
    protein,
    carbs,
    fat,
    ...(Object.keys(ultraNutrients).length ? { ultraNutrients } : {}),
    image: product.image_front_small_url || product.image_url || "",
    source: "Open Food Facts",
  };
}

async function lookupOpenFoodFacts(barcode) {
  const response = await fetch(`https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(barcode)}.json?fields=${OPEN_FOOD_FACTS_FIELDS}`);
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
  if (!food) return null;
  const product = window.MacroFoodDataCentral.productFromFoodDataCentral(food, barcode);
  if (!product) return null;
  const missingVitamins = ULTRA_NUTRIENTS.some(([key]) =>
    key.startsWith("vitamin-") && product.ultraNutrients?.[key] === undefined);
  if (!missingVitamins
    || !Number.isSafeInteger(Number(food.fdcId)) || Number(food.fdcId) <= 0) return product;

  const detailUrl = new URL(`https://api.nal.usda.gov/fdc/v1/food/${encodeURIComponent(food.fdcId)}`);
  detailUrl.searchParams.set("api_key", "DEMO_KEY");
  try {
    const detailResponse = await fetch(detailUrl);
    if (!detailResponse.ok) throw new Error(`USDA FoodData Central details returned ${detailResponse.status}.`);
    const details = await detailResponse.json();
    if (Number(details.fdcId) !== Number(food.fdcId)
      || (details.gtinUpc && !window.MacroFoodDataCentral.barcodeMatches(barcode, details.gtinUpc))) {
      throw new Error("USDA FoodData Central returned a different product.");
    }
    const enriched = window.MacroFoodDataCentral.productFromFoodDataCentral({
      ...food, ...details,
      foodNutrients: [...(details.foodNutrients || []), ...(food.foodNutrients || [])],
    }, barcode);
    if (enriched?.unit === product.unit && enriched.ultraNutrients) {
      return { ...product, ultraNutrients: { ...enriched.ultraNutrients, ...product.ultraNutrients } };
    }
  } catch (detailError) {
    console.warn("Could not load additional USDA nutrient details:", detailError);
    return { ...product, ultraDetailsUnavailable: true };
  }
  return product;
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
    source.textContent = appText(`Data from ${product.source}`);
    info.append(source);
  }
  const estimate = window.MacroTrackerProteinQuality.estimateProteinQuality(product);
  const quality = document.createElement("span");
  quality.textContent = `${appText(estimate.quality === "low" ? "Lower-quality protein" : estimate.quality === "complete" ? "Good protein source" : "Protein quality unknown")}: ${appText(estimate.reason)}`;
  if (estimate.quality === "low") quality.className = "quality-warning";
  info.append(quality);
  title.append(info);
  result.append(title);
  if (product.ultraDetailsUnavailable) {
    const note = document.createElement("p");
    note.className = "form-note lookup-nutrient-note";
    note.textContent = appText("Extra nutrient details could not be loaded from USDA. Showing the values that were available.");
    result.append(note);
  }
  const selections = Array.isArray(state.profile?.allergies) ? state.profile.allergies : [];
  if (selections.length) {
    const assessment = assessAllergens(product, selections);
    if (assessment.declared.length || assessment.possible.length) {
      const warning = document.createElement("div");
      warning.className = "allergy-warning";
      warning.setAttribute("role", "alert");
      const heading = document.createElement("strong");
      heading.textContent = appText("Allergy warning");
      warning.append(heading);
      if (assessment.declared.length) {
        const line = document.createElement("p");
        line.textContent = appText(`Declared allergens: ${assessment.declared.join(", ")}.`);
        warning.append(line);
      }
      if (assessment.possible.length) {
        const line = document.createElement("p");
        line.textContent = appText(`Possible ingredient or trace match: ${assessment.possible.join(", ")}.`);
        warning.append(line);
      }
      result.append(warning);
    }
    const note = document.createElement("p");
    note.className = "form-note lookup-allergen-note";
    note.textContent = appText("Product data can be incomplete or outdated. Always check the package for allergens.");
    result.append(note);
  }
  const facts = document.createElement("div");
  facts.className = "lookup-macros";
  const amounts = [];
  for (const [label, key, unit] of [
    ["Calories", "calories", "kcal"], ["Protein", "protein", "g"],
    ["Carbs", "carbs", "g"], ["Fat", "fat", "g"],
  ]) {
    const fact = document.createElement("div");
    const amount = document.createElement("strong");
    amounts.push({ amount, key, unit });
    fact.append(amount, document.createTextNode(label));
    facts.append(fact);
  }
  result.append(facts);
  const basis = document.createElement("p");
  basis.className = "form-note lookup-basis";
  result.append(basis);
  const actions = document.createElement("div");
  actions.className = "lookup-actions";
  const amountInput = document.createElement("input");
  amountInput.type = "text";
  amountInput.setAttribute("inputmode", "decimal");
  amountInput.setAttribute("data-decimal", "");
  amountInput.setAttribute("min", "1");
  amountInput.setAttribute("max", "5000");
  amountInput.setAttribute("step", "any");
  amountInput.value = String(product.defaultAmount || 100);
  amountInput.setAttribute("aria-label", `Amount in ${product.unit || "g"}`);
  const updateAmounts = () => {
    const amount = parseDecimal(amountInput.value);
    const valid = Number.isFinite(amount) && amount >= 1 && amount <= 5000;
    for (const item of amounts) item.amount.textContent = valid ? `${(product[item.key] * amount / 100).toLocaleString(undefined, { maximumFractionDigits: 2 })} ${item.unit}` : "—";
    const estimate = product.volumeMl
      ? ` Package: ${fmt(product.volumeMl)} ml (approximately ${fmt(product.volumeMl)} g, assuming 1 g/ml).`
      : "";
    basis.textContent = valid ? `Nutrition for ${fmt(amount)} ${product.unit || "g"}.${estimate}` : `Enter an amount between 1 and 5000 ${product.unit || "g"}.${estimate}`;
  };
  amountInput.addEventListener("input", updateAmounts);
  updateAmounts();
  const addButton = document.createElement("button");
  addButton.className = "button button-primary";
  addButton.type = "button";
  addButton.textContent = "Add food";
  addButton.addEventListener("click", () => {
    const amount = parseDecimal(amountInput.value);
    if (!Number.isFinite(amount) || amount < 1 || amount > 5000) {
      amountInput.setCustomValidity(decimalInputError(amountInput) || `Enter an amount between 1 and 5000 ${product.unit || "g"}.`);
      amountInput.reportValidity();
      return;
    }
    const saved = addEntry(product, amount);
    closeModal(byId("scanner-modal"));
    byId("barcode-input").value = "";
    result.hidden = true;
    if (saved) showToast(`${product.name} added to today's log.`);
    showAddedAllergenAlert(product);
  });
  actions.append(amountInput, addButton);
  result.append(actions);
  result.hidden = false;
}

async function lookupBarcode(barcode, alternateBarcode = null) {
  const generation = ++barcodeLookupGeneration;
  const error = byId("barcode-error");
  const result = byId("lookup-result");
  error.textContent = "";
  result.hidden = true;
  activeBarcodeProduct = null;
  const submit = byId("barcode-form").querySelector("button");
  submit.disabled = true;
  submit.textContent = "Looking up…";
  const unavailableSources = [];
  let product = null;
  try {
    const privateProducts = mealCollections().products;
    for (const candidate of [barcode, alternateBarcode].filter(Boolean)) {
      product = privateProducts.find((item) => item.barcode === candidate) || null;
      if (product) {
        product = { ...product, source: "Your private products" };
        break;
      }
    }
    for (const [source, lookup] of [
      ["Open Food Facts", lookupOpenFoodFacts],
      ["USDA FoodData Central", lookupFoodDataCentral],
    ]) {
      if (product) break;
      try {
        for (const candidate of [barcode, alternateBarcode].filter(Boolean)) {
          product = await lookup(candidate);
          if (generation !== barcodeLookupGeneration) return;
          if (product) break;
        }
        if (product) break;
      } catch (caught) {
        if (generation !== barcodeLookupGeneration) return;
        console.error(`${source} lookup failed:`, caught);
        unavailableSources.push(source);
      }
    }
    activeBarcodeProduct = product;
    if (activeBarcodeProduct) {
      renderLookupProduct(activeBarcodeProduct);
    } else if (unavailableSources.length === 2) {
      error.textContent = "Couldn't reach Open Food Facts or USDA FoodData Central. Check your connection and try again.";
    } else if (unavailableSources.length) {
      error.textContent = `No match found in the available sources. ${unavailableSources[0]} couldn't be reached. You can add the food manually.`;
    } else {
      error.textContent = "We couldn't find complete nutrition for that barcode. You can add the food manually.";
    }
    if (!activeBarcodeProduct && state.profile?.allergies?.length) {
      error.textContent += " Allergen safety is unknown; check the package.";
    }
  } finally {
    if (generation === barcodeLookupGeneration) {
      submit.disabled = false;
      submit.textContent = "Look up";
    }
  }
}

const CAMERA_STORAGE_KEY = "macromate.barcode-camera";

function selectableCameraDevices(devices) {
  let keptFrontCamera = false;
  return devices.filter((device) => {
    if (device.kind !== "videoinput" || !device.deviceId) return false;
    const frontFacing = /\b(front|selfie|facetime|face time|user[- ]facing|facing user)\b/i.test(device.label || "");
    if (!frontFacing) return true;
    if (keptFrontCamera) return false;
    keptFrontCamera = true;
    return true;
  });
}

function savedCameraId() {
  try {
    return localStorage.getItem(CAMERA_STORAGE_KEY) || "";
  } catch (error) {
    return "";
  }
}

function saveCameraId(id) {
  try {
    if (id) localStorage.setItem(CAMERA_STORAGE_KEY, id);
    else localStorage.removeItem(CAMERA_STORAGE_KEY);
  } catch (error) {
    console.warn("Could not remember the barcode camera on this device:", error);
  }
}

async function renderCameraChoices(scanner) {
  let cameras = [];
  if (typeof navigator.mediaDevices?.enumerateDevices !== "function") return;
  try {
    cameras = selectableCameraDevices(await navigator.mediaDevices.enumerateDevices());
  } catch (error) {
    console.warn("Could not list cameras:", error);
  }
  byId("camera-choice").hidden = cameras.length < 2;
  if (cameras.length < 2) return;
  const select = byId("camera-select");
  const option = (value, label) => {
    const item = document.createElement("option");
    item.value = value;
    item.textContent = label;
    return item;
  };
  let activeId = "";
  try {
    activeId = scanner?.getRunningTrackSettings?.()?.deviceId || "";
  } catch (error) {
    activeId = "";
  }
  const active = cameras.find((camera) => camera.deviceId === activeId);
  select.replaceChildren(
    option("", appText(active?.label ? `Automatic (${active.label})` : "Automatic (back camera)")),
    ...cameras.map((camera, index) => option(camera.deviceId, camera.label || `${appText("Camera")} ${index + 1}`)),
  );
  const saved = savedCameraId();
  select.value = cameras.some((camera) => camera.deviceId === saved) ? saved : "";
}

async function startCamera() {
  const message = byId("camera-message");
  const button = byId("camera-start");
  if (cameraStarting || cameraStopping || cameraScanner) return;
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
    byId("camera-frame").classList.add("is-active");
    let preferredCamera = savedCameraId();
    if (preferredCamera && typeof navigator.mediaDevices.enumerateDevices === "function") {
      try {
        const devices = await navigator.mediaDevices.enumerateDevices();
        const selectable = selectableCameraDevices(devices);
        if (devices.some((device) => device.kind === "videoinput" && device.deviceId === preferredCamera)
            && !selectable.some((device) => device.deviceId === preferredCamera)) {
          saveCameraId("");
          preferredCamera = "";
        }
      } catch (error) {
        console.warn("Could not verify the saved barcode camera:", error);
      }
    }
    const startScanner = (camera) => cameraScanner.start(
      camera,
      {
        fps: 15,
        qrbox: (width, height) => ({
          width: Math.floor(width * 0.9),
          height: Math.min(180, Math.floor(height * 0.6)),
        }),
        rememberLastUsedCamera: false,
      },
      (decodedText, result) => {
        if (barcodeFound) return;
        const format = result?.result?.format?.format;
        const expanded = format === Html5QrcodeSupportedFormats.UPC_E
          ? window.MacroFoodDataCentral.expandUpce(decodedText)
          : null;
        if (!window.MacroFoodDataCentral.isValidGtin(expanded || decodedText)) {
          byId("camera-message").textContent = appText("That barcode didn't scan clearly. Keep it in view and try again.");
          return;
        }
        barcodeFound = true;
        byId("barcode-input").value = decodedText;
        stopCamera();
        lookupBarcode(decodedText, expanded);
      },
      () => {},
    );
    try {
      await startScanner(preferredCamera || { facingMode: "environment" });
    } catch (error) {
      if (!preferredCamera || /NotAllowedError|PermissionDeniedError/.test(`${error?.name || ""} ${error}`)) throw error;
      console.warn("The saved barcode camera is unavailable; using the default back camera:", error);
      saveCameraId("");
      await startScanner({ facingMode: "environment" });
    }
    if (cameraCancelled || byId("scanner-modal").hidden) {
      await stopCamera();
      return;
    }
    const scanner = cameraScanner;
    if (typeof scanner.getRunningTrackCapabilities === "function" && typeof scanner.applyVideoConstraints === "function") {
      try {
        const capabilities = scanner.getRunningTrackCapabilities();
        if (capabilities?.focusMode?.includes("continuous")) {
          await scanner.applyVideoConstraints({ advanced: [{ focusMode: "continuous" }] });
        }
      } catch (error) {
        console.warn("Continuous autofocus is unavailable; using the camera's default focus:", error);
      }
    }
    if (cameraCancelled || scanner !== cameraScanner || byId("scanner-modal").hidden) return;
    button.textContent = "Camera on — hold barcode in view";
    observeCameraSize(scanner);
    renderCameraChoices(scanner).catch((error) => console.warn("Could not show camera choices:", error));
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
    if (cameraCancelled && !cameraScanner && !cameraStopping) {
      button.disabled = false;
      button.textContent = "Open camera";
    }
  }
}

function observeCameraSize(scanner) {
  if (!window.ResizeObserver) return;
  const frame = byId("camera-frame");
  let initialWidth = frame.clientWidth;
  cameraResizeObserver = new window.ResizeObserver(() => {
    const nextWidth = frame.clientWidth;
    if (!nextWidth) return;
    if (!initialWidth) {
      initialWidth = nextWidth;
      return;
    }
    clearTimeout(cameraResizeTimer);
    cameraResizeTimer = null;
    // The video's height can change as the camera starts; only significant width changes need a new scan region.
    if (Math.abs(nextWidth - initialWidth) < 32) return;
    cameraResizeTimer = setTimeout(async () => {
      cameraResizeTimer = null;
      if (cameraScanner !== scanner || cameraStarting || byId("scanner-modal").hidden) return;
      if (Math.abs(frame.clientWidth - initialWidth) < 32) return;
      const expectedVersion = cameraStopVersion + 1;
      const stopped = await stopCamera();
      if (stopped && cameraStopVersion === expectedVersion && !byId("scanner-modal").hidden) startCamera();
    }, 300);
  });
  cameraResizeObserver.observe(frame);
}

async function stopCamera() {
  cameraStopVersion += 1;
  cameraCancelled = true;
  clearTimeout(cameraResizeTimer);
  cameraResizeTimer = null;
  cameraResizeObserver?.disconnect();
  cameraResizeObserver = null;
  if (cameraStopping) return cameraStopping;
  byId("camera-start").disabled = true;
  let stopped = true;
  if (cameraScanner) {
    const scanner = cameraScanner;
    if (scanner.isScanning || !cameraStarting) {
      cameraScanner = null;
      cameraStopping = (async () => {
        try {
          if (scanner.isScanning) await scanner.stop();
          scanner.clear();
          return true;
        } catch (error) {
          console.error("Could not stop barcode camera cleanly:", error);
          cameraScanner = scanner;
          byId("camera-message").textContent = "Couldn't stop the camera. Reload the page before trying again.";
          return false;
        }
      })();
      stopped = await cameraStopping;
      cameraStopping = null;
    }
  }
  byId("camera-placeholder").hidden = false;
  byId("camera-frame").classList.remove("is-active");
  if (stopped && byId("camera-message").textContent === appText("Camera is shutting down. Please wait.")) {
    byId("camera-message").textContent = "Your camera is ready when you are.";
  }
  byId("camera-start").disabled = cameraStarting || !stopped;
  if (!cameraStarting) byId("camera-start").textContent = "Open camera";
  return stopped;
}

byId("add-food-button").addEventListener("click", () => {
  byId("food-shortcuts").open = false;
  openAddFoodForm();
});

if (["theme-choices", "theme-plain", "theme-light", "theme-girly", "goal-glow", "goal-arm", "goal-arm-under", "goal-arm-met", "account-signed-in-actions", "profile-form", "profile-country",
  "food-mode-choices", "food-mode-search", "food-mode-custom", "food-name-fields", "food-custom-details", "food-nutrition-fields",
  "analytics-standard-view", "analytics-ultra-view", "analytics-standard-button", "analytics-ultra-button", "analytics-weight-view", "analytics-weight-button", "ultra-results", "ultra-status", "summary-ultra-controls", "summary-ultra-status",
  "analytics-rating-view", "analytics-rating-button", "food-rating-result", "food-rating-factors",   "food-rating-coverage", "food-rating-notes", "today-food-rating", "main-tab-analytics", "analytics-panel",
    "plus-trial-modal", "plus-trial-eyebrow", "plus-trial-title", "plus-trial-text", "plus-trial-features",
  "menu-source", "menu-custom", "food-nutrition-note", "weight-progress-chart", "target-weight", "rewards-button", "rewards-modal",
  "meals-panel", "meal-favorites", "meal-products", "meal-recipes", "recipe-draft-list",
  "recipe-food", "personal-product-form", "recipe-ingredient-form", "recipe-form", "food-shortcuts",
  "meal-preps", "recipe-search", "recipe-product-search", "recipe-search-status", "recipe-amount-label",
  "food-mode-favorites", "food-favorites-section", "food-favorites-status", "food-favorites-results",
  "food-mode-meal-preps", "food-meal-preps-section", "food-meal-preps-status", "food-meal-preps-results",
  "data-tools", "sync-tools", "camera-choice", "camera-select", "main-tab-today", "main-tab-meals", "main-tab-chatgpt", "meals-tab-lock", "chatgpt-tab-lock",
  "weekly-trend-summary", "weekly-trend-chart", "download-device-data-button", "backup-file-input", "backup-import-status",
  "backup-import-preview", "backup-preview-summary", "backup-merge-button", "backup-replace-button",
  "reward-box-scene", "reward-box-reveal",
  "country-summary", "country-suggestions", "change-country", "cancel-country", "goals-summary", "allergy-summary",
  "summary-calories", "summary-protein", "summary-carbs", "summary-fat",
  "change-allergies", "cancel-allergies"].some((id) => !byId(id))) {
  const message = document.createElement("p");
  message.setAttribute("role", "alert");
  message.textContent = "MacroTracker is updating. If it does not reload, refresh this page. Your saved data will not be cleared.";
  document.body.prepend(message);
  const url = new URL(window.location.href);
  if (!url.searchParams.has("macrotracker-refresh")) {
    url.searchParams.set("macrotracker-refresh", String(Date.now()));
    window.location.replace(url.href);
  }
  throw new Error("MacroTracker loaded mismatched site files. Refresh the page.");
}
if (new URL(window.location.href).searchParams.has("macrotracker-refresh")) {
  const url = new URL(window.location.href);
  url.searchParams.delete("macrotracker-refresh");
  window.history.replaceState(window.history.state, "", url.href);
}

byId("scan-button").addEventListener("click", () => {
  byId("food-shortcuts").open = false;
  resetFormError("barcode-error");
  byId("barcode-input").setCustomValidity("");
  byId("lookup-result").hidden = true;
  byId("camera-message").textContent = cameraStopping
    ? "Camera is shutting down. Please wait."
    : cameraScanner && !cameraStarting
      ? "Couldn't stop the camera. Reload the page before trying again."
      : "Your camera is ready when you are.";
  showModal(byId("scanner-modal"));
});

byId("food-shortcuts").addEventListener("keydown", (event) => {
  if (event.key !== "Escape" || !event.currentTarget.open) return;
  event.currentTarget.open = false;
  event.currentTarget.querySelector("summary").focus();
});
document.addEventListener("click", (event) => {
  const shortcuts = byId("food-shortcuts");
  if (shortcuts.open && !shortcuts.contains(event.target)) shortcuts.open = false;
});

byId("settings-button").addEventListener("click", () => {
  rewards?.refresh();
  selectSettingsTab("appearance");
  renderAccountPanel();
  renderCountrySettings();
  showModal(byId("settings-modal"));
});

byId("change-country").addEventListener("click", () => {
  countryProfileBeforeEdit = state.profile;
  populateCountrySuggestions();
  byId("country-summary").hidden = true;
  byId("change-country").hidden = true;
  byId("profile-form").hidden = false;
  byId("profile-country").focus();
});
byId("cancel-country").addEventListener("click", () => {
  if (state.profile !== countryProfileBeforeEdit) {
    state.profile = countryProfileBeforeEdit;
    saveState();
  }
  renderCountrySettings();
});
byId("profile-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const country = byId("profile-country").value.trim();
  const previousProfile = state.profile;
  state.profile = { ...state.profile, country };
  byId("profile-country").value = country;
  if (saveState()) {
    renderCountrySettings();
    render();
    showToast("Country saved.");
  } else {
    state.profile = previousProfile;
    byId("profile-country").value = previousProfile?.country || "";
  }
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

document.querySelectorAll('input[name="theme"]').forEach((input) => {
  input.addEventListener("change", () => { if (input.checked) setTheme(input.value); });
});

byId("change-goals").addEventListener("click", () => {
  byId("goals-fields").disabled = false;
  byId("goals-fields").hidden = false;
  byId("goals-summary").hidden = true;
  byId("change-goals").hidden = true;
  byId("goals-edit-actions").hidden = false;
  byId("goals-form").elements.calories.focus();
});
byId("cancel-goals").addEventListener("click", resetGoalsForm);

for (const allergen of ALLERGENS) {
  const label = document.createElement("label");
  const input = document.createElement("input");
  input.type = "checkbox";
  input.name = "allergies";
  input.value = allergen.id;
  label.append(input, document.createTextNode(allergen.label));
  byId("allergy-options").append(label);
}
byId("change-allergies").addEventListener("click", () => {
  editingAllergies = true;
  renderAllergySettings();
});
byId("cancel-allergies").addEventListener("click", () => {
  editingAllergies = false;
  renderAllergySettings();
});
byId("allergy-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const selections = [...byId("allergy-options").querySelectorAll('input:checked')].map((input) => input.value);
  state.profile = { ...state.profile, allergies: selections };
  const saved = saveState();
  editingAllergies = false;
  renderAllergySettings();
  render();
  if (activeBarcodeProduct && !byId("lookup-result").hidden) renderLookupProduct(activeBarcodeProduct);
  if (saved) showToast("Allergies saved.");
});

byId("change-weight").addEventListener("click", () => {
  byId("weight-form").elements.weightKg.value = state.profile.weightKg;
  byId("weight-form").elements.targetWeightKg.value = state.profile.targetWeightKg ?? "";
  byId("weight-error").textContent = "";
  byId("weight-form").hidden = false;
  byId("change-weight").hidden = true;
  byId("weight-form").elements.weightKg.focus();
});
byId("cancel-weight").addEventListener("click", () => {
  byId("weight-form").hidden = true;
  byId("change-weight").hidden = false;
});
byId("weight-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  if (!form.reportValidity()) return;
  const weightKg = parseDecimal(form.elements.weightKg.value);
  const targetWeightKg = parseDecimal(form.elements.targetWeightKg.value);
  if (!window.MacroMateGoalTargets.isValidWeight(weightKg) || !window.MacroMateGoalTargets.isValidWeight(targetWeightKg)) {
    byId("weight-error").textContent = appText("Enter a weight between 30 and 350 kg.");
    return;
  }
  const profile = { ...state.profile, weightKg, targetWeightKg };
  // Personalized targets follow the current weight so protein stays at the chosen g/kg.
  const goals = state.profile?.birthDate && !state.profile.goalSetupSkipped ? calculateProfileGoals(profile) : null;
  if (goals) {
    profile.age = calculateAgeFromBirthDate(profile.birthDate);
    profile.calculatedAge = profile.age;
  }
  rolloverDate();
  state.profile = state.profile?.weightKg !== weightKg || !Object.keys(profile.weightHistory || {}).length
    ? window.MacroMateGoalTargets.recordWeight(profile, state.date) : profile;
  if (goals) state.goals = goals;
  const saved = saveState();
  render();
  resetGoalsForm();
  renderGoalSetupForm();
  if (saved) showToast(appText(goals ? "Weight and estimated goals updated." : "Weight logged."));
});

document.querySelectorAll("[data-close]").forEach((button) => {
  button.addEventListener("click", () => closeModal(button.closest(".modal-backdrop")));
});

let backdropPressModal = null;
modals.forEach((modal) => {
  // Only a press that starts and ends on the backdrop closes, so drags or text selection from inside the dialog do not.
  modal.addEventListener("pointerdown", (event) => {
    backdropPressModal = event.target === modal ? modal : null;
  });
  modal.addEventListener("click", (event) => {
    const intentional = event.target === modal && backdropPressModal === modal;
    backdropPressModal = null;
    if (intentional) dismissModalFromBackdrop(modal);
  });
  for (const type of ["input", "change"]) {
    modal.addEventListener(type, (event) => {
      if (event.target.closest?.("form")) modalsWithUnsavedInput.add(modal);
    });
  }
  // "reset" does not bubble, so listen during capture; a reset form has nothing left to lose.
  modal.addEventListener("reset", () => modalsWithUnsavedInput.delete(modal), true);
  modal.addEventListener("focusin", () => setTimeout(keepModalFieldVisible, 250));
});

document.addEventListener("input", (event) => {
  if (event.target.matches?.("input[data-decimal]")) event.target.setCustomValidity(decimalInputError(event.target));
}, true);
// Values set by code (reset, prefill) never fire "input", so refresh before any click or Enter can submit.
document.addEventListener("click", () => syncDecimalValidity(), true);
document.addEventListener("keydown", (event) => {
  if (event.key === "Enter") syncDecimalValidity();
}, true);

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") modals.forEach((modal) => { if (!modal.hidden && !modalHasUnsavedInput(modal)) closeModal(modal); });
  if (event.key !== "Tab") return;
  const modal = modals.find((item) => !item.hidden);
  if (!modal) return;
  const controls = [...modal.querySelectorAll("button:enabled, a[href], input:enabled, select:enabled, textarea:enabled, summary, [tabindex='0']")]
    .filter((item) => item.getClientRects().length);
  if (!controls.length) return;
  if (!controls.includes(document.activeElement) || document.activeElement === (event.shiftKey ? controls[0] : controls.at(-1))) {
    event.preventDefault();
    (event.shiftKey ? controls.at(-1) : controls[0]).focus();
  }
});

byId("food-form").addEventListener("submit", (event) => {
  event.preventDefault();
  if (!foodFormMode || (["search", "fast-food", "favorites"].includes(foodFormMode) && !selectedManualProduct)) {
    byId("food-form-error").textContent = appText("Choose a custom product or select a search result first.");
    return;
  }
  const form = event.currentTarget;
  const values = Object.fromEntries(new FormData(form));
  const amount = parseDecimal(values.amount);
  const nutrition = Object.fromEntries(["calories", ...MACROS].map((key) => [key, parseDecimal(values[key])]));
  if (!form.reportValidity()) return;
  const name = String(values.name).trim();
  const isPortion = foodFormUnit === "portion";
  if (!name || !Number.isFinite(amount) || amount < (isPortion ? 0.01 : 1) || amount > (isPortion ? 100 : 5000)
      || Object.keys(nutrition).some((key) => !String(values[key] ?? "").trim() || !Number.isFinite(nutrition[key]) || nutrition[key] < 0)) {
    byId("food-form-error").textContent = "Check your serving amount and nutrition values.";
    return;
  }
  const product = {
    name,
    brand: String(values.brand || "").trim(),
    ingredients: String(values.ingredients || "").trim(),
    proteinQualityOverride: values.proteinQuality || "auto",
    unit: foodFormUnit,
    ...(selectedManualProduct && !editingEntryId ? {
      barcode: selectedManualProduct.barcode,
      allergenTags: selectedManualProduct.allergenTags,
      traceTags: selectedManualProduct.traceTags,
    } : {}),
    ...nutrition,
  };
  if (selectedManualProduct?.ultraNutrients && !editingEntryId
      && product.name === selectedManualProduct.name
      && product.brand === (selectedManualProduct.brand || "")
      && product.ingredients === (selectedManualProduct.ingredients || "")
      && product.unit === (selectedManualProduct.unit || "g")
      && ["calories", ...MACROS].every((key) => product[key] === selectedManualProduct[key])) {
    product.ultraNutrients = selectedManualProduct.ultraNutrients;
  }
  if (editingEntryId) {
    const entry = state.entries.find((candidate) => candidate.id === editingEntryId);
    if (!entry) {
      byId("food-form-error").textContent = "This food is no longer in today's log.";
      return;
    }
    const updated = updateFoodEntry(entry, product, amount);
    if (!updated.ultraNutrients) {
      delete entry.ultraNutrients;
      delete entry.ultraBasis;
    }
    Object.assign(entry, updated);
    const saved = saveState();
    render();
    editingEntryId = null;
    closeModal(byId("food-modal"));
    if (saved) showToast(`${name} updated.`);
    return;
  }
  const saved = addEntry(product, amount);
  closeModal(byId("food-modal"));
  if (saved) showToast(`${name} added to today's log.`);
  showAddedAllergenAlert(product);
});

byId("food-list").addEventListener("click", (event) => {
  const button = event.target.closest("[data-save-favorite]");
  if (!button) return;
  const entry = state.entries.find((item) => item.id === button.dataset.saveFavorite);
  if (entry) saveFavoriteFromEntry(entry);
});

byId("personal-product-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  if (!form.reportValidity()) return;
  const values = Object.fromEntries(new FormData(form));
  const barcode = String(values.barcode || "").trim();
  if (barcode && !window.MacroFoodDataCentral.isValidGtin(barcode)) {
    form.elements.barcode.setCustomValidity("Enter a valid product barcode.");
    form.elements.barcode.reportValidity();
    return;
  }
  form.elements.barcode.setCustomValidity("");
  const product = window.MacroTrackerMealTools.normalizeProduct({
    id: crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`,
    name: String(values.name).trim(),
    barcode,
    unit: values.unit,
    calories: parseDecimal(values.calories),
    protein: parseDecimal(values.protein),
    carbs: parseDecimal(values.carbs),
    fat: parseDecimal(values.fat),
  });
  if (!product) {
    showToast("Check the product name and nutrition values.");
    return;
  }
  const collections = mealCollections();
  const existing = barcode ? collections.products.find((item) => item.barcode === barcode) : null;
  if (existing) {
    product.id = existing.id;
    collections.products = collections.products.map((item) => item.id === existing.id ? product : item);
  } else collections.products.push(product);
  if (saveMealCollections(collections)) {
    form.reset();
    showToast(existing ? "Your private barcode product was updated." : "Private barcode product saved.");
  }
});
byId("personal-product-form").addEventListener("input", (event) => {
  if (event.target.name === "barcode") event.target.setCustomValidity("");
});

byId("recipe-ingredient-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  if (!form.reportValidity()) return;
  const product = mealFoodOptions().find((item) => item.id === form.elements.food.value);
  const amount = parseDecimal(form.elements.amount.value);
  if (!product || !Number.isFinite(amount) || amount <= 0 || amount > 5000) {
    showToast("Choose a saved food and a valid ingredient amount.");
    return;
  }
  recipeDraft.push({
    food: window.MacroTrackerMealTools.normalizeProduct(product),
    amount,
  });
  form.elements.amount.value = product.unit === "portion" ? "1" : "100";
  renderMeals();
});

byId("recipe-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  if (!form.reportValidity()) return;
  const name = form.elements.name.value.trim();
  const servings = Number(form.elements.servings.value);
  const tools = window.MacroTrackerMealTools;
  const nutrition = tools.recipeNutrition(recipeDraft, servings);
  if (!name || name.length > 100 || !Number.isInteger(servings) || servings < 1 || servings > 100 || !nutrition) {
    showToast("Add at least one valid ingredient and check the number of servings.");
    return;
  }
  const boxInput = form.elements.boxes.value.trim();
  const boxes = boxInput === "" ? null : Number(boxInput);
  const maxBoxes = Math.min(servings, tools.MAX_MEAL_BOXES);
  if (boxes !== null && (!Number.isInteger(boxes) || boxes < 0 || boxes > maxBoxes)) {
    showToast(`Choose a whole number between 0 and ${maxBoxes} meal boxes.`);
    return;
  }
  const collections = mealCollections();
  if (!hasPlus() && collections.recipes.length >= FREE_RECIPE_LIMIT) {
    showToast(appText("Free accounts can save 3 recipes. Plus has no limit."));
    return;
  }
  if (!hasPlus() && boxes > 0 && collections.mealPreps.length >= FREE_MEAL_PREP_LIMIT) {
    showToast(appText("Free accounts can save 3 meal boxes. Plus has no limit."));
    return;
  }
  const recipe = {
    id: crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`,
    name,
    servings,
    ingredients: recipeDraft.map((item) => ({ food: { ...item.food }, amount: item.amount })),
  };
  if (boxes > 0) {
    const prep = tools.createMealPrep(recipe, boxes,
      crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`, servings);
    if (!prep) {
      showToast("Check the recipe totals before splitting it.");
      return;
    }
    collections.mealPreps.push(prep);
  }
  collections.recipes.push(recipe);
  const todayServings = boxes === null ? 0 : servings - boxes;
  const log = todayServings > 0 ? { product: { name, unit: "portion", ...nutrition }, amount: todayServings } : null;
  if (saveMealCollections(collections, log)) {
    recipeDraft = [];
    form.reset();
    form.elements.servings.value = "2";
    renderMeals();
    showToast(boxes === null ? `${name} saved as a recipe.`
      : `${name}: ${todayServings} servings logged today, ${boxes} meal boxes saved.`);
  }
});

byId("meals-panel").addEventListener("click", (event) => {
  const button = event.target.closest("[data-meal-action]");
  if (!button) return;
  const action = button.dataset.mealAction;
  const id = button.dataset.itemId;
  const collections = mealCollections();
  if (action === "remove-draft-ingredient") {
    recipeDraft.splice(Number(id), 1);
    renderMeals();
    return;
  }
  if (action === "add-favorite") {
    const product = collections.favorites.find((item) => item.id === id);
    if (product) addFavoriteToLog(product);
    return;
  }
  if (action === "favorite-product") {
    const product = collections.products.find((item) => item.id === id);
    if (product) saveFavoriteFromEntry({ ...product, amount: 100, calories: product.calories, protein: product.protein, carbs: product.carbs, fat: product.fat });
    return;
  }
  if (action === "add-recipe") {
    const recipe = collections.recipes.find((item) => item.id === id);
    if (recipe) addRecipeToLog(recipe);
    return;
  }
  if (action === "edit-recipe") {
    const recipe = collections.recipes.find((item) => item.id === id);
    recipeEdit = recipeEdit?.id === id ? null : {
      id,
      mode: "choose",
      values: {},
      ingredients: recipe?.ingredients.map((item) => ({
        food: { ...window.MacroTrackerMealTools.normalizeProduct(item.food) },
        amount: Number(item.amount),
      })) || [],
    };
    renderMeals();
    byId("meal-recipes").querySelector(".recipe-edit-form button")?.focus();
    return;
  }
  if (action === "edit-recipe-mode") {
    if (recipeEdit?.id !== id) return;
    recipeEdit.mode = button.dataset.editMode;
    renderMeals();
    byId("meal-recipes").querySelector(".recipe-edit-form input, .recipe-edit-form select")?.focus();
    return;
  }
  if (action === "back-to-recipe-edit-choices") {
    if (recipeEdit?.id !== id) return;
    recipeEdit.mode = "choose";
    recipeEdit.values = {};
    renderMeals();
    byId("meal-recipes").querySelector(".recipe-edit-form button")?.focus();
    return;
  }
  if (action === "remove-edit-ingredient") {
    if (recipeEdit?.id !== button.closest(".recipe-edit-form")?.dataset.recipeId) return;
    recipeEdit.ingredients.splice(Number(id), 1);
    renderMeals();
    return;
  }
  if (action === "add-edit-ingredient") {
    const form = button.closest(".recipe-edit-form");
    if (recipeEdit?.id !== id || !form) return;
    const product = mealFoodOptions().find((item) => item.id === form.elements.food.value);
    const amount = parseDecimal(form.elements["new-ingredient-amount"].value);
    if (!product || !Number.isFinite(amount) || amount <= 0 || amount > 5000) {
      showToast("Choose a saved food and a valid ingredient amount.");
      return;
    }
    recipeEdit.ingredients.push({ food: { ...window.MacroTrackerMealTools.normalizeProduct(product) }, amount });
    renderMeals();
    byId("meal-recipes").querySelector('.recipe-edit-form select[name="food"]')?.focus();
    return;
  }
  if (action === "cancel-recipe-edit") {
    recipeEdit = null;
    renderMeals();
    return;
  }
  if (action === "eat-meal-prep") {
    logMealPrepBox(id);
    return;
  }
  if (action === "reset-recipe-totals") {
    const recipe = collections.recipes.find((item) => item.id === id);
    if (!recipe) return;
    delete recipe.totals;
    recipeEdit = { id, mode: "totals", values: {}, ingredients: recipe.ingredients };
    if (saveMealCollections(collections)) showToast(`${recipe.name} uses ingredient totals again.`);
    return;
  }
  if (action === "split-recipe") {
    const recipe = collections.recipes.find((item) => item.id === id);
    const form = button.closest(".recipe-edit-form");
    if (!recipe || !form) return;
    if (!hasPlus() && collections.mealPreps.length >= FREE_MEAL_PREP_LIMIT) {
      showToast(appText("Free accounts can save 3 meal boxes. Plus has no limit."));
      return;
    }
    const { totals, boxes } = recipeEditValues(form);
    if (!totals) {
      showToast("Check the recipe totals before splitting it.");
      return;
    }
    const edited = { ...recipe, totals };
    const prep = window.MacroTrackerMealTools.createMealPrep(edited, boxes,
      crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`);
    if (!prep) {
      showToast(`Choose between 1 and ${window.MacroTrackerMealTools.MAX_MEAL_BOXES} meal boxes.`);
      return;
    }
    collections.recipes = collections.recipes.map((item) => item.id === id ? edited : item);
    collections.mealPreps.push(prep);
    recipeEdit = null;
    if (saveMealCollections(collections)) showToast(`${recipe.name} split into ${boxes} meal boxes.`);
    return;
  }
  if (action === "delete-favorite") collections.favorites = collections.favorites.filter((item) => item.id !== id);
  else if (action === "delete-product") collections.products = collections.products.filter((item) => item.id !== id);
  else if (action === "delete-recipe") collections.recipes = collections.recipes.filter((item) => item.id !== id);
  else if (action === "delete-meal-prep") collections.mealPreps = collections.mealPreps.filter((item) => item.id !== id);
  else return;
  saveMealCollections(collections);
});

byId("meals-panel").addEventListener("input", (event) => {
  const form = event.target.closest(".recipe-edit-form");
  if (!form || recipeEdit?.id !== form.dataset.recipeId) return;
  if (form.dataset.mode === "ingredients") {
    const input = event.target.closest("[data-recipe-ingredient-amount]");
    if (!input) return;
    const index = Number(input.dataset.recipeIngredientAmount);
    if (recipeEdit.ingredients[index]) recipeEdit.ingredients[index].amount = parseDecimal(input.value);
    return;
  }
  if (form.dataset.mode !== "totals") return;
  recipeEdit.values = Object.fromEntries(new FormData(form));
  updateSplitPreview(form);
});

byId("meals-panel").addEventListener("submit", (event) => {
  const form = event.target.closest(".recipe-edit-form");
  if (!form) return;
  event.preventDefault();
  if (!form.reportValidity()) return;
  const collections = mealCollections();
  const recipe = collections.recipes.find((item) => item.id === form.dataset.recipeId);
  if (form.dataset.mode === "ingredients") {
    const ingredients = Array.isArray(recipeEdit?.ingredients) ? recipeEdit.ingredients.map((item) => ({
      food: { ...item.food },
      amount: Number(item.amount),
    })) : [];
    if (!recipe || recipeEdit?.id !== recipe.id
        || !window.MacroTrackerMealTools.recipeNutrition(ingredients, recipe.servings)) {
      showToast("Add at least one valid ingredient and check each amount.");
      return;
    }
    const updated = { ...recipe, ingredients };
    delete updated.totals;
    collections.recipes = collections.recipes.map((item) => item.id === recipe.id ? updated : item);
    recipeEdit = null;
    if (saveMealCollections(collections)) showToast(`${recipe.name} ingredients updated.`);
    return;
  }
  if (form.dataset.mode !== "totals") return;
  const { totals, servings } = recipeEditValues(form);
  if (!recipe || !totals || !Number.isInteger(servings) || servings < 1 || servings > 100) {
    showToast("Check the recipe totals and servings.");
    return;
  }
  collections.recipes = collections.recipes.map((item) => item.id === recipe.id ? { ...item, totals, servings } : item);
  recipeEdit = null;
  if (saveMealCollections(collections)) showToast(`${recipe.name} updated.`);
});

byId("recipe-search").addEventListener("input", () => {
  fillMealSelect(byId("recipe-food"), mealFoodGroups(), "Save a favorite, product or log a food first", byId("recipe-search").value);
  updateRecipeAmountLabel();
});
byId("recipe-search").addEventListener("keydown", (event) => {
  if (event.key !== "Enter") return;
  event.preventDefault();
  searchRecipeProducts();
});
byId("recipe-product-search").addEventListener("click", searchRecipeProducts);
byId("recipe-food").addEventListener("change", () => {
  const product = mealFoodOptions().find((item) => item.id === byId("recipe-food").value);
  if (product) byId("recipe-ingredient-form").elements.amount.value = String(product.unit === "portion" ? 1 : product.defaultAmount || 100);
  updateRecipeAmountLabel();
});

byId("backup-file-input").addEventListener("change", (event) => previewBackupFile(event.currentTarget.files?.[0]));
byId("backup-merge-button").addEventListener("click", () => importBackup(false));
byId("backup-replace-button").addEventListener("click", () => importBackup(true));

byId("barcode-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const input = byId("barcode-input");
  const barcode = input.value.trim();
  if (!window.MacroFoodDataCentral.isValidGtin(barcode)) {
    input.setCustomValidity(appText("Enter a valid 8, 12, 13, or 14-digit barcode."));
  } else {
    input.setCustomValidity("");
  }
  if (!event.currentTarget.reportValidity()) return;
  lookupBarcode(barcode);
});
byId("barcode-input").addEventListener("input", (event) => event.currentTarget.setCustomValidity(""));

byId("food-mode-search").addEventListener("click", () => setFoodFormMode("search"));
byId("food-mode-custom").addEventListener("click", () => setFoodFormMode("custom"));
byId("food-mode-fast-food").addEventListener("click", () => setFoodFormMode("fast-food"));
byId("food-mode-favorites").addEventListener("click", () => setFoodFormMode("favorites"));
byId("food-mode-meal-preps").addEventListener("click", () => setFoodFormMode("meal-preps"));
byId("food-search-button").addEventListener("click", searchFoodProducts);
byId("food-form").elements.name.addEventListener("keydown", (event) => {
  if (event.key === "Enter" && ["search", "fast-food"].includes(foodFormMode)) {
    event.preventDefault();
    searchFoodProducts();
  }
  if (event.key === "Enter" && foodFormMode === "favorites" && !selectedManualProduct) {
    event.preventDefault();
    byId("food-favorites-results").querySelector("button")?.click();
  }
});
for (const field of ["name", "brand"]) {
  byId("food-form").elements[field].addEventListener("input", () => {
    foodSearchGeneration += 1;
    if (foodFormMode === "fast-food" && selectedManualProduct?.needsManualNutrition) return;
    const hadSelection = Boolean(selectedManualProduct);
    selectedManualProduct = null;
    updateFoodFormVisibility();
    byId("food-search-button").disabled = false;
    byId("food-search-results").replaceChildren();
    byId("food-search-status").textContent = hadSelection ? "Product selection cleared. Check nutrition and allergens." : "";
    if (foodFormMode === "favorites") renderFoodFavorites();
  });
}
byId("food-fast-food-fields").addEventListener("change", () => {
  byId("food-form").elements.name.value = "";
  searchRestaurantMenu();
});
byId("menu-custom").addEventListener("click", () => {
  const { restaurant, name } = byId("food-form").elements;
  if (!restaurant.value) return;
  selectFoodSearchProduct({
    name: name.value.trim(), brand: restaurant.value === "Mr York" ? "Mister York" : restaurant.value,
    ingredients: "", unit: "portion", defaultAmount: 1, needsManualNutrition: true,
  });
  if (name.value) byId("food-form").elements.calories.focus();
  else name.focus();
});

if (window.visualViewport) {
  window.visualViewport.addEventListener("resize", () => {
    updateModalViewport();
    setTimeout(keepModalFieldVisible, 50);
  });
  window.visualViewport.addEventListener("scroll", updateModalViewport);
}

byId("camera-start").addEventListener("click", startCamera);
byId("camera-select").addEventListener("change", async (event) => {
  saveCameraId(event.currentTarget.value);
  if (!cameraScanner || cameraStarting) return;
  const expectedVersion = cameraStopVersion + 1;
  const stopped = await stopCamera();
  if (stopped && cameraStopVersion === expectedVersion && !byId("scanner-modal").hidden) startCamera();
});

byId("goals-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  if (byId("goals-fields").disabled) return;
  if (!form.reportValidity()) return;
  const goals = Object.fromEntries(["calories", ...MACROS].map((key) => [key, parseDecimal(form.elements[key].value)]));
  if (Object.values(goals).some((goal) => !Number.isFinite(goal) || goal <= 0)) return;
  state.goals = goals;
  const saved = saveState();
  render();
  resetGoalsForm();
  if (saved) showToast("Daily goals updated.");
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
    console.error("Could not sign in to MacroTracker:", error);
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
    if (synced) setAccountMessage("Account created. Personalize your goals from the Goals tab when you're ready.");
  } catch (error) {
    console.error("Could not create a MacroTracker account:", error);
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

byId("legacy-review-button").addEventListener("click", reviewLegacyRecovery);
byId("legacy-restore-button").addEventListener("click", restoreLegacyRecovery);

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
    console.error("Could not retry MacroTracker sync:", error);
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

byId("download-device-data-button").addEventListener("click", () => {
  try {
    downloadDeviceData();
  } catch (error) {
    console.error("Could not export device data:", error);
    setAccountMessage("Couldn't download device data. Your food log is still on this device.", true);
  }
});

byId("signout-button").addEventListener("click", async () => {
  const button = byId("signout-button");
  button.disabled = true;
  try {
    if (storageWriteFailed && !saveState()) {
      setAccountMessage("Your latest changes are not saved on this device. Download device data and free storage before signing out.", true);
      return;
    }
    activationGeneration += 1;
    clearTimeout(cloudSyncTimer);
    if (cloudSyncReady) {
      try {
        await cloudSyncNowBeforeSignout();
      } catch (error) {
        console.warn("Could not finish the final account sync before sign-out:", error);
      }
    }
    await window.MacroMateSupabase.signOut();
    clearSummaryPreview();
    currentUser = null;
    rewards?.switchUser(null);
    achievements?.switchUser(null);
    cloudSyncReady = false;
    syncInfo = null;
    cloudPastEntries = [];
    activeStorageKey = GUEST_STORAGE_KEY;
    localPastEntries = loadPastEntries(activeStorageKey);
    applyState(loadState(activeStorageKey));
    guestStorageBaseline = localStorage.getItem(GUEST_STORAGE_KEY);
    render();
    renderAccountPanel();
    resetGoalsForm();
    renderGoalSetupForm();
    showToast("Signed out. Guest mode is ready.");
  } catch (error) {
    console.error("Could not sign out of MacroTracker:", error);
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
  const age = calculateAgeFromBirthDate(values.birthDate);
  const profile = {
    ...state.profile,
    age,
    calculatedAge: age,
    birthDate: values.birthDate,
    sex: values.sex,
    heightCm: parseDecimal(values.heightCm),
    weightKg: parseDecimal(values.weightKg),
    activityLevel: values.activityLevel,
    trainingType: values.trainingType,
    targetWeightKg: parseDecimal(values.targetWeightKg),
    goalSetupSkipped: false,
  };
  if (age === null) {
    error.textContent = "Enter a valid birthdate that is not in the future.";
    return;
  }
  if (age < 18) {
    error.textContent = "Personalized estimates are for adults only. You can skip this and set goals manually.";
    return;
  }
  if (!window.MacroMateGoalTargets.isValidWeight(profile.targetWeightKg)) {
    error.textContent = appText("Enter a target weight between 30 and 350 kg.");
    return;
  }
  const goals = calculateProfileGoals(profile);
  if (!goals) {
    error.textContent = "Check your age, height, weight, and activity selections.";
    return;
  }
  const logWeight = state.profile?.weightKg !== profile.weightKg || !Object.keys(profile.weightHistory || {}).length;
  rolloverDate();
  state.profile = logWeight ? window.MacroMateGoalTargets.recordWeight(profile, state.date) : profile;
  state.goals = goals;
  editingGoalProfile = false;
  const saved = saveState();
  render();
  resetGoalsForm();
  renderGoalSetupForm();
  if (saved) {
    showToast("Estimated goals saved. You can edit them any time.");
    setAccountMessage("Your estimated goals are ready. Review them in the Goals tab.", false);
  }
});

byId("skip-goal-setup").addEventListener("click", () => {
  editingGoalProfile = false;
  state.profile = { ...state.profile, goalSetupSkipped: true };
  const saved = saveState();
  renderGoalSetupForm();
  if (saved) showToast("You can personalize your goals later.");
});

byId("food-list").addEventListener("click", (event) => {
  const button = event.target.closest("[data-entry-id]");
  if (!button) return;
  if (button.classList.contains("edit-food")) {
    const entry = state.entries.find((item) => item.id === button.dataset.entryId);
    if (entry) openEditFoodForm(entry);
    return;
  }
  rolloverDate();
  state.entries = state.entries.filter((entry) => entry.id !== button.dataset.entryId);
  const saved = saveState();
  render();
  if (saved) showToast("Food removed from today's log.");
});

byId("goal-profile-change").addEventListener("click", () => {
  editingGoalProfile = true;
  renderGoalSetupForm();
});

byId("goal-setup-open").addEventListener("click", () => {
  if (state.profile?.goalSetupSkipped) byId("goal-setup-form").reset();
  editingGoalProfile = true;
  renderGoalSetupForm();
});

byId("cancel-goal-profile-edit").addEventListener("click", () => {
  editingGoalProfile = false;
  renderGoalSetupForm();
});

function selectMainTab(tab) {
  const selected = tab.dataset.mainTab;
  byId("food-shortcuts").open = false;
  const leavingGoals = selected !== "goals" && !byId("goals-panel").hidden;
  document.querySelectorAll("[data-main-tab]").forEach((candidate) => {
    const active = candidate === tab;
    candidate.classList.toggle("active", active);
    candidate.setAttribute("aria-selected", String(active));
    candidate.tabIndex = active ? 0 : -1;
  });
  document.querySelectorAll("[data-main-panel]").forEach((panel) => {
    panel.hidden = panel.dataset.mainPanel !== selected;
  });
  if (selected === "goals") {
    resetGoalsForm();
    renderGoalSetupForm();
  }
  if (leavingGoals) {
    editingAllergies = false;
    editingGoalProfile = false;
    refreshAccountInBackground();
  }
  if (selected === "analytics") {
    selectAnalyticsView("standard");
    renderAnalytics();
  }
  if (selected === "chatgpt" && summaryScope) refreshChatGPTSummary();
}

document.querySelectorAll("[data-main-tab]").forEach((tab) => {
  tab.addEventListener("click", () => {
    const reason = tabLockReason(tab.dataset.mainTab);
    if (!reason) {
      selectMainTab(tab);
      return;
    }
    showToast(appText(reason));
    if (!currentUser) {
      selectSettingsTab("account");
      renderAccountPanel();
      renderCountrySettings();
      showModal(byId("settings-modal"));
    }
  });
  tab.addEventListener("keydown", (event) => {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    const tabs = [...document.querySelectorAll("[data-main-tab]")]
      .filter((candidate) => candidate === tab || !tabLockReason(candidate.dataset.mainTab));
    const currentIndex = tabs.indexOf(tab);
    const nextIndex = event.key === "Home" ? 0
      : event.key === "End" ? tabs.length - 1
      : (currentIndex + (event.key === "ArrowRight" ? 1 : -1) + tabs.length) % tabs.length;
    const next = tabs[nextIndex];
    next.focus();
    next.click();
  });
});

byId("analytics-standard-button").addEventListener("click", () => selectAnalyticsView("standard"));
byId("analytics-ultra-button").addEventListener("click", () => selectAnalyticsView("ultra"));
byId("analytics-weight-button").addEventListener("click", () => selectAnalyticsView("weight"));
byId("analytics-rating-button").addEventListener("click", () => selectAnalyticsView("rating"));
// Runs before the buttons' own handlers so locked Plus views never open.
document.addEventListener("click", (event) => {
  if (!event.target.closest?.("[data-plus]") || hasPlus()) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  showToast(appText(currentUser ? "This is part of Plus." : "Sign in to try Plus free for 1 day."));
}, true);
byId("today-food-rating").addEventListener("click", () => {
  selectMainTab(byId("main-tab-analytics"));
  document.querySelector('[data-food-rating-range="week"]').click();
  selectAnalyticsView("rating");
  byId("analytics-panel").scrollIntoView?.({ block: "start" });
});

document.querySelectorAll("[data-analytics-range]").forEach((tab) => {
  tab.addEventListener("click", () => {
    analyticsRange = tab.dataset.analyticsRange;
    document.querySelectorAll("[data-analytics-range]").forEach((candidate) => {
      const active = candidate === tab;
      candidate.classList.toggle("active", active);
      candidate.setAttribute("aria-selected", String(active));
    });
    renderAnalytics();
  });
});

document.querySelectorAll("[data-food-rating-range]").forEach((tab) => {
  tab.addEventListener("click", () => {
    foodRatingRange = tab.dataset.foodRatingRange;
    document.querySelectorAll("[data-food-rating-range]").forEach((candidate) => {
      const active = candidate === tab;
      candidate.classList.toggle("active", active);
      candidate.setAttribute("aria-selected", String(active));
    });
    renderFoodRating();
  });
});

byId("analytics-metric").addEventListener("change", (event) => {
  analyticsMetric = event.target.value;
  byId("analytics-metric-selected").textContent = event.target.nextElementSibling.textContent;
  renderAnalytics();
});

byId("copy-analytics-summary").addEventListener("click", copyAnalyticsSummary);
document.querySelectorAll("[data-summary-scope]").forEach((button) => {
  button.addEventListener("click", () => {
    summaryScope = button.dataset.summaryScope;
    document.querySelectorAll("[data-summary-scope]").forEach((candidate) => {
      const active = candidate === button;
      candidate.classList.toggle("active", active);
      candidate.setAttribute("aria-pressed", String(active));
    });
    byId("summary-dates").hidden = summaryScope !== "custom";
    byId("summary-ultra-controls").hidden = summaryScope !== "today-ultra";
    if (summaryScope === "today-ultra") renderUltra();
    if (summaryScope === "custom" && !byId("summary-start").value && !byId("summary-end").value) {
      const start = dateFromKey(state.date);
      start.setDate(start.getDate() - 6);
      byId("summary-start").value = keyFromDate(start);
      byId("summary-end").value = state.date;
    }
    byId("summary-result").hidden = false;
    refreshChatGPTSummary();
  });
});
["summary-start", "summary-end"].forEach((id) => byId(id).addEventListener("change", refreshChatGPTSummary));
byId("analytics-metric").addEventListener("keydown", (event) => {
  if ((event.key === "Escape" || (event.key === "Enter" && event.target.matches('input[type="radio"]'))) && event.currentTarget.open) {
    event.preventDefault();
    event.currentTarget.open = false;
    event.currentTarget.querySelector("summary").focus();
  }
});
byId("analytics-metric").addEventListener("click", (event) => {
  if (event.target.matches('input[type="radio"]') && event.detail > 0) {
    event.currentTarget.open = false;
    event.currentTarget.querySelector("summary").focus();
  }
});
document.addEventListener("click", (event) => {
  const menu = byId("analytics-metric");
  if (menu.open && !menu.contains(event.target)) menu.open = false;
});

function refreshTimePace() {
  const totals = Object.fromEntries(["calories", ...MACROS].map((key) =>
    [key, state.entries.reduce((sum, entry) => sum + (Number(entry[key]) || 0), 0)]));
  renderPace(totals);
  renderAdvice();
  if (!byId("analytics-panel").hidden) renderAnalytics();
}

window.addEventListener("focus", () => {
  refreshDate();
  refreshTimePace();
  refreshAccountInBackground();
});
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) {
    refreshDate();
    refreshTimePace();
    refreshAccountInBackground();
  }
});
window.addEventListener("storage", (event) => {
  if (event.key === SUPABASE_SESSION_STORAGE_KEY && event.newValue && !currentUser) {
    window.MacroMateSupabase.getCurrentUser()
      .then((session) => {
        if (!session?.user) return;
        return activateAccount(session.user, { guestData: JSON.parse(serializedState()) });
      })
      .catch((error) => {
        console.error("Could not activate the account signed in from another tab:", error);
      });
    return;
  }
  if (currentUser && cloudSyncReady && (
    event.key === activeStorageKey
    || event.key === `${activeStorageKey}.sync`
  )) {
    refreshAccountInBackground();
  }
});
setInterval(() => {
  refreshDate();
  if (!document.hidden) {
    refreshTimePace();
    refreshAccountInBackground();
  }
}, 15_000);

initializeTheme();
renderAccountPanel();
render();
showAuthCallbackResult();
if (currentUser) {
  activateAccount(currentUser, { bootstrap: true }).catch((error) => {
    console.error("Could not restore MacroTracker account:", error);
    setAccountMessage(error.message || "Couldn't restore your account. Please sign in again.", true);
  });
} else if (initialSession?.access_token && initialSession.type !== "recovery") {
  window.MacroMateSupabase.getCurrentUser()
    .then((session) => {
      if (!session?.user) throw new Error("The confirmed account could not be restored.");
      return activateAccount(session.user, { guestData: JSON.parse(serializedState()) });
    })
    .catch((error) => {
      console.error("Could not restore confirmed MacroTracker account:", error);
      setAccountMessage("Couldn't restore your account. Please sign in with your username.", true);
    });
}
