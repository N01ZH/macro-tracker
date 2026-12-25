"use strict";

(function exposeMacroMateSupabase(root) {
  const config = root.MACROMATE_SUPABASE_CONFIG || {};
  const sessionKey = "macromate.supabase.session";
  const callbackKey = "macromate.supabase.pending-callback";
  let callbackError = "";
  let refreshPromise = null;
  let sessionGeneration = 0;
  let compactStorageEnabled = false;

  function isConfigured() {
    return Boolean(config.url && config.anonKey);
  }

  function getBaseUrl() {
    if (!isConfigured()) throw new Error("Supabase is not configured yet. Add your project URL and public anon key.");
    return String(config.url).replace(/\/+$/, "");
  }

  function peekSession() {
    try {
      return JSON.parse(localStorage.getItem(sessionKey) || "null");
    } catch (error) {
      console.error("Could not read the saved account session:", error);
      return null;
    }
  }

  function saveSession(session) {
    sessionGeneration += 1;
    if (!session?.access_token) {
      localStorage.removeItem(sessionKey);
      return null;
    }
    const saved = {
      ...session,
      expires_at: session.expires_at || Math.floor(Date.now() / 1000) + Number(session.expires_in || 3600),
    };
    localStorage.setItem(sessionKey, JSON.stringify(saved));
    return saved;
  }

  async function responseData(response) {
    const text = await response.text();
    let data = {};
    if (text) {
      try {
        data = JSON.parse(text);
      } catch {
        data = { message: text };
      }
    }
    if (!response.ok) {
      throw new Error(data.msg || data.message || data.error_description || data.error || `Supabase returned ${response.status}.`);
    }
    return data;
  }

  async function authRequest(path, body, token) {
    const headers = {
      "Content-Type": "application/json",
      apikey: config.anonKey,
    };
    if (token) headers.Authorization = `Bearer ${token}`;
    return responseData(await fetch(`${getBaseUrl()}/auth/v1/${path}`, {
      method: "POST",
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    }));
  }

  async function refreshSession() {
    if (refreshPromise) return refreshPromise;
    refreshPromise = (async () => {
      const generation = sessionGeneration;
      const originalSession = localStorage.getItem(sessionKey);
      const current = peekSession();
      if (!current?.refresh_token) {
        saveSession(null);
        return null;
      }
      const isUnchanged = () => generation === sessionGeneration && localStorage.getItem(sessionKey) === originalSession;
      try {
        const refreshed = await authRequest("token?grant_type=refresh_token", { refresh_token: current.refresh_token });
        if (!isUnchanged()) return peekSession();
        return saveSession(refreshed);
      } catch (error) {
        if (/invalid refresh token|refresh token (not found|is invalid)/i.test(error.message || "")) {
          if (isUnchanged()) {
            saveSession(null);
            localStorage.removeItem(callbackKey);
            return null;
          }
          return peekSession();
        }
        if (!isUnchanged()) return peekSession();
        throw error;
      }
    })();
    try {
      return await refreshPromise;
    } finally {
      refreshPromise = null;
    }
  }

  async function getSession() {
    const session = peekSession();
    if (!session?.access_token) return null;
    if (Number(session.expires_at) > Math.floor(Date.now() / 1000) + 60) return session;
    return refreshSession();
  }

  async function apiRequest(path, options = {}) {
    const session = await getSession();
    if (!session) throw new Error("Please sign in again to sync your account.");
    const headers = {
      apikey: config.anonKey,
      Authorization: `Bearer ${session.access_token}`,
      ...(options.headers || {}),
    };
    return fetch(`${getBaseUrl()}${path}`, { ...options, headers });
  }

  async function rewardStatus(userId, openDate = null) {
    let session = await getSession();
    if (session?.type === "signup" && !session.user) session = await getCurrentUser();
    if (!userId || session?.user?.id !== userId || session.type === "recovery") {
      throw new Error("Sign in again to use rewards.");
    }
    const result = await responseData(await fetch(`${getBaseUrl()}/rest/v1/rpc/macromate_reward_status`, {
      method: "POST",
      headers: { apikey: config.anonKey, Authorization: `Bearer ${session.access_token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ p_zone: Intl.DateTimeFormat().resolvedOptions().timeZone, p_open: openDate }),
    }));
    if (result?.user_id !== userId || !["free", "goat", "ultra_instinkt"].includes(result.role)
        || !Array.isArray(result.owned) || !Number.isInteger(result.boxes) || result.boxes < 0
        || !Number.isInteger(result.streak) || result.streak < 0 || result.streak > 6 || !result.zone
        || (result.trial_ends_at != null && !Number.isFinite(Date.parse(result.trial_ends_at)))
        || (result.boxes > 0 && !/^\d{4}-\d{2}-\d{2}$/.test(result.next_box))) {
      throw new Error("Unexpected reward status.");
    }
    return result;
  }

  async function achievementStatus(userId) {
    let session = await getSession();
    if (session?.type === "signup" && !session.user) session = await getCurrentUser();
    if (!userId || session?.user?.id !== userId || session.type === "recovery") {
      throw new Error("Sign in again to use achievements.");
    }
    const result = await responseData(await fetch(`${getBaseUrl()}/rest/v1/rpc/macromate_achievement_status`, {
      method: "POST",
      headers: { apikey: config.anonKey, Authorization: `Bearer ${session.access_token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ p_zone: Intl.DateTimeFormat().resolvedOptions().timeZone }),
    }));
    const date = /^\d{4}-\d{2}-\d{2}$/;
    if (result?.user_id !== userId || !result.zone || !date.test(result.today) || !Array.isArray(result.achievements)
        || result.achievements.some((item) => typeof item?.id !== "string"
          || !Number.isInteger(item.progress) || item.progress < 0
          || !Number.isInteger(item.target) || item.target < 1
          || (item.unlocked_on !== null && !date.test(item.unlocked_on)))) {
      throw new Error("Unexpected achievement status.");
    }
    return result;
  }

  async function signUp(username, email, password) {
    const trimmedUsername = String(username || "").trim();
    if (!root.MacroMateUsername.isValidUsername(trimmedUsername)) {
      throw new Error("Choose a username with 3–24 letters, numbers, periods, underscores, or hyphens.");
    }
    const redirectTo = createCallbackRedirect("signup");
    try {
      const query = new URLSearchParams({ redirect_to: redirectTo });
      const data = await authRequest(`signup?${query}`, {
        email: String(email || "").trim(),
        password,
        data: { username: trimmedUsername },
      });
      if (data.access_token) {
        localStorage.removeItem(callbackKey);
        saveSession(data);
      }
      return data;
    } catch (error) {
      localStorage.removeItem(callbackKey);
      throw error;
    }
  }

  async function signIn(username, password) {
    const normalizedUsername = root.MacroMateUsername.normalizeUsername(username);
    if (!root.MacroMateUsername.isValidUsername(normalizedUsername)) {
      throw new Error("Enter a valid username and password.");
    }
    const response = await fetch(`${getBaseUrl()}/functions/v1/sign-in-with-username`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: config.anonKey,
        Authorization: `Bearer ${config.anonKey}`,
      },
      body: JSON.stringify({ username: normalizedUsername, password }),
    });
    const data = await responseData(response);
    localStorage.removeItem(callbackKey);
    saveSession(data);
    return data;
  }

  async function recoverPassword(email) {
    const redirectTo = createCallbackRedirect("recovery");
    const query = new URLSearchParams({ redirect_to: redirectTo });
    try {
      return await authRequest(`recover?${query}`, { email: String(email || "").trim() });
    } catch (error) {
      localStorage.removeItem(callbackKey);
      throw error;
    }
  }

  async function updatePassword(password) {
    const session = await getSession();
    if (!session) throw new Error("This password reset link is invalid or expired. Request a new one.");
    const response = await fetch(`${getBaseUrl()}/auth/v1/user`, {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        apikey: config.anonKey,
        Authorization: `Bearer ${session.access_token}`,
      },
      body: JSON.stringify({ password }),
    });
    const user = await responseData(response);
    saveSession(null);
    return user;
  }

  async function signOut() {
    const session = peekSession();
    saveSession(null);
    localStorage.removeItem(callbackKey);
    if (session?.access_token) {
      try {
        await authRequest("logout", undefined, session.access_token);
      } catch (error) {
        // The refresh or access token may already be revoked. Local sign-out
        // must still succeed and clear the stale browser session.
        console.error("Could not revoke the remote MacroTracker session:", error);
      }
    }
  }

  async function getCurrentUser() {
    const session = await getSession();
    if (!session) return null;
    const response = await fetch(`${getBaseUrl()}/auth/v1/user`, {
      headers: {
        apikey: config.anonKey,
        Authorization: `Bearer ${session.access_token}`,
      },
    });
    const user = await responseData(response);
    return { ...session, user };
  }

  async function getUserData(userId) {
    const compactResponse = await apiRequest("/rest/v1/rpc/macromate_read_storage_v2", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{}",
    });
    if (compactResponse.ok) {
      const rows = await responseData(compactResponse);
      if (!Array.isArray(rows) || rows.length > 1 || (rows.length === 1 && rows[0].user_id !== userId)) {
        throw new Error("Unexpected account data returned by Supabase.");
      }
      compactStorageEnabled = true;
      return rows[0] || null;
    }
    const failure = await compactResponse.text();
    let missingFunction = false;
    try {
      missingFunction = compactResponse.status === 404 && JSON.parse(failure).code === "PGRST202";
    } catch {
      // Only a known missing-function response permits the legacy fallback.
    }
    if (!missingFunction) throw new Error(`Could not read account data (${compactResponse.status}): ${failure}`);
    compactStorageEnabled = false;
    const query = new URLSearchParams({
      select: "user_id,goals,entries,profile,revision,updated_at",
      user_id: `eq.${userId}`,
      limit: "1",
    });
    const response = await apiRequest(`/rest/v1/macromate_data?${query}`);
    const rows = await responseData(response);
    return rows[0] || null;
  }

  async function saveUserData(data, expectedRevision) {
    if (compactStorageEnabled) {
      const response = await apiRequest("/rest/v1/rpc/macromate_write_storage_v2", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          p_goals: data.goals,
          p_entries: data.entries,
          p_profile: data.profile,
          p_revision: data.revision,
          p_updated_at: data.updated_at,
          p_expected_revision: expectedRevision || null,
        }),
      });
      const rows = await responseData(response);
      if (!Array.isArray(rows) || rows.length !== 1 || rows[0].revision !== data.revision) {
        throw new Error("Sync conflict: account data changed on another device.");
      }
      return;
    }
    const query = new URLSearchParams({ select: "revision" });
    if (expectedRevision) {
      query.set("user_id", `eq.${data.user_id}`);
      query.set("revision", `eq.${expectedRevision}`);
    }
    const response = await apiRequest(`/rest/v1/macromate_data?${query}`, {
      method: expectedRevision ? "PATCH" : "POST",
      headers: {
        "Content-Type": "application/json",
        Prefer: "return=representation",
      },
      body: JSON.stringify(data),
    });
    if (response.status === 409) throw new Error("Sync conflict: account data changed on another device.");
    const rows = await responseData(response);
    if (!Array.isArray(rows) || rows.length !== 1 || rows[0].revision !== data.revision) {
      throw new Error("Sync conflict: account data changed on another device.");
    }
  }

  function createCallbackRedirect(type) {
    const bytes = new Uint8Array(32);
    root.crypto.getRandomValues(bytes);
    const state = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
    localStorage.setItem(callbackKey, JSON.stringify({ state, type, createdAt: Date.now() }));
    const query = new URLSearchParams({ mm_auth_state: state });
    return `${root.location.origin}${root.location.pathname}?${query}`;
  }

  function restoreSessionFromUrl() {
    const params = new URLSearchParams(root.location.hash.slice(1));
    const accessToken = params.get("access_token");
    const refreshToken = params.get("refresh_token");
    const query = new URLSearchParams(root.location.search);
    const hasQueryError = query.has("error") && query.has("error_code");
    const hasCallbackError = params.has("error") || params.has("error_code") || hasQueryError;
    if (!hasCallbackError && !params.has("access_token") && !params.has("refresh_token")) return;
    const callbackState = query.get("mm_auth_state");
    query.delete("mm_auth_state");
    if (hasQueryError) {
      for (const key of ["error", "error_code", "error_description"]) query.delete(key);
    }
    const remainingQuery = query.toString();
    root.history.replaceState(null, "", `${root.location.pathname}${remainingQuery ? `?${remainingQuery}` : ""}`);
    if (hasCallbackError || !accessToken || !refreshToken) {
      callbackError = "This account link is invalid or expired. Request a new link.";
      return;
    }
    let pending;
    try {
      pending = JSON.parse(localStorage.getItem(callbackKey) || "null");
    } catch (error) {
      console.error("Could not read the pending account confirmation:", error);
    }
    const type = params.get("type") || "";
    if (!pending || !callbackState || pending.state !== callbackState || pending.type !== type
        || !Number.isFinite(pending.createdAt) || Date.now() - pending.createdAt > 24 * 60 * 60 * 1000
        || pending.createdAt > Date.now()) {
      callbackError = "This account link wasn't requested in this browser or has expired. Request a new link.";
      console.error(callbackError);
      return;
    }
    localStorage.removeItem(callbackKey);
    saveSession({
      access_token: accessToken,
      refresh_token: refreshToken,
      expires_in: params.get("expires_in") || 3600,
      token_type: params.get("token_type") || "bearer",
      type,
    });
  }

  restoreSessionFromUrl();

  root.MacroMateSupabase = Object.freeze({
    isConfigured,
    getCallbackError: () => callbackError,
    peekSession,
    getSession,
    getCurrentUser,
    signUp,
    signIn,
    recoverPassword,
    updatePassword,
    signOut,
    getUserData,
    saveUserData,
    rewardStatus,
    achievementStatus,
    compactStorageEnabled: () => compactStorageEnabled,
  });
})(window);
