import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { chromium } = require(path.join(process.env.TEMP || "/tmp", "dsh-qa", "node_modules", "playwright-core"));
const marker = JSON.parse(fs.readFileSync(path.join(process.env.TEMP || "/tmp", "dsh-token-lab-session.json"), "utf8"));
const chrome = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const browser = await chromium.launch({ executablePath: chrome, headless: true });
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: "ru-RU" });
const page = await context.newPage();
await page.goto(marker.url, { waitUntil: "domcontentloaded", timeout: 60000 });
await page.waitForTimeout(6000);
const cont = page.getByRole("button", { name: "Продолжить", exact: true });
if (await cont.count()) await cont.first().click().catch(() => {});
await page.waitForTimeout(800);
const session = page.getByText("Доработка dsh-desktop", { exact: false }).first();
if (await session.count()) {
  await session.click().catch(() => {});
  await page.waitForTimeout(4000);
}
await page.evaluate(() => {
  const scrollers = [...document.querySelectorAll("*")].filter((element) => element.scrollHeight > element.clientHeight + 200);
  for (const element of scrollers) element.scrollTop = element.scrollHeight;
});
await page.waitForTimeout(1500);
let text = await page.evaluate(() => document.body.innerText);
await page.evaluate(() => {
  const probe = document.createElement("div");
  probe.id = "qa-i18n-probe";
  probe.textContent = "Этот повтор не удался DeepSeek Messages stream ended before message_stop STREAM_CLOSED";
  document.body.appendChild(probe);
});
await page.waitForTimeout(500);
const probeText = await page.evaluate(() => document.getElementById("qa-i18n-probe")?.textContent ?? "");
console.log("probe:", probeText);
const wanted = /Этот повтор не удался|stream ended before message_stop|STREAM_CLOSED|Не удалось выполнить запрос|оборвался до завершения|ПОТОК ЗАКРЫТ/gu;
if (!wanted.test(text)) {
  await page.mouse.move(800, 420);
  for (let index = 0; index < 8; index += 1) {
    await page.mouse.wheel(0, -1100);
    await page.waitForTimeout(500);
    text = await page.evaluate(() => document.body.innerText);
    if (/Этот повтор не удался|stream ended before message_stop|STREAM_CLOSED|Не удалось выполнить запрос|оборвался до завершения|ПОТОК ЗАКРЫТ/gu.test(text)) break;
  }
}
const checks = {
  badRetry: (text.match(/Этот повтор не удался/gu) ?? []).length,
  goodRetry: (text.match(/Не удалось выполнить запрос/gu) ?? []).length,
  badTurn: (text.match(/Этот поворот не удался/gu) ?? []).length,
  rawStream: (text.match(/stream ended before message_stop/gu) ?? []).length,
  goodStream: (text.match(/оборвался до завершения/gu) ?? []).length,
  rawClosed: (text.match(/STREAM_CLOSED/gu) ?? []).length,
  goodClosed: (text.match(/ПОТОК ЗАКРЫТ/gu) ?? []).length,
  badQueue: (text.match(/\d+ сообщений в очереди/gu) ?? []).length,
  goodQueue: (text.match(/В очереди: \d+/gu) ?? []).length,
  badCache: (text.match(/Кэш попаден|Кэш поврежден/gu) ?? []).length,
};
console.log(JSON.stringify(checks, null, 2));
await page.screenshot({ path: path.join("qa", "i18n-check.png") });
await browser.close();
