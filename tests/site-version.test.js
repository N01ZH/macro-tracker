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
  assert.equal(urls.length, 9);
  const versions = urls.map((url) => new URL(url, "https://example.com/").searchParams.get("v"));
  assert.ok(versions.every((version) => version && version === versions[0]));
});

test("the HTML supplies mutually exclusive theme controls required by the app", () => {
  const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
  const inputs = [...html.matchAll(/<input\b[^>]*name="theme"[^>]*>/g)].map((match) => match[0]);
  assert.equal(inputs.length, 3);
  for (const [id, value] of [["theme-light", "light"], ["theme-gray", "gray"], ["theme-girly", "girly"]]) {
    assert.ok(inputs.some((input) => input.includes(`id="${id}"`) && input.includes('type="radio"') && input.includes(`value="${value}"`)));
  }
  assert.doesNotMatch(html, /Extra dark/);
});
