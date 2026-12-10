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
await page.waitForTimeout(8000);
const cont = page.getByRole("button", { name: "Продолжить", exact: true });
if (await cont.count()) await cont.first().click().catch(() => {});
await page.waitForTimeout(800);
const group = page.getByText("Разгруппировано", { exact: true }).first();
if (await group.count()) { await group.click().catch(() => {}); await page.waitForTimeout(1000); }
const rows = page.locator(".wnFoaW_sessionRow");
const count = await rows.count();
console.log("rows:", count, await rows.allInnerTexts().catch(() => []));
if (count > 0) {
  const row = rows.nth(count - 1);
  await row.hover();
  const buttons = await row.locator("button").evaluateAll((nodes) => nodes.map((node) => ({ aria: node.getAttribute("aria-label"), text: (node.textContent || "").trim(), cls: String(node.className).slice(0, 40) })));
  console.log("row buttons:", JSON.stringify(buttons));
  const menu = row.locator("button").first();
  if (await menu.count()) {
    await menu.click().catch(() => {});
    await page.waitForTimeout(900);
    await page.screenshot({ path: "qa/022/17-session-menu.png" });
    const body = await page.evaluate(() => document.body.innerText);
    console.log("move item:", /Переместить в рабочую область/u.test(body));
    console.log("menu text:", body.slice(-900));
  }
}
await page.evaluate(() => {
  const probe = document.createElement("div");
  probe.id = "qa-i18n-probe";
  probe.textContent = "Этот повтор не удался DeepSeek Messages stream ended before message_stop STREAM_CLOSED";
  document.body.appendChild(probe);
});
await page.waitForTimeout(500);
console.log("i18n probe:", await page.evaluate(() => document.getElementById("qa-i18n-probe")?.textContent ?? ""));
console.log("errors:", JSON.stringify(errors));
await browser.close();
