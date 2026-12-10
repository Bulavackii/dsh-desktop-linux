#!/usr/bin/env node
/**
 * Tests for the browser_qa extras: interact, a11y, perf, probe.
 *
 *   node tools/browser-qa-extras-tests.mjs
 *
 * Pure parsing tests always run. The Chrome part serves a local fixture over
 * HTTP (so `probe` can check real status codes) and is skipped, not failed,
 * when no Chrome/Edge is installed.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";

import { detectChrome } from "../plugins/dsh-browser-qa/lib/chrome.js";
import { auditPages } from "../plugins/dsh-browser-qa/lib/pages.js";
import { parseSteps, runA11y, runCompare, runDesign, runFlow, runLocate, runPerf, runProbe } from "../plugins/dsh-browser-qa/lib/extras.js";
import { appendRule, runBenchmark, runConsistency, runContent, runReport, runStates, runTokens } from "../plugins/dsh-browser-qa/lib/design-more.js";

const completed = [];
async function group(name, fn) {
  await fn();
  completed.push(name);
  console.log(`ok - ${name}`);
}

const FIXTURE = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>QA extras fixture</title>
<meta name="viewport" content="width=device-width, initial-scale=1">
<style>
  body { margin: 0; font: 16px/1.5 system-ui, sans-serif; background: #fff; color: #111; }
  .hero { min-height: 40vh; padding: 24px; background: #f2f2f2; }
  :root { --bg: #ffffff; --surface: #f7f7f7; --text: #111111; --muted: #cfcfcf; --accent: #8e2b18; --border: #e5e5e5; --danger: #c0392b; --success: #27ae60; }
  body { background: var(--bg); color: var(--text); }
  #menu:hover { background: #dddddd; }
  #menu:focus, #menu:focus-visible { outline: 2px solid #111111; outline-offset: 2px; }
  #menu:disabled { opacity: 0.5; }
  .gate { position: fixed; inset: 0; z-index: 9; background: transparent; }
  #menu { width: 40px; height: 20px; padding: 0; }
  .low { color: #cfcfcf; background: #ffffff; }
  .low { color: #cfcfcf; }
  .dup { color: #333333; padding: 4px; }
  .dup { color: #333333; padding: 4px; }
  .slab { padding: 13px 24px; }
  .sec__head { margin-bottom: 48px; }
  .sec-head { margin-bottom: 16px; }
  .tiny { width: 20px; height: 20px; padding: 0; }
  iframe { width: 100px; height: 60px; border: 0; }
</style>
</head>
<body>
<div class="hero"><h1>Fixture</h1><p>Проверка интеракций и доступности.</p></div>
<div class="gate" id="gate"></div>
<button id="menu">Меню</button>
<p class="low">Низкий контраст текста</p>
<img src="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7" width="40" height="40">
<input name="q" placeholder="Поиск">
<a href="#">пустая ссылка</a>
<a href="/missing.html">битая ссылка</a>
<a href="/index.html">рабочая ссылка</a>
<button class="tiny" aria-label="крошечная"></button>
<iframe srcdoc="<p>frame</p>"></iframe>
<div id="closed-dialog" role="dialog" aria-label="Закрытый диалог" aria-hidden="true" style="visibility:hidden"><button type="button">Закрыть</button></div>
<div id="exposed-aria" aria-hidden="true"><button type="button">Скрытая кнопка</button></div>
<section><h2>Раздел без ссылок</h2><p>Текст без единой ссылки.</p></section>
<section class="slab"><div class="sec__head">Шапка A</div><p>Текст блока.</p></section>
<section class="slab"><div class="sec-head">Шапка B</div><p>Текст блока.</p></section>
<section id="empty-sec"></section>
<p>Пример отзыва: всё замечательно, рекомендую.</p>
<script>
  document.getElementById('gate').addEventListener('click', (event) => event.currentTarget.remove());
</script>
</body>
</html>`;

await group("parseSteps validates the scenario", () => {
  assert.equal(parseSteps([]).ok, false);
  assert.equal(parseSteps("nope").ok, false);
  assert.equal(parseSteps([{ type: "teleport" }]).ok, false);
  assert.equal(parseSteps([{ type: "click" }]).ok, false, "click needs a selector");
  const ok = parseSteps([{ type: "click", selector: "#menu" }, { type: "expect", selector: "#menu", visible: true }]);
  assert.equal(ok.ok, true);
  assert.equal(ok.steps.length, 2);
  assert.equal(ok.steps[0].index, 0);
  assert.equal(parseSteps(Array.from({ length: 41 }, () => ({ type: "wait", ms: 1 }))).ok, false);
});

const chrome = detectChrome();
if (typeof globalThis.WebSocket !== "function") {
  console.log("skip - Node 22+ is required for the built-in WebSocket; Chrome extras groups skipped");
  console.log(`\n${completed.length} group(s) passed (Chrome groups skipped)`);
  process.exit(0);
}
if (!chrome?.ok && !chrome?.path) {
  console.log("skip - Chrome not found, browser extras smoke test skipped");
  console.log(`\n${completed.length} group(s) passed (Chrome groups skipped)`);
  process.exit(0);
}

const root = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-qa-extras-"));
fs.writeFileSync(path.join(root, "index.html"), FIXTURE, "utf8");
const server = http.createServer((req, res) => {
  const url = new URL(req.url ?? "/", "http://127.0.0.1");
  const file = path.join(root, url.pathname === "/" ? "index.html" : url.pathname.replace(/^\//u, ""));
  if (!fs.existsSync(file) || !fs.statSync(file).isFile()) {
    res.writeHead(404, { "content-type": "text/plain" });
    res.end("not found");
    return;
  }
  res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
  res.end(fs.readFileSync(file));
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const port = server.address().port;
const url = `http://127.0.0.1:${port}/index.html`;

try {
  await group("interact catches a control covered by an overlay", async () => {
    const result = await runFlow({ target: url, width: 1280, height: 800, steps: [{ type: "click", selector: "#menu" }], cwd: root });
    assert.equal(result.ok, false, result.text);
    assert.equal(result.action, "interact");
    assert.equal(result.summary.failed, 1);
    assert.match(result.text, /перекрыт/u);
  });

  await group("interact passes once the overlay is dismissed", async () => {
    const result = await runFlow({
      target: url,
      width: 1280,
      height: 800,
      steps: [
        { type: "click", selector: "#gate" },
        { type: "click", selector: "#menu" },
        { type: "expect", selector: "#menu", visible: true, text: "Меню" },
        { type: "fill", selector: 'input[name="q"]', value: "имплантация" },
        { type: "eval", code: "document.querySelector('input[name=q]').value" },
      ],
      cwd: root,
    });
    assert.equal(result.ok, true, result.text);
    assert.equal(result.summary.steps, 5);
    assert.equal(result.steps[4].detail.value, "имплантация");
  });

  await group("interact fails a wrong expectation", async () => {
    const result = await runFlow({ target: url, width: 390, height: 844, steps: [{ type: "expect", selector: "#menu", count: 3 }], cwd: root });
    assert.equal(result.ok, false);
    assert.match(result.text, /найдено 1/u);
  });

  await group("a11y finds names, labels, contrast, tap targets and dead hrefs", async () => {
    const result = await runA11y({ target: url, width: 1280, height: 800, focusLimit: 0, cwd: root });
    assert.equal(result.action, "a11y");
    assert.equal(result.ok, false, "fixture must not pass");
    const rules = Object.keys(result.byRule);
    for (const rule of ["img-alt", "field-label", "link-href", "iframe-title", "contrast", "tap-target-24"]) {
      assert.ok(rules.includes(rule), `missing rule ${rule} in ${rules.join(", ")}`);
    }
    assert.ok(result.counts.serious >= 3, `serious ${result.counts.serious}`);
    assert.match(result.text, /Итог: FAIL/u);
  });

  await group("a11y focus walk reports covered or ringless controls only when reachable", async () => {
    const result = await runA11y({ target: url, width: 1280, height: 800, focusLimit: 6, cwd: root });
    assert.ok(Array.isArray(result.focus));
    assert.ok(result.focus.length > 0);
    assert.ok(result.focus.every((item) => typeof item.visible === "boolean"));
    assert.equal(typeof result.focusInvisible, "number");
    assert.equal(typeof result.focusObscured, "number");
  });

  await group("a11y reports aria-hidden focusables only in rendered blocks", async () => {
    const result = await runA11y({ target: url, width: 1280, height: 800, focusLimit: 0, cwd: root });
    const nodes = (result.issues || []).filter((issue) => issue.rule === "aria-hidden-focusable").map((issue) => issue.node);
    assert.ok(nodes.some((node) => node.includes("exposed-aria")), `rendered aria-hidden block must be reported: ${nodes.join(", ")}`);
    assert.ok(!nodes.some((node) => node.includes("closed-dialog")), `closed dialog must not be reported: ${nodes.join(", ")}`);
  });

  await group("perf returns the web.dev metrics and a budget verdict", async () => {
    const result = await runPerf({ target: url, width: 1280, height: 800, cwd: root });
    assert.equal(result.action, "perf");
    assert.ok(result.metrics);
    assert.equal(typeof result.metrics.requests, "number");
    assert.ok(result.verdict.lcp === "pass" || result.verdict.lcp === "fail" || result.verdict.lcp === "unknown");
    assert.match(result.text, /LCP/u);
    assert.match(result.text, /Порог: LCP ≤ 2500/u);
  });

  await group("design finds duplicate selectors, magic spacing and inconsistent heads", async () => {
    const result = await runDesign({ target: url, width: 1280, height: 800, cwd: root });
    assert.equal(result.action, "design");
    const rules = result.issues.map((issue) => issue.rule);
    assert.ok(rules.includes("duplicate-rule"), rules.join(","));
    assert.ok(rules.includes("magic-spacing"), rules.join(","));
    assert.ok(rules.includes("head-inconsistent"), rules.join(","));
    assert.equal(result.ok, false, "fixture must not pass the design gate");
    assert.match(result.text, /дублей селекторов/u);
    assert.ok(result.stats.rulesScanned > 0);
  });

  await group("locate finds the element behind a text and returns metrics", async () => {
    const result = await runLocate({ target: url, width: 1280, height: 800, text: "Меню", cwd: root });
    assert.equal(result.ok, true, result.text);
    assert.equal(result.action, "locate");
    assert.match(result.selector, /button/u);
    assert.ok(result.rect.width > 0 && result.rect.height > 0);
    assert.match(result.computed.padding, /\d/u);
    assert.ok(result.screenshot?.file && fs.existsSync(result.screenshot.file), "crop PNG is written");
    assert.match(result.text, /Элемент:/u);
  });

  await group("locate reports a missing text instead of guessing", async () => {
    const result = await runLocate({ target: url, width: 1280, height: 800, text: "Такого текста нет", cwd: root });
    assert.equal(result.ok, false);
    assert.match(result.text, /не найдено/u);
  });

  await group("png helpers round-trip and diff a single pixel", async () => {
    const { decodePng, encodePng, compareImages } = await import("../plugins/dsh-browser-qa/lib/png.js");
    const rgba = Buffer.alloc(4 * 4 * 4, 255);
    const png = encodePng({ width: 4, height: 4, rgba });
    const decoded = decodePng(png);
    assert.equal(decoded.width, 4);
    assert.equal(decoded.height, 4);
    const same = compareImages(decoded, decodePng(png));
    assert.equal(same.changed, 0);
    const changed = Buffer.from(rgba);
    changed[0] = 0;
    changed[1] = 0;
    changed[2] = 0;
    const diff = compareImages(decoded, decodePng(encodePng({ width: 4, height: 4, rgba: changed })));
    assert.ok(diff.changed >= 1);
    assert.deepEqual(diff.box, { x: 0, y: 0, width: 1, height: 1 });
  });

  await group("compare creates a baseline, then passes while the page is unchanged", async () => {
    const baselineDir = path.join(root, "baseline");
    const first = await runCompare({ target: url, width: 1280, height: 800, baselineDir, cwd: root });
    assert.equal(first.ok, true, first.text);
    assert.equal(first.baseline, "created");
    assert.ok(fs.existsSync(first.baselineFile));
    const second = await runCompare({ target: url, width: 1280, height: 800, baselineDir, cwd: root });
    assert.equal(second.ok, true, second.text);
    assert.equal(second.baseline, "compared");
    assert.equal(second.changed, 0);
    assert.match(second.text, /Изменений нет/u);
  });

  await group("compare fails on a real visual change and reports the area", async () => {
    const baselineDir = path.join(root, "baseline-change");
    const original = fs.readFileSync(path.join(root, "index.html"), "utf8");
    try {
      await runCompare({ target: url, width: 1280, height: 800, baselineDir, cwd: root });
      fs.writeFileSync(path.join(root, "index.html"), original.replace("background: #f2f2f2", "background: #101010"), "utf8");
      const changed = await runCompare({ target: url, width: 1280, height: 800, baselineDir, cwd: root });
      assert.equal(changed.ok, false, changed.text);
      assert.ok(changed.changed > 0);
      assert.ok(changed.box && changed.box.width > 0);
      assert.ok(fs.existsSync(changed.diffFile), "diff PNG is written");
      assert.match(changed.text, /визуальная регрессия/u);
    } finally {
      fs.writeFileSync(path.join(root, "index.html"), original, "utf8");
    }
  });

  await group("tokens builds a contrast matrix and fails weak pairs", async () => {
    const result = await runTokens({ target: url, width: 1280, height: 800, cwd: root });
    assert.equal(result.action, "tokens");
    assert.ok(result.tokens >= 5, `tokens ${result.tokens}`);
    assert.ok(result.pairs.length > 0);
    assert.ok(result.failures.some((row) => row.fg === "muted"), JSON.stringify(result.failures));
    assert.equal(result.ok, false);
    assert.match(result.text, /ниже нормы/u);
  });

  await group("content finds demo text, an empty section and placeholder images", async () => {
    const result = await runContent({ target: url, width: 1280, height: 800, cwd: root });
    assert.equal(result.action, "content");
    const rules = result.issues.map((issue) => issue.rule);
    assert.ok(rules.includes("placeholder-text"), rules.join(","));
    assert.ok(rules.includes("empty-section"), rules.join(","));
    assert.ok(rules.includes("image-placeholder"), rules.join(","));
    assert.equal(result.ok, false);
  });

  await group("states reports focus and disabled reactions", async () => {
    const result = await runStates({ target: url, width: 1280, height: 800, cwd: root });
    assert.equal(result.action, "states");
    const button = result.rows.find((row) => row.tag === "button");
    assert.ok(button, "button is measured");
    assert.equal(button.focus, true, "focus-visible changes the style");
    assert.equal(button.disabled, true, "disabled changes the style");
    assert.equal(typeof result.missingFocus, "number");
  });

  await group("consistency flags a page that leaves the shared grid", async () => {
    const wide = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>wide</title>
<meta name="viewport" content="width=device-width, initial-scale=1">
<style>body{margin:0;font:16px/1.5 system-ui}.wrap{max-width:1200px;margin:0 auto;padding:24px}section{padding:24px 0}</style>
</head><body><div class="wrap"><h1>Wide</h1><h2>Section</h2><section><p>Text</p></section></div></body></html>`;
    const narrow = wide.replace("max-width:1200px", "max-width:760px");
    fs.writeFileSync(path.join(root, "wide.html"), wide, "utf8");
    fs.writeFileSync(path.join(root, "narrow.html"), narrow, "utf8");
    const base = `http://127.0.0.1:${port}`;
    const result = await runConsistency({ urls: [`${base}/wide.html`, `${base}/narrow.html`], width: 1280, height: 800, cwd: root });
    assert.equal(result.action, "consistency");
    assert.ok(result.outliers.some((row) => row.key === "containerWidth"), JSON.stringify(result.outliers));
    assert.equal(result.ok, false);
    assert.match(result.text, /выбивается/u);
  });

  await group("benchmark measures references and writes cards for G1", async () => {
    const base2 = `http://127.0.0.1:${port}`;
    const result = await runBenchmark({ urls: [`${base2}/wide.html`, `${base2}/narrow.html`], width: 1280, height: 800, cwd: root, outDir: path.join(root, "refs") });
    assert.equal(result.action, "benchmark");
    assert.equal(result.references.length, 2);
    assert.ok(result.references.every((row) => row.metrics.container > 0));
    assert.ok(fs.existsSync(path.join(root, ".dsh", "design", "references.json")));
    assert.match(result.text, /PASS/u);
  });

  await group("rule appends an owner rule once", () => {
    const dir = path.join(root, "rules");
    fs.mkdirSync(dir, { recursive: true });
    const first = appendRule(dir, "Плитки в ряду одного цвета");
    assert.equal(first.ok, true);
    const file = path.join(dir, ".dsh", "rules", "design.md");
    assert.ok(fs.existsSync(file));
    assert.match(fs.readFileSync(file, "utf8"), /Плитки в ряду одного цвета/u);
    const again = appendRule(dir, "плитки в ряду одного цвета");
    assert.equal(again.duplicate, true, "дубликат не пишется");
  });

  await group("report assembles docs/design-qa.md from all checks", async () => {
    const reportRoot = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-report-"));
    const result = await runReport({ target: url, cwd: root, outDir: path.join(reportRoot, "shots") }, { auditPages, runA11y, runDesign, runContent, runTokens });
    assert.equal(result.action, "report");
    assert.ok(fs.existsSync(result.file), result.file);
    const markdown = fs.readFileSync(result.file, "utf8");
    assert.match(markdown, /# Design QA/u);
    assert.match(markdown, /\| Аудит \|/u);
    assert.equal(typeof result.ok, "boolean");
  });

  await group("probe finds a 404, an empty href and a linkless section", async () => {
    const result = await runProbe({ target: url, maxLinks: 10, cwd: root });
    assert.equal(result.action, "probe");
    assert.equal(result.ok, false, result.text);
    assert.ok(result.broken.some((item) => item.status === 404), JSON.stringify(result.broken));
    assert.ok(result.emptyLinks.length >= 1);
    assert.ok(result.emptySections.length >= 1);
    assert.match(result.text, /битых: 1/u);
  });
} finally {
  await new Promise((resolve) => server.close(resolve));
  fs.rmSync(root, { recursive: true, force: true });
}

console.log(`\n${completed.length} group(s) passed`);
