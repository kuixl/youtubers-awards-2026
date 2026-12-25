import { chromium } from "playwright";
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
mkdirSync("checks", { recursive: true });
const browser = await chromium.launch({ channel: "chrome" });
try {
  const p = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  p.setDefaultTimeout(14000);
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text().slice(0, 120));
  });
  const origin = "http://127.0.0.1:8787";
  await p.goto(origin);
  await p.waitForSelector(".category");
  await p.waitForFunction(() => window.gsap && !gsap.isTweening(".scene"));
  await p.screenshot({
    path: "checks/awards.jpg",
    fullPage: true,
    quality: 94,
  });
  await p.screenshot({ path: "checks/cover.jpg", quality: 94 });
  await p.click("#motion");
  assert(
    await p.locator("html").evaluate((el) => el.classList.contains("still")),
  );
  await p.click("#motion");
  let phase = "open",
    published = [];
  const totals = [
    { category: "party", choice: "kostya", n: 3 },
    { category: "party", choice: "rezida", n: 2 },
  ];
  await p.route("**/api/me", (r) =>
    r.fulfill({
      json: {
        logged: true,
        admin: true,
        invited: true,
        votes: {},
        published,
        closed: phase !== "open",
        phase,
        totals: published.length ? totals : [],
      },
    }),
  );
  await p.route("**/api/admin", (r) => {
    if (r.request().method() === "POST") {
      const { command } = r.request().postDataJSON();
      if (command === "publish") published = ["party"];
      else phase = command;
    }
    return r.fulfill({
      json: { participants: 5, phase, totals, published, canManage: true, invites: false },
    });
  });
  await p.reload();
  const click = (title) =>
    p.getByRole("button", { name: title, exact: true }).click();
  async function panel() {
    await click("Мои голоса");
    await click("Панель организатора");
    await p.waitForSelector(".summary");
  }
  await panel();
  const csv = p.waitForEvent("download");
  await click("Скачать CSV");
  assert.equal((await csv).suggestedFilename(), "youtubers-2026.csv");
  await p.setViewportSize({ width: 390, height: 844 });
  assert(
    await p
      .locator("dialog")
      .evaluate((el) => el.scrollWidth <= el.clientWidth),
  );
  await p.screenshot({ path: "checks/admin-test.jpg" });
  await click("Закрыть голосование");
  await click("Отмена");
  assert.equal(phase, "open");
  await click("Закрыть голосование");
  await click("Подтвердить");
  await p.waitForFunction(
    () =>
      !document.querySelector("dialog[open]") ||
      document.body.innerText.includes("Открыть голосование"),
  );
  await p.goto(origin + "/show");
  await click("Объявить");
  await p.getByText("Итоги ещё не опубликованы").waitFor();
  await p.goto(origin);
  await panel();
  await p
    .getByRole("button", { name: "Объявить результат", exact: true })
    .first()
    .click();
  await click("Подтвердить");
  await p.keyboard.press("Escape");
  await p.click(".category[href='#vote-party']");
  await p.locator(".winners .card").first().click();
  await p.getByText(/60%/).waitFor();
  await p.goto(origin + "/show");
  await click("Объявить");
  await p.locator("#stage h2").waitFor();
  assert.equal(
    await p
      .locator("#stage h2")
      .innerText()
      .then((s) => s.toLowerCase()),
    "пасха",
  );
  assert.deepEqual(errors, []);
  console.log(
    "OK: desktop motion, admin UI fixtures, CSV, mobile overflow, close, publish, results and show",
  );
} finally {
  await browser.close();
}
