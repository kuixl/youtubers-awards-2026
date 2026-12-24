import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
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
assert.equal((await control("publish", "party")).status, 409);
assert.equal((await control("draft")).status, 200);
assert.equal((await pick(guest, "kostya")).status, 403);
assert.equal((await control("open", null, "draft")).status, 200);
assert.equal((await pick(guest, "kostya")).status, 403);
env.INVITES = "1";
assert.equal((await pick(guest, "kostya")).status, 403);
const { code } = await (await control("invite")).json();
assert.equal((await api("redeem", guest, { code })).status, 200);
assert.equal((await api("redeem", other, { code })).status, 403);
assert.equal((await pick(guest, "kostya")).status, 200);
assert.equal((await pick(guest, "rezida")).status, 200);
assert.equal((await pick(admin, "kostya")).status, 200);
assert.equal((await (await api("admin", admin)).json()).participants, 2);
assert.deepEqual((await me("")).totals, []);
const again = await signIn("telegram", 101);
assert.equal((await me(again)).votes.party, "rezida");
for (let n = 0; n < 28; n++) assert.equal((await pick(again, "rezida")).status, 200);
assert.equal((await pick(again, "kostya")).status, 429);
for (let n = 0; n < 7; n++) assert.equal((await api("redeem", other, { code })).status, 403);
assert.equal((await api("redeem", other, { code })).status, 429);
assert.equal((await control("closed")).status, 200);
assert.equal((await pick(admin, "kostya")).status, 403);
assert.deepEqual((await me(guest)).totals, []);
assert.equal((await control("publish", "party")).status, 200);
assert.equal((await control("publish", "party")).status, 200);
assert.deepEqual(
  (await me("")).totals.map((t) => t.n),
  [1, 1],
);
assert.equal((await control("open", null, "closed")).status, 409);
assert.equal((await api("logout", admin, {})).status, 200);
assert.equal((await api("admin", admin)).status, 403);
console.log(
  "OK: signed provider fixtures, role isolation, nonce, invitations, phases, privacy, tie, publication, logout",
);
