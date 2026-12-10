/**
 * Design depth: palette contrast, cross-page consistency, content junk,
 * interactive states, owner rules and the assembled design report.
 *
 * Every check is a browser question, not a taste opinion: it returns numbers
 * and elements, so the model can fix the right thing without a screenshot
 * argument.
 */
import fs from "node:fs";
import path from "node:path";

import { withSession } from "./pages.js";
import { normalizeTarget, normalizeViewport, resolveOutDir, slugForTarget } from "./qa.js";

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const COLOR = /^(?:#(?:[0-9a-f]{3,8})|rgba?\([^)]+\)|hsla?\([^)]+\)|transparent)$/iu;

function parseColor(value) {
  const text = String(value ?? "").trim();
  if (text === "transparent") return [0, 0, 0, 0];
  const hex = text.match(/^#([0-9a-f]{3,8})$/iu);
  if (hex) {
    let raw = hex[1];
    if (raw.length === 3) raw = [...raw].map((char) => char + char).join("");
    if (raw.length === 6) raw += "ff";
    if (raw.length !== 8) return null;
    return [0, 2, 4, 6].map((at) => Number.parseInt(raw.slice(at, at + 2), 16));
  }
  const rgb = text.match(/^rgba?\(([^)]+)\)$/iu);
  if (rgb) {
    const parts = rgb[1].split(/[,\s/]+/u).filter(Boolean).map(Number);
    if (parts.length < 3 || parts.some((item) => Number.isNaN(item))) return null;
    return [parts[0], parts[1], parts[2], parts.length > 3 ? parts[3] : 1];
  }
  return null;
}

function luminance(rgb) {
  const channel = (value) => {
    const v = value / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(rgb[0]) + 0.7152 * channel(rgb[1]) + 0.0722 * channel(rgb[2]);
}

function ratio(a, b) {
  const left = luminance(a);
  const right = luminance(b);
  return (Math.max(left, right) + 0.05) / (Math.min(left, right) + 0.05);
}

/** Deuteranopia simulation: a coarse but honest red/green check. */
function simulateDeuteranopia([r, g, b]) {
  return [
    Math.round(0.625 * r + 0.375 * g),
    Math.round(0.7 * r + 0.3 * g),
    Math.round(0.3 * g + 0.7 * b),
  ];
}

/* ------------------------------------------------------------------ */
/* tokens: palette contrast matrix                                      */
/* ------------------------------------------------------------------ */

function tokensProbe() {
  const tokens = {};
  const text = [];
  for (const sheet of document.styleSheets) {
    let rules;
    try {
      rules = sheet.cssRules;
    } catch {
      continue;
    }
    if (!rules) continue;
    for (const rule of rules) {
      if (!rule.cssText || !rule.cssText.includes("--")) {
        if (rule.cssRules) {
          for (const inner of rule.cssRules) if (inner.cssText) text.push(inner.cssText);
        }
        continue;
      }
      text.push(rule.cssText);
    }
  }
  for (const block of text) {
    for (const match of block.matchAll(/--([\w-]+)\s*:\s*([^;}]+)/gu)) {
      const name = match[1];
      const value = match[2].trim();
      if (!/^#|^rgb|^hsl/u.test(value)) continue;
      if (tokens[name] === undefined) tokens[name] = value;
    }
  }
  const root = getComputedStyle(document.documentElement);
  return {
    tokens,
    rootSample: {
      color: root.color,
      background: root.backgroundColor,
      fontSize: root.fontSize,
      fontFamily: root.fontFamily,
    },
  };
}

export const TOKENS_EXPRESSION = `(${tokensProbe.toString()})()`;

const ROLES = {
  text: /(?:^|[-_])(?:text|ink|fg|foreground|body)(?:[-_]|$)/iu,
  muted: /(?:muted|secondary|subtle|dim)/iu,
  accent: /(?:accent|brand|primary|copper|cta)/iu,
  bg: /(?:^|[-_])(?:bg|background|surface|paper|canvas|base)(?:[-_]|$)/iu,
  border: /(?:border|divider|line|stroke)/iu,
  link: /(?:link|anchor)/iu,
  focus: /(?:focus|ring|outline)/iu,
  status: /(?:danger|error|success|warn|ok|red|green)/iu,
};

function roleOf(name) {
  for (const [role, pattern] of Object.entries(ROLES)) if (pattern.test(name)) return role;
  return "";
}

export async function runTokens(options = {}) {
  const target = normalizeTarget(options.target ?? options.url, { cwd: options.cwd ?? process.cwd() });
  const viewport = normalizeViewport(options);
  const stage = await withSession({ ...options, target: options.target ?? options.url }, async ({ session, page }) => {
    await page.setViewport(viewport.width, viewport.height);
    const navigation = await page.navigate(target.url, { timeoutMs: options.timeoutMs ?? 30_000, signal: options.signal });
    const data = await page.evaluate(TOKENS_EXPRESSION, { timeoutMs: 10_000 });
    return { data, finalUrl: navigation.finalUrl, chrome: session.chromeInfo() };
  });
  const raw = stage.data ?? { tokens: {}, rootSample: {} };
  const entries = Object.entries(raw.tokens ?? {}).map(([name, value]) => ({ name, value, role: roleOf(name), rgb: parseColor(value) })).filter((item) => item.rgb);
  const byRole = (role) => entries.filter((item) => item.role === role);
  const pairs = [];
  const failures = [];
  const addPair = (fg, bg, kind) => {
    if (!fg || !bg) return;
    const value = Math.round(ratio(fg.rgb, bg.rgb) * 100) / 100;
    const required = kind === "large" ? 3 : 4.5;
    const row = { fg: fg.name, bg: bg.name, ratio: value, required, ok: value >= required, kind };
    pairs.push(row);
    if (!row.ok) failures.push(row);
  };
  for (const fg of byRole("text")) for (const bg of byRole("bg")) addPair(fg, bg, "normal");
  for (const fg of byRole("muted")) for (const bg of byRole("bg")) addPair(fg, bg, "normal");
  for (const fg of byRole("link")) for (const bg of byRole("bg")) addPair(fg, bg, "normal");
  for (const fg of byRole("accent")) for (const bg of byRole("bg")) addPair(fg, bg, "large");
  for (const fg of byRole("border")) for (const bg of byRole("bg")) addPair(fg, bg, "large");
  for (const fg of byRole("focus")) for (const bg of byRole("bg")) addPair(fg, bg, "large");
  const blind = [];
  for (const fg of byRole("status")) for (const bg of byRole("status")) {
    if (fg.name === bg.name) continue;
    const a = simulateDeuteranopia(fg.rgb);
    const b = simulateDeuteranopia(bg.rgb);
    const distance = Math.round(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]));
    if (distance < 60) blind.push({ a: fg.name, b: bg.name, distance, note: "цвета статусов неразличимы при дейтеранопии" });
  }
  const ok = failures.length === 0 && entries.length > 0;
  const lines = [
    `browser_qa tokens: ${stage.finalUrl} · токенов-цветов ${entries.length}`,
    `пар проверено ${pairs.length} · ниже нормы ${failures.length}`,
    ...failures.slice(0, 15).map((row) => ` FAIL ${row.fg} на ${row.bg}: ${row.ratio}:1 < ${row.required} (${row.kind})`),
    ...blind.slice(0, 5).map((row) => ` warn ${row.a} ↔ ${row.b}: расстояние ${row.distance} (${row.note})`),
    entries.length === 0 ? "Токены не найдены: нужны CSS-переменные --* с цветами в :root" : "",
    ok ? "Итог: PASS — палитра проходит по контрасту" : "Итог: FAIL — есть пары ниже нормы (WCAG 2.2: 4.5:1 текст, 3:1 крупный и границы)",
  ].filter(Boolean);
  return {
    ok,
    action: "tokens",
    target: { url: target.url, finalUrl: stage.finalUrl },
    tokens: entries.length,
    pairs,
    failures,
    blind,
    text: lines.join("\n"),
  };
}

/* ------------------------------------------------------------------ */
/* consistency across pages                                             */
/* ------------------------------------------------------------------ */

function consistencyProbe() {
  const pick = (selectors) => {
    for (const selector of selectors) {
      const el = document.querySelector(selector);
      if (el) return el;
    }
    return null;
  };
  const container = pick(['[class*="wrap"]', '[class*="container"]', '[class*="shell"]', "main", "body"]);
  const h1 = document.querySelector("h1");
  const h2 = document.querySelector("h2");
  const section = document.querySelector("section");
  const styleOf = (el) => (el ? getComputedStyle(el) : null);
  const px = (value) => Math.round(parseFloat(value) || 0);
  const cStyle = styleOf(container);
  const sStyle = styleOf(section);
  return {
    containerWidth: container ? Math.round(container.getBoundingClientRect().width) : 0,
    maxWidth: cStyle ? cStyle.maxWidth : "",
    h1: h1 ? px(styleOf(h1).fontSize) : 0,
    h2: h2 ? px(styleOf(h2).fontSize) : 0,
    sectionPaddingTop: sStyle ? px(sStyle.paddingTop) : 0,
    sectionPaddingBottom: sStyle ? px(sStyle.paddingBottom) : 0,
    radius: sStyle ? sStyle.borderTopLeftRadius : "",
    viewport: window.innerWidth,
    docWidth: document.documentElement.scrollWidth,
  };
}

export const CONSISTENCY_EXPRESSION = `(${consistencyProbe.toString()})()`;

function median(values) {
  const list = values.filter((value) => Number.isFinite(value) && value > 0).sort((a, b) => a - b);
  if (list.length === 0) return 0;
  return list[Math.floor(list.length / 2)];
}

export async function runConsistency(options = {}) {
  const urls = Array.isArray(options.urls) && options.urls.length > 0 ? options.urls.slice(0, 8) : [];
  if (urls.length < 2) throw new Error("consistency: нужны 2+ URL");
  const viewport = normalizeViewport(options);
  const rows = [];
  for (const url of urls) {
    const target = normalizeTarget(url, { cwd: options.cwd ?? process.cwd() });
    const data = await withSession({ ...options, target: url }, async ({ page }) => {
      await page.setViewport(viewport.width, viewport.height);
      await page.navigate(target.url, { timeoutMs: options.timeoutMs ?? 30_000, signal: options.signal });
      return page.evaluate(CONSISTENCY_EXPRESSION, { timeoutMs: 8_000 });
    });
    rows.push({ url: target.url, ...(data ?? {}) });
  }
  const numbers = ["containerWidth", "h1", "h2", "sectionPaddingTop", "sectionPaddingBottom"];
  const medians = Object.fromEntries(numbers.map((key) => [key, median(rows.map((row) => Number(row[key])))]));
  const outliers = [];
  for (const key of numbers) {
    const base = medians[key];
    if (!base) continue;
    for (const row of rows) {
      const value = Number(row[key]);
      if (!value) continue;
      const drift = Math.abs(value - base) / base;
      if (drift > 0.15) outliers.push({ key, url: row.url, value, median: base, drift: Math.round(drift * 100) });
    }
  }
  const ok = outliers.length === 0;
  const lines = [
    `browser_qa consistency: ${rows.length} страниц @ ${viewport.width}x${viewport.height}`,
    `медианы: контейнер ${medians.containerWidth}px · h1 ${medians.h1}px · h2 ${medians.h2}px · паддинги ${medians.sectionPaddingTop}/${medians.sectionPaddingBottom}px`,
    ...rows.map((row) => `  ${row.containerWidth}px контейнер · h1 ${row.h1} · h2 ${row.h2} · секция ${row.sectionPaddingTop}/${row.sectionPaddingBottom} — ${row.url}`),
    ...outliers.slice(0, 15).map((row) => ` FAIL ${row.key}: ${row.value} против медианы ${row.median} (+${row.drift}%) — ${row.url}`),
    ok ? "Итог: PASS — страницы согласованы" : "Итог: FAIL — страница выбивается из общей сетки",
  ];
  return { ok, action: "consistency", rows, medians, outliers, text: lines.join("\n") };
}

/* ------------------------------------------------------------------ */
/* content junk and images                                             */
/* ------------------------------------------------------------------ */


function contentProbe() {
  const JUNK = /(?:пример\s+(?:отзыв|текст|заголов)|lorem ipsum|ipsum dolor|todo|fixme|заглушк|placeholder|sample\s+text|тестов(?:ые|ый)\s+(?:данн|запис)|рыба\s+текста)/iu;
  const issues = [];
  const push = (rule, severity, node, detail) => {
    if (issues.length < 120) issues.push({ rule, severity, node, detail });
  };
  const visible = (el) => {
    const style = getComputedStyle(el);
    const rect = el.getBoundingClientRect();
    return style.display !== "none" && style.visibility !== "hidden" && rect.width >= 1 && rect.height >= 1;
  };
  const path = (el) => {
    const parts = [];
    let node = el;
    while (node && node.nodeType === 1 && parts.length < 4) {
      let part = node.tagName.toLowerCase();
      if (node.id) { part += `#${node.id}`; parts.unshift(part); break; }
      const cls = (node.getAttribute("class") || "").trim().split(/\s+/u).filter(Boolean).slice(0, 2);
      if (cls.length > 0) part += `.${cls.join(".")}`;
      parts.unshift(part);
      node = node.parentElement;
    }
    return parts.join(" > ");
  };

  /* Placeholder and demo text. */
  const junk = [];
  for (const el of document.querySelectorAll("p, li, h1, h2, h3, blockquote, figcaption, [class*='text']")) {
    if (!visible(el)) continue;
    const text = (el.textContent || "").replace(/\s+/gu, " ").trim();
    if (text.length < 8 || text.length > 400) continue;
    if (JUNK.test(text)) junk.push({ node: path(el), text: text.slice(0, 80) });
  }
  for (const item of junk.slice(0, 15)) push("placeholder-text", "serious", item.node, `демо-текст: «${item.text}»`);

  /* Empty sections: no text, no links, no media. */
  for (const section of document.querySelectorAll("section, [data-section]")) {
    if (!visible(section)) continue;
    const text = (section.textContent || "").replace(/\s+/gu, "").length;
    const media = section.querySelectorAll("img, video, svg, iframe, picture").length;
    const links = section.querySelectorAll("a[href]").length;
    if (text < 20 && media === 0 && links === 0) push("empty-section", "moderate", path(section), "секция пустая: ни текста, ни ссылок, ни медиа");
  }

  /* Heading duplicates. */
  const h1 = [...document.querySelectorAll("h1")].filter(visible);
  if (h1.length > 1) push("h1-many", "moderate", path(h1[1]), `h1 на странице ${h1.length}`);
  const seen = new Map();
  for (const heading of document.querySelectorAll("h2, h3")) {
    if (!visible(heading)) continue;
    const text = (heading.textContent || "").replace(/\s+/gu, " ").trim().toLowerCase();
    if (text.length < 3) continue;
    if (seen.has(text)) push("heading-duplicate", "minor", path(heading), `заголовок повторяется: «${text.slice(0, 50)}»`);
    else seen.set(text, heading);
  }

  /* Images: aspect drift, missing dimensions, lazy below the fold, placeholders. */
  const images = [...document.querySelectorAll("img")].filter(visible);
  const ratios = [];
  let missingDims = 0;
  let lazyMissing = 0;
  let placeholders = 0;
  for (const img of images) {
    const rect = img.getBoundingClientRect();
    if (rect.width > 8 && rect.height > 8) ratios.push(rect.width / rect.height);
    if (!img.getAttribute("width") || !img.getAttribute("height")) missingDims += 1;
    const src = img.currentSrc || img.src || "";
    if (/placeholder|placehold|via\.placeholder|data:image\/(?:gif|svg)/iu.test(src)) placeholders += 1;
    if (rect.top + window.scrollY > window.innerHeight * 1.5 && img.getAttribute("loading") !== "lazy") lazyMissing += 1;
  }
  const mean = ratios.length > 0 ? ratios.reduce((sum, value) => sum + value, 0) / ratios.length : 0;
  const spread = ratios.length > 1 ? Math.sqrt(ratios.reduce((sum, value) => sum + (value - mean) ** 2, 0) / ratios.length) : 0;
  if (ratios.length > 2 && spread / (mean || 1) > 0.35) {
    push("image-ratios", "moderate", "img", `разброс пропорций ${Math.round((spread / (mean || 1)) * 100)}% — фото «разного размера»`);
  }
  if (missingDims > 0) push("image-dims", "moderate", "img", `${missingDims} изображений без width/height (сдвиг раскладки)`);
  if (lazyMissing > 0) push("image-lazy", "minor", "img", `${lazyMissing} изображений ниже фолда без loading=lazy`);
  if (placeholders > 0) push("image-placeholder", "serious", "img", `${placeholders} изображений-заглушек`);

  const counts = { serious: 0, moderate: 0, minor: 0 };
  for (const issue of issues) counts[issue.severity] = (counts[issue.severity] || 0) + 1;
  return {
    counts,
    issues,
    stats: {
      junk: junk.length,
      images: images.length,
      missingDims,
      lazyMissing,
      placeholders,
      ratioSpread: Math.round((spread / (mean || 1)) * 100),
    },
  };
}

export const CONTENT_EXPRESSION = `(${contentProbe.toString()})()`;

export async function runContent(options = {}) {
  const target = normalizeTarget(options.target ?? options.url, { cwd: options.cwd ?? process.cwd() });
  const viewport = normalizeViewport(options);
  const stage = await withSession({ ...options, target: options.target ?? options.url }, async ({ page }) => {
    await page.setViewport(viewport.width, viewport.height);
    const navigation = await page.navigate(target.url, { timeoutMs: options.timeoutMs ?? 30_000, signal: options.signal });
    const data = await page.evaluate(CONTENT_EXPRESSION, { timeoutMs: 10_000 });
    return { data, finalUrl: navigation.finalUrl };
  });
  const raw = stage.data ?? { counts: {}, issues: [], stats: {} };
  const counts = raw.counts ?? { serious: 0, moderate: 0, minor: 0 };
  const ok = counts.serious === 0;
  const lines = [
    `browser_qa content: ${stage.finalUrl}`,
    `serious ${counts.serious ?? 0} · moderate ${counts.moderate ?? 0} · minor ${counts.minor ?? 0} · изображений ${raw.stats?.images ?? 0}`,
    ...(raw.issues ?? []).slice(0, 15).map((issue) => ` ${issue.severity === "serious" ? "FAIL" : issue.severity === "moderate" ? "warn" : "info"} ${issue.rule}: ${issue.detail}`),
    ok ? "Итог: PASS — демо-текста и заглушек нет" : "Итог: FAIL — на странице демо-контент или заглушки",
  ];
  return { ok, action: "content", target: { url: target.url, finalUrl: stage.finalUrl }, counts, stats: raw.stats, issues: raw.issues, text: lines.join("\n") };
}

/* ------------------------------------------------------------------ */
/* interactive states                                                  */
/* ------------------------------------------------------------------ */

const STATE_PROBE = `(() => {
  const list = [...document.querySelectorAll("a[href], button, input, select, textarea")].filter((el) => {
    const style = getComputedStyle(el);
    const rect = el.getBoundingClientRect();
    return style.display !== "none" && style.visibility !== "hidden" && rect.width >= 8 && rect.height >= 8;
  }).slice(0, 10);
  return list.map((el, index) => {
    el.setAttribute("data-qa-state", String(index));
    const style = getComputedStyle(el);
    return {
      index,
      tag: el.tagName.toLowerCase(),
      text: (el.getAttribute("aria-label") || el.textContent || el.value || "").replace(/\\s+/gu, " ").trim().slice(0, 40),
      snapshot: {
        color: style.color,
        background: style.backgroundColor,
        border: style.borderColor,
        shadow: style.boxShadow,
        transform: style.transform,
        opacity: style.opacity,
        outline: style.outlineStyle + " " + style.outlineWidth + " " + style.outlineColor,
        transitionMs: Math.max(...(style.transitionDuration || "0s").split(",").map((part) => parseFloat(part) * (part.includes("ms") ? 1 : 1000))),
      },
    };
  });
})()`;

const STATE_OF = (index) => `(() => {
  const el = document.querySelector('[data-qa-state="${index}"]');
  if (!el) return null;
  const s = getComputedStyle(el);
  return { color: s.color, background: s.backgroundColor, border: s.borderColor, shadow: s.boxShadow, transform: s.transform, opacity: s.opacity, outline: s.outlineStyle + " " + s.outlineWidth + " " + s.outlineColor };
})()`;

function changed(before, after) {
  if (!before || !after) return false;
  return ["color", "background", "border", "shadow", "transform", "opacity", "outline"].some((key) => before[key] !== after[key]);
}

export async function runStates(options = {}) {
  const target = normalizeTarget(options.target ?? options.url, { cwd: options.cwd ?? process.cwd() });
  const viewport = normalizeViewport(options);
  return withSession({ ...options, target: options.target ?? options.url }, async ({ session, page }) => {
    await page.setViewport(viewport.width, viewport.height);
    const navigation = await page.navigate(target.url, { timeoutMs: options.timeoutMs ?? 30_000, signal: options.signal });
    await page.cdp.send("DOM.enable", {}, 5_000);
    try {
      await page.cdp.send("CSS.enable", {}, 5_000);
    } catch {
      /* CSS domain is optional on some Chrome builds */
    }
    const { root } = await page.cdp.send("DOM.getDocument", { depth: 0 }, 10_000);
    const elements = (await page.evaluate(STATE_PROBE, { timeoutMs: 10_000 })) ?? [];
    const rows = [];
    for (const element of elements) {
      const { nodeId } = await page.cdp.send("DOM.querySelector", { nodeId: root.nodeId, selector: `[data-qa-state="${element.index}"]` }, 5_000).catch(() => ({ nodeId: 0 }));
      const row = { index: element.index, tag: element.tag, text: element.text, transitionMs: Math.round(element.snapshot.transitionMs || 0) };
      if (nodeId) {
        for (const [state, pseudo] of [["hover", ["hover"]], ["focus", ["focus", "focus-visible"]]]) {
          let after = null;
          try {
            await page.cdp.send("CSS.forcePseudoState", { nodeId, forcedPseudoClasses: pseudo }, 5_000);
            await sleep(40);
            after = await page.evaluate(STATE_OF(element.index), { timeoutMs: 3_000 });
          } catch {
            after = null;
          }
          /* Some Chrome builds ignore a forced focus-visible: real focus is the fallback. */
          if (state === "focus" && !changed(element.snapshot, after)) {
            try {
              await page.evaluate(`(() => { const el = document.querySelector('[data-qa-state="${element.index}"]'); if (el && el.focus) el.focus(); return true; })()`, { timeoutMs: 3_000 });
              await sleep(40);
              after = await page.evaluate(STATE_OF(element.index), { timeoutMs: 3_000 });
            } catch {
              /* keep the previous result */
            }
          }
          row[state] = changed(element.snapshot, after);
          try {
            await page.cdp.send("CSS.forcePseudoState", { nodeId, forcedPseudoClasses: [] }, 5_000);
          } catch {
            /* best effort */
          }
        }
      }
      if (element.tag === "button" || element.tag === "input" || element.tag === "select" || element.tag === "textarea") {
        const after = await page.evaluate(
          `(() => { const el = document.querySelector('[data-qa-state="${element.index}"]'); if (!el) return null; const was = el.disabled; el.disabled = true; const s = getComputedStyle(el); const snap = { opacity: s.opacity, background: s.backgroundColor, border: s.borderColor, color: s.color, shadow: s.boxShadow, transform: s.transform, outline: s.outlineStyle + " " + s.outlineWidth + " " + s.outlineColor }; el.disabled = was; return snap; })()`,
          { timeoutMs: 3_000 },
        );
        row.disabled = changed(element.snapshot, after);
      }
      rows.push(row);
    }
    const missingFocus = rows.filter((row) => row.focus === false);
    const slow = rows.filter((row) => row.transitionMs > 250 && row.transitionMs > 0);
    const missingDisabled = rows.filter((row) => row.disabled === false);
    const ok = missingFocus.length === 0 && missingDisabled.length === 0;
    const lines = [
      `browser_qa states: ${navigation.finalUrl} @ ${viewport.width}x${viewport.height}`,
      `элементов ${rows.length} · без реакции на фокус ${missingFocus.length} · без disabled-стиля ${missingDisabled.length} · движение >250мс ${slow.length}`,
      ...missingFocus.slice(0, 8).map((row) => ` FAIL focus ${row.tag} «${row.text}»`),
      ...missingDisabled.slice(0, 5).map((row) => ` warn disabled ${row.tag} «${row.text}»`),
      ...slow.slice(0, 5).map((row) => ` warn transition ${row.transitionMs}мс у ${row.tag} «${row.text}»`),
      ok ? "Итог: PASS — состояния выражены" : "Итог: FAIL — есть элементы без видимого состояния",
    ];
    return {
      ok,
      action: "states",
      target: { url: target.url, finalUrl: navigation.finalUrl },
      viewport: { width: viewport.width, height: viewport.height },
      chrome: session.chromeInfo(),
      rows,
      missingFocus: missingFocus.length,
      missingDisabled: missingDisabled.length,
      slow: slow.length,
      text: lines.join("\n"),
    };
  });
}

/* ------------------------------------------------------------------ */
/* owner rules                                                         */
/* ------------------------------------------------------------------ */

export const RULES_FILE = path.join(".dsh", "rules", "design.md");

export function appendRule(cwd, text) {
  const rule = String(text ?? "").replace(/\s+/gu, " ").trim();
  if (rule.length < 8) return { ok: false, error: "правило слишком короткое" };
  const file = path.join(cwd, RULES_FILE);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  let content = fs.existsSync(file) ? fs.readFileSync(file, "utf8") : "---\nalways: true\n---\n# Правила дизайна\n";
  const line = `- ${rule}`;
  if (content.toLowerCase().includes(rule.toLowerCase())) return { ok: true, duplicate: true, file, text: `Правило уже есть: ${rule}` };
  if (!content.endsWith("\n")) content += "\n";
  fs.writeFileSync(file, `${content}${line}\n`, "utf8");
  const count = (fs.readFileSync(file, "utf8").match(/^- /gmu) ?? []).length;
  return { ok: true, duplicate: false, file, count, text: `Правило добавлено (${count} всего): ${rule}` };
}

/* ------------------------------------------------------------------ */
/* benchmark: measure the references we copy from                      */
/* ------------------------------------------------------------------ */

export async function runBenchmark(options = {}) {
  const urls = Array.isArray(options.urls) ? options.urls.slice(0, 6) : [];
  if (urls.length === 0) throw new Error("benchmark: нужен urls=[…]");
  const viewport = normalizeViewport(options);
  const cwd = options.cwd ?? process.cwd();
  const outDir = resolveOutDir(options.outDir ?? path.join(".dsh", "browser-qa"), cwd);
  fs.mkdirSync(outDir, { recursive: true });
  const rows = [];
  for (const url of urls) {
    const target = normalizeTarget(url, { cwd });
    const data = await withSession({ ...options, target: url }, async ({ page }) => {
      await page.setViewport(viewport.width, viewport.height);
      const navigation = await page.navigate(target.url, { timeoutMs: options.timeoutMs ?? 30_000, signal: options.signal });
      const metrics = await page.evaluate(CONSISTENCY_EXPRESSION, { timeoutMs: 8_000 });
      const timing = await page.evaluate(
        `(() => { const nav = performance.getEntriesByType("navigation")[0] || {}; const paint = performance.getEntriesByType("paint") || []; const fcp = paint.find((entry) => entry.name === "first-contentful-paint"); return { lcp: null, fcp: fcp ? Math.round(fcp.startTime) : null, ttfb: nav.responseStart ? Math.round(nav.responseStart) : null }; })()`,
        { timeoutMs: 5_000 },
      );
      const shot = await page.screenshot({ timeoutMs: 20_000 });
      const file = path.join(outDir, `ref-${slugForTarget(target.url)}-${viewport.width}x${viewport.height}.png`);
      fs.writeFileSync(file, Buffer.from(shot.base64, "base64"));
      return { metrics, timing, file, finalUrl: navigation.finalUrl };
    });
    rows.push({
      url: target.url,
      finalUrl: data.finalUrl,
      date: new Date().toISOString().slice(0, 10),
      viewport: `${viewport.width}x${viewport.height}`,
      metrics: {
        container: data.metrics?.containerWidth ?? 0,
        maxWidth: data.metrics?.maxWidth ?? "",
        h1: data.metrics?.h1 ?? 0,
        h2: data.metrics?.h2 ?? 0,
        sectionPadding: data.metrics?.sectionPaddingTop ?? 0,
        fcp: data.timing?.fcp ?? null,
        ttfb: data.timing?.ttfb ?? null,
      },
      screenshot: path.relative(cwd, data.file),
    });
  }
  const referencesFile = path.join(cwd, ".dsh", "design", "references.json");
  fs.mkdirSync(path.dirname(referencesFile), { recursive: true });
  let existing = [];
  try {
    existing = JSON.parse(fs.readFileSync(referencesFile, "utf8"));
  } catch {
    existing = [];
  }
  const merged = [...existing.filter((item) => !rows.some((row) => row.url === item.url)), ...rows];
  fs.writeFileSync(referencesFile, `${JSON.stringify(merged, null, 2)}\n`, "utf8");
  /* Feed the mission too: G1 checks measured reference cards there. */
  try {
    const { readMission, writeMission } = await import("../dsh-quality-pipeline/lib/store.js");
    const mission = readMission(cwd);
    if (mission) {
      mission.design = mission.design ?? { brief: null, variants: [], references: [] };
      mission.design.references = merged.slice(0, 10);
      writeMission(cwd, mission);
    }
  } catch {
    /* the pipeline plugin may be disabled: the file alone is still useful */
  }
  const lines = [
    `browser_qa benchmark: ${rows.length} референсов @ ${viewport.width}x${viewport.height}`,
    "| контейнер | h1 | h2 | паддинг | FCP |",
    "|---|---|---|---|---|",
    ...rows.map((row) => `| ${row.metrics.container} | ${row.metrics.h1} | ${row.metrics.h2} | ${row.metrics.sectionPadding} | ${row.metrics.fcp ?? "—"} |`),
    ...rows.map((row) => `  ${row.url} → ${row.screenshot}`),
    `Файл: ${referencesFile}`,
    "Итог: PASS — референсы измерены, карточки записаны (G1 принимает их как evidence).",
  ];
  return { ok: true, action: "benchmark", references: merged, file: referencesFile, text: lines.join("\n") };
}

/* ------------------------------------------------------------------ */
/* report                                                              */
/* ------------------------------------------------------------------ */

export async function runReport(options, deps) {
  const { auditPages, runA11y, runDesign, runContent, runTokens } = deps;
  const target = normalizeTarget(options.target ?? options.url, { cwd: options.cwd ?? process.cwd() });
  const cwd = options.cwd ?? process.cwd();
  const outDir = resolveOutDir(options.outDir ?? path.join(".dsh", "browser-qa"), cwd);
  fs.mkdirSync(outDir, { recursive: true });
  const [audit, a11y, design, content, tokens] = await Promise.all([
    auditPages({ target: target.url, matrix: "full", outDir, screenshots: true, cwd }),
    runA11y({ target: target.url, focusLimit: 6, cwd }),
    runDesign({ target: target.url, cwd }),
    runContent({ target: target.url, cwd }),
    runTokens({ target: target.url, cwd }),
  ]);
  const sections = [
    ["Аудит", audit.summary ? `overflow ${audit.summary.widthsWithOverflow}/${audit.summary.widthsChecked} · console ${audit.summary.consoleErrors} · markup ${audit.summary.markupIssues} · matrix ${audit.summary.matrixComplete ? "4/4" : "неполная"}` : "нет данных", audit.summary?.widthsWithOverflow === 0 && audit.summary?.matrixComplete === true],
    ["Доступность", `serious ${a11y.counts?.serious ?? 0} · moderate ${a11y.counts?.moderate ?? 0} · фокус невидим ${a11y.focusInvisible ?? 0}`, a11y.ok === true],
    ["Дизайн-система", `дублей ${design.stats?.duplicates ?? 0} · ритм-выбросов ${design.stats?.rhythmOutliers ?? 0} · магических px ${design.stats?.magicValues ?? 0}`, design.ok === true],
    ["Контент", `serious ${content.counts?.serious ?? 0} · изображений ${content.stats?.images ?? 0}`, content.ok === true],
    ["Палитра", `пар ${tokens.pairs?.length ?? 0} · ниже нормы ${tokens.failures?.length ?? 0}`, tokens.ok === true],
  ];
  const shots = (audit.reports ?? []).filter((report) => report.screenshot?.file).map((report) => `${report.width}px — ${path.relative(cwd, report.screenshot.file)}`);
  const ok = sections.every(([, , pass]) => pass === true);
  const markdown = [
    `# Design QA — ${target.url}`,
    "",
    `Сгенерировано: ${new Date().toISOString()} · браузер ${audit.chrome?.version ?? ""}`,
    "",
    "| Проверка | Результат | Вердикт |",
    "|---|---|---|",
    ...sections.map(([name, result, pass]) => `| ${name} | ${result} | ${pass ? "PASS" : "FAIL"} |`),
    "",
    "## Скриншоты",
    ...shots.map((line) => `- ${line}`),
    "",
    "## Что чинить",
    ...[
      ...(a11y.issues ?? []).slice(0, 8).map((issue) => `- a11y ${issue.rule}: ${issue.detail} [${issue.node}]`),
      ...(design.issues ?? []).slice(0, 8).map((issue) => `- design ${issue.rule}: ${issue.detail} [${issue.node}]`),
      ...(content.issues ?? []).slice(0, 8).map((issue) => `- content ${issue.rule}: ${issue.detail} [${issue.node}]`),
      ...(tokens.failures ?? []).map((row) => `- tokens ${row.fg} на ${row.bg}: ${row.ratio}:1`),
    ],
    "",
    ok ? "**Итог: PASS**" : "**Итог: FAIL** — есть открытые пункты",
    "",
  ].join("\n");
  const file = path.join(cwd, "docs", "design-qa.md");
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, markdown, "utf8");
  return {
    ok,
    action: "report",
    file,
    sections: sections.map(([name, result, pass]) => ({ name, result, pass })),
    text: `browser_qa report: ${target.url}\n${sections.map(([name, result, pass]) => ` ${pass ? "PASS" : "FAIL"} ${name}: ${result}`).join("\n")}\nОтчёт: ${file}\n${ok ? "Итог: PASS" : "Итог: FAIL"}`,
  };
}

/** Attach "what we take" to a measured reference card; G1 requires it. */
export function annotateReference(cwd, url, take) {
  const text = String(take ?? "").replace(/\s+/gu, " ").trim();
  if (text.length < 3) return { ok: false, error: "take is too short" };
  const file = path.join(cwd, ".dsh", "design", "references.json");
  let cards = [];
  try {
    cards = JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    cards = [];
  }
  const target = cards.find((card) => card.url === url || (card.finalUrl || "") === url);
  if (!target) {
    return { ok: false, error: "reference not found", text: `Референс не найден: ${url}. Сначала browser_qa action=benchmark urls=[…]` };
  }
  target.take = text;
  target.annotatedAt = new Date().toISOString().slice(0, 10);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(cards, null, 2)}\n`, "utf8");
  return { ok: true, file, card: target, text: `Карточка ${url}: «что берём» = ${text}` };
}
