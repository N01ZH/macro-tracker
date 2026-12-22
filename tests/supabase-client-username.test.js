"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");
const { webcrypto } = require("node:crypto");
const usernameUtils = require("../username-utils.js");

function createClient(fetcher, { stored = new Map(), hash = "", search = "" } = {}) {
  const requests = [];
  const navigations = [];
  const sandbox = {
    window: {
      MACROMATE_SUPABASE_CONFIG: { url: "https://project.supabase.co", anonKey: "public-anon-jwt" },
      MacroMateUsername: usernameUtils,
      crypto: webcrypto,
      location: { hash, search, origin: "https://site.example", pathname: "/macro-tracker/" },
      history: { replaceState: (...args) => navigations.push(args) },
    },
    localStorage: {
      getItem: (key) => stored.get(key) || null,
      setItem: (key, value) => stored.set(key, String(value)),
      removeItem: (key) => stored.delete(key),
    },
    URLSearchParams,
    fetch: async (...args) => {
      requests.push(args);
      return fetcher(...args);
    },
    Date,
    console,
  };
  vm.runInNewContext(
    fs.readFileSync(path.join(__dirname, "../supabase-client.js"), "utf8"),
    sandbox,
    { filename: "supabase-client.js" },
  );
  return { client: sandbox.window.MacroMateSupabase, requests, stored, navigations };
}

test("box requests are account-bound and send only the time zone and box date", async () => {
  const { client, requests, stored } = createClient(async () => Response.json({
    user_id: "user-1", role: "free", zone: "UTC", boxes: 0, owned: ["c01"], streak: 0,
  }));
  stored.set("macromate.supabase.session", JSON.stringify({
    user: { id: "user-1" }, access_token: "access", expires_at: Date.now() / 1000 + 3600,
  }));
  await assert.rejects(client.rewardStatus("another"), /Sign in/);
  const result = await client.rewardStatus("user-1", "2026-12-04");
  assert.equal(requests.length, 1);
  assert.equal(result.owned[0], "c01");
  assert.deepEqual(JSON.parse(requests[0][1].body), {
    p_zone: Intl.DateTimeFormat().resolvedOptions().timeZone, p_open: "2026-12-04",
  });
});

test("username sign-in calls only the server-side username endpoint", async () => {
  const { client, requests, stored } = createClient(async () => new Response(JSON.stringify({
    access_token: "access",
    refresh_token: "refresh",
    expires_in: 3600,
    user: { id: "user-1", user_metadata: { username: "macro.mate" } },
  }), { status: 200 }));

  await client.signIn("  Macro.Mate ", "password123");

  assert.equal(requests.length, 1);
  assert.equal(requests[0][0], "https://project.supabase.co/functions/v1/sign-in-with-username");
  assert.deepEqual(JSON.parse(requests[0][1].body), { username: "macro.mate", password: "password123" });
  assert.equal(requests[0][1].headers.Authorization, "Bearer public-anon-jwt");
  assert.equal(JSON.parse(stored.get("macromate.supabase.session")).user.user_metadata.username, "macro.mate");
});

test("registration sends username metadata and recovery uses email", async () => {
  const { client, requests } = createClient(async (url) => {
    if (String(url).includes("/auth/v1/signup")) {
      return new Response(JSON.stringify({ user: { id: "user-2" } }), { status: 200 });
    }
    return new Response(null, { status: 204 });
  });

  await client.signUp(" Macro.Mate ", "person@example.com", "password123");
  await client.recoverPassword("person@example.com");

  assert.deepEqual(JSON.parse(requests[0][1].body), {
    email: "person@example.com",
    password: "password123",
    data: { username: "Macro.Mate" },
  });
  assert.match(String(requests[1][0]), /\/auth\/v1\/recover\?/);
  assert.deepEqual(JSON.parse(requests[1][1].body), { email: "person@example.com" });
});

test("password reset updates the authenticated user and clears the recovery session", async () => {
  const { client, requests, stored } = createClient(async () => new Response(JSON.stringify({ id: "user-3" }), { status: 200 }));
  stored.set("macromate.supabase.session", JSON.stringify({
    access_token: "recovery-token",
    refresh_token: "refresh-token",
    expires_at: Math.floor(Date.now() / 1000) + 3600,
  }));

  await client.updatePassword("a-new-password");

  assert.equal(requests[0][0], "https://project.supabase.co/auth/v1/user");
  assert.equal(requests[0][1].method, "PUT");
  assert.deepEqual(JSON.parse(requests[0][1].body), { password: "a-new-password" });
  assert.equal(requests[0][1].headers.Authorization, "Bearer recovery-token");
  assert.equal(stored.has("macromate.supabase.session"), false);
});

test("invalid usernames are rejected before making a sign-in request", async () => {
  const { client, requests } = createClient(async () => {
    throw new Error("The auth endpoint should not be called.");
  });

  await assert.rejects(client.signIn("bad username", "password123"), /valid username/);
  assert.equal(requests.length, 0);
});

test("sign-out clears a stale local session when remote logout is rejected", async () => {
  const stored = new Map([["macromate.supabase.session", JSON.stringify({
    access_token: "expired-access",
    refresh_token: "missing-refresh",
    expires_at: Math.floor(Date.now() / 1000) + 3600,
  })]]);
  const { client, requests } = createClient(async () => new Response(JSON.stringify({
    msg: "Invalid Refresh Token: Refresh Token Not Found",
  }), { status: 400 }), { stored });

  await client.signOut();

  assert.equal(requests.length, 1);
  assert.match(requests[0][0], /\/auth\/v1\/logout$/);
  assert.equal(stored.has("macromate.supabase.session"), false);
});

test("expired session refresh clears an invalid refresh token without throwing", async () => {
  const stored = new Map([["macromate.supabase.session", JSON.stringify({
    access_token: "expired-access",
    refresh_token: "missing-refresh",
    expires_at: Math.floor(Date.now() / 1000) - 1,
  })]]);
  const { client } = createClient(async () => new Response(JSON.stringify({
    msg: "Invalid Refresh Token: Refresh Token Not Found",
  }), { status: 400 }), { stored });

  assert.equal(await client.getSession(), null);
  assert.equal(stored.has("macromate.supabase.session"), false);
});

test("a delayed refresh cannot restore a session after sign-out", async () => {
  const stored = new Map([["macromate.supabase.session", JSON.stringify({
    access_token: "expired-access",
    refresh_token: "refresh-token",
    expires_at: Math.floor(Date.now() / 1000) - 1,
  })]]);
  let releaseRefresh;
  const { client, requests } = createClient((url) => {
    if (String(url).includes("grant_type=refresh_token")) {
      return new Promise((resolve) => { releaseRefresh = resolve; });
    }
    return Promise.resolve(new Response(null, { status: 204 }));
  }, { stored });

  const pendingSession = client.getSession();
  await new Promise((resolve) => setImmediate(resolve));
  await client.signOut();
  releaseRefresh(Response.json({
    access_token: "refreshed-access",
    refresh_token: "rotated-refresh",
    expires_in: 3600,
  }));

  assert.equal(await pendingSession, null);
  assert.equal(stored.has("macromate.supabase.session"), false);
  assert.equal(requests.length, 2);
});

test("conditionally updates account data using its last known revision", async () => {
  const { client, requests, stored } = createClient(async () => Response.json([{ revision: "new-revision" }]));
  stored.set("macromate.supabase.session", JSON.stringify({
    access_token: "access",
    expires_at: Math.floor(Date.now() / 1000) + 3600,
  }));
  await client.saveUserData({ user_id: "user-1", revision: "new-revision" }, "old-revision");
  const url = new URL(requests[0][0]);
  assert.equal(requests[0][1].method, "PATCH");
  assert.equal(url.searchParams.get("user_id"), "eq.user-1");
  assert.equal(url.searchParams.get("revision"), "eq.old-revision");
});

test("uses the guarded compact storage RPC after capability detection", async () => {
  const { client, requests, stored } = createClient(async (url) => {
    if (String(url).includes("read_storage_v2")) return Response.json([{ user_id: "user-1", entries: [], revision: "old" }]);
    return Response.json([{ revision: "new" }]);
  });
  stored.set("macromate.supabase.session", JSON.stringify({ access_token: "access", expires_at: Math.floor(Date.now() / 1000) + 3600 }));
  await client.getUserData("user-1");
  assert.equal(client.compactStorageEnabled(), true);
  const entries = { format: "macromate-food-cache-1", products: [], records: [] };
  await client.saveUserData({ user_id: "user-1", entries, goals: {}, profile: null, revision: "new", updated_at: "2026-01-01" }, "old");
  assert.match(requests[1][0], /rpc\/macromate_write_storage_v2$/);
  assert.deepEqual(JSON.parse(requests[1][1].body).p_entries, entries);
  assert.equal(JSON.parse(requests[1][1].body).p_expected_revision, "old");
});

test("only a missing RPC permits fallback to legacy account storage", async () => {
  const { client, requests, stored } = createClient(async (url) => String(url).includes("/rpc/")
    ? Response.json({ code: "PGRST202" }, { status: 404 }) : Response.json([{ user_id: "user-1", entries: [] }]));
  stored.set("macromate.supabase.session", JSON.stringify({ access_token: "access", expires_at: Math.floor(Date.now() / 1000) + 3600 }));
  assert.equal((await client.getUserData("user-1")).user_id, "user-1");
  assert.equal(client.compactStorageEnabled(), false);
  assert.equal(requests.length, 2);

  const denied = createClient(async () => Response.json({ code: "42501" }, { status: 403 }), { stored });
  await assert.rejects(denied.client.getUserData("user-1"), /Could not read account data/);
  assert.equal(denied.requests.length, 1);
});

test("rejects unexpected account rows from the compact endpoint", async () => {
  const { client, stored } = createClient(async () => Response.json([{ user_id: "another-user", entries: [] }]));
  stored.set("macromate.supabase.session", JSON.stringify({ access_token: "access", expires_at: Math.floor(Date.now() / 1000) + 3600 }));
  await assert.rejects(client.getUserData("user-1"), /Unexpected account data/);
});

test("refuses to overwrite account data after another device changes it", async () => {
  const { client, stored } = createClient(async () => Response.json([]));
  stored.set("macromate.supabase.session", JSON.stringify({
    access_token: "access",
    expires_at: Math.floor(Date.now() / 1000) + 3600,
  }));
  await assert.rejects(
    client.saveUserData({ user_id: "user-1", revision: "new-revision" }, "stale-revision"),
    /Sync conflict/,
  );
});

test("rejects unsolicited callback tokens without replacing an existing session", () => {
  const stored = new Map([["macromate.supabase.session", JSON.stringify({ access_token: "existing" })]]);
  const { client, navigations } = createClient(async () => {}, {
    stored,
    hash: "#access_token=attacker&refresh_token=attacker&type=signup",
  });
  assert.equal(client.peekSession().access_token, "existing");
  assert.match(client.getCallbackError(), /wasn't requested/);
  assert.equal(navigations[0][2], "/macro-tracker/");
});

for (const type of ["signup", "recovery"]) {
  test(`accepts a ${type} callback only for the matching browser request`, async () => {
    const stored = new Map();
    const initial = createClient(async () => Response.json({ user: { id: "user-1" } }), { stored });
    if (type === "signup") await initial.client.signUp("valid.user", "person@example.com", "password123");
    else await initial.client.recoverPassword("person@example.com");
    const redirect = new URL(new URL(initial.requests[0][0]).searchParams.get("redirect_to"));
    assert.equal(`${redirect.origin}${redirect.pathname}`, "https://site.example/macro-tracker/");
    const state = redirect.searchParams.get("mm_auth_state");
    assert.match(state, /^[0-9a-f]{64}$/);
    const hash = `#access_token=legitimate&refresh_token=refresh&type=${type}`;
    const forged = createClient(async () => {}, { stored, hash, search: "?mm_auth_state=wrong" });
    assert.equal(forged.client.peekSession(), null);
    assert.match(forged.client.getCallbackError(), /wasn't requested/);
    const accepted = createClient(async () => {}, { stored, hash, search: redirect.search });
    assert.equal(accepted.client.peekSession().access_token, "legitimate");
    assert.equal(accepted.client.peekSession().type, type);
    assert.equal(accepted.client.getCallbackError(), "");
    assert.equal(stored.has("macromate.supabase.pending-callback"), false);
  });

}

test("expired and incomplete callbacks show an error without replacing the current session", () => {
  for (const { hash, search } of [
    { hash: "#error=access_denied&error_code=otp_expired&error_description=expired", search: "?keep=1" },
    { hash: "", search: "?error=access_denied&error_code=otp_expired&error_description=expired&keep=1" },
    { hash: "#access_token=incomplete", search: "?keep=1" },
  ]) {
    const stored = new Map([["macromate.supabase.session", JSON.stringify({ access_token: "existing" })]]);
    const { client, navigations } = createClient(async () => {}, { stored, hash, search });
    assert.equal(client.peekSession().access_token, "existing");
    assert.match(client.getCallbackError(), /invalid or expired/i);
    assert.equal(navigations[0][2], "/macro-tracker/?keep=1");
  }
});

test("rejects expired or wrong-type callbacks", () => {
  const pending = { state: "known", type: "recovery", createdAt: Date.now() - 25 * 60 * 60 * 1000 };
  for (const [createdAt, type] of [[pending.createdAt, "recovery"], [Date.now(), "signup"]]) {
    const stored = new Map([["macromate.supabase.pending-callback", JSON.stringify({ ...pending, createdAt })]]);
    const { client } = createClient(async () => {}, {
      stored,
      search: "?mm_auth_state=known",
      hash: `#access_token=attacker&refresh_token=attacker&type=${type}`,
    });
    assert.equal(client.peekSession(), null);
    assert.match(client.getCallbackError(), /wasn't requested/);
  }
});
