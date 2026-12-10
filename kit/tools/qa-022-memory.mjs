import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { chromium } = require(path.join(os.tmpdir(), "dsh-qa", "node_modules", "playwright-core"));
const url = fs.readFileSync(path.join(os.tmpdir(), "dsh-022-url.txt"), "utf8").trim();
const chrome = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const browser = await chromium.launch({ executablePath: chrome, headless: true });
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: "ru-RU" });
const page = await context.newPage();
await page.goto(url, { waitUntil: "domcontentloaded", timeout: 90000 });
await page.waitForTimeout(8000);
const cont = page.getByRole("button", { name: "Продолжить", exact: true });
if (await cont.count()) await cont.first().click().catch(() => {});
await page.waitForTimeout(800);
const composer = page.locator('[contenteditable="true"], textarea, [role="textbox"]').first();
console.log("composer count:", await composer.count());
await composer.click();
await page.waitForTimeout(300);
const tag = await composer.evaluate((element) => ({ tag: element.tagName, role: element.getAttribute("role"), editable: element.getAttribute("contenteditable"), text: element.textContent }));
console.log("composer:", tag);
try {
  await composer.fill("/memory status");
} catch (error) {
  console.log("fill failed:", String(error));
  await page.keyboard.type("/memory status", { delay: 30 });
}
await page.waitForTimeout(500);
await page.screenshot({ path: "qa/022/08-memory-typed.png" });
console.log("after type:", await composer.evaluate((element) => element.textContent));
const send = page.getByRole("button", { name: "Отправить сообщение" }).first();
if (await send.count()) {
  await send.click().catch(() => {});
  console.log("send clicked");
} else {
  await page.keyboard.press("Enter");
}
await page.waitForTimeout(5000);
await page.screenshot({ path: "qa/022/09-memory-result.png" });
console.log("body:", (await page.evaluate(() => document.body.innerText)).slice(0, 1500));
await browser.close();
