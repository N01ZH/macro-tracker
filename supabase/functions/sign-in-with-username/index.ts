const usernamePattern = /^[a-z0-9._-]{3,24}$/;
const invalidCredentials = { message: "Invalid username or password." };
const corsHeaders = {
  "Access-Control-Allow-Headers": "authorization, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Origin": "*",
  "Cache-Control": "no-store",
};

function respond(status, body) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

async function sha256(value) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function consumeLimit(url, serviceRoleKey, keyHash, maximum) {
  const response = await fetch(`${url}/rest/v1/rpc/consume_username_login_attempt`, {
    method: "POST",
    headers: {
      apikey: serviceRoleKey,
      Authorization: `Bearer ${serviceRoleKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      p_key_hash: keyHash,
      p_max_attempts: maximum,
      p_window_seconds: 900,
    }),
  });
  if (!response.ok) throw new Error("Username login rate-limit request failed.");
  return (await response.json()) === true;
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (request.method !== "POST") return respond(405, { message: "Method not allowed." });

  const supabaseUrl = Deno.env.get("SUPABASE_URL")?.replace(/\/+$/, "");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !anonKey || !serviceRoleKey) {
    console.error("Username sign-in function is missing Supabase environment configuration.");
    return respond(503, { message: "Sign-in is temporarily unavailable." });
  }

  let username = "";
  let password = "";
  try {
    const body = await request.json();
    username = String(body.username || "").trim().toLowerCase();
    password = String(body.password || "");
  } catch {
    return respond(400, invalidCredentials);
  }
  if (!usernamePattern.test(username) || password.length < 8 || password.length > 128) {
    return respond(400, invalidCredentials);
  }

  try {
    const forwardedFor = request.headers.get("x-forwarded-for");
    const clientIp = request.headers.get("cf-connecting-ip")
      || forwardedFor?.split(",").at(-1)?.trim()
      || "unknown";
    const ipKey = await sha256(`ip:${clientIp}`);
    const usernameKey = await sha256(`username:${clientIp}:${username}`);
    const [ipAllowed, usernameAllowed] = await Promise.all([
      consumeLimit(supabaseUrl, serviceRoleKey, ipKey, 30),
      consumeLimit(supabaseUrl, serviceRoleKey, usernameKey, 8),
    ]);
    if (!ipAllowed || !usernameAllowed) {
      return respond(429, { message: "Sign-in is temporarily unavailable. Try again later." });
    }

    const profileQuery = new URLSearchParams({
      select: "user_id",
      username_normalized: `eq.${username}`,
      limit: "1",
    });
    const profileResponse = await fetch(`${supabaseUrl}/rest/v1/account_profiles?${profileQuery}`, {
      headers: {
        apikey: serviceRoleKey,
        Authorization: `Bearer ${serviceRoleKey}`,
      },
    });
    if (!profileResponse.ok) throw new Error("Username profile lookup failed.");
    const profiles = await profileResponse.json();
    const userId = profiles[0]?.user_id;
    const lookupId = userId || "00000000-0000-0000-0000-000000000000";

    const userResponse = await fetch(`${supabaseUrl}/auth/v1/admin/users/${encodeURIComponent(lookupId)}`, {
      headers: {
        apikey: serviceRoleKey,
        Authorization: `Bearer ${serviceRoleKey}`,
      },
    });
    if (userId && !userResponse.ok) throw new Error("Account lookup failed.");
    const userData = userResponse.ok ? await userResponse.json() : null;
    const email = userId ? userData?.email : null;

    const authResponse = await fetch(`${supabaseUrl}/auth/v1/token?grant_type=password`, {
      method: "POST",
      headers: {
        apikey: anonKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ email: email || "unregistered-user@invalid.invalid", password }),
    });
    if (!userId || !email || authResponse.status === 400 || authResponse.status === 401) {
      return respond(401, invalidCredentials);
    }
    if (!authResponse.ok) throw new Error("Supabase Auth sign-in failed.");
    const session = await authResponse.json();
    if (session.user) delete session.user.email;
    return respond(200, session);
  } catch (error) {
    console.error("Username sign-in failed.", error);
    return respond(503, { message: "Sign-in is temporarily unavailable." });
  }
});
