import { chromium } from "playwright";
import assert from "node:assert/strict";
import sharp from "sharp";
import { mkdirSync } from "node:fs";
mkdirSync("checks", { recursive: true });
const browser = await chromium.launch({ channel: "chrome" });
try {
  const p = await browser.newPage({ reducedMotion: "reduce" });
  p.setDefaultTimeout(4000);
  const url = "http://127.0.0.1:8796";
  p.on("pageerror", (err) => console.log(err));
  const post = async (data) =>
    (
      await p.request.post(url + "/api/vote", {
        data,
        headers: { origin: url },
      })
    ).status();
  assert.equal(await post({}), 401);
  for (const width of [1440, 1024, 768, 390, 320]) {
    await p.setViewportSize({ width, height: 900 });
    await p.goto(url);
    await p.waitForSelector(".category");
    assert(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    await p.keyboard.press("Tab");
    assert(
      await p
        .locator(width > 900 ? ".brand" : "header .partner")
        .evaluate((el) => el === document.activeElement),
    );
    await p.evaluate(() => document.fonts.ready);
    await p.locator(width > 900 ? ".brand" : "header .partner").blur();
    await sharp(await p.screenshot())
      .resize(Math.min(width, 900))
      .toFile("checks/" + width + ".jpg");
  }
  await p.click(".category[href='#vote-party']");
  await p.locator(".card").first().click();
  await p.click("#demo");

  await p.waitForSelector('#account:has-text("Мои голоса")');
  await p.waitForSelector(".card");
  if (await p.locator("dialog[open] .primary").count())
    await p.click("dialog .primary");
  else await p.keyboard.press("Escape");
  await p.waitForSelector(".card[aria-pressed=true]");
  assert.equal(await post({ category: "party", choice: "unknown" }), 400);
  for (const n of [1, 2]) {
    await p.locator(".card").nth(n).click();
    await p.click("dialog .primary");
    await p.waitForSelector(
      ".nominee:nth-child(" + (n + 1) + ") .card[aria-pressed=true]",
    );
    await p.reload();
    await p.waitForSelector(".card[aria-pressed=true]");
    assert.equal(await p.locator(".card[aria-pressed=true]").count(), 1);
    assert.equal(
      await p.locator(".card").nth(n).getAttribute("aria-pressed"),
      "true",
    );
  }
  await p.click("#account");
  await p.getByText("Выйти", { exact: true }).click();
  await p.waitForSelector('#account:has-text("Войти")');
  assert.equal(await post({}), 401);
  console.log("OK");
} finally {
  await browser.close();
}

