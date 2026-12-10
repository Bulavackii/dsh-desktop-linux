#!/usr/bin/env node
// Renders a local HTML file to PNG with the project's Chrome. Used for the
// marketing hero and any design asset that must not depend on external services.
import path from "node:path";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";

const require = createRequire(import.meta.url);
const { chromium } = require(path.join(process.env.TEMP || "/tmp", "dsh-qa", "node_modules", "playwright-core"));

const input = path.resolve(process.argv[2] || "assets/hero.html");
const output = path.resolve(process.argv[3] || "docs/images/hero.png");
const width = Number(process.env.W) || 1200;
const height = Number(process.env.H) || 630;
const dpr = Number(process.env.DPR) || 2;
const chrome = process.env.CHROME_PATH || "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";

const browser = await chromium.launch({ executablePath: chrome, headless: true, args: ["--force-color-profile=srgb"] });
const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: dpr, locale: "ru-RU" });
const page = await context.newPage();
await page.goto(pathToFileURL(input).href, { waitUntil: "networkidle" });
await page.evaluate(() => document.fonts.ready);
await page.waitForTimeout(600);
await page.screenshot({ path: output, type: "png" });
console.log("wrote", output, `${width * dpr}x${height * dpr}`);
await browser.close();
