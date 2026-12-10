import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { chromium } = require(path.join(os.tmpdir(), "dsh-qa", "node_modules", "playwright-core"));
const url = fs.readFileSync(path.join(os.tmpdir(), "dsh-022-url.txt"), "utf8").trim();
const out = path.resolve("qa", "022");
const chrome = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const browser = await chromium.launch({ executablePath: chrome, headless: true });
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: "ru-RU" });
const page = await context.newPage();
await page.goto(url, { waitUntil: "domcontentloaded", timeout: 90000 });
await page.waitForTimeout(8000);
const cont = page.getByRole("button", { name: "Продолжить", exact: true });
if (await cont.count()) await cont.first().click().catch(() => {});
await page.waitForTimeout(800);

/* Peak guard preview with enabled flag */
const peak = await page.evaluate(() => {
  const api = window.__DSH_PEAK_GUARD__;
  if (!api) return { available: false };
  api.setEnabled?.(true);
  api.preview?.("2026-11-06T06:30:00Z");
  return { available: true, state: api.state?.() };
});
await page.waitForTimeout(1800);
await page.screenshot({ path: path.join(out, "10-peak-enabled.png") });
const peakText = await page.evaluate(() => document.body.innerText);
console.log("peak:", JSON.stringify(peak));
console.log("peak visible:", /Пик|×2|двойн/i.test(peakText), peakText.match(/.{0,40}(Пик|×2|двойн).{0,80}/i)?.[0] ?? "");
await page.evaluate(() => window.__DSH_PEAK_GUARD__?.clearPreview?.());

/* Session row menu */
const row = page.locator(".wnFoaW_sessionRow").first();
if (await row.count()) {
  await row.hover();
  await page.waitForTimeout(300);
  const menuButton = row.locator("button").last();
  if (await menuButton.count()) {
    await menuButton.click().catch(() => {});
    await page.waitForTimeout(700);
    await page.screenshot({ path: path.join(out, "11-session-menu.png") });
    const body = await page.evaluate(() => document.body.innerText);
    console.log("menu has move item:", /Переместить в рабочую область/u.test(body));
  }
}

/* Skills editor save in the isolated home */
const skills = page.getByText("Навыки", { exact: true }).first();
if (await skills.count()) {
  await skills.click().catch(() => {});
  await page.waitForTimeout(1500);
  const card = page.locator(".gkb-sk-card").first();
  if (await card.count()) {
    await card.click();
    await page.waitForTimeout(1200);
    const edit = page.getByText("Редактировать", { exact: true }).first();
    if (await edit.count()) {
      await edit.click();
      await page.waitForTimeout(500);
      const area = page.locator(".gkb-sk-editor-area").first();
      const current = await area.inputValue();
      await area.fill(current + "\n\n<!-- 0.2.2 compatibility test -->");
      const save = page.getByText("Сохранить", { exact: true }).first();
      await save.click().catch(() => {});
      await page.waitForTimeout(1200);
      const notice = await page.getByText(/Сохранено|резервная копия/).count();
      console.log("editor saved notice:", notice);
      await page.screenshot({ path: path.join(out, "12-editor-saved.png") });
    }
  }
}

await browser.close();
