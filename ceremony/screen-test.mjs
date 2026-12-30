// Local, static-only browser check. Never send the organizer's key to a remote host.
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { randomBytes } from "node:crypto";

const port = Number(process.env.REHEARSAL_PORT || 8793);
const origin = "http://127.0.0.1:" + port;
const key = await readFile(process.argv[2]);
assert.equal(key.length, 32);
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--mute-audio"],
});
try {
  const ctx = await browser.newContext({
    viewport: { width: 1920, height: 1080 },
  });
  const errors = [];
  ctx.on("request", (r) => {
    if (
      r.url().includes(key.toString("base64url")) ||
      new URL(r.url()).origin !== origin ||
      !["GET", "HEAD"].includes(r.method())
    )
      errors.push("unexpected request");
  });
  const page = await ctx.newPage();
  page.on("pageerror", (err) => errors.push(err.name));
  const url = origin + "/screen/";
  const getPrivate = (p) =>
    p.evaluate(async () => (await fetch("/private/snapshot.json")).status);
  const choose = (buffer) =>
    page.locator("#gate input").setInputFiles({
      name: "show.mogg",
      mimeType: "application/octet-stream",
      buffer,
    });
  await page.goto(url);
  // Before worker registration the server may deny access or report a missing file.
  assert([401, 403, 404].includes(await getPrivate(page)));
  await choose(randomBytes(32));
  await page.getByText(/Ключ не подошёл/).waitFor();
  assert.equal(await page.locator(".opening").count(), 0);
  // The first authenticated frame must be the opening, even on a slow catalog.
  await page.evaluate(() => {
    const request = window.fetch.bind(window);
    window.fetch = async (...args) => {
      if (args[0] === "/awards.json") {
        await new Promise((resolve) => (window.releaseCatalog = resolve));
        window.fetch = request;
      }
      return request(...args);
    };
  });
  await choose(key);
  await page.waitForFunction(() => !!window.releaseCatalog, null, {
    timeout: 45000,
  });
  await page.waitForTimeout(500);
  assert(await page.locator("#gate").isVisible());
  assert(!(await page.locator("#waiting").isVisible()));
  assert(!(await page.locator("#demo-label").isVisible()));
  await page.evaluate(() => window.releaseCatalog());
  await page.locator(".opening").waitFor({ timeout: 45000 });
  assert.equal(await getPrivate(page), 200);
  const locked = await ctx.newPage();
  await locked.goto(url);
  await locked.locator("#gate button").waitFor();
  assert.equal(await getPrivate(locked), 404);
  await locked.close();
  const media = await page.evaluate(async () => {
    const reply = await fetch("/private/finale.mp4", {
      headers: { Range: "bytes=5-16" },
    });
    return [
      reply.status,
      (await reply.arrayBuffer()).byteLength,
      reply.headers.get("cache-control"),
    ];
  });
  assert.deepEqual(media, [206, 12, "no-store"]);
  assert.deepEqual(await page.evaluate(() => caches.keys()), []);
  await page.focus("#actions .cta");
  await page.keyboard.press("Enter");
  await page.waitForSelector("body[data-view=counting]");
  await page.waitForSelector("body[data-view=title]", { timeout: 30000 });
  await page.keyboard.press("p");
  await page.waitForTimeout(2400);
  console.log(
    "Canvas sizes",
    await page
      .locator("#stage canvas")
      .evaluateAll((cs) => cs.map((c) => [c.width, c.height])),
  );
  await page.keyboard.press("f");
  await page.waitForFunction(() => document.fullscreenElement != null);
  await page.keyboard.press("f");
  await page.waitForFunction(() => document.fullscreenElement == null);
  await page.reload();
  await page.locator("#gate button").waitFor();
  assert.equal(await getPrivate(page), 404);
  assert.deepEqual(errors, []);
  console.log(
    "PASS locked, wrong key, tab isolation, range, start, full screen and reload",
  );
} finally {
  await browser.close();
}
