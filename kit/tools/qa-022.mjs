import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { chromium } = require(path.join(os.tmpdir(), "dsh-qa", "node_modules", "playwright-core"));
const url = fs.readFileSync(path.join(os.tmpdir(), "dsh-022-url.txt"), "utf8").trim();
const out = path.resolve("qa", "022");
fs.mkdirSync(out, { recursive: true });
const chrome = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const browser = await chromium.launch({ executablePath: chrome, headless: true });
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: "ru-RU" });
const page = await context.newPage();
const errors = [];
page.on("console", (message) => { if (message.type() === "error") errors.push(message.text()); });
page.on("pageerror", (error) => errors.push("pageerror: " + error.message));
await page.goto(url, { waitUntil: "domcontentloaded", timeout: 90000 });
await page.waitForTimeout(9000);
const cont = page.getByRole("button", { name: "Продолжить", exact: true });
if (await cont.count()) await cont.first().click().catch(() => {});
await page.waitForTimeout(1200);

const base = await page.evaluate(() => ({
  title: document.title,
  sidebar: Boolean(document.querySelector(".wtg9ga_root")),
  tiles: document.querySelectorAll("[data-gkb-tiles] > *").length,
  tokenTile: Boolean(document.querySelector(".tl-tile")),
  textboxes: document.querySelectorAll('[contenteditable="true"], textarea, [role="textbox"]').length,
  body: document.body.innerText.slice(0, 400),
}));
console.log("base:", JSON.stringify(base, null, 2));

async function shot(name) { await page.screenshot({ path: path.join(out, name) }); }

/* Skills Studio */
const skills = page.getByText("Навыки", { exact: true }).first();
if (await skills.count()) {
  await skills.click().catch(() => {});
  await page.waitForTimeout(1800);
  await shot("02-skills.png");
  console.log("skills panel:", await page.locator(".gkb-sk-panel").count(), "cards:", await page.locator(".gkb-sk-card").count());
  const headerTokens = page.locator(".gkb-sk-head-actions button").filter({ hasText: "Токены" }).first();
  if (await headerTokens.count()) {
    await headerTokens.click().catch(() => {});
    await page.waitForTimeout(2200);
    await shot("03-tokens.png");
    console.log("token panel:", await page.locator(".tl-panel").count());
    const close = page.locator(".tl-close").first();
    if (await close.count()) await close.click().catch(() => {});
    await page.waitForTimeout(500);
  }
  const closeSkills = page.locator(".gkb-sk-close").first();
  if (await closeSkills.count()) await closeSkills.click().catch(() => {});
  await page.waitForTimeout(600);
}

/* Peak guard preview */
const peak = await page.evaluate(async () => {
  const api = window.__DSH_PEAK_GUARD__;
  if (!api) return { available: false };
  const state = typeof api.state === "function" ? api.state() : null;
  if (typeof api.preview === "function") api.preview("2026-11-06T06:30:00Z");
  return { available: true, state, keys: Object.keys(api) };
});
await page.waitForTimeout(2200);
await shot("04-peak.png");
const peakText = await page.evaluate(() => document.body.innerText.includes("Пик") || document.body.innerText.includes("×2"));
await page.evaluate(() => window.__DSH_PEAK_GUARD__?.clearPreview?.());
console.log("peak:", JSON.stringify(peak), "visible:", peakText);

/* Session move API */
const move = await page.evaluate(() => ({ available: Boolean(window.__DSH_SESSION_MOVE__), keys: window.__DSH_SESSION_MOVE__ ? Object.keys(window.__DSH_SESSION_MOVE__) : [] }));
console.log("session-move:", JSON.stringify(move));

/* New session + /memory command (no model call) */
const newSession = page.getByText("Новая сессия", { exact: true }).first();
if (await newSession.count()) {
  await newSession.click().catch(() => {});
  await page.waitForTimeout(2500);
}
const composer = page.locator('[contenteditable="true"], textarea, [role="textbox"]').first();
if (await composer.count()) {
  await composer.click().catch(() => {});
  await page.keyboard.type("/memory status", { delay: 20 });
  await page.keyboard.press("Enter");
  await page.waitForTimeout(2500);
  await shot("05-memory.png");
  const body = await page.evaluate(() => document.body.innerText);
  console.log("memory output:", /Память проекта|Проект:|memory/i.test(body), body.slice(0, 900));
} else {
  console.log("composer not found");
}

/* Settings transfer: open account menu -> settings */
try {
  const account = page.getByRole("button", { name: "Меню аккаунта" }).first();
  if (await account.count()) {
    await account.click();
    await page.waitForTimeout(700);
    const settings = page.getByText("Настройки", { exact: true }).first();
    if (await settings.count()) {
      await settings.click();
      await page.waitForTimeout(1800);
      await shot("06-settings.png");
      const transfer = page.getByText("Перенос и резервные копии", { exact: false }).first();
      console.log("transfer item:", await transfer.count());
      if (await transfer.count()) {
        await transfer.click();
        await page.waitForTimeout(1500);
        await shot("07-transfer.png");
      }
    }
  }
} catch (error) {
  console.log("settings flow:", String(error));
}

console.log("errors:", JSON.stringify(errors, null, 2));
await browser.close();
