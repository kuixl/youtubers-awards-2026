import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { generateKeyPair, exportJWK, SignJWT } from "jose";
import worker from "./worker.js";

const db = new DatabaseSync(":memory:");
db.exec(readFileSync("schema.sql", "utf8"));
function prepare(sql, args = []) {
  const stmt = db.prepare(sql);
  return {
    bind: (...values) => prepare(sql, values),
    run: () => ({ meta: stmt.run(...args) }),
    all: () => ({ results: stmt.all(...args) }),
    first: (k) => (k ? stmt.get(...args)?.[k] : stmt.get(...args)),
  };
}
const origin = "https://example.test";
const env = {
  SITE_ORIGIN: origin,
  DB: { prepare, batch: async (statements) => statements.map((s) => s.run()) },
  ADMIN_TELEGRAM_ID: "42424242",
  TELEGRAM_ID: "bot",
  TELEGRAM_SECRET: "test",
  GOOGLE_ID: "web",
  GOOGLE_SECRET: "test",
  DEMO: "1",
};
const api = (path, cookie = "", body) =>
  worker.fetch(
    new Request(origin + "/api/" + path, {
      headers: { cookie, origin, "content-type": "application/json" },
      method: body ? "POST" : "GET",
      body: JSON.stringify(body),
    }),
    env,
  );
const { privateKey, publicKey } = await generateKeyPair("RS256");
const keys = [await exportJWK(publicKey)];
let id_token;
globalThis.fetch = async (url) =>
  Response.json(String(url).endsWith("/token") ? { id_token } : { keys });
async function signIn(provider, id, invalid = false, verified = true) {
  const flow = await api("auth/" + provider);
  const url = new URL(flow.headers.get("location"));
  const params = url.searchParams;
  if (provider === "telegram") {
    assert.equal(url.origin + url.pathname, "https://oauth.telegram.org/auth");
    assert.equal(params.get("redirect_uri"), origin + "/api/callback/telegram");
    assert.equal(params.get("code_challenge_method"), "S256");
    assert.equal(params.get("scope"), "openid profile");
  }
  assert.match(flow.headers.get("set-cookie"), /HttpOnly; SameSite=Lax; Max-Age=600; Secure/);
  id_token = await new SignJWT({
    nonce: invalid ? "bad" : params.get("nonce"),
    id,
    email_verified: verified,
  })
    .setProtectedHeader({ alg: "RS256" })
    .setIssuer(
      provider === "google"
        ? "https://accounts.google.com"
        : "https://oauth.telegram.org",
    )
    .setAudience(params.get("client_id"))
    .setSubject("test-" + id)
    .setExpirationTime("3m")
    .sign(privateKey);
  const res = await api(
    "callback/" + provider + "?code=test&state=" + params.get("state"),
    flow.headers.get("set-cookie").split(";")[0],
  );
  if (invalid) {
    assert.match(res.headers.get("location"), /error=login/);
    return;
  }
  assert.equal(res.headers.get("location"), "/#vote");
  return res.headers
    .getSetCookie()
    .find((c) => c.startsWith("__Host-session="))
    .split(";")[0];
}
assert.equal((await api("demo", "", {})).status, 401);
await signIn("telegram", 42424242, true);
await signIn("google", 222, true, false);
assert.equal((await worker.fetch(new Request("https://wrong.test/api/me"), env)).status, 403);
assert.equal((await worker.fetch(new Request(origin + "/api/vote", {
  method: "POST", headers: {origin:"https://wrong.test","content-type":"application/json"}, body:"{}"
}), env)).status, 403);
const admin = await signIn("telegram", 42424242);
const guest = await signIn("telegram", 101);
const other = await signIn("google", 42424242);
const control = (command, category, previous = "open") =>
  api("admin", admin, { command, category, previous });
const pick = (who, choice) => api("vote", who, { category: "party", choice });
const me = async (who) => (await api("me", who)).json();
for (const who of ["", guest, other]) {
  assert.equal((await me(who)).admin, false);
  assert.equal(
    (await api("admin", who, { command: "closed", previous: "open" })).status,
    403,
  );
  assert.equal((await api("admin", who)).status, 403);
}
assert.equal((await me(admin)).admin, true);
env.ADMIN_TELEGRAM_ID = "333";
assert.equal((await api("admin", admin)).status, 403);
env.ADMIN_TELEGRAM_ID = "42424242";
assert.deepEqual(await (await api("admin", admin)).json(), {
  phase: "open", participants: 0, totals: [], published: [], canManage: true,
});
assert.equal((await control("publish", "party")).status, 409);
assert.equal((await control("draft")).status, 200);
assert.equal((await pick(guest, "kostya")).status, 403);
assert.equal((await control("open", null, "draft")).status, 200);
assert.equal((await me(guest)).canVote, true);
assert.equal((await me(other)).canVote, false);
assert.equal((await pick("", "kostya")).status, 401);
assert.equal((await pick(other, "kostya")).status, 403);
assert.equal((await control("invite")).status, 400);
assert.equal((await api("redeem", guest, { code: "obsolete" })).status, 404);
assert.equal((await pick(guest, "kostya")).status, 200);
assert.equal((await pick(guest, "rezida")).status, 200);
assert.equal((await pick(admin, "kostya")).status, 200);
assert.equal((await (await api("admin", admin)).json()).participants, 2);
assert.equal((await (await api("admin", admin)).json()).canManage, true);
const viewerTwo = await signIn("telegram", 102);
const viewerThree = await signIn("telegram", 103);
const matchedGoogle = await signIn("google", 102);
env.TELEGRAM_RESULTS_IDS = "101, 102, 103";
for (const viewer of [guest, viewerTwo, viewerThree]) {
  const profile = await me(viewer);
  assert.equal(profile.canViewResults, true);
  assert.equal(profile.admin, false);
  assert.deepEqual(profile.totals, []);
  const results = await api("admin", viewer);
  assert.equal(results.status, 200);
  const stats = await results.json();
  assert.equal(stats.canManage, false);
  assert.equal(stats.participants, 2);
  assert.deepEqual(stats.totals.map(({ n }) => n), [1, 1]);
  for (const command of ["closed", "publish"])
    assert.equal((await api("admin", viewer, { command, category: "party" })).status, 403);
}
assert.equal((await me(viewerTwo)).canVote, true);
assert.equal((await me(matchedGoogle)).canViewResults, false);
assert.equal((await api("admin", matchedGoogle)).status, 403);
env.TELEGRAM_RESULTS_IDS = "102,103";
assert.equal((await me(guest)).canViewResults, false);
assert.equal((await api("admin", guest)).status, 403);
const retiredPairVoter = await signIn("telegram", 105);
const voterSession = createHash("sha256").update(retiredPairVoter.split("=")[1]).digest("base64url");
const retiredVoter = db.prepare("SELECT voter FROM sessions WHERE id=?").get(voterSession).voter;
db.prepare("INSERT INTO votes VALUES (?,?,?)").run(retiredVoter, "pair", "lesha");
assert.equal((await me(retiredPairVoter)).votes.pair, undefined);
const beforeReplacementVote = await (await api("admin", admin)).json();
assert.equal(beforeReplacementVote.participants, 2);
assert(!beforeReplacementVote.totals.some(({ category }) => category === "pair"));
assert.equal(db.prepare("SELECT choice FROM votes WHERE voter=? AND category='pair'").get(retiredVoter).choice, "lesha");
assert.equal((await api("vote", retiredPairVoter, { category: "pair", choice: "lesha" })).status, 400);
assert.equal((await api("vote", retiredPairVoter, { category: "pair", choice: "lesha-vladik" })).status, 200);
assert.equal((await me(retiredPairVoter)).votes.pair, "lesha-vladik");
assert.deepEqual((await me("")).totals, []);
const again = await signIn("telegram", 101);
assert.equal((await me(again)).votes.party, "rezida");
db.prepare("DELETE FROM limits").run();
for (let n = 0; n < 30; n++) assert.equal((await pick(again, "rezida")).status, 200);
assert.equal((await pick(again, "kostya")).status, 429);
env.TELEGRAM_BOT_TOKEN = "123456:test_bot_token";
env.TELEGRAM_BOT_USERNAME = "moggawards_test_bot";
env.TELEGRAM_WEBHOOK_SECRET = "fixture_secret_at_least_32_characters";
const messages = [];
let sendFails = false;
const oauthFetch = globalThis.fetch;
globalThis.fetch = async (url, options) => {
  if (!String(url).startsWith("https://api.telegram.org/")) return oauthFetch(url, options);
  assert.equal(String(url), `https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`);
  messages.push(JSON.parse(options.body));
  return Response.json({ ok: !sendFails }, { status: sendFails ? 500 : 200 });
};
const beginBot = async () => {
  const res = await api("telegram/start", "", {});
  assert.equal(res.status, 200);
  const link = new URL((await res.json()).url);
  assert.equal(link.origin, "https://t.me");
  assert.equal(link.pathname, "/moggawards_test_bot");
  assert.match(res.headers.get("set-cookie"), /HttpOnly; SameSite=Lax; Max-Age=600; Secure/);
  return { cookie: res.headers.get("set-cookie").split(";")[0], challenge: link.searchParams.get("start") };
};
const webhook = (challenge, id, type = "private", secret = env.TELEGRAM_WEBHOOK_SECRET) =>
  worker.fetch(new Request(origin + "/api/telegram/webhook", {
    method: "POST",
    headers: { "content-type": "application/json", "x-telegram-bot-api-secret-token": secret },
    body: JSON.stringify({ message: { from: { id }, chat: { id, type }, text: "/start " + challenge } }),
  }), env);
const finishBot = (flow, code) => api("telegram/finish", flow.cookie, { code });
const messageCode = () => messages.at(-1).text.match(/Код для ручного входа: ([0-9A-F]{10})/)[1];
const messageTicket = () => new URL(messages.at(-1).reply_markup.inline_keyboard[0][0].url).hash.split("=")[1];
const sessionCookie = (res) => res.headers.getSetCookie().find((c) => c.startsWith("__Host-session=")).split(";")[0];
assert.equal((await me("")).telegramBot, true);
const flow = await beginBot();
assert.match(flow.challenge, /^[A-Za-z0-9_-]{43}$/);
assert.deepEqual(await (await finishBot(flow)).json(), { pending: true });
assert.equal((await webhook(flow.challenge, 101, "private", "bad-secret")).status, 403);
assert.equal((await webhook(flow.challenge, 101, "group")).status, 200);
assert.equal(messages.length, 0);
assert.equal((await finishBot(flow, "ABCDEF1234")).status, 403);
sendFails = true;
assert.equal((await webhook(flow.challenge, 101)).status, 502);
const codeFromRetry = messageCode();
const ticketFromRetry = messageTicket();
sendFails = false;
assert.equal((await webhook(flow.challenge, 101)).status, 200);
const botCode = messageCode();
assert.equal(botCode, codeFromRetry);
assert.equal(messageTicket(), ticketFromRetry);
assert.match(botCode, /^[0-9A-F]{10}$/);
assert.equal(messages.at(-1).chat_id, 101);
assert.equal((await webhook(flow.challenge, 102)).status, 200);
assert.equal(messages.at(-1).reply_markup.inline_keyboard[0][0].url, origin + "/#vote");
assert.equal((await api("telegram/finish", "", { code: botCode })).status, 410);
assert.equal((await finishBot(await beginBot(), botCode)).status, 403);
const confirmations = await Promise.all([finishBot(flow, botCode), finishBot(flow, botCode)]);
assert.equal(confirmations.filter((res) => res.status === 200).length, 1);
const telegramGuest = sessionCookie(confirmations.find((res) => res.ok));
assert.equal((await me(telegramGuest)).admin, false);
assert.equal((await me(telegramGuest)).canVote, true);
assert.equal((await me(telegramGuest)).votes.party, "rezida");
assert.equal((await finishBot(flow, botCode)).status, 410);
const approvalFlow = await beginBot();
assert.equal((await webhook(approvalFlow.challenge, 101)).status, 200);
const ticket = messageTicket();
assert.match(ticket, /^[A-Za-z0-9_-]{43}$/);
assert.deepEqual(await (await finishBot(approvalFlow)).json(), { pending: true });
assert.equal((await api("telegram/approve", "", { ticket: approvalFlow.challenge })).status, 410);
assert.equal((await api("telegram/approve", "", { ticket })).status, 200);
assert.equal((await api("telegram/finish", "", {})).status, 410);
assert.deepEqual(await (await finishBot(await beginBot())).json(), { pending: true });
const approvedSession = await finishBot(approvalFlow);
assert.equal(approvedSession.status, 200);
assert.equal((await me(sessionCookie(approvedSession))).votes.party, "rezida");
assert.equal((await api("telegram/approve", "", { ticket })).status, 410);
assert.equal((await finishBot(approvalFlow)).status, 410);
const adminFlow = await beginBot();
assert.equal((await webhook(adminFlow.challenge, 42424242)).status, 200);
assert.equal((await me(sessionCookie(await finishBot(adminFlow, messageCode())))).admin, true);
const firstTime = await beginBot();
assert.equal((await webhook(firstTime.challenge, 104)).status, 200);
assert.equal((await api("telegram/approve", "", { ticket: messageTicket() })).status, 200);
const newVoter = sessionCookie(await finishBot(firstTime));
assert.equal((await me(newVoter)).canVote, true);
assert.equal((await api("vote", newVoter, { category: "ascend", choice: "kirill" })).status, 200);
assert.equal((await me(newVoter)).votes.ascend, "kirill");
const expired = await beginBot();
db.prepare("UPDATE telegram_logins SET expires=unixepoch()-1").run();
assert.equal((await webhook(expired.challenge, 101)).status, 200);
assert.equal((await finishBot(expired, "ABCDEF1234")).status, 410);
assert.equal((await control("closed")).status, 200);
assert.equal((await pick(admin, "kostya")).status, 403);
assert.equal((await pick(newVoter, "kostya")).status, 403);
assert.deepEqual((await me(guest)).totals, []);
assert.equal((await control("publish", "party")).status, 200);
assert.equal((await control("publish", "party")).status, 200);
const audience = await me("");
assert.deepEqual(audience.published, ["party"]);
assert.deepEqual(audience.totals.map((t) => t.n), [1, 1]);
assert(audience.totals.every((t) => t.category === "party"));
const privateSnapshot = await (await api("admin", admin)).json();
assert.equal(privateSnapshot.phase, "closed");
assert.deepEqual(privateSnapshot.published, ["party"]);
assert(privateSnapshot.totals.some((t) => t.category === "ascend" && t.n === 1));
assert.equal((await control("open", null, "closed")).status, 409);
assert.equal((await api("logout", admin, {})).status, 200);
assert.equal((await api("admin", admin)).status, 403);
console.log(
  "OK: Telegram-only voting, retired nominee votes, role isolation, phases, privacy, tie, publication, logout",
);
