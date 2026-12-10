/**
 * Extra browser_qa checks: accessibility, interaction scenarios, performance
 * and link probing.
 *
 * Everything runs through the same DevTools session as `audit`/`shot`, so the
 * plugin still has zero npm dependencies. In-page probes are real functions
 * stringified into the page — the same pattern as `OVERFLOW_EXPRESSION`.
 */
import fs from "node:fs";
import path from "node:path";

import { PageSession, withSession } from "./pages.js";
import { compareImages, decodePng, encodePng } from "./png.js";
import { abortError, formatBytes, normalizeTarget, normalizeViewport, resolveOutDir, screenshotFileName, slugForTarget } from "./qa.js";

/* ------------------------------------------------------------------ */
/* accessibility probe (static checks inside the page)                 */
/* ------------------------------------------------------------------ */

function a11yProbe() {
  const issues = [];
  const MAX = 300;
  const push = (rule, severity, node, detail) => {
    if (issues.length >= MAX) return;
    issues.push({ rule, severity, node, detail });
  };

  const pathOf = (el) => {
    if (!el || el.nodeType !== 1) return "(none)";
    const parts = [];
    let node = el;
    while (node && node.nodeType === 1 && parts.length < 5) {
      let part = node.tagName.toLowerCase();
      if (node.id) {
        part += `#${node.id}`;
        parts.unshift(part);
        break;
      }
      const cls = (node.getAttribute("class") || "").trim().split(/\s+/u).filter(Boolean).slice(0, 2);
      if (cls.length > 0) part += `.${cls.join(".")}`;
      const parent = node.parentElement;
      if (parent) {
        const same = [...parent.children].filter((child) => child.tagName === node.tagName);
        if (same.length > 1) part += `:nth-of-type(${same.indexOf(node) + 1})`;
      }
      parts.unshift(part);
      node = node.parentElement;
    }
    return parts.join(" > ");
  };

  const visible = (el) => {
    if (!el || el.nodeType !== 1) return false;
    const style = getComputedStyle(el);
    if (style.display === "none" || style.visibility === "hidden" || Number(style.opacity) === 0) return false;
    const rect = el.getBoundingClientRect();
    if (rect.width < 1 || rect.height < 1) return false;
    if (el.closest("[hidden], [aria-hidden='true']")) return false;
    return true;
  };

  /* `aria-hidden` content may only be reported when a keyboard user could
   * reach it. A dialog closed with display/visibility is not rendered at all,
   * so its buttons are not focusable and the block is not a violation. */
  const hiddenByAncestor = (el) => {
    try {
      if (typeof el.checkVisibility === "function") return !el.checkVisibility({ visibilityProperty: true });
    } catch {
      /* Chrome without checkVisibility: walk the ancestors below */
    }
    let node = el;
    while (node && node.nodeType === 1) {
      const style = getComputedStyle(node);
      if (style.display === "none" || style.visibility === "hidden") return true;
      node = node.parentElement;
    }
    return false;
  };

  const nameOf = (el) => {
    const aria = el.getAttribute("aria-label");
    if (aria && aria.trim()) return aria.trim();
    const labelledBy = el.getAttribute("aria-labelledby");
    if (labelledBy) {
      const text = labelledBy
        .split(/\s+/u)
        .map((id) => document.getElementById(id)?.textContent || "")
        .join(" ")
        .trim();
      if (text) return text;
    }
    const text = (el.textContent || "").replace(/\s+/gu, " ").trim();
    if (text) return text;
    const img = el.querySelector("img[alt]");
    if (img && img.getAttribute("alt").trim()) return img.getAttribute("alt").trim();
    const title = el.getAttribute("title");
    return title ? title.trim() : "";
  };

  const parseColor = (value) => {
    const match = String(value || "").match(/rgba?\(([^)]+)\)/u);
    if (!match) return null;
    const parts = match[1].split(",").map((item) => Number.parseFloat(item.trim()));
    if (parts.length < 3 || parts.some((item) => Number.isNaN(item))) return null;
    return [parts[0], parts[1], parts[2], parts.length > 3 ? parts[3] : 1];
  };
  const channel = (value) => {
    const v = value / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  const luminance = (rgb) => 0.2126 * channel(rgb[0]) + 0.7152 * channel(rgb[1]) + 0.0722 * channel(rgb[2]);
  const blend = (fg, bg) => {
    const a = fg[3];
    return [fg[0] * a + bg[0] * (1 - a), fg[1] * a + bg[1] * (1 - a), fg[2] * a + bg[2] * (1 - a), 1];
  };
  const backdrop = (el) => {
    const layers = [];
    let node = el;
    let hasImage = false;
    while (node && node.nodeType === 1) {
      const style = getComputedStyle(node);
      if (style.backgroundImage && style.backgroundImage !== "none") hasImage = true;
      const color = parseColor(style.backgroundColor);
      if (color && color[3] > 0) {
        layers.push(color);
        if (color[3] >= 0.999) break;
      }
      node = node.parentElement;
    }
    let acc = [255, 255, 255, 1];
    for (let index = layers.length - 1; index >= 0; index -= 1) acc = blend(layers[index], acc);
    return { rgb: acc, hasImage };
  };

  const html = document.documentElement;
  if (!html.getAttribute("lang")) push("html-lang", "serious", "html", "у <html> нет атрибута lang");
  if (!document.title || !document.title.trim()) push("document-title", "serious", "head > title", "пустой <title>");
  const viewportMeta = document.querySelector('meta[name="viewport"]');
  const viewportContent = viewportMeta ? viewportMeta.getAttribute("content") || "" : "";
  if (!viewportMeta) push("viewport-meta", "moderate", "head", "нет meta viewport");
  else if (/user-scalable\s*=\s*no/iu.test(viewportContent)) push("zoom-lock", "serious", 'meta[name="viewport"]', "user-scalable=no запрещает масштабирование");
  else {
    const maxScale = viewportContent.match(/maximum-scale\s*=\s*([\d.]+)/iu);
    if (maxScale && Number(maxScale[1]) < 5) push("zoom-lock", "serious", 'meta[name="viewport"]', `maximum-scale=${maxScale[1]} ограничивает зум`);
  }

  const images = [...document.querySelectorAll("img")];
  for (const img of images) {
    if (!visible(img)) continue;
    const decorative = img.getAttribute("role") === "presentation" || img.getAttribute("role") === "none" || img.getAttribute("aria-hidden") === "true";
    if (decorative) continue;
    if (img.getAttribute("alt") === null) push("img-alt", "serious", pathOf(img), `нет alt: ${(img.currentSrc || img.src || "").slice(-60)}`);
  }

  for (const svg of document.querySelectorAll("svg[role='img']")) {
    if (!visible(svg)) continue;
    if (!svg.querySelector("title") && !svg.getAttribute("aria-label")) push("svg-name", "moderate", pathOf(svg), "svg role=img без title/aria-label");
  }

  for (const link of document.querySelectorAll("a[href]")) {
    if (!visible(link)) continue;
    if (!nameOf(link)) push("link-name", "serious", pathOf(link), `ссылка без доступного имени: ${link.getAttribute("href")}`);
    const href = (link.getAttribute("href") || "").trim();
    if (href === "#" || /^javascript:/iu.test(href)) push("link-href", "moderate", pathOf(link), `пустая ссылка: ${href}`);
  }

  for (const button of document.querySelectorAll("button, [role='button'], input[type='submit'], input[type='button']")) {
    if (!visible(button)) continue;
    const value = button.tagName === "INPUT" ? button.value : "";
    if (!nameOf(button) && !value) push("button-name", "serious", pathOf(button), "кнопка без доступного имени");
  }

  const labels = [...document.querySelectorAll("label")];
  for (const field of document.querySelectorAll("input, select, textarea")) {
    const type = (field.getAttribute("type") || "").toLowerCase();
    if (["hidden", "submit", "button", "reset", "image"].includes(type)) continue;
    if (!visible(field)) continue;
    const id = field.getAttribute("id");
    const labelled = (id && labels.some((label) => label.getAttribute("for") === id)) || field.closest("label") || field.getAttribute("aria-label") || field.getAttribute("aria-labelledby") || field.getAttribute("title");
    if (!labelled) push("field-label", "serious", pathOf(field), "поле без label/aria-label");
    if (field.getAttribute("placeholder") && !labelled) push("placeholder-only", "moderate", pathOf(field), "placeholder вместо подписи");
  }

  let previous = 0;
  let h1 = 0;
  for (const heading of document.querySelectorAll("h1, h2, h3, h4, h5, h6")) {
    if (!visible(heading)) continue;
    const level = Number(heading.tagName.slice(1));
    if (level === 1) h1 += 1;
    if (previous > 0 && level > previous + 1) push("heading-order", "moderate", pathOf(heading), `прыжок h${previous} → h${level}`);
    previous = level;
  }
  if (h1 === 0) push("h1-missing", "moderate", "main", "на странице нет h1");
  if (h1 > 1) push("h1-many", "minor", "main", `h1 встречается ${h1} раз`);

  const seen = new Map();
  for (const el of document.querySelectorAll("[id]")) {
    const id = el.getAttribute("id");
    if (!id) continue;
    seen.set(id, (seen.get(id) || 0) + 1);
  }
  for (const [id, count] of seen) {
    if (count > 1) push("duplicate-id", "moderate", `#${id}`, `id повторяется ${count} раз`);
  }

  for (const el of document.querySelectorAll("[tabindex]")) {
    const value = Number(el.getAttribute("tabindex"));
    if (value > 0) push("tabindex-positive", "moderate", pathOf(el), `tabindex=${value} ломает порядок фокуса`);
  }

  for (const el of document.querySelectorAll("[aria-hidden='true']")) {
    if (el.closest("[hidden]") || hiddenByAncestor(el)) continue;
    const focusable = el.querySelector("a[href], button, input, select, textarea, [tabindex]:not([tabindex='-1'])");
    if (focusable) push("aria-hidden-focusable", "serious", pathOf(el), "aria-hidden=true содержит фокусируемый элемент");
  }

  for (const frame of document.querySelectorAll("iframe")) {
    if (!frame.getAttribute("title")) push("iframe-title", "moderate", pathOf(frame), "iframe без title");
  }

  let checkedText = 0;
  let contrastChecked = 0;
  const contrastViolations = [];
  for (const el of document.querySelectorAll("body *")) {
    if (checkedText >= 500) break;
    const own = [...el.childNodes].filter((node) => node.nodeType === 3 && node.textContent.trim().length > 1);
    if (own.length === 0) continue;
    if (!visible(el)) continue;
    checkedText += 1;
    const style = getComputedStyle(el);
    const fg = parseColor(style.color);
    if (!fg) continue;
    const bg = backdrop(el);
    if (bg.hasImage) continue;
    const fgBlended = blend(fg, bg.rgb);
    const ratio = (Math.max(luminance(fgBlended), luminance(bg.rgb)) + 0.05) / (Math.min(luminance(fgBlended), luminance(bg.rgb)) + 0.05);
    const size = Number.parseFloat(style.fontSize) || 16;
    const weight = Number(style.fontWeight) || 400;
    const large = size >= 24 || (size >= 18.66 && weight >= 700);
    const required = large ? 3 : 4.5;
    contrastChecked += 1;
    if (ratio + 0.05 < required) {
      contrastViolations.push({ node: pathOf(el), ratio: Math.round(ratio * 100) / 100, required, text: (el.textContent || "").trim().slice(0, 40) });
    }
  }
  for (const item of contrastViolations.slice(0, 25)) {
    push("contrast", item.ratio < 3 ? "serious" : "moderate", item.node, `контраст ${item.ratio}:1 < ${item.required}:1 — «${item.text}»`);
  }

  const tap = { below24: [], below44: [], total: 0 };
  for (const el of document.querySelectorAll("a[href], button, [role='button'], input[type='submit'], summary")) {
    if (!visible(el)) continue;
    const rect = el.getBoundingClientRect();
    const style = getComputedStyle(el);
    const inline = style.display === "inline" && el.closest("p, li, td, span");
    if (inline) continue;
    tap.total += 1;
    const box = Math.min(rect.width, rect.height);
    if (box < 24) tap.below24.push({ node: pathOf(el), size: Math.round(box) });
    else if (box < 44) tap.below44.push({ node: pathOf(el), size: Math.round(box) });
  }
  for (const item of tap.below24.slice(0, 15)) push("tap-target-24", "moderate", item.node, `тап-таргет ${item.size}px < 24px (WCAG 2.2 AA 2.5.8; исключение — достаточный отступ между целями, проверьте глазами)`);
  for (const item of tap.below44.slice(0, 10)) push("tap-target-44", "minor", item.node, `тап-таргет ${item.size}px < 44px (рекомендация, не AA)`);

  const counts = { serious: 0, moderate: 0, minor: 0 };
  for (const issue of issues) counts[issue.severity] = (counts[issue.severity] || 0) + 1;

  return {
    url: location.href,
    title: document.title,
    counts,
    issues,
    stats: { images: images.length, contrastChecked, checkedText, tapTargets: tap.total, tapBelow24: tap.below24.length, tapBelow44: tap.below44.length },
  };
}

export const A11Y_EXPRESSION = `(${a11yProbe.toString()})()`;

const FOCUS_PROBE = `(() => {
  const all = [...document.querySelectorAll("a[href], button, input, select, textarea, [tabindex]:not([tabindex='-1'])")]
    .filter((el) => {
      const style = getComputedStyle(el);
      const rect = el.getBoundingClientRect();
      return style.display !== "none" && style.visibility !== "hidden" && rect.width >= 1 && rect.height >= 1 && !el.disabled;
    })
    .slice(0, Number(window.__qaFocusLimit || 12));
  return all.map((el, index) => {
    el.setAttribute("data-qa-focus", String(index));
    return { index, tag: el.tagName.toLowerCase(), label: (el.getAttribute("aria-label") || el.textContent || "").replace(/\\s+/gu, " ").trim().slice(0, 40) };
  });
})()`;

const FOCUS_STATE = `(() => {
  const el = document.activeElement;
  if (!el || el === document.body) return { found: false };
  const style = getComputedStyle(el);
  const rect = el.getBoundingClientRect();
  const cx = Math.min(Math.max(rect.left + rect.width / 2, 0), window.innerWidth - 1);
  const cy = Math.min(Math.max(rect.top + rect.height / 2, 0), window.innerHeight - 1);
  const top = document.elementFromPoint(cx, cy);
  return {
    found: true,
    index: Number(el.getAttribute("data-qa-focus") ?? -1),
    tag: el.tagName.toLowerCase(),
    focusVisible: typeof el.matches === "function" ? el.matches(":focus-visible") : false,
    outlineStyle: style.outlineStyle,
    outlineWidth: Number.parseFloat(style.outlineWidth) || 0,
    boxShadow: style.boxShadow,
    obscured: !(top === el || el.contains(top)),
    topTag: top ? top.tagName.toLowerCase() : "",
    topClass: top && top.getAttribute ? (top.getAttribute("class") || "").slice(0, 60) : "",
  };
})()`;

/* ------------------------------------------------------------------ */
/* interaction flow                                                    */
/* ------------------------------------------------------------------ */

function clickProbe(selector) {
  const el = document.querySelector(selector);
  if (!el) return { ok: false, reason: "element not found" };
  el.scrollIntoView({ block: "center", inline: "center" });
  const rect = el.getBoundingClientRect();
  const x = Math.min(Math.max(rect.left + rect.width / 2, 0), window.innerWidth - 1);
  const y = Math.min(Math.max(rect.top + rect.height / 2, 0), window.innerHeight - 1);
  const top = document.elementFromPoint(x, y);
  const hit = top === el || el.contains(top);
  const style = getComputedStyle(el);
  const disabled = el.disabled === true || el.getAttribute("aria-disabled") === "true" || style.pointerEvents === "none";
  const info = {
    ok: true,
    hit,
    disabled,
    rect: { x: Math.round(x), y: Math.round(y), w: Math.round(rect.width), h: Math.round(rect.height) },
    top: top ? `${top.tagName.toLowerCase()}${top.id ? `#${top.id}` : ""}.${(top.getAttribute("class") || "").split(/\\s+/u)[0] || ""}` : "",
    visible: style.display !== "none" && style.visibility !== "hidden" && rect.width >= 1 && rect.height >= 1,
  };
  if (!disabled) el.click();
  return info;
}

function fillProbe(selector, value) {
  const el = document.querySelector(selector);
  if (!el) return { ok: false, reason: "element not found" };
  const prototype = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(prototype, "value")?.set;
  el.focus();
  if (setter) setter.call(el, value);
  else el.value = value;
  el.dispatchEvent(new Event("input", { bubbles: true }));
  el.dispatchEvent(new Event("change", { bubbles: true }));
  el.dispatchEvent(new Event("blur", { bubbles: true }));
  return { ok: true, value: el.value };
}

function expectProbe(spec) {
  const nodes = spec.selector ? [...document.querySelectorAll(spec.selector)] : [];
  const first = nodes[0];
  const style = first ? getComputedStyle(first) : null;
  const rect = first ? first.getBoundingClientRect() : null;
  const visible = Boolean(first) && style.display !== "none" && style.visibility !== "hidden" && Number(style.opacity) > 0 && rect.width >= 1 && rect.height >= 1;
  const text = first ? (first.textContent || "").replace(/\s+/gu, " ").trim() : "";
  const enabled = first ? !(first.disabled === true || first.getAttribute("aria-disabled") === "true") : false;
  return {
    count: nodes.length,
    visible,
    enabled,
    text: text.slice(0, 200),
    rect: rect ? { w: Math.round(rect.width), h: Math.round(rect.height) } : null,
  };
}

export function parseSteps(raw) {
  if (!Array.isArray(raw)) return { ok: false, reason: "steps must be an array", steps: [] };
  const steps = [];
  for (const [index, item] of raw.entries()) {
    if (!item || typeof item !== "object") return { ok: false, reason: `step ${index + 1}: not an object`, steps: [] };
    const type = String(item.type ?? "click").toLowerCase();
    if (!["click", "fill", "press", "wait", "expect", "eval", "shot", "reload"].includes(type)) {
      return { ok: false, reason: `step ${index + 1}: unknown type ${type}`, steps: [] };
    }
    if ((type === "click" || type === "fill" || type === "expect") && typeof item.selector !== "string") {
      return { ok: false, reason: `step ${index + 1}: selector is required`, steps: [] };
    }
    steps.push({ ...item, type, index });
  }
  if (steps.length === 0) return { ok: false, reason: "steps are empty", steps: [] };
  if (steps.length > 40) return { ok: false, reason: "at most 40 steps", steps: [] };
  return { ok: true, reason: "", steps };
}

async function pressKey(page, key) {
  const map = { Enter: 13, Tab: 9, Escape: 27, ArrowDown: 40, ArrowUp: 38, " ": 32 };
  const code = map[key] ?? 0;
  const common = { key, windowsVirtualKeyCode: code, nativeVirtualKeyCode: code };
  await page.cdp.send("Input.dispatchKeyEvent", { type: "keyDown", ...common }, 5_000);
  await page.cdp.send("Input.dispatchKeyEvent", { type: "keyUp", ...common }, 5_000);
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Run an interaction scenario at one viewport. A step fails when the target is
 * missing, covered by another element (the classic "dead zone"), disabled, or
 * when an expectation is not met.
 */
export async function runFlow(options = {}) {
  const parsed = parseSteps(options.steps);
  if (!parsed.ok) throw new Error(`flow: ${parsed.reason}`);
  const viewport = normalizeViewport(options);
  const target = normalizeTarget(options.target ?? options.url, { cwd: options.cwd ?? process.cwd() });
  const timeoutMs = options.timeoutMs ?? 30_000;
  const outDir = typeof options.outDir === "string" && options.outDir.length > 0 ? resolveOutDir(options.outDir, options.cwd ?? process.cwd()) : null;
  if (outDir) fs.mkdirSync(outDir, { recursive: true });
  return withSession({ ...options, target: options.target ?? options.url }, async ({ session, page }) => {
    const startedAt = Date.now();
    await page.setViewport(viewport.width, viewport.height);
    const navigation = await page.navigate(target.url, { timeoutMs, signal: options.signal });
    const steps = [];
    for (const step of parsed.steps) {
      if (options.signal?.aborted) throw abortError();
      const stepStart = Date.now();
      try {
        if (step.type === "click") {
          const result = await page.evaluate(`(${clickProbe.toString()})(${JSON.stringify(step.selector)})`);
          const ok = result?.ok === true && result.visible === true && result.disabled === false && result.hit === true;
          const reason = result?.ok !== true
            ? "элемент не найден"
            : result.disabled
              ? "элемент выключен"
              : result.visible !== true
                ? "элемент невидим"
                : result.hit !== true
                  ? `элемент перекрыт: ${result.top}`
                  : "";
          steps.push({ index: step.index, type: step.type, selector: step.selector, ok, reason, detail: result });
        } else if (step.type === "fill") {
          const result = await page.evaluate(`(${fillProbe.toString()})(${JSON.stringify(step.selector)}, ${JSON.stringify(String(step.value ?? ""))})`);
          steps.push({ index: step.index, type: step.type, selector: step.selector, ok: result?.ok === true, reason: result?.ok ? "" : "поле не найдено", detail: result });
        } else if (step.type === "press") {
          await page.evaluate(`(() => { const el = document.querySelector(${JSON.stringify(step.selector ?? "body")}); if (el && el.focus) el.focus(); return true; })()`);
          await pressKey(page, String(step.key ?? "Enter"));
          steps.push({ index: step.index, type: step.type, ok: true, reason: "", detail: { key: step.key ?? "Enter" } });
        } else if (step.type === "wait") {
          await sleep(Math.max(0, Math.min(10_000, Number(step.ms ?? 300))));
          steps.push({ index: step.index, type: step.type, ok: true, reason: "" });
        } else if (step.type === "reload") {
          await page.navigate(target.url, { timeoutMs, signal: options.signal });
          steps.push({ index: step.index, type: step.type, ok: true, reason: "" });
        } else if (step.type === "eval") {
          const value = await page.evaluate(String(step.code ?? "true"));
          steps.push({ index: step.index, type: step.type, ok: true, reason: "", detail: { value } });
        } else if (step.type === "shot") {
          if (!outDir) {
            steps.push({ index: step.index, type: step.type, ok: true, reason: "outDir не задан — PNG не сохранён" });
          } else {
            const shot = await page.screenshot({ fullPage: step.fullPage === true, timeoutMs: 20_000 });
            const file = path.join(outDir, screenshotFileName({ target: target.url, width: viewport.width, height: viewport.height, fullPage: step.fullPage === true }));
            const named = step.name ? file.replace(/\.png$/u, `-${String(step.name).replace(/[^\w-]+/gu, "-")}.png`) : file;
            fs.writeFileSync(named, Buffer.from(shot.base64, "base64"));
            steps.push({ index: step.index, type: step.type, ok: true, reason: "", detail: { file: named } });
          }
        } else if (step.type === "expect") {
          const spec = { selector: step.selector, visible: step.visible, text: step.text, count: step.count, enabled: step.enabled };
          const state = await page.evaluate(`(${expectProbe.toString()})(${JSON.stringify(spec)})`);
          const failures = [];
          if (step.visible === true && state.visible !== true) failures.push("не виден");
          if (step.visible === false && state.visible === true) failures.push("должен быть скрыт");
          if (step.enabled === true && state.enabled !== true) failures.push("выключен");
          if (typeof step.text === "string" && !state.text.includes(step.text)) failures.push(`текст не содержит «${step.text}»`);
          if (typeof step.count === "number" && state.count !== step.count) failures.push(`найдено ${state.count}, ожидалось ${step.count}`);
          steps.push({ index: step.index, type: step.type, selector: step.selector, ok: failures.length === 0, reason: failures.join(", "), detail: state });
        }
      } catch (error) {
        steps.push({ index: step.index, type: step.type, ok: false, reason: error instanceof Error ? error.message : String(error) });
      }
      steps[steps.length - 1].ms = Date.now() - stepStart;
    }
    const failed = steps.filter((step) => step.ok !== true);
    const shots = steps.filter((step) => step.detail?.file).map((step) => step.detail.file);
    return {
      ok: failed.length === 0,
      action: "interact",
      target: { url: target.url, finalUrl: navigation.finalUrl, kind: target.kind },
      viewport: { width: viewport.width, height: viewport.height },
      chrome: session.chromeInfo(),
      steps,
      summary: { steps: steps.length, passed: steps.length - failed.length, failed: failed.length },
      screenshots: shots,
      ms: Date.now() - startedAt,
      text: formatFlowText({ steps, failed, viewport, target: navigation.finalUrl, shots }),
    };
  });
}

function formatFlowText({ steps, failed, viewport, target, shots }) {
  const lines = [
    `browser_qa interact: ${target} @ ${viewport.width}x${viewport.height}`,
    `Сценарий: ${steps.length} шагов · провалено ${failed.length}`,
  ];
  for (const step of steps.slice(0, 30)) {
    lines.push(` ${step.ok ? "ok  " : "FAIL"} ${step.index + 1}. ${step.type}${step.selector ? ` ${step.selector}` : ""}${step.reason ? ` — ${step.reason}` : ""}${step.ms !== undefined ? ` (${step.ms} ms)` : ""}`);
  }
  if (shots.length > 0) lines.push(`PNG: ${shots.join(", ")}`);
  lines.push(failed.length === 0 ? "Итог: PASS — все шаги прошли" : `Итог: FAIL — ${failed.length} шагов`);
  return lines.join("\n");
}

/* ------------------------------------------------------------------ */
/* performance                                                         */
/* ------------------------------------------------------------------ */

function perfProbe() {
  return new Promise((resolve) => {
    const nav = performance.getEntriesByType("navigation")[0] || {};
    const paint = performance.getEntriesByType("paint") || [];
    const fcp = paint.find((entry) => entry.name === "first-contentful-paint");
    const resources = performance.getEntriesByType("resource") || [];
    const bytes = resources.reduce((sum, entry) => sum + (entry.transferSize || 0), 0);
    const result = {
      url: location.href,
      ttfb: nav.responseStart ? Math.round(nav.responseStart) : null,
      domContentLoaded: nav.domContentLoadedEventEnd ? Math.round(nav.domContentLoadedEventEnd) : null,
      load: nav.loadEventEnd ? Math.round(nav.loadEventEnd) : null,
      fcp: fcp ? Math.round(fcp.startTime) : null,
      lcp: null,
      cls: null,
      inp: null,
      longTasks: 0,
      requests: resources.length,
      bytes,
    };
    let pending = 3;
    const done = () => {
      pending -= 1;
      if (pending <= 0) resolve(result);
    };
    /* Safety net: an observer may stay silent (unsupported type, hidden tab). */
    const safety = setTimeout(() => resolve(result), 3000);
    if (typeof safety.unref === "function") safety.unref();
    try {
      const lcpObserver = new PerformanceObserver((list) => {
        const entries = list.getEntries();
        const last = entries[entries.length - 1];
        if (last) result.lcp = Math.round(last.startTime);
        done();
      });
      lcpObserver.observe({ type: "largest-contentful-paint", buffered: true });
    } catch {
      done();
    }
    try {
      const clsObserver = new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          if (!entry.hadRecentInput) result.cls = Math.round(((result.cls || 0) + entry.value) * 1000) / 1000;
        }
        done();
      });
      clsObserver.observe({ type: "layout-shift", buffered: true });
    } catch {
      done();
    }
    try {
      const eventObserver = new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          if (entry.duration > (result.inp || 0)) result.inp = Math.round(entry.duration);
        }
        done();
      });
      eventObserver.observe({ type: "event", buffered: true, durationThreshold: 16 });
    } catch {
      done();
    }
    try {
      const longObserver = new PerformanceObserver((list) => {
        result.longTasks += list.getEntries().length;
      });
      longObserver.observe({ type: "longtask", buffered: true });
    } catch {
      /* unsupported */
    }
  });
}

export const PERF_EXPRESSION = `(${perfProbe.toString()})()`;

export async function runPerf(options = {}) {
  const viewport = normalizeViewport(options);
  const timeoutMs = options.timeoutMs ?? 30_000;
  const target = normalizeTarget(options.target ?? options.url, { cwd: options.cwd ?? process.cwd() });
  return withSession({ ...options, target: options.target ?? options.url }, async ({ session, page }) => {
    await page.setViewport(viewport.width, viewport.height);
    const navigation = await page.navigate(target.url, { timeoutMs, signal: options.signal });
    const metrics = await page.evaluate(PERF_EXPRESSION, { timeoutMs: 12_000 });
    const lcp = metrics?.lcp ?? null;
    const cls = metrics?.cls ?? null;
    const inp = metrics?.inp ?? null;
    const budget = { lcp: 2500, cls: 0.1, inp: 200 };
    const verdict = {
      lcp: lcp === null ? "unknown" : lcp <= budget.lcp ? "pass" : "fail",
      cls: cls === null ? "unknown" : cls <= budget.cls ? "pass" : "fail",
      inp: inp === null ? "unknown" : inp <= budget.inp ? "pass" : "fail",
    };
    const failed = Object.values(verdict).filter((value) => value === "fail").length;
    const result = {
      ok: failed === 0,
      action: "perf",
      target: { url: target.url, finalUrl: navigation.finalUrl, kind: target.kind },
      viewport: { width: viewport.width, height: viewport.height },
      chrome: session.chromeInfo(),
      metrics: { ...metrics, bytesLabel: formatBytes(metrics?.bytes ?? 0) },
      budget,
      verdict,
      text: [
        `browser_qa perf: ${navigation.finalUrl} @ ${viewport.width}x${viewport.height}`,
        `LCP ${lcp === null ? "n/a" : `${lcp} мс`} (${verdict.lcp}) · INP ${inp === null ? "n/a" : `${inp} мс`} (${verdict.inp}) · CLS ${cls === null ? "n/a" : cls} (${verdict.cls})`,
        `FCP ${metrics?.fcp ?? "n/a"} мс · TTFB ${metrics?.ttfb ?? "n/a"} мс · запросов ${metrics?.requests ?? 0} · ${formatBytes(metrics?.bytes ?? 0)} · long tasks ${metrics?.longTasks ?? 0}`,
        `Порог: LCP ≤ ${budget.lcp} мс, INP ≤ ${budget.inp} мс, CLS ≤ ${budget.cls}`,
        failed === 0 ? "Итог: PASS" : `Итог: FAIL — ${failed} метрик вне бюджета`,
      ].join("\n"),
    };
    return result;
  });
}

/* ------------------------------------------------------------------ */
/* link and section probe                                              */
/* ------------------------------------------------------------------ */

function linksProbe() {
  const links = [];
  for (const anchor of document.querySelectorAll("a[href]")) {
    const href = anchor.getAttribute("href") || "";
    const text = (anchor.textContent || anchor.getAttribute("aria-label") || "").replace(/\s+/gu, " ").trim().slice(0, 80);
    let absolute = "";
    try {
      absolute = new URL(href, location.href).href;
    } catch {
      absolute = "";
    }
    links.push({ href, absolute, text, sameOrigin: absolute.startsWith(location.origin) });
  }
  const emptySections = [];
  for (const section of document.querySelectorAll("section, [data-section]")) {
    const heading = section.querySelector("h1, h2, h3");
    const anchors = section.querySelectorAll("a[href]");
    const textLength = (section.textContent || "").trim().length;
    if (anchors.length === 0 && textLength > 0 && textLength < 400) {
      emptySections.push({ heading: heading ? (heading.textContent || "").trim().slice(0, 60) : "", nodes: section.children.length });
    }
  }
  return { origin: location.origin, links, emptySections: emptySections.slice(0, 20) };
}

export const LINKS_EXPRESSION = `(${linksProbe.toString()})()`;

async function headStatus(url, signal) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8_000);
  const onAbort = () => controller.abort();
  if (signal) signal.addEventListener("abort", onAbort, { once: true });
  try {
    let response = await fetch(url, { method: "HEAD", redirect: "follow", signal: controller.signal, headers: { "user-agent": "dsh-browser-qa/probe" } });
    if (response.status === 405 || response.status === 501) {
      response = await fetch(url, { method: "GET", redirect: "follow", signal: controller.signal, headers: { "user-agent": "dsh-browser-qa/probe" } });
    }
    return { status: response.status, finalUrl: response.url };
  } catch (error) {
    return { status: 0, error: error instanceof Error ? error.message : String(error) };
  } finally {
    clearTimeout(timer);
    if (signal) signal.removeEventListener("abort", onAbort);
  }
}

export async function runProbe(options = {}) {
  const target = normalizeTarget(options.target ?? options.url, { cwd: options.cwd ?? process.cwd() });
  const timeoutMs = options.timeoutMs ?? 30_000;
  const maxLinks = Math.max(1, Math.min(80, Number(options.maxLinks) || 40));
  const stage = await withSession({ ...options, target: options.target ?? options.url }, async ({ session, page }) => {
    await page.setViewport(1440, 900);
    const navigation = await page.navigate(target.url, { timeoutMs, signal: options.signal });
    const data = await page.evaluate(LINKS_EXPRESSION, { timeoutMs: 10_000 });
    return { data, finalUrl: navigation.finalUrl, chrome: session.chromeInfo() };
  });
  const data = stage.data ?? { links: [], emptySections: [], origin: "" };
  const seen = new Set();
  const candidates = [];
  for (const link of data.links ?? []) {
    if (!link.absolute || seen.has(link.absolute)) continue;
    seen.add(link.absolute);
    if (options.internalOnly !== false && !link.sameOrigin) continue;
    candidates.push(link);
    if (candidates.length >= maxLinks) break;
  }
  const results = [];
  const queue = [...candidates];
  const workers = Array.from({ length: Math.min(6, queue.length) }, async () => {
    while (queue.length > 0) {
      const link = queue.shift();
      if (!link) break;
      const status = await headStatus(link.absolute, options.signal);
      results.push({ ...link, ...status });
    }
  });
  await Promise.all(workers);
  const broken = results.filter((item) => item.status === 0 || item.status >= 400);
  const empty = (data.links ?? []).filter((link) => link.href === "#" || /^javascript:/iu.test(link.href));
  return {
    ok: broken.length === 0 && empty.length === 0 && (data.emptySections ?? []).length === 0,
    action: "probe",
    target: { url: target.url, finalUrl: stage.finalUrl, kind: target.kind },
    chrome: stage.chrome,
    checked: results.length,
    broken,
    emptyLinks: empty.slice(0, 20),
    emptySections: data.emptySections ?? [],
    text: [
      `browser_qa probe: ${stage.finalUrl}`,
      `Проверено ссылок: ${results.length} · битых: ${broken.length} · пустых href: ${empty.length} · пустых разделов: ${(data.emptySections ?? []).length}`,
      ...broken.slice(0, 15).map((item) => ` FAIL ${item.status || "error"} ${item.absolute}${item.error ? ` — ${item.error}` : ""}`),
      ...(data.emptySections ?? []).slice(0, 10).map((item) => ` раздел без ссылок: «${item.heading}»`),
      broken.length === 0 && empty.length === 0 ? "Итог: PASS" : "Итог: FAIL",
    ].join("\n"),
  };
}

/* ------------------------------------------------------------------ */
/* accessibility runner (static checks + optional focus walk)          */
/* ------------------------------------------------------------------ */

function shapeA11y(raw) {
  const issues = Array.isArray(raw?.issues) ? raw.issues : [];
  const counts = { serious: 0, moderate: 0, minor: 0 };
  for (const issue of issues) counts[issue.severity] = (counts[issue.severity] || 0) + 1;
  const byRule = {};
  for (const issue of issues) byRule[issue.rule] = (byRule[issue.rule] || 0) + 1;
  return { issues, counts, byRule };
}

export async function runA11y(options = {}) {
  const viewport = normalizeViewport(options);
  const timeoutMs = options.timeoutMs ?? 30_000;
  const target = normalizeTarget(options.target ?? options.url, { cwd: options.cwd ?? process.cwd() });
  const focusLimit = Math.max(0, Math.min(20, Number(options.focusLimit ?? 12)));
  return withSession({ ...options, target: options.target ?? options.url }, async ({ session, page }) => {
    await page.setViewport(viewport.width, viewport.height);
    const navigation = await page.navigate(target.url, { timeoutMs, signal: options.signal });
    const raw = await page.evaluate(A11Y_EXPRESSION, { timeoutMs: 20_000 });
    const shaped = shapeA11y(raw);
    const focus = [];
    if (focusLimit > 0) {
      const list = await page.evaluate(`window.__qaFocusLimit = ${focusLimit}; ${FOCUS_PROBE}`, { timeoutMs: 10_000 });
      for (const item of Array.isArray(list) ? list : []) {
        const before = await page.evaluate(`(() => { const el = document.querySelector('[data-qa-focus="${item.index}"]'); if (!el) return null; el.blur(); const s = getComputedStyle(el); return { outlineStyle: s.outlineStyle, outlineWidth: s.outlineWidth, boxShadow: s.boxShadow }; })()`, { timeoutMs: 3_000 });
        await page.evaluate(`(() => { const el = document.querySelector('[data-qa-focus="${item.index}"]'); if (el && el.focus) { el.scrollIntoView({ block: "center", inline: "center" }); el.focus({ preventScroll: true }); } return true; })()`, { timeoutMs: 3_000 });
        const state = await page.evaluate(FOCUS_STATE, { timeoutMs: 3_000 });
        const outlineVisible = state?.outlineStyle !== "none" && Number(state?.outlineWidth) > 0;
        const shadowVisible = Boolean(state?.boxShadow && state.boxShadow !== "none");
        const changed = Boolean(before) && (before.outlineStyle !== state?.outlineStyle || before.boxShadow !== state?.boxShadow);
        focus.push({
          index: item.index,
          tag: item.tag,
          label: item.label,
          focusVisible: state?.focusVisible === true,
          visible: outlineVisible || shadowVisible || changed,
          obscured: state?.obscured === true,
          top: state?.topTag ?? "",
        });
      }
    }
    /* A missing focus ring is only a defect when the element really can be
     * reached by keyboard (`:focus-visible`): programmatic focus alone does
     * not render the UA ring in Chrome. */
    const invisibleFocus = focus.filter((item) => item.focusVisible === true && item.visible === false);
    const obscuredFocus = focus.filter((item) => item.obscured === true);
    const pass = shaped.counts.serious === 0 && invisibleFocus.length === 0;
    const result = {
      ok: pass,
      action: "a11y",
      target: { url: target.url, finalUrl: navigation.finalUrl, kind: target.kind },
      viewport: { width: viewport.width, height: viewport.height },
      chrome: session.chromeInfo(),
      counts: shaped.counts,
      byRule: shaped.byRule,
      issues: shaped.issues.slice(0, 120),
      stats: raw?.stats ?? {},
      focus,
      focusInvisible: invisibleFocus.length,
      focusObscured: obscuredFocus.length,
    };
    result.text = formatA11yText(result);
    return result;
  });
}

function formatA11yText(result) {
  const counts = result.counts ?? {};
  const lines = [
    `browser_qa a11y: ${result.target?.finalUrl ?? ""} @ ${result.viewport?.width}x${result.viewport?.height}`,
    `serious ${counts.serious ?? 0} · moderate ${counts.moderate ?? 0} · minor ${counts.minor ?? 0} · фокус: невидим ${result.focusInvisible}, перекрыт ${result.focusObscured}`,
  ];
  const rules = Object.entries(result.byRule ?? {}).sort((a, b) => b[1] - a[1]).slice(0, 12).map(([rule, count]) => `${rule}×${count}`);
  if (rules.length > 0) lines.push(`Правила: ${rules.join(" · ")}`);
  for (const issue of (result.issues ?? []).slice(0, 18)) {
    lines.push(` ${issue.severity === "serious" ? "FAIL" : issue.severity === "moderate" ? "warn" : "info"} ${issue.rule}: ${issue.detail} [${issue.node}]`);
  }
  for (const item of (result.focus ?? []).filter((entry) => (entry.visible === false && entry.focusVisible === true) || entry.obscured).slice(0, 8)) {
    const why = item.visible === false ? "нет видимого индикатора" : `перекрыт (${item.top}); проверьте после закрытия оверлеев`;
    lines.push(` ${item.visible === false ? "FAIL" : "warn"} focus ${item.tag} «${item.label}»: ${why}`);
  }
  lines.push(result.ok ? "Итог: PASS — serious 0, фокус виден" : "Итог: FAIL — устраните serious и невидимый фокус");
  return lines.join("\n");
}

/* ------------------------------------------------------------------ */
/* design audit: rhythm, duplicates, layers, type scale                */
/* ------------------------------------------------------------------ */

function designProbe() {
  const issues = [];
  const push = (rule, severity, node, detail) => {
    if (issues.length < 200) issues.push({ rule, severity, node, detail });
  };
  const round = (value) => Math.round(value * 10) / 10;
  const pathOf = (el) => {
    if (!el || el.nodeType !== 1) return "(none)";
    const parts = [];
    let node = el;
    while (node && node.nodeType === 1 && parts.length < 4) {
      let part = node.tagName.toLowerCase();
      if (node.id) {
        part += `#${node.id}`;
        parts.unshift(part);
        break;
      }
      const cls = (node.getAttribute("class") || "").trim().split(/\s+/u).filter(Boolean).slice(0, 2);
      if (cls.length > 0) part += `.${cls.join(".")}`;
      parts.unshift(part);
      node = node.parentElement;
    }
    return parts.join(" > ");
  };
  const visible = (el) => {
    const style = getComputedStyle(el);
    const rect = el.getBoundingClientRect();
    return style.display !== "none" && style.visibility !== "hidden" && Number(style.opacity) > 0 && rect.width >= 1 && rect.height >= 1;
  };

  /* 1. Rhythm of sections: the same rhythm everywhere, no 100px outliers. */
  const sections = [...document.querySelectorAll("section, main > div, [data-section]")].filter((el) => {
    const style = getComputedStyle(el);
    const rect = el.getBoundingClientRect();
    return style.display !== "none" && rect.height > 40;
  });
  const rhythm = sections.map((el) => {
    const style = getComputedStyle(el);
    return {
      node: pathOf(el),
      top: round(parseFloat(style.paddingTop) || 0),
      bottom: round(parseFloat(style.paddingBottom) || 0),
    };
  });
  const totals = rhythm.map((item) => item.top + item.bottom).filter((value) => value > 0).sort((a, b) => a - b);
  const median = totals.length > 0 ? totals[Math.floor(totals.length / 2)] : 0;
  let rhythmOutliers = 0;
  for (const item of rhythm) {
    const total = item.top + item.bottom;
    if (total === 0) {
      push("rhythm-zero", "minor", item.node, "у секции нет вертикальных отступов (соседние блоки слипаются)");
      continue;
    }
    if (median > 0 && (total > median * 1.5 || total < median * 0.5)) {
      rhythmOutliers += 1;
      push("rhythm-outlier", "moderate", item.node, `вертикальные отступы ${total}px против медианы ${median}px`);
    }
    if (Math.abs(item.top - item.bottom) > 8) {
      push("rhythm-asymmetric", "minor", item.node, `сверху ${item.top}px, снизу ${item.bottom}px — секция «висит»`);
    }
  }

  /* 2. The 4/8 grid: a padding not divisible by 4 is usually accidental. */
  let magic = 0;
  for (const item of rhythm) {
    for (const [side, value] of [["сверху", item.top], ["снизу", item.bottom]]) {
      if (value > 0 && value % 4 !== 0) {
        magic += 1;
        push("magic-spacing", "minor", item.node, `${side} ${value}px не кратно 4`);
      }
    }
  }

  /* 3. Copy-paste rules: the same selector **with the same declarations** twice
   * in one media context. A selector redefined with other properties is normal
   * cascade, so only an identical block counts — that is what "дописали .cookie
   * ещё раз" looks like in a real stylesheet. */
  const signatureCount = new Map();
  let scanned = 0;
  for (const sheet of [...document.styleSheets]) {
    let rules;
    try {
      rules = sheet.cssRules;
    } catch {
      continue;
    }
    if (!rules) continue;
    const walk = (list, media = "") => {
      for (const rule of list) {
        if (rule.type === 1 && rule.selectorText && rule.style) {
          scanned += 1;
          const signature = [...rule.style].map((prop) => `${prop}:${rule.style.getPropertyValue(prop)}`).sort().join(";");
          if (signature.length > 0) {
            const key = `${media}||${rule.selectorText.trim()}||${signature}`;
            signatureCount.set(key, (signatureCount.get(key) || 0) + 1);
          }
        } else if (rule.cssRules && rule.type !== 7) {
          walk(rule.cssRules, rule.type === 4 ? `@media ${rule.conditionText ?? ""}` : media);
        }
      }
    };
    walk(rules);
  }
  const duplicates = [...signatureCount.entries()].filter(([, count]) => count > 1).map(([key, count]) => {
    const [media, selector] = key.split("||");
    return { selector, media, count };
  }).sort((a, b) => b.count - a.count);
  for (const item of duplicates.slice(0, 20)) {
    push("duplicate-rule", "moderate", item.selector, `правило продублировано ${item.count} раз(а) с теми же свойствами${item.media ? ` (${item.media})` : ""} — сведите к одному слою`);
  }

  /* 4. Layers: z-index values far above the token scale. */
  const zValues = new Map();
  for (const el of document.querySelectorAll("body *")) {
    const value = Number(getComputedStyle(el).zIndex);
    if (!Number.isFinite(value) || value === 0) continue;
    if (!zValues.has(value)) zValues.set(value, pathOf(el));
  }
  const maxZ = Math.max(0, ...zValues.keys());
  for (const value of [...zValues.keys()].sort((a, b) => b - a).slice(0, 5)) {
    if (value > 1000) push("z-index-extreme", "moderate", zValues.get(value), `z-index ${value} вне шкалы слоёв`);
  }

  /* 5. Type scale: too many distinct sizes means no scale at all. */
  const sizes = new Map();
  for (const el of document.querySelectorAll("h1, h2, h3, h4, p, li, a, button")) {
    const style = getComputedStyle(el);
    if (style.display === "none") continue;
    const key = round(parseFloat(style.fontSize) || 0);
    if (!sizes.has(key)) sizes.set(key, pathOf(el));
  }
  if (sizes.size > 12) {
    push("type-scale", "minor", "body", `различных размеров шрифта ${sizes.size} — шкала разрастается (норма ≤ 12)`);
  }

  /* 6. Section heads: two different classes with different margins. */
  const heads = [...document.querySelectorAll("[class*='sec__head'], [class*='sec-head']")];
  const headGaps = new Map();
  for (const head of heads) {
    const style = getComputedStyle(head);
    const gap = round((parseFloat(style.marginBottom) || 0) + (parseFloat(style.paddingBottom) || 0));
    if (!headGaps.has(gap)) headGaps.set(gap, pathOf(head));
  }
  if (headGaps.size > 1) {
    push("head-inconsistent", "moderate", [...headGaps.values()][0], `отступы шапок секций различаются: ${[...headGaps.keys()].join(" / ")}px`);
  }

  /* 7. Typography depth: measure, line-height, families, weights. */
  const families = new Set();
  const weights = new Set();
  const measures = [];
  const ratios = [];
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d");
  for (const el of document.querySelectorAll("p, li")) {
    if (!visible(el)) continue;
    const style = getComputedStyle(el);
    families.add((style.fontFamily || "").split(",")[0].trim());
    weights.add(style.fontWeight);
    const size = parseFloat(style.fontSize) || 16;
    const height = parseFloat(style.lineHeight) || 0;
    if (height > 0) ratios.push(Math.round((height / size) * 100) / 100);
    if (context) {
      context.font = `${style.fontWeight} ${size}px ${style.fontFamily}`;
      const ch = context.measureText("0").width || size * 0.5;
      const width = el.getBoundingClientRect().width;
      if (ch > 0) measures.push(Math.round((width / ch) * 10) / 10);
    }
  }
  measures.sort((a, b) => a - b);
  ratios.sort((a, b) => a - b);
  const measureMedian = measures.length > 0 ? measures[Math.floor(measures.length / 2)] : 0;
  const ratioMedian = ratios.length > 0 ? ratios[Math.floor(ratios.length / 2)] : 0;
  if (measureMedian > 85) push("measure-long", "moderate", "p", `строка ${measureMedian}ch — читать тяжело (норма 45–75ch)`);
  if (measureMedian > 0 && measureMedian < 30) push("measure-short", "minor", "p", `строка ${measureMedian}ch — слишком коротко`);
  if (ratioMedian > 0 && (ratioMedian < 1.3 || ratioMedian > 1.8)) push("line-height", "minor", "p", `межстрочный ${ratioMedian} — норма 1.4–1.7 для текста`);
  if (families.size > 2) push("font-families", "moderate", "body", `семейств шрифта ${families.size} — норма ≤ 2`);

  const counts = { serious: 0, moderate: 0, minor: 0 };
  for (const issue of issues) counts[issue.severity] = (counts[issue.severity] || 0) + 1;

  return {
    url: location.href,
    counts,
    issues,
    stats: {
      sections: sections.length,
      medianRhythm: median,
      rhythmOutliers,
      magicValues: magic,
      duplicates: duplicates.length,
      rulesScanned: scanned,
      maxZ,
      typeSizes: sizes.size,
      headGaps: [...headGaps.keys()],
      fontFamilies: families.size,
      fontWeights: weights.size,
      measureMedian,
      lineHeightMedian: ratioMedian,
    },
  };
}

export const DESIGN_EXPRESSION = `(${designProbe.toString()})()`;

function formatDesignText(result) {
  const stats = result.stats ?? {};
  const counts = result.counts ?? {};
  const lines = [
    `browser_qa design: ${result.target?.finalUrl ?? ""}`,
    `секций ${stats.sections ?? 0} · медиана ритма ${stats.medianRhythm ?? 0}px · выбросов ${stats.rhythmOutliers ?? 0} · магических px ${stats.magicValues ?? 0}`,
    `дублей селекторов ${stats.duplicates ?? 0} (правил просмотрено ${stats.rulesScanned ?? 0}) · max z-index ${stats.maxZ ?? 0} · размеров шрифта ${stats.typeSizes ?? 0}`,
    `serious ${counts.serious ?? 0} · moderate ${counts.moderate ?? 0} · minor ${counts.minor ?? 0}`,
  ];
  for (const issue of (result.issues ?? []).slice(0, 18)) {
    const mark = issue.severity === "serious" ? "FAIL" : issue.severity === "moderate" ? "warn" : "info";
    lines.push(` ${mark} ${issue.rule}: ${issue.detail} [${issue.node}]`);
  }
  lines.push(result.ok ? "Итог: PASS — ритм ровный, дублей ≤5, магических px ≤2" : "Итог: FAIL — порог: ритм-выбросов ≤1, дублей ≤5, магических px ≤2, serious 0");
  return lines.join("\n");
}

export async function runDesign(options = {}) {
  const viewport = normalizeViewport(options);
  const timeoutMs = options.timeoutMs ?? 30_000;
  const target = normalizeTarget(options.target ?? options.url, { cwd: options.cwd ?? process.cwd() });
  return withSession({ ...options, target: options.target ?? options.url }, async ({ session, page }) => {
    await page.setViewport(viewport.width, viewport.height);
    const navigation = await page.navigate(target.url, { timeoutMs, signal: options.signal });
    const raw = await page.evaluate(DESIGN_EXPRESSION, { timeoutMs: 15_000 });
    const counts = raw?.counts ?? { serious: 0, moderate: 0, minor: 0 };
    const stats = raw?.stats ?? {};
    const ok =
      counts.serious === 0 &&
      (stats.duplicates ?? 0) <= 5 &&
      (stats.rhythmOutliers ?? 0) <= 1 &&
      (stats.magicValues ?? 0) <= 2;
    const result = {
      ok,
      action: "design",
      target: { url: target.url, finalUrl: navigation.finalUrl, kind: target.kind },
      viewport: { width: viewport.width, height: viewport.height },
      chrome: session.chromeInfo(),
      counts,
      stats,
      issues: (raw?.issues ?? []).slice(0, 80),
    };
    result.text = formatDesignText(result);
    return result;
  });
}

/* ------------------------------------------------------------------ */
/* locate: "вот этот блок" -> selector, metrics, crop                   */
/* ------------------------------------------------------------------ */

function locateProbe(spec) {
  const normalize = (value) => String(value ?? "").replace(/\s+/gu, " ").trim().toLowerCase();
  const needle = normalize(spec.text);
  const scope = spec.scope ? document.querySelector(spec.scope) : document.body;
  if (!scope) return { found: false, reason: `scope не найден: ${spec.scope}` };
  if (!needle) return { found: false, reason: "пустой text" };

  const visible = (el) => {
    const style = getComputedStyle(el);
    const rect = el.getBoundingClientRect();
    return style.display !== "none" && style.visibility !== "hidden" && Number(style.opacity) > 0 && rect.width >= 1 && rect.height >= 1;
  };
  const ownText = (el) => {
    const text = [...el.childNodes]
      .filter((node) => node.nodeType === 3)
      .map((node) => node.textContent)
      .join(" ");
    return normalize(text);
  };
  const depth = (el) => {
    let level = 0;
    let node = el;
    while (node && node !== document.body) {
      level += 1;
      node = node.parentElement;
    }
    return level;
  };
  const selectorOf = (el) => {
    const parts = [];
    let node = el;
    while (node && node.nodeType === 1 && node !== document.documentElement) {
      let part = node.tagName.toLowerCase();
      if (node.id) {
        part = `${part}#${node.id}`;
        parts.unshift(part);
        break;
      }
      const parent = node.parentElement;
      if (parent) {
        const same = [...parent.children].filter((child) => child.tagName === node.tagName);
        if (same.length > 1) part += `:nth-of-type(${same.indexOf(node) + 1})`;
      }
      parts.unshift(part);
      node = node.parentElement;
    }
    return parts.join(" > ");
  };

  const matches = [];
  for (const el of scope.querySelectorAll("*")) {
    if (!visible(el)) continue;
    const full = normalize(el.textContent);
    if (!full.includes(needle)) continue;
    matches.push({ el, own: ownText(el).includes(needle), depth: depth(el), length: full.length });
  }
  if (matches.length === 0) return { found: false, reason: `текст не найден: ${spec.text}` };
  const exact = matches.filter((item) => item.own);
  const pool = (exact.length > 0 ? exact : matches).sort((a, b) => (b.depth - a.depth) || (a.length - b.length));
  const index = Math.max(0, Number(spec.index ?? 0));
  const chosen = pool[index] ?? pool[0];
  const el = chosen.el;
  const rect = el.getBoundingClientRect();
  const style = getComputedStyle(el);
  const scrollX = window.scrollX;
  const scrollY = window.scrollY;
  const gap = (sibling) => {
    if (!sibling || sibling.nodeType !== 1) return null;
    const other = sibling.getBoundingClientRect();
    if (other.width < 1 && other.height < 1) return null;
    const verticalGap = Math.round(rect.top >= other.bottom ? rect.top - other.bottom : other.top - rect.bottom);
    return { tag: sibling.tagName.toLowerCase(), gap: verticalGap };
  };

  return {
    found: true,
    total: matches.length,
    exact: exact.length,
    index,
    selector: selectorOf(el),
    tag: el.tagName.toLowerCase(),
    text: String(el.textContent ?? "").replace(/\s+/gu, " ").trim().slice(0, 120),
    rect: {
      x: Math.round(rect.left + scrollX),
      y: Math.round(rect.top + scrollY),
      width: Math.round(rect.width),
      height: Math.round(rect.height),
    },
    viewportRect: { x: Math.round(rect.left), y: Math.round(rect.top) },
    computed: {
      padding: style.padding,
      margin: style.margin,
      fontSize: style.fontSize,
      lineHeight: style.lineHeight,
      color: style.color,
      background: style.backgroundColor,
    },
    neighbours: { previous: gap(el.previousElementSibling), next: gap(el.nextElementSibling) },
    scroll: { x: Math.round(scrollX), y: Math.round(scrollY) },
    page: { width: document.documentElement.scrollWidth, height: document.documentElement.scrollHeight },
  };
}

export const LOCATE_EXPRESSION = `(${locateProbe.toString()})`;

export async function runLocate(options = {}) {
  const viewport = normalizeViewport(options);
  const timeoutMs = options.timeoutMs ?? 30_000;
  const target = normalizeTarget(options.target ?? options.url, { cwd: options.cwd ?? process.cwd() });
  const outDir = resolveOutDir(options.outDir ?? ".dsh/browser-qa", options.cwd ?? process.cwd());
  fs.mkdirSync(outDir, { recursive: true });
  return withSession({ ...options, target: options.target ?? options.url }, async ({ session, page }) => {
    await page.setViewport(viewport.width, viewport.height);
    const navigation = await page.navigate(target.url, { timeoutMs, signal: options.signal });
    const spec = { text: options.text, index: options.index, scope: options.scope };
    const found = await page.evaluate(`${LOCATE_EXPRESSION}(${JSON.stringify(spec)})`, { timeoutMs: 10_000 });
    if (!found?.found) {
      return {
        ok: false,
        action: "locate",
        target: { url: target.url, finalUrl: navigation.finalUrl, kind: target.kind },
        reason: found?.reason ?? "элемент не найден",
        text: `browser_qa locate: не найдено «${options.text ?? ""}» на ${navigation.finalUrl}\n${found?.reason ?? ""}`,
      };
    }
    const pad = 24;
    const x = Math.max(0, found.rect.x - pad);
    const y = Math.max(0, found.rect.y - pad);
    const width = Math.min(found.page.width - x, found.rect.width + pad * 2);
    const height = Math.min(found.page.height - y, found.rect.height + pad * 2);
    let file = "";
    try {
      const shot = await page.cdp.send(
        "Page.captureScreenshot",
        { format: "png", clip: { x, y, width: Math.max(1, width), height: Math.max(1, height), scale: 1 }, captureBeyondViewport: true },
        20_000,
      );
      file = path.join(outDir, `locate-${Date.now().toString(36)}.png`);
      fs.writeFileSync(file, Buffer.from(shot.data, "base64"));
    } catch {
      /* a crop is a bonus; the metrics are the payload */
    }
    const gapPrev = found.neighbours?.previous?.gap;
    const gapNext = found.neighbours?.next?.gap;
    return {
      ok: true,
      action: "locate",
      target: { url: target.url, finalUrl: navigation.finalUrl, kind: target.kind },
      viewport: { width: viewport.width, height: viewport.height },
      selector: found.selector,
      matches: { total: found.total, exact: found.exact },
      rect: found.rect,
      computed: found.computed,
      neighbours: found.neighbours,
      screenshot: file ? { file, crop: { x, y, width, height } } : null,
      text: [
        `browser_qa locate: ${navigation.finalUrl} @ ${viewport.width}x${viewport.height}`,
        `Элемент: ${found.selector} (${found.tag}) — «${found.text}»`,
        `rect: ${found.rect.x},${found.rect.y} ${found.rect.width}×${found.rect.height} · совпадений ${found.total} (точных ${found.exact})`,
        `padding ${found.computed.padding} · margin ${found.computed.margin} · font ${found.computed.fontSize}/${found.computed.lineHeight}`,
        `соседи: сверху ${gapPrev === undefined || gapPrev === null ? "—" : `${gapPrev}px`} · снизу ${gapNext === undefined || gapNext === null ? "—" : `${gapNext}px`}`,
        file ? `PNG: ${file}` : "",
        "Итог: PASS — объект найден; правьте его, а не «страницу».",
      ].filter(Boolean).join("\n"),
    };
  });
}

/* ------------------------------------------------------------------ */
/* compare: baseline screenshot + pixel diff                            */
/* ------------------------------------------------------------------ */

export async function runCompare(options = {}) {
  const viewport = normalizeViewport(options);
  const timeoutMs = options.timeoutMs ?? 30_000;
  const target = normalizeTarget(options.target ?? options.url, { cwd: options.cwd ?? process.cwd() });
  const cwd = options.cwd ?? process.cwd();
  const outDir = resolveOutDir(options.outDir ?? ".dsh/browser-qa", cwd);
  const baselineDir = resolveOutDir(options.baselineDir ?? path.join(".dsh", "browser-qa", "baseline"), cwd);
  fs.mkdirSync(outDir, { recursive: true });
  fs.mkdirSync(baselineDir, { recursive: true });
  const slug = slugForTarget(target.url);
  const baselineFile = path.join(baselineDir, `${slug}-${viewport.width}x${viewport.height}.png`);
  const shot = await withSession({ ...options, target: options.target ?? options.url }, async ({ session, page }) => {
    await page.setViewport(viewport.width, viewport.height);
    const navigation = await page.navigate(target.url, { timeoutMs, signal: options.signal });
    const image = await page.screenshot({ fullPage: options.fullPage === true, timeoutMs: 30_000 });
    return { base64: image.base64, navigation, chrome: session.chromeInfo() };
  });
  const current = Buffer.from(shot.base64, "base64");
  const threshold = Number.isFinite(Number(options.threshold)) ? Math.max(0, Math.min(1, Number(options.threshold))) : 0.002;
  const rotate = options.update === true || !fs.existsSync(baselineFile);
  if (rotate) {
    fs.writeFileSync(baselineFile, current);
    return {
      ok: true,
      action: "compare",
      baseline: "created",
      target: { url: target.url, finalUrl: shot.navigation.finalUrl },
      viewport: { width: viewport.width, height: viewport.height },
      baselineFile,
      text: `browser_qa compare: baseline создан для ${shot.navigation.finalUrl} @ ${viewport.width}x${viewport.height}\nPNG: ${baselineFile}\nИтог: PASS — следующий прогон сравнит с этим кадром.`,
    };
  }
  const baselineBuffer = fs.readFileSync(baselineFile);
  let result;
  try {
    const before = decodePng(baselineBuffer);
    const after = decodePng(current);
    if (before.width !== after.width || before.height !== after.height) {
      return {
        ok: false,
        action: "compare",
        baseline: "size-mismatch",
        baselineFile,
        before: { width: before.width, height: before.height },
        after: { width: after.width, height: after.height },
        text: `browser_qa compare: размер кадра изменился ${before.width}x${before.height} → ${after.width}x${after.height}\nЭто уже регрессия раскладки. Обновить baseline: update=true.`,
      };
    }
    result = compareImages(before, after);
  } catch (error) {
    return {
      ok: false,
      action: "compare",
      baseline: "decode-error",
      baselineFile,
      text: `browser_qa compare: не удалось сравнить PNG (${error instanceof Error ? error.message : String(error)}). Обновить baseline: update=true.`,
    };
  }
  const stamp = new Date().toISOString().replace(/[:.]/gu, "-");
  const diffFile = path.join(outDir, `diff-${slug}-${viewport.width}x${viewport.height}-${stamp}.png`);
  fs.writeFileSync(diffFile, encodePng({ width: result.width, height: result.height, rgba: result.diff }));
  const ok = result.ratio <= threshold;
  return {
    ok,
    action: "compare",
    baseline: "compared",
    baselineFile,
    diffFile,
    changed: result.changed,
    ratio: Math.round(result.ratio * 10000) / 10000,
    box: result.box,
    threshold,
    target: { url: target.url, finalUrl: shot.navigation.finalUrl },
    viewport: { width: viewport.width, height: viewport.height },
    text: [
      `browser_qa compare: ${shot.navigation.finalUrl} @ ${viewport.width}x${viewport.height}`,
      `Изменено ${result.changed} px (${(result.ratio * 100).toFixed(2)} %), порог ${(threshold * 100).toFixed(2)} %`,
      result.box ? `Область изменений: ${result.box.x},${result.box.y} ${result.box.width}×${result.box.height}` : "Изменений нет",
      `Дифф: ${diffFile}`,
      ok ? "Итог: PASS — в пределах порога" : "Итог: FAIL — визуальная регрессия; проверьте область и обновите baseline после осознанного изменения",
    ].join("\n"),
  };
}

export { PageSession };
