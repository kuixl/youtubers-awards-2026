import { createServer } from "node:http";
import { DatabaseSync } from "node:sqlite";
import { readFileSync, mkdirSync } from "node:fs";
import worker, { telegramBotConfigured } from "./worker.js";

const site = new URL(process.env.SITE_ORIGIN || "http://127.0.0.1:8788");
const local = site.hostname === "127.0.0.1" && site.protocol === "http:";
if (site.origin !== site.href.slice(0, -1) || (!local && site.protocol !== "https:")) {
  throw Error("SITE_ORIGIN must be an HTTPS origin without a path");
}
const telegramId = process.env.TELEGRAM_ID;
const telegramSecret = process.env.TELEGRAM_SECRET;
const botConfigured = telegramBotConfigured(process.env);
if (!botConfigured && (process.env.TELEGRAM_BOT_TOKEN || process.env.TELEGRAM_BOT_USERNAME || process.env.TELEGRAM_WEBHOOK_SECRET)) {
  throw Error("Set TELEGRAM_BOT_TOKEN, TELEGRAM_BOT_USERNAME and TELEGRAM_WEBHOOK_SECRET");
}
const allowMissingTelegram =
  process.env.ALLOW_MISSING_TELEGRAM === "1" && !telegramId && !telegramSecret;
if (!local && !botConfigured && !allowMissingTelegram && (!telegramId || !telegramSecret)) {
  throw Error("Telegram sign-in credentials are missing");
}
if (!local && (botConfigured || telegramId || process.env.GOOGLE_ID) && !/^\d+$/.test(process.env.ADMIN_TELEGRAM_ID || "")) {
  throw Error("Set the organizer's numeric ADMIN_TELEGRAM_ID");
}
if (Boolean(process.env.GOOGLE_ID) !== Boolean(process.env.GOOGLE_SECRET)) {
  throw Error("Set both Google OAuth credentials");
}
process.umask(0o077);
mkdirSync("data", { recursive: true });
const sql = new DatabaseSync("data/awards.sqlite");
sql.exec("PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;");
sql.exec(readFileSync("schema.sql", "utf8"));
function prepare(query, params = []) {
  const statement = sql.prepare(query);
  return {
    bind: (...values) => prepare(query, values),
    first: (key) => {
      const row = statement.get(...params);
      return key ? row?.[key] : row;
    },
    all: () => ({ results: statement.all(...params) }),
    run: () => ({ meta: statement.run(...params) }),
  };
}
const DB = {
  prepare,
  batch(statements) {
    sql.exec("BEGIN IMMEDIATE");
    try {
      const result = statements.map(s => s.run());
      sql.exec("COMMIT");
      return result;
    } catch (error) {
      sql.exec("ROLLBACK");
      throw error;
    }
  },
};
const env = { ...process.env, DB, SITE_ORIGIN: site.origin };
const port = Number(process.env.PORT || 8788);
createServer(async (req, res) => {
  try {
    if (!req.url.startsWith("/api/") || req.headers.host !== site.host) {
      return res.writeHead(404).end();
    }
    const headers = new Headers(req.headers);
    headers.delete("cf-connecting-ip");
    const ip = req.headers["x-real-ip"];
    if (!local && typeof ip === "string") headers.set("cf-connecting-ip", ip);
    const chunks = [];
    let size = 0;
    const bodyLimit = req.url === "/api/telegram/webhook" ? 16384 : 2048;
    for await (const chunk of req) {
      size += chunk.length;
      if (size > bodyLimit) return res.writeHead(413).end();
      chunks.push(chunk);
    }
    const response = await worker.fetch(new Request(site.origin + req.url, {
      method: req.method, headers, body: size ? Buffer.concat(chunks) : undefined,
    }), env);
    for (const [name, value] of response.headers) {
      if (name !== "set-cookie") res.setHeader(name, value);
    }
    const cookies = response.headers.getSetCookie();
    if (cookies.length) res.setHeader("Set-Cookie", cookies);
    res.writeHead(response.status).end(Buffer.from(await response.arrayBuffer()));
  } catch {
    res.writeHead(400).end();
  }
}).listen(port, "127.0.0.1", () => console.log("API listening on loopback port", port));
