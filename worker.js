import { createRemoteJWKSet, jwtVerify, base64url } from "jose";
import awards from "./public/awards.json" with { type: "json" };

const activeChoices = JSON.stringify(
  awards.flatMap((award) => award.items.map((item) => [award.id, item.id])),
);
const activeVote = "(category,choice) IN (" +
  "SELECT json_extract(value,'$[0]'),json_extract(value,'$[1]') FROM json_each(?))";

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
const telegramLoginAge = 600;
const telegramCode = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(5)), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("").toUpperCase();
const telegramRequestNumber = (challenge) => challenge.slice(0, 6);
async function telegramApprovalTicket(secret, challenge, telegramId) {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"],
  );
  return base64url.encode(new Uint8Array(await crypto.subtle.sign(
    "HMAC", key, encoder.encode(`telegram-approval:${challenge}:${telegramId}`),
  )));
}
export function telegramBotConfigured(env) {
  return /^\d+:[A-Za-z0-9_-]+$/.test(env.TELEGRAM_BOT_TOKEN || "") &&
    /^[A-Za-z0-9_]{5,32}$/.test(env.TELEGRAM_BOT_USERNAME || "") &&
    /^[A-Za-z0-9_-]{32,256}$/.test(env.TELEGRAM_WEBHOOK_SECRET || "");
}
async function telegramReply(env, chatId, text, buttons) {
  try {
    const response = await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: chatId,
        text,
        reply_markup: { inline_keyboard: buttons },
      }),
      redirect: "error",
      signal: AbortSignal.timeout(8000),
    });
    return response.ok && (await response.json()).ok === true;
  } catch {
    return false;
  }
}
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
  const botReady = Boolean(local || env.SITE_ORIGIN) && telegramBotConfigured(env);
  async function telegramVoter(telegramId, oidcSubject) {
    const account = await hash("telegram-id:" + telegramId);
    const voter = await hash(oidcSubject ? "telegram:" + oidcSubject : "telegram-bot:" + telegramId);
    await db("INSERT OR IGNORE INTO telegram_voters VALUES (?,?)", account, voter).run();
    return await db("SELECT voter FROM telegram_voters WHERE telegram_id=?", account).first("voter");
  }
  async function createSession(voter, admin = false) {
    const id = random();
    await env.DB.batch([
      env.DB.prepare("DELETE FROM sessions WHERE expires <= unixepoch()"),
      env.DB.prepare("DELETE FROM limits WHERE minute < unixepoch()/60 - 2"),
      db(
        "INSERT INTO sessions VALUES (?,?,unixepoch()+604800)",
        await hash(id),
        voter,
      ),
      ...(admin
        ? [db("INSERT INTO organizer_owners(session_id,owner) VALUES(?,?)", await hash(id), adminVoter)]
        : []),
    ]);
    cookie("session", id, 604800);
  }
  const post = req.method === "POST";
  if (path === "/api/telegram/webhook") {
    if (!botReady) return fail(404);
    if (!post) return fail(405);
    if (req.headers.get("x-telegram-bot-api-secret-token") !== env.TELEGRAM_WEBHOOK_SECRET) return fail(403);
    if (Number(req.headers.get("content-length")) > 16384) return fail(413);
    const update = await req.json().catch(() => null);
    const message = update?.message;
    const sender = message?.from;
    if (message?.chat?.type !== "private" || sender?.is_bot ||
        !Number.isSafeInteger(sender?.id) || sender.id <= 0 || message.chat.id !== sender.id) {
      return json({ ok: true });
    }
    const start = /^\/start(?: ([A-Za-z0-9_-]{43}))?$/.exec(message.text || "");
    if (!start) return json({ ok: true });
    const challenge = start[1], telegramId = String(sender.id);
    const challengeHash = challenge && await hash(challenge);
    const code = challengeHash && await db(
      "UPDATE telegram_logins SET telegram_id=COALESCE(telegram_id, ?), code=COALESCE(code, ?) " +
      "WHERE challenge=? AND expires>unixepoch() AND (telegram_id IS NULL OR telegram_id=?) RETURNING code",
      telegramId, telegramCode(), challengeHash, telegramId,
    ).first("code");
    const ticket = code && await telegramApprovalTicket(env.TELEGRAM_WEBHOOK_SECRET, challenge, telegramId);
    const approval = ticket && await db(
      "INSERT INTO telegram_login_approvals (challenge,ticket_hash) " +
      "SELECT challenge,? FROM telegram_logins WHERE challenge=? AND expires>unixepoch() " +
      "ON CONFLICT(challenge) DO UPDATE SET ticket_hash=excluded.ticket_hash RETURNING challenge",
      await hash(ticket), challengeHash,
    ).first("challenge");
    const sent = approval
      ? await telegramReply(env, sender.id,
        `Вход в Mogg Awards. Сверь номер запроса ${telegramRequestNumber(challenge)} с номером на сайте. Подтверждай вход, только если сам его начал. Код для ручного входа: ${code}`,
        [[{ text: "Подтвердить вход", url: `${origin}/#telegram-approve=${ticket}` }]],
      )
      : await telegramReply(env, sender.id,
        "Начни вход на сайте Mogg Awards, чтобы получить новую ссылку.",
        [[{ text: "Открыть Mogg Awards", url: `${origin}/#vote` }]],
      );
    return sent ? json({ ok: true }) : fail(502);
  }
  if (
    post &&
    (req.headers.get("origin") !== origin ||
      req.headers.get("content-type") !== "application/json")
  )
    return fail(403);
  if (!post && req.method !== "GET") return fail(405);
  if (post && path === "/api/telegram/start") {
    if (!botReady) return fail(404);
    if (ip && await limited("telegram-bot-start", ip, 12)) return fail(429);
    const challenge = random(), browser = random();
    await env.DB.batch([
      env.DB.prepare("DELETE FROM telegram_logins WHERE expires<=unixepoch()"),
      db("DELETE FROM telegram_logins WHERE browser=?", await hash(cookies[cookieName("bot_flow")] || "")),
      db("INSERT INTO telegram_logins (challenge,browser,expires) VALUES (?,?,unixepoch()+?)",
        await hash(challenge), await hash(browser), telegramLoginAge),
    ]);
    cookie("bot_flow", browser, telegramLoginAge);
    return json({
      url: `https://t.me/${env.TELEGRAM_BOT_USERNAME}?start=${challenge}`,
      requestNumber: telegramRequestNumber(challenge),
    });
  }
  if (post && path === "/api/telegram/approve") {
    if (!botReady) return fail(404);
    if (Number(req.headers.get("content-length")) > 2048) return fail(413);
    const body = await req.json().catch(() => null);
    if (typeof body?.ticket !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(body.ticket)) return fail();
    const approved = await db(
      "UPDATE telegram_login_approvals SET approved=1 WHERE ticket_hash=? " +
      "AND challenge IN (SELECT challenge FROM telegram_logins WHERE expires>unixepoch() AND telegram_id IS NOT NULL) " +
      "RETURNING challenge",
      await hash(body.ticket),
    ).first();
    return approved ? json({ ok: true }) : fail(410);
  }
  if (post && path === "/api/telegram/finish") {
    if (!botReady) return fail(404);
    if (Number(req.headers.get("content-length")) > 2048) return fail(413);
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object" || Array.isArray(body)) return fail();
    const browser = cookies[cookieName("bot_flow")];
    if (!browser) return fail(410);
    const browserHash = await hash(browser);
    let telegramId;
    if (body.code === undefined) {
      const flow = await db(
        "SELECT COALESCE(a.approved,0) AS approved FROM telegram_logins AS l " +
        "LEFT JOIN telegram_login_approvals AS a ON a.challenge=l.challenge " +
        "WHERE l.browser=? AND l.expires>unixepoch()",
        browserHash,
      ).first();
      if (!flow) return fail(410);
      if (!flow.approved) return json({ pending: true });
      telegramId = await db(
        "DELETE FROM telegram_logins WHERE browser=? AND expires>unixepoch() " +
        "AND challenge IN (SELECT challenge FROM telegram_login_approvals WHERE approved=1) RETURNING telegram_id",
        browserHash,
      ).first("telegram_id");
      if (!telegramId) return fail(410);
    } else {
      if (typeof body.code !== "string" || !/^[0-9A-F]{10}$/.test(body.code)) return fail();
      const attempt = await db(
        "UPDATE telegram_logins SET attempts=attempts+1 WHERE browser=? AND expires>unixepoch() AND attempts<8 RETURNING attempts",
        browserHash,
      ).first();
      if (!attempt) return fail(410);
      telegramId = await db(
        "DELETE FROM telegram_logins WHERE browser=? AND code=? AND expires>unixepoch() RETURNING telegram_id",
        browserHash, body.code,
      ).first("telegram_id");
      if (!telegramId) return fail(403);
    }
    await createSession(await telegramVoter(telegramId), adminVoter !== null && telegramId === adminId);
    cookie("bot_flow", "", 0);
    return json({ ok: true });
  }
  const oauthReady = (!local && !env.SITE_ORIGIN ? [] : Object.keys(providers)).filter(
    (k) => env[k.toUpperCase() + "_ID"] && env[k.toUpperCase() + "_SECRET"],
  );
  const ready = botReady && !oauthReady.includes("telegram") ? [...oauthReady, "telegram"] : oauthReady;
  const [, , action, key] = path.split("/");
  if (!post && oauthReady.includes(key) && path === "/api/" + action + "/" + key) {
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
        const voter = key === "telegram"
          ? await telegramVoter(String(payload.id), payload.sub)
          : await hash(key + ":" + payload.sub);
        await createSession(
          voter,
          key === "telegram" && adminVoter !== null && String(payload.id) === adminId,
        );
        return redirect("/#vote");
      } catch {
        return redirect("/?error=login#vote");
      }
    }
  }
  const demo = local && env.DEMO === "1";
  if (post && demo && path === "/api/demo") {
    await createSession(await hash("preview"));
    return json({ ok: true });
  }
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
  if (adminPath && post && !isAdmin) return fail(403);
  const telegramAccount = voter && (adminPath || path === "/api/me" || path === "/api/vote")
    ? await db("SELECT telegram_id FROM telegram_voters WHERE voter=?", voter).first("telegram_id")
    : null;
  const canVote = Boolean(telegramAccount || isAdmin || (demo && voter && voter === await hash("preview")));
  let canViewResults = isAdmin;
  if (!canViewResults && telegramAccount && !post && (adminPath || path === "/api/me")) {
    const ids = String(env.TELEGRAM_RESULTS_IDS || "").split(",")
      .map((id) => id.trim()).filter((id) => /^[1-9]\d*$/.test(id));
    if (ids.length) {
      const allowed = await Promise.all(ids.map((id) => hash("telegram-id:" + id)));
      canViewResults = allowed.includes(telegramAccount);
    }
  }
  if (adminPath && !canViewResults) return fail(403);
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
  if (adminPath) {
    // One SQLite snapshot for the screen and CSV, even if a vote or a
    // phase change lands while the organizer is refreshing the panel.
    const snapshot = await db(
      `WITH active AS (SELECT voter,category,choice FROM votes WHERE ${activeVote}),
       tally AS (SELECT category,choice,COUNT(*) AS n FROM active GROUP BY category,choice)
       SELECT phase, (SELECT count(DISTINCT voter) FROM active) AS participants,
              (SELECT json_group_array(category) FROM published) AS announced,
              (SELECT json_group_array(json_object('category',category,'choice',choice,'n',n))
                 FROM tally) AS scores
         FROM event WHERE id=1`,
      activeChoices,
    ).first();
    return json({
      phase: snapshot.phase,
      totals: JSON.parse(snapshot.scores),
      published: JSON.parse(snapshot.announced),
      canManage: isAdmin,
      participants: snapshot.participants,
    });
  }
  if (!post && path === "/api/me") {
    const phase = await env.DB.prepare(
      "SELECT phase FROM event WHERE id=1",
    ).first("phase");
    const published = (
      await env.DB.prepare("SELECT category FROM published").all()
    ).results.map((r) => r.category);
    // Most visits are during voting. Do not aggregate all ballots for a guest
    // or accidentally include a category announced after the list was read.
    const totals = published.length
      ? (await db(
          "SELECT category,choice,count(*) AS n FROM votes WHERE " + activeVote +
            " AND category IN (SELECT value FROM json_each(?)) GROUP BY category,choice",
          activeChoices, JSON.stringify(published),
        ).all()).results
      : [];
    const rows = voter
      ? (
          await db(
            "SELECT category,choice FROM votes WHERE voter=? AND " + activeVote,
            voter, activeChoices,
          ).all()
        ).results
      : [];
    return json({
      local: demo,
      ready,
      telegramBot: botReady,
      logged: !!voter,
      admin: isAdmin,
      canViewResults,
      canVote,
      phase,
      published,
      closed: phase !== "open",
      totals,
      votes: Object.fromEntries(rows.map((r) => [r.category, r.choice])),
    });
  }
  if (!voter) return fail(401);
  if (post && path === "/api/vote") {
    if (!canVote) return fail(403);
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
