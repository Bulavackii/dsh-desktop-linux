#!/usr/bin/env node
// Measures the sidebar layout in the live GUI: which parts fit and which are
// pushed out of the viewport. Used to keep the kit's tiles from hiding Settings.
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { chromium } = require(path.join(process.env.TEMP || "/tmp", "dsh-qa", "node_modules", "playwright-core"));
const marker = JSON.parse(fs.readFileSync(path.join(process.env.TEMP || "/tmp", "dsh-token-lab-session.json"), "utf8"));
const chrome = process.env.CHROME_PATH || "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const browser = await chromium.launch({ executablePath: chrome, headless: true });
const context = await browser.newContext({ viewport: { width: Number(process.env.QA_WIDTH) || 1440, height: Number(process.env.QA_HEIGHT) || 900 }, locale: "ru-RU" });
const page = await context.newPage();
await page.goto(marker.url, { waitUntil: "domcontentloaded", timeout: 60000 });
await page.waitForTimeout(6000);
const continueButton = page.getByRole("button", { name: "Продолжить", exact: true });
if (await continueButton.count()) await continueButton.first().click().catch(() => {});
await page.waitForTimeout(1000);

const report = await page.evaluate(() => {
  const rect = (element) => {
    if (!element) return null;
    const box = element.getBoundingClientRect();
    return { top: Math.round(box.top), bottom: Math.round(box.bottom), height: Math.round(box.height), width: Math.round(box.width) };
  };
  const root = document.querySelector(".wtg9ga_root");
  const parts = {};
  if (root) {
    for (const child of root.children) {
      parts[child.className.split(" ")[0] || child.tagName] = rect(child);
    }
  }
  const tiles = document.querySelector("[data-gkb-tiles]");
  const tileChildren = tiles ? [...tiles.children].map((child) => ({ cls: child.getAttribute("data-gkb-skills") ? "skills" : child.className.split(" ")[0] || "tile", ...rect(child) })) : [];
  const settings = [...document.querySelectorAll("button, [role=button], a")].filter((element) => /Настройки|Settings/i.test((element.textContent || "") + " " + (element.getAttribute("aria-label") || ""))).map((element) => ({ text: (element.textContent || "").trim().slice(0, 30), aria: element.getAttribute("aria-label"), ...rect(element) }));
  const foot = document.querySelector(".wtg9ga_footArea");
  const footChildren = foot ? [...foot.querySelectorAll("*")].slice(0, 40).map((element) => ({
    tag: element.tagName.toLowerCase(),
    cls: String(element.className || "").split(" ")[0],
    text: (element.textContent || "").trim().slice(0, 28),
    aria: element.getAttribute("aria-label"),
    ...rect(element),
  })) : [];
  return {
    viewport: { width: innerWidth, height: innerHeight },
    root: rect(root),
    parts,
    tiles: rect(tiles),
    tileChildren,
    settings,
    footChildren,
    scroll: { root: root ? root.scrollHeight : 0, doc: document.documentElement.scrollHeight },
  };
});
console.log(JSON.stringify(report, null, 2));
await browser.close();
