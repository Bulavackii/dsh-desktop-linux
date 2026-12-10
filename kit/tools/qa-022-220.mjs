import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { chromium } = require(path.join(os.tmpdir(), "dsh-qa", "node_modules", "playwright-core"));
const url = fs.readFileSync(path.join(os.tmpdir(), "dsh-022-url.txt"), "utf8").trim();
const browser = await chromium.launch({ executablePath: "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe", headless: true });
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: "ru-RU" });
const page = await context.newPage();
const errors = [];
page.on("console", (message) => { if (message.type() === "error") errors.push(message.text()); });
page.on("pageerror", (error) => errors.push("pageerror: " + error.message));
await page.goto(url, { waitUntil: "domcontentloaded", timeout: 90000 });
await page.waitForTimeout(9000);
const cont = page.getByRole("button", { name: "Продолжить", exact: true });
if (await cont.count()) await cont.first().click().catch(() => {});
await page.waitForTimeout(1000);
const base = await page.evaluate(() => ({
  diagnostics: window.__DSH_DESKTOP_KIT__ ? {
    version: window.__DSH_DESKTOP_KIT__.version,
    parts: window.__DSH_DESKTOP_KIT__.parts,
    errors: window.__DSH_DESKTOP_KIT__.errors,
    ready: window.__DSH_DESKTOP_KIT__.ready,
  } : null,
  tiles: document.querySelectorAll("[data-gkb-tiles] > *").length,
  body: document.body.innerText.slice(0, 280),
}));
console.log(JSON.stringify(base, null, 2));
const skills = page.getByText("Навыки", { exact: true }).first();
if (await skills.count()) {
  await skills.click().catch(() => {});
  await page.waitForTimeout(1800);
  console.log("cards:", await page.locator(".gkb-sk-card").count());
  await page.screenshot({ path: "qa/022/18-220-skills.png" });
}
console.log("errors:", JSON.stringify(errors));
await browser.close();
