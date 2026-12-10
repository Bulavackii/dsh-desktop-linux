#!/usr/bin/env node
/**
 * Visual Studio — deterministic cover/card generator.
 *
 * This is route A from `skills/visual-studio`: a local HTML/CSS design that is
 * rendered to PNG with Chrome. No AI calls, no external assets, no network.
 * For route B/C (API or ComfyUI) the skill explains how to add a provider; this
 * tool deliberately keeps the safe, reproducible path working offline.
 *
 * Usage:
 *   node tools/visual-studio.mjs --template editorial --title "…" \
 *     --kicker "…" --subtitle "…" --width 1600 --height 900 --out out/cover --png
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";

const args = process.argv.slice(2);
const has = (flag) => args.includes(flag);
const valueOf = (flag, fallback = "") => {
  const index = args.indexOf(flag);
  return index >= 0 && args[index + 1] ? args[index + 1] : fallback;
};

if (has("--help") || has("-h")) {
  console.log(`visual-studio — HTML/SVG cover and card generator

Usage:
  node tools/visual-studio.mjs --title "…" [options]

Options:
  --template <editorial|dark|quote|stat>  design template (default editorial)
  --title <text>                          main headline (required)
  --kicker <text>                         small uppercase line
  --subtitle <text>                       supporting line
  --label <text>                          top-left brand label
  --footer <text>                         bottom footer
  --accent <hex>                          accent color override
  --width <px>                            canvas width (default 1600)
  --height <px>                           canvas height (default 900)
  --out <path>                            output base path without extension
  --png                                   render PNG with Chrome (default if Chrome found)
  --html-only                             write HTML + metadata only
  --json                                  print metadata JSON instead of text

Exit: 0 success, 1 render failure, 2 usage.`);
  process.exit(0);
}

const template = String(valueOf("--template", "editorial")).toLowerCase();
const title = String(valueOf("--title", "")).trim();
const kicker = String(valueOf("--kicker", "")).trim();
const subtitle = String(valueOf("--subtitle", "")).trim();
const label = String(valueOf("--label", "DSH · VISUAL STUDIO")).trim();
const footer = String(valueOf("--footer", "DSH Desktop Kit · editorial visual")).trim();
const accent = String(valueOf("--accent", "")).trim();
const width = Number(valueOf("--width", "1600"));
const height = Number(valueOf("--height", "900"));
const outBase = path.resolve(valueOf("--out", path.join(process.cwd(), "out", "cover")));
const htmlOnly = has("--html-only");
const wantPng = !htmlOnly;
const json = has("--json");

if (!title) {
  console.error("visual-studio: --title is required");
  process.exit(2);
}
if (!["editorial", "dark", "quote", "stat"].includes(template)) {
  console.error("visual-studio: template must be editorial, dark, quote or stat");
  process.exit(2);
}
if (!Number.isFinite(width) || !Number.isFinite(height) || width < 200 || height < 200 || width > 4000 || height > 4000) {
  console.error("visual-studio: width/height must be 200..4000");
  process.exit(2);
}

function esc(value) {
  return String(value).replace(/[&<>"']/gu, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
}

function rgba(hex, alpha) {
  const value = String(hex).replace("#", "");
  const full = value.length === 3 ? value.split("").map((c) => c + c).join("") : value.padEnd(6, "0").slice(0, 6);
  const n = Number.parseInt(full, 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
}

const palettes = {
  editorial: { bg: "#F3EDE1", ink: "#171512", muted: "#5F584D", line: "#C9BEAE", accent: "#B84A2C", soft: "#E8DDCB" },
  dark: { bg: "#0B100D", ink: "#F0F5F1", muted: "#A7B8AE", line: "#2A3A31", accent: "#73E6BB", soft: "#13201A" },
  quote: { bg: "#F7F2E8", ink: "#1A1714", muted: "#6A5F52", line: "#D5C8B5", accent: "#8B3B2A", soft: "#EDE4D5" },
  stat: { bg: "#0E1311", ink: "#F6F4EE", muted: "#B3C0B8", line: "#304138", accent: "#D8A25A", soft: "#18221D" },
};
const palette = { ...palettes[template], ...(accent ? { accent } : {}) };
const serif = 'Georgia, "Times New Roman", serif';
const sans = '"Segoe UI", "Golos Text", Arial, sans-serif';
const mono = '"Cascadia Mono", "Consolas", monospace';

function markup() {
  if (template === "dark") {
    return `
      <div class="canvas dark">
        <div class="grid"></div>
        <div class="top"><span class="label">${esc(label)}</span><span class="index">EDITORIAL / 01</span></div>
        <div class="body">
          ${kicker ? `<p class="kicker">${esc(kicker)}</p>` : ""}
          <h1>${esc(title)}</h1>
          ${subtitle ? `<p class="subtitle">${esc(subtitle)}</p>` : ""}
          <div class="rule"></div>
        </div>
        <div class="bottom"><span>${esc(footer)}</span><span>${width}×${height}</span></div>
      </div>`;
  }
  if (template === "quote") {
    return `
      <div class="canvas quote">
        <div class="top"><span class="label">${esc(label)}</span><span class="index">QUOTE</span></div>
        <div class="body center">
          ${kicker ? `<p class="kicker">${esc(kicker)}</p>` : ""}
          <blockquote>${esc(title)}</blockquote>
          ${subtitle ? `<p class="subtitle">${esc(subtitle)}</p>` : ""}
        </div>
        <div class="bottom"><span>${esc(footer)}</span><span>${width}×${height}</span></div>
      </div>`;
  }
  if (template === "stat") {
    return `
      <div class="canvas stat">
        <div class="top"><span class="label">${esc(label)}</span><span class="index">DATA / 01</span></div>
        <div class="body stat-body">
          ${kicker ? `<p class="kicker">${esc(kicker)}</p>` : ""}
          <div class="number">${esc(title)}</div>
          ${subtitle ? `<p class="subtitle">${esc(subtitle)}</p>` : ""}
          <div class="rule"></div>
        </div>
        <div class="bottom"><span>${esc(footer)}</span><span>${width}×${height}</span></div>
      </div>`;
  }
  return `
      <div class="canvas editorial">
        <div class="top"><span class="label">${esc(label)}</span><span class="index">EDITORIAL / 01</span></div>
        <div class="body">
          ${kicker ? `<p class="kicker">${esc(kicker)}</p>` : ""}
          <h1>${esc(title)}</h1>
          ${subtitle ? `<p class="subtitle">${esc(subtitle)}</p>` : ""}
          <div class="rule"></div>
        </div>
        <div class="bottom"><span>${esc(footer)}</span><span>${width}×${height}</span></div>
      </div>`;
}

const html = `<!doctype html>
<html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<style>
  *{box-sizing:border-box}
  html,body{margin:0;padding:0;background:${palette.bg}}
  .canvas{width:${width}px;height:${height}px;position:relative;overflow:hidden;background:${palette.bg};color:${palette.ink};padding:${Math.round(Math.min(width,height) * 0.07)}px;display:flex;flex-direction:column;font-family:${sans}}
  .grid{position:absolute;inset:0;background-image:linear-gradient(${rgba(palette.line, 0.16)} 1px,transparent 1px),linear-gradient(90deg,${rgba(palette.line, 0.16)} 1px,transparent 1px);background-size:${Math.round(width/16)}px ${Math.round(width/16)}px;pointer-events:none}
  .top,.bottom{display:flex;justify-content:space-between;align-items:center;font-family:${mono};font-size:${Math.max(12, Math.round(width*0.011))}px;letter-spacing:.09em;text-transform:uppercase;color:${palette.muted};position:relative;z-index:2}
  .label{color:${palette.ink};font-weight:600}
  .body{position:relative;z-index:2;margin:auto 0;max-width:${Math.round(width*0.86)}px}
  .kicker{margin:0 0 ${Math.round(height*0.035)}px;color:${palette.accent};font-family:${mono};font-size:${Math.max(13, Math.round(width*0.012))}px;letter-spacing:.14em;text-transform:uppercase}
  h1{margin:0;font-family:${serif};font-weight:400;font-size:clamp(46px,${Math.round(width*0.068)}px,${Math.round(width*0.11)}px);line-height:1.03;letter-spacing:-.035em;text-wrap:balance;overflow-wrap:anywhere}
  .subtitle{margin:${Math.round(height*0.04)}px 0 0;max-width:${Math.round(width*0.72)}px;color:${palette.muted};font-size:${Math.max(16, Math.round(width*0.018))}px;line-height:1.5}
  .rule{width:${Math.round(width*0.12)}px;height:${Math.max(3, Math.round(width*0.004))}px;background:${palette.accent};margin-top:${Math.round(height*0.05)}px}
  .editorial{background:linear-gradient(135deg,${palette.bg} 0%,${palette.soft} 100%)}
  .dark{background:radial-gradient(900px 600px at 78% 18%,${rgba(palette.accent, .10)},transparent 60%),${palette.bg};color:${palette.ink}}
  .dark h1{font-family:${sans};font-weight:600;letter-spacing:-.045em}
  .dark .subtitle,.dark .top,.dark .bottom{color:${palette.muted}}
  .quote{background:linear-gradient(160deg,${palette.bg},${palette.soft})}
  .quote .body.center{text-align:center;margin:auto;max-width:${Math.round(width*0.84)}px}
  blockquote{margin:0;font-family:${serif};font-size:clamp(34px,${Math.round(width*0.05)}px,${Math.round(width*0.075)}px);line-height:1.16;letter-spacing:-.02em}
  .quote blockquote::before{content:"“";display:block;font-size:${Math.round(width*0.11)}px;line-height:.7;color:${palette.accent};margin-bottom:${Math.round(height*0.02)}px}
  .quote .rule{margin-left:auto;margin-right:auto}
  .stat{background:radial-gradient(800px 500px at 20% 10%,${rgba(palette.accent, .12)},transparent 60%),${palette.bg}}
  .stat .number{font-family:${mono};font-size:clamp(90px,${Math.round(width*0.19)}px,${Math.round(width*0.26)}px);line-height:.9;letter-spacing:-.06em;color:${palette.accent};font-weight:700}
  .stat .subtitle{max-width:${Math.round(width*0.62)}px}
</style></head>
<body>${markup()}</body></html>`;

function chromePath() {
  const candidates = [
    process.env.CHROME_PATH,
    path.join(process.env.PROGRAMFILES ?? "C:\\Program Files", "Google", "Chrome", "Application", "chrome.exe"),
    path.join(process.env["PROGRAMFILES(X86)"] ?? "C:\\Program Files (x86)", "Google", "Chrome", "Application", "chrome.exe"),
    path.join(process.env.LOCALAPPDATA ?? path.join(os.homedir(), "AppData", "Local"), "Google", "Chrome", "Application", "chrome.exe"),
    path.join(process.env.PROGRAMFILES ?? "C:\\Program Files", "Microsoft", "Edge", "Application", "msedge.exe"),
    path.join(process.env["PROGRAMFILES(X86)"] ?? "C:\\Program Files (x86)", "Microsoft", "Edge", "Application", "msedge.exe"),
  ].filter(Boolean);
  return candidates.find((candidate) => fs.existsSync(candidate)) ?? "";
}

fs.mkdirSync(path.dirname(outBase), { recursive: true });
const htmlPath = `${outBase}.html`;
const pngPath = `${outBase}.png`;
const metaPath = `${outBase}.visual.json`;
fs.writeFileSync(htmlPath, html, "utf8");

let rendered = false;
let renderError = "";
if (wantPng) {
  const chrome = chromePath();
  if (!chrome) {
    renderError = "Chrome/Edge not found; set CHROME_PATH or use --html-only";
  } else {
    const result = spawnSync(chrome, [
      "--headless=new",
      "--disable-gpu",
      "--hide-scrollbars",
      "--force-device-scale-factor=1",
      `--window-size=${width},${height}`,
      `--screenshot=${pngPath}`,
      `file:///${htmlPath.replace(/\\/gu, "/")}`,
    ], { timeout: 90_000, windowsHide: true, encoding: "utf8" });
    rendered = result.status === 0 && fs.existsSync(pngPath);
    if (!rendered) renderError = (result.stderr || result.stdout || `exit ${result.status}`).slice(0, 500);
  }
}

const meta = {
  route: "design",
  tool: "visual-studio",
  template,
  title,
  kicker,
  subtitle,
  width,
  height,
  accent: palette.accent,
  html: htmlPath,
  png: rendered ? pngPath : null,
  rendered,
  renderError,
  aiGenerated: false,
  license: "original",
  cost: "0",
  createdAt: new Date().toISOString(),
};
fs.writeFileSync(metaPath, `${JSON.stringify(meta, null, 2)}\n`, "utf8");
if (json) console.log(JSON.stringify(meta, null, 2));
else {
  console.log(`visual-studio: ${template} ${width}×${height}`);
  console.log(`html: ${htmlPath}`);
  console.log(rendered ? `png:  ${pngPath}` : `png:  not rendered${renderError ? ` (${renderError})` : ""}`);
  console.log(`meta: ${metaPath}`);
}
process.exit(rendered || htmlOnly ? 0 : 1);
