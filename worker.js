import { createRemoteJWKSet, jwtVerify, base64url } from "jose";
import awards from "./public/awards.json" with { type: "json" };

const providers = {
  google: {
    issuer: "https://accounts.google.com",
    auth: "https://accounts.google.com/o/oauth2/v2/auth",
    token: "https://oauth2.googleapis.com/token",
    keys: "https://www.googleapis.com/oauth2/v3/certs",
  },
  telegram: {
    issuer: "https://oauth.telegram.org",
    auth: "https://oauth.telegram.org/auth",
    token: "https://oauth.telegram.org/token",
    keys: "https://oauth.telegram.org/.well-known/jwks.json",
  },
};
for (const p of Object.values(providers))
  p.verify = createRemoteJWKSet(new URL(p.keys));
const random = () =>
  base64url.encode(crypto.getRandomValues(new Uint8Array(32)));
const hash = async (str) =>
  base64url.encode(
    new Uint8Array(
      await crypto.subtle.digest("SHA-256", new TextEncoder().encode(str)),
    ),
  );
async function handle(req, env) {
  const url = new URL(req.url),
    { origin, pathname: path, searchParams: q } = url;
  const local =
    ["127.0.0.1", "localhost"].includes(url.hostname) &&
    url.protocol === "http:";
  if (!local && (url.protocol !== "https:" || (env.SITE_ORIGIN && origin !== env.SITE_ORIGIN))) {
    return new Response(null, { status: 403 });
  }
  const cookies = Object.fromEntries(
    (req.headers.get("cookie") || "").split("; ").map((c) => c.split("=")),
  );
  const headers = new Headers({
    "Cache-Control": "no-store",
    "Referrer-Policy": "no-referrer",
  });
  const cookieName = (key) => local ? key : "__Host-" + key;
  function cookie(key, value, age) {
    headers.append(
      "Set-Cookie",
      cookieName(key) +
        "=" +
        value +
        "; Path=/; HttpOnly; SameSite=Lax; Max-Age=" +
        age +
        (local ? "" : "; Secure"),
    );
  }
  const json = (value, status = 200) =>
    Response.json(value, { headers, status });
  const fail = (status = 400) => json({ error: true }, status);
  function redirect(to) {
    headers.set("location", to);
    return new Response(null, { status: 303, headers });
  }
  const db = (sql, ...params) => env.DB.prepare(sql).bind(...params);
  // Each bucket is updated atomically, including across Worker instances.
  async function limited(action, subject, limit) {
    const minute = Math.floor(Date.now() / 60000);
    const bucket = await hash(action + ":" + subject);
    const row = await db(
      "INSERT INTO limits(bucket,minute,n) VALUES(?,?,1) " +
      "ON CONFLICT(bucket,minute) DO UPDATE SET n=n+1 WHERE n<? RETURNING n",
      bucket, minute, limit,
    ).first();
    if (row) return false;
    headers.set("Retry-After", "60");
    return true;
  }
  const ip = req.headers.get("CF-Connecting-IP");
  const adminId = String(env.ADMIN_TELEGRAM_ID || "");
  const adminVoter = /^\d+$/.test(adminId) ? await hash("telegram-admin:" + adminId) : null;
  async function login(voter, admin = false) {
    const id = random();
    await env.DB.batch([
      env.DB.prepare("DELETE FROM sessions WHERE expires <= unixepoch()"),
      env.DB.prepare("DELETE FROM limits WHERE minute < unixepoch()/60 - 2"),
      db(
        "INSERT INTO sessions VALUES (?,?,unixepoch()+604800)",
        await hash(id),
        await hash(voter),
      ),
      ...(admin
        ? [db("INSERT INTO organizer_owners(session_id,owner) VALUES(?,?)", await hash(id), adminVoter)]
        : []),
    ]);
    cookie("session", id, 604800);
    return voter === "preview" ? json({ ok: true }) : redirect("/#vote");
  }
  const post = req.method === "POST";
  if (
    post &&
    (req.headers.get("origin") !== origin ||
      req.headers.get("content-type") !== "application/json")
  )
    return fail(403);
  if (!post && req.method !== "GET") return fail(405);
  const ready = (!local && !env.SITE_ORIGIN ? [] : Object.keys(providers)).filter(
    (k) => env[k.toUpperCase() + "_ID"] && env[k.toUpperCase() + "_SECRET"],
  );
  const [, , action, key] = path.split("/");
  if (!post && ready.includes(key) && path === "/api/" + action + "/" + key) {
    if (ip && await limited("login", ip, 40)) return fail(429);
    const p = providers[key],
      client_id = env[key.toUpperCase() + "_ID"],
      secret = env[key.toUpperCase() + "_SECRET"];
    const redirect_uri = origin + "/api/callback/" + key;
    if (action === "auth") {
      const state = random(),
        verifier = random(),
        nonce = random();
      cookie("flow", [key, state, verifier, nonce].join("."), 600);
      return redirect(
        p.auth +
          "?" +
          new URLSearchParams({
            client_id,
            redirect_uri,
            response_type: "code",
            scope: key === "google" ? "openid email" : "openid profile",
            state,
            nonce,
            code_challenge: await hash(verifier),
            code_challenge_method: "S256",
          }),
      );
    }
    if (action === "callback") {
      const [provider, state, code_verifier, nonce] = (
        cookies[cookieName("flow")] || ""
      ).split(".");
      cookie("flow", "", 0);
      try {
        if (
          provider !== key ||
          !state ||
          state !== q.get("state") ||
          !q.get("code")
        )
          throw Error();
        const body = new URLSearchParams({
          client_id,
          redirect_uri,
          code_verifier,
          code: q.get("code"),
          grant_type: "authorization_code",
        });
        const h = {};
        if (key === "telegram")
          h.Authorization = "Basic " + btoa(client_id + ":" + secret);
        else body.set("client_secret", secret);
        const response = await fetch(p.token, { method: "POST", headers: h, body, redirect: "error" });
        if (!response.ok) throw Error();
        const tokens = await response.json();
        const { payload } = await jwtVerify(tokens.id_token, p.verify, {
          issuer: p.issuer,
          audience: client_id,
          requiredClaims: ["exp", "sub"],
        });
        if (
          !nonce ||
          (key === "telegram" && !Number.isSafeInteger(payload.id)) ||
          (key === "google" && payload.email_verified !== true) ||
          (key === "google" && payload.nonce !== nonce) ||
          (key === "telegram" && payload.nonce !== undefined && payload.nonce !== nonce) ||
          typeof payload.sub !== "string" ||
          !payload.sub
        )
          throw Error();
        return await login(
          key + ":" + payload.sub,
          key === "telegram" && adminVoter !== null && String(payload.id) === adminId,
        );
      } catch {
        return redirect("/?error=login#vote");
      }
    }
  }
  const demo = local && env.DEMO === "1";
  if (post && demo && path === "/api/demo") return login("preview");
  const sid = await hash(cookies[cookieName("session")] || "");
  const voter = await db(
    "SELECT voter FROM sessions WHERE id=? AND expires>unixepoch()",
    sid,
  ).first("voter");
  const isAdmin =
    !!voter &&
    !!(await db(
      "SELECT 1 AS allowed FROM organizer_owners WHERE session_id=? AND owner=?",
      sid, adminVoter,
    ).first());
  const adminPath = path === "/api/admin";
  if (adminPath && !isAdmin) return fail(403);
  if (post && path === "/api/logout") {
    await db("DELETE FROM sessions WHERE id=?", sid).run();
    cookie("session", "", 0);
    return json({ ok: true });
  }
  if (post && Number(req.headers.get("content-length")) > 2048) return fail(413);
  const body = post ? await req.json().catch(() => null) : {};
  if (!body || typeof body !== "object" || Array.isArray(body)) return fail();
  if (adminPath && post) {
    const { command, category } = body;
    if (command === "invite") {
      const code = random().slice(0, 16);
      await db("INSERT INTO invites(code) VALUES(?)", await hash(code)).run();
      return json({ code });
    }
    if (command === "publish") {
      const list = awards.filter((a) => category === "*" || a.id === category);
      if (!list.length) return fail();
      await env.DB.batch(
        list.map((a) =>
          db(
            "INSERT OR IGNORE INTO published(category,ts) SELECT ?,unixepoch() FROM event WHERE id=1 AND phase='closed'",
            a.id,
          ),
        ),
      );
      if (
        !(await db(
          "SELECT ts FROM published WHERE category=?",
          list[0].id,
        ).first())
      )
        return fail(409);
    } else if (["open", "closed", "draft"].includes(command)) {
      const out = await db(
        "UPDATE event SET phase=?,changed=unixepoch() WHERE id=1 AND phase=? AND NOT EXISTS (SELECT 1 FROM published)",
        command,
        String(body.previous),
      ).run();
      if (!out.meta.changes) return fail(409);
    } else return fail();
  }
  const requireInvite = !local || env.INVITES === "1";
  const invited =
    !requireInvite ||
    isAdmin ||
    !!(
      voter &&
      (await db("SELECT 1 AS valid FROM invites WHERE voter=?", voter).first())
    );
  if ((!post && path === "/api/me") || adminPath) {
    const phase = await env.DB.prepare(
      "SELECT phase FROM event WHERE id=1",
    ).first("phase");
    const published = (
      await env.DB.prepare("SELECT category FROM published").all()
    ).results.map((r) => r.category);
    const totals = (
      await env.DB.prepare(
        "SELECT category,choice,count(*) AS n FROM votes " +
          (adminPath
            ? ""
            : "WHERE category IN (SELECT category FROM published)") +
          " GROUP BY category,choice",
      ).all()
    ).results;
    if (adminPath)
      return json({
        phase,
        totals,
        published,
        invites: requireInvite,
        participants: await env.DB.prepare(
          "SELECT COUNT(DISTINCT voter) AS n FROM votes",
        ).first("n"),
      });
    const rows = voter
      ? (
          await db(
            "SELECT category,choice FROM votes WHERE voter=?",
            voter,
          ).all()
        ).results
      : [];
    return json({
      local: demo,
      ready,
      logged: !!voter,
      admin: isAdmin,
      invited,
      phase,
      published,
      closed: phase !== "open",
      totals,
      votes: Object.fromEntries(rows.map((r) => [r.category, r.choice])),
    });
  }
  if (!voter) return fail(401);
  if (post && path === "/api/redeem" && !invited) {
    if (await limited("redeem", voter, 8) || (ip && await limited("redeem-ip", ip, 40))) return fail(429);
    if (typeof body.code !== "string" || !/^[A-Za-z0-9_-]{16}$/.test(body.code.trim())) return fail(403);
    const update = await db(
      "UPDATE OR IGNORE invites SET voter=? WHERE code=? AND voter IS NULL",
      voter,
      await hash(String(body.code).trim()),
    ).run();
    return update.meta.changes ? json({ ok: true }) : fail(403);
  }
  if (post && path === "/api/vote") {
    if (!invited) return fail(403);
    if (await limited("vote", voter, 30)) return fail(429);
    const { category, choice } = body;
    if (
      !awards.find((a) => a.id === category)?.items.some((i) => i.id === choice)
    )
      return fail();
    const out = await db(
      "INSERT INTO votes(voter,category,choice) SELECT ?,?,? FROM event WHERE id=1 AND phase='open' AND NOT EXISTS(SELECT 1 FROM published) ON CONFLICT(voter,category) DO UPDATE SET choice=excluded.choice",
      voter,
      category,
      choice,
    ).run();
    return out.meta.changes ? json({ ok: true }) : fail(403);
  }
  return fail(404);
}
export default {
  async fetch(req, env) {
    try {
      return await handle(req, env);
    } catch {
      return Response.json({ error: true }, { status: 500 });
    }
  },
};
