"use strict";

const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

function createHandler(fetcher) {
  let handler;
  const sandbox = {
    Deno: {
      serve: (callback) => { handler = callback; },
      env: {
        get: (name) => ({
          SUPABASE_URL: "https://project.supabase.co",
          SUPABASE_ANON_KEY: "public-anon-jwt",
          SUPABASE_SERVICE_ROLE_KEY: "server-only-secret",
        })[name],
      },
    },
    crypto: crypto.webcrypto,
    TextEncoder,
    URLSearchParams,
    Request,
    Response,
    fetch: fetcher,
    console,
  };
  vm.runInNewContext(
    fs.readFileSync(path.join(__dirname, "../supabase/functions/sign-in-with-username/index.ts"), "utf8"),
    sandbox,
    { filename: "sign-in-with-username/index.ts" },
  );
  return handler;
}

test("username Edge Function returns a session but not the account email", async () => {
  const requests = [];
  const handler = createHandler(async (url, options = {}) => {
    requests.push([String(url), options]);
    if (String(url).includes("/rpc/consume_username_login_attempt")) return Response.json(true);
    if (String(url).includes("/rest/v1/account_profiles")) {
      return Response.json([{ user_id: "user-1" }]);
    }
    if (String(url).includes("/auth/v1/admin/users/")) {
      return Response.json({ id: "user-1", email: "person@example.com" });
    }
    return Response.json({
      access_token: "access",
      refresh_token: "refresh",
      expires_in: 3600,
      user: { email: "person@example.com", user_metadata: { username: "macro.mate" } },
    });
  });

  const response = await handler(new Request("https://function.example", {
    method: "POST",
    headers: { "content-type": "application/json", "cf-connecting-ip": "203.0.113.7" },
    body: JSON.stringify({ username: " Macro.Mate ", password: "password123" }),
  }));
  const body = await response.json();

  assert.equal(response.status, 200);
  assert.equal(body.user.email, undefined);
  assert.equal(body.user.user_metadata.username, "macro.mate");
  assert.equal(requests.filter(([url]) => url.includes("/rpc/consume_username_login_attempt")).length, 2);
  assert.ok(requests.some(([url]) => url.includes("/auth/v1/admin/users/")));
  const tokenRequest = requests.find(([url]) => url.includes("/auth/v1/token?"));
  assert.equal(JSON.parse(tokenRequest[1].body).email, "person@example.com");
  assert.ok(requests.every(([, options]) => !String(options.body || "").includes("server-only-secret")));
});

test("unknown usernames receive the same generic credentials error", async () => {
  const handler = createHandler(async (url) => {
    if (String(url).includes("/rpc/consume_username_login_attempt")) return Response.json(true);
    return Response.json([]);
  });

  const response = await handler(new Request("https://function.example", {
    method: "POST",
    headers: { "content-type": "application/json", "cf-connecting-ip": "203.0.113.8" },
    body: JSON.stringify({ username: "not-a-user", password: "password123" }),
  }));

  assert.equal(response.status, 401);
  assert.deepEqual(await response.json(), { message: "Invalid username or password." });
});

test("username sign-in rate limits before account lookup", async () => {
  const handler = createHandler(async () => Response.json(false));
  const response = await handler(new Request("https://function.example", {
    method: "POST",
    headers: { "content-type": "application/json", "cf-connecting-ip": "203.0.113.9" },
    body: JSON.stringify({ username: "macro.mate", password: "password123" }),
  }));

  assert.equal(response.status, 429);
  assert.equal((await response.json()).message, "Sign-in is temporarily unavailable. Try again later.");
});
