import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { chromium } = require(path.join(os.tmpdir(), "dsh-qa", "node_modules", "playwright-core"));
const url = fs.readFileSync(path.join(os.tmpdir(), "dsh-022-url.txt"), "utf8").trim();
const out = path.resolve("qa", "022");
const browser = await chromium.launch({ executablePath: "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe", headless: true });
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: "ru-RU" });
const page = await context.newPage();
await page.goto(url, { waitUntil: "domcontentloaded", timeout: 90000 });
await page.waitForTimeout(8000);
const cont = page.getByRole("button", { name: "Продолжить", exact: true });
if (await cont.count()) await cont.first().click().catch(() => {});
await page.waitForTimeout(800);
const group = page.getByText("Разгруппировано", { exact: true }).first();
if (await group.count()) {
  await group.click().catch(() => {});
  await page.waitForTimeout(1200);
}
const rows = await page.locator(".wnFoaW_sessionRow").allInnerTexts().catch(() => []);
console.log("rows:", JSON.stringify(rows));
const sidebar = await page.evaluate(() => document.body.innerText.slice(0, 500));
console.log("sidebar:", sidebar);
if (rows.length > 0) {
  const target = page.locator(".wnFoaW_sessionRow").filter({ hasNotText: "Новая сессия" }).first();
  const row = (await target.count()) ? target : page.locator(".wnFoaW_sessionRow").first();
  await row.click().catch(() => {});
  await page.waitForTimeout(2500);
  console.log("after open:", (await page.evaluate(() => document.body.innerText)).slice(0, 700));
  await page.evaluate(() => {
    window.__DSH_PEAK_GUARD__?.setEnabled?.(true);
    window.__DSH_PEAK_GUARD__?.preview?.("2026-11-06T06:30:00Z");
  });
  await page.waitForTimeout(1800);
  await page.screenshot({ path: path.join(out, "13-peak-session.png") });
  const text = await page.evaluate(() => document.body.innerText);
  console.log("peak in session:", /Пик|×2|двойн/i.test(text), text.match(/.{0,50}(Пик|×2|двойн).{0,100}/i)?.[0] ?? "");
}
await browser.close();
