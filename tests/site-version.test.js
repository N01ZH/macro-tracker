"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const root = path.join(__dirname, "..");
const source = fs.readFileSync(path.join(root, "app.js"), "utf8");
const guard = source.slice(source.indexOf('if (["theme-choices"'), source.indexOf('byId("scan-button").addEventListener'));

function runGuard(href, matching = false) {
  const messages = [];
  const redirects = [];
  const cleaned = [];
  const context = {
    byId: () => matching ? {} : null,
    document: {
      createElement: () => ({ setAttribute() {} }),
      body: { prepend: (element) => messages.push(element.textContent) },
    },
    window: { location: { href, replace: (target) => redirects.push(target) }, history: { state: null, replaceState: (_state, _title, target) => cleaned.push(target) } },
    URL, Date,
  };
  let error;
  try { vm.runInNewContext(guard, context); } catch (caught) { error = caught; }
  return { messages, redirects, cleaned, error };
}

test("mismatched cached HTML triggers one reload and a visible message", () => {
  const first = runGuard("https://example.com/macro-tracker/?tab=goals");
  assert.match(first.error.message, /mismatched site files/);
  assert.match(first.messages[0], /saved data will not be cleared/i);
  assert.equal(first.redirects.length, 1);
  const target = new URL(first.redirects[0]);
  assert.equal(target.searchParams.get("tab"), "goals");
  assert.ok(target.searchParams.has("macrotracker-refresh"));
  const second = runGuard(target.href);
  assert.equal(second.redirects.length, 0);
  assert.match(second.messages[0], /refresh this page/i);
});

test("matching HTML does not reload", () => {
  const result = runGuard("https://example.com/macro-tracker/", true);
  assert.equal(result.error, undefined);
  assert.equal(result.redirects.length, 0);
});

test("successful recovery removes the marker so a later mismatch can retry", () => {
  const result = runGuard("https://example.com/?tab=goals&macrotracker-refresh=123#section", true);
  const url = new URL(result.cleaned[0]);
  assert.equal(url.searchParams.get("tab"), "goals");
  assert.equal(url.hash, "#section");
  assert.equal(url.searchParams.has("macrotracker-refresh"), false);
  assert.equal(runGuard(url.href).redirects.length, 1);
});

test("all local application styles and scripts have a common cache version", () => {
  const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
  const urls = [...html.matchAll(/(?:src|href)="([^"]+\.(?:js|css)(?:\?[^"]*)?)"/g)].map((match) => match[1]);
  assert.equal(urls.length, 18);
  const workflow = fs.readFileSync(path.join(root, ".github/workflows/pages.yml"), "utf8");
  for (const url of urls) {
    const file = url.split("?")[0];
    assert.ok(fs.existsSync(path.join(root, file)) && workflow.includes(file), `${file} must be published`);
  }
  const versions = urls.map((url) => new URL(url, "https://example.com/").searchParams.get("v"));
  assert.ok(versions.every((version) => version && version === versions[0]));
});

test("meal tools switch to a single column on mobile after the desktop grid rule", () => {
  const styles = fs.readFileSync(path.join(root, "styles.css"), "utf8");
  const mobileRules = styles.slice(styles.lastIndexOf("@media (max-width: 720px)"));
  assert.match(mobileRules, /\.meal-tools-grid\s*\{\s*grid-template-columns:\s*minmax\(0,\s*1fr\)/);
});

test("the HTML supplies mutually exclusive theme controls required by the app", () => {
  const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
  const inputs = [...html.matchAll(/<input\b[^>]*name="theme"[^>]*>/g)].map((match) => match[0]);
  assert.equal(inputs.length, 3);
  for (const [id, value] of [["theme-plain", "plain"], ["theme-light", "light"], ["theme-girly", "girly"]]) {
    assert.ok(inputs.some((input) => input.includes(`id="${id}"`) && input.includes('type="radio"') && input.includes(`value="${value}"`)));
  }
  assert.doesNotMatch(html, /Extra dark/);
});

test("the Meals tab retains recipes without shopping-list or meal-planner UI", () => {
  const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
  const meals = html.slice(html.indexOf('id="meals-panel"'), html.indexOf('id="goals-panel"'));
  assert.match(meals, /Recipe builder/);
  assert.doesNotMatch(meals, /shopping list|grocery|meal plan|meal-plan/i);
});

test("theme artwork has non-interactive side decorations and a background pattern", () => {
  const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
  const artwork = html.slice(html.indexOf('<div class="black-pattern'), html.indexOf('<div id="goal-glow"'));
  for (const theme of ["black", "girly"]) {
    assert.match(artwork, new RegExp(`<div class="${theme}-pattern theme-art" aria-hidden="true">`));
  }
  assert.equal((artwork.match(/class="theme-art-side theme-art-left"/g) || []).length, 2);
  assert.equal((artwork.match(/class="theme-art-side theme-art-right"/g) || []).length, 2);
  for (const theme of ["black", "girly"]) {
    assert.match(artwork, new RegExp(`<pattern id="${theme}-scatter"`));
    assert.match(artwork, new RegExp(`fill="url\\(#${theme}-scatter\\)"`));
  }
  for (const [, id] of artwork.matchAll(/<use href="#([^"]+)"/g)) {
    assert.ok(artwork.includes(`id="${id}"`), `Missing artwork definition: ${id}`);
  }
});

test("the header dragon is decorative and leaves settings accessible", () => {
  const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
  const header = html.match(/<header class="topbar">([\s\S]*?)<\/header>/)[1];
  assert.match(header, /class="header-dragon" aria-hidden="true"/);
  assert.match(header, /class="header-dragon-tail"[^>]*aria-hidden="true"/);
  assert.match(header, /<button[^>]*id="settings-button"[^>]*aria-label="Open settings"/);
  assert.match(header, /<a class="brand"[^>]*aria-label="MacroTracker home"/);
});

test("Girly Pop artwork includes flowers, needles, and sugar piles", () => {
  const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
  const artwork = html.slice(html.indexOf('<div class="girly-pattern'), html.indexOf('<div id="goal-glow"'));
  const header = html.match(/<header class="topbar">([\s\S]*?)<\/header>/)[1];
  for (const id of ["art-flower", "art-needle", "art-sugar"]) {
    assert.match(artwork, new RegExp(`id="${id}"`));
    assert.match(artwork, new RegExp(`href="#${id}"`));
    assert.match(header, new RegExp(`href="#${id}"`));
  }
  assert.match(header, /class="girly-header-art"[^>]*aria-hidden="true"/);
});

test("main tabs have introductions and weight fields are separate from automatic goals", () => {
  const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
  for (const id of ["today-panel", "meals-panel", "goals-panel", "analytics-panel", "chatgpt-panel"]) {
    const panel = html.slice(html.indexOf(`id="${id}"`));
    assert.match(panel.slice(0, 900), /class="tab-intro"/, `${id} needs an introduction`);
  }
  const tabs = [...html.matchAll(/data-main-tab="([^"]+)"/g)].map((match) => match[1]);
  assert.deepEqual(tabs, ["today", "analytics", "goals", "meals", "chatgpt"]);
  const goals = html.slice(html.indexOf('id="goals-panel"'), html.indexOf('id="analytics-panel"'));
  assert.ok(goals.indexOf('id="goal-setup-form"') < goals.indexOf('id="goals-summary"'));
  assert.ok(goals.indexOf('id="weight-section"') < goals.indexOf('id="goal-setup-section"'));
  assert.match(goals, /<form id="weight-form"[\s\S]*?name="weightKg"[\s\S]*?name="targetWeightKg"/);
});

test("macro, weight, and amount fields accept comma decimals while count fields stay whole numbers", () => {
  const html = fs.readFileSync(path.join(root, "index.html"), "utf8") + source;
  const inputs = [...html.matchAll(/<input name="([^"]+)"[^>]*>/g)];
  const decimal = inputs.filter(([tag]) => tag.includes("data-decimal"));
  assert.ok(decimal.length >= 24);
  for (const [tag] of decimal) {
    assert.match(tag, /type="text" inputmode="decimal"/);
    assert.match(tag, /\bmin="[^"]+"[^>]*\bmax="[^"]+"/);
  }
  const numeric = inputs.filter(([tag]) => tag.includes('type="number"')).map(([, name]) => name);
  assert.deepEqual(numeric, ["servings", "boxes", "servings", "boxes"]);
});

test("footer presents the support address and a decorative bicep", () => {
  const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
  const footer = html.match(/<footer>([\s\S]*?)<\/footer>/)[1];
  assert.match(footer, /For support email at <a href="mailto:idontcare@IamGmail\.com">idontcare@IamGmail\.com<\/a> ❤️/);
  assert.match(footer, /<svg class="footer-bicep"[^>]*aria-hidden="true"/);
  assert.match(footer, /MADE FOR YOUR EVERYDAY/);
  assert.match(footer, /href="math\.html" target="_blank" rel="noopener noreferrer">How calculations work/);
  assert.doesNotMatch(footer, /Small steps/);
});

test("the public calculation guide includes documented formula sections", () => {
  const html = fs.readFileSync(path.join(root, "math.html"), "utf8");
  for (const heading of ["Näring från livsmedel", "Personliga kalorimål", "Protein, fett och kolhydrater", "Recept", "% DRI i Ultra Macro", "Temalådor"]) {
    assert.ok(html.includes(heading), `${heading} should be explained`);
  }
  assert.match(html, /Viloförbrukning \(kcal\/dag\) = 10 × vikt/);
  assert.match(html, /Protein \(g\/dag\) = avrunda/);
});

test("goal arm starts with the under-goal illustration visible", () => {
  const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
  assert.match(html, /<span id="goal-arm-under" class="goal-arm-under"><svg/);
  assert.match(html, /<span id="goal-arm-met" class="goal-arm-met" hidden><svg/);
  assert.match(html, /id="goal-arm" class="goal-arm" role="img" aria-label="Daily protein goal not yet reached"/);
});

test("country settings are in Account between the signed-in card and account actions", () => {
  const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
  const account = html.indexOf('id="settings-panel-account"');
  const card = html.indexOf('class="signed-in-card"', account);
  const country = html.indexOf('class="country-setting"', card);
  const actions = html.indexOf('id="account-signed-in-actions"', country);
  assert.ok(account !== -1 && card > account && country > card && actions > country);
  assert.match(html.slice(card, country), /<\/div>\s*<\/div>\s*<section\s*$/);
});
