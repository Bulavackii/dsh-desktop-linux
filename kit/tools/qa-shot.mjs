#!/usr/bin/env node
// Screenshot harness for the kit's live UI. Playwright lives outside the repo
// (temp install) so the npm package stays small.
//
//   node tools/qa-shot.mjs <authenticated-url> <out-dir> [flow]
//   flow: home | skills | skills-edit | skills-new | tokens | dark | mobile
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const playwrightPath = process.env.PLAYWRIGHT_CORE || path.join(process.env.TEMP || "/tmp", "dsh-qa", "node_modules", "playwright-core");
const { chromium } = require(playwrightPath);

const urlArg = process.argv[2];
const outDir = path.resolve(process.argv[3] || "qa-artifacts");
const flow = process.argv[4] || "home";
let url = urlArg;
if (urlArg === "--from-temp") {
  const marker = JSON.parse(fs.readFileSync(path.join(process.env.TEMP || "/tmp", "dsh-token-lab-session.json"), "utf8"));
  url = marker.url;
}
if (!url) {
  console.error("usage: node tools/qa-shot.mjs <url|--from-temp> <out-dir> [flow]");
  process.exit(1);
}
fs.mkdirSync(outDir, { recursive: true });

const chrome = process.env.CHROME_PATH || "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const dark = flow.includes("dark");
const mobile = flow.includes("mobile");
const baseFlow = flow.replace(/-?dark/g, "").replace(/-?mobile/g, "").replace(/^-+|-+$/g, "") || "home";
const viewport = mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 };

const browser = await chromium.launch({ executablePath: chrome, headless: true, args: ["--force-color-profile=srgb"] });
const context = await browser.newContext({
  viewport,
  deviceScaleFactor: 1,
  locale: "ru-RU",
  colorScheme: dark ? "dark" : "light",
});
const page = await context.newPage();
page.on("console", (message) => {
  if (message.type() === "error") console.log("[console.error]", message.text());
});
page.on("pageerror", (error) => console.log("[pageerror]", error.message));
await page.goto(url, { waitUntil: "domcontentloaded", timeout: 60000 });
await page.waitForTimeout(6000);
await page.waitForSelector(".wtg9ga_root, [data-gkb-tiles], .tl-tile", { timeout: 30000 }).catch(() => {});
/* First-run preview notice blocks every viewport; dismiss it when present. */
const continueButton = page.getByRole("button", { name: "Продолжить", exact: true });
if (await continueButton.count()) {
  await continueButton.first().click().catch(() => {});
  await page.waitForTimeout(1200);
}

async function shot(name, options = {}) {
  const file = path.join(outDir, name + ".png");
  await page.screenshot({ path: file, fullPage: Boolean(options.full) });
  console.log("shot:", file);
}

async function clickText(text, options = {}) {
  const locator = page.getByText(text, { exact: options.exact !== false }).first();
  await locator.waitFor({ state: "visible", timeout: options.timeout || 15000 });
  await locator.click({ timeout: options.timeout || 15000 });
  await page.waitForTimeout(options.wait || 1200);
}

const suffix = mobile ? "390" : dark ? "1440-dark" : "1440";

async function openSkills() {
  await clickText("Навыки");
  await page.waitForTimeout(1500);
}

if (baseFlow === "home") {
  await shot("01-home-" + suffix);
} else if (baseFlow === "skills" || baseFlow === "skills-edit" || baseFlow === "skills-new") {
  await openSkills();
  await shot("02-skills-" + suffix);
  if (baseFlow === "skills-edit") {
    await page.locator(".gkb-sk-card").first().click();
    await page.waitForTimeout(1200);
    await clickText("Редактировать");
    await page.waitForTimeout(800);
    await shot("03-skills-editor-" + suffix);
  }
  if (baseFlow === "skills-new") {
    await clickText("Новый навык");
    await page.waitForTimeout(800);
    await shot("04-skills-new-" + suffix);
  }
} else if (baseFlow === "tokens" || baseFlow === "tokens-live") {
  if (baseFlow === "tokens-live") {
    await page.getByText("Доработка dsh-desktop", { exact: false }).first().click();
    await page.waitForTimeout(3500);
  }
  if (mobile) {
    await clickText("Навыки");
    await page.waitForTimeout(800);
  }
  await clickText("Токены");
  await page.waitForTimeout(2500);
  await shot("05-tokens-" + suffix);
}

if (process.env.QA_STORAGE === "1") {
  const storage = await page.evaluate(() => ({ ...localStorage }));
  console.log(JSON.stringify(storage, null, 2));
}

if (process.env.QA_DUMP === "1") {
  const buttons = await page.evaluate(() => [...document.querySelectorAll("button, [role=button]")].slice(0, 80).map((element) => ({
    text: (element.textContent || "").trim().slice(0, 60),
    cls: element.className && String(element.className).slice(0, 60),
    aria: element.getAttribute("aria-label"),
  })));
  console.log(JSON.stringify(buttons, null, 2));
}

await browser.close();
