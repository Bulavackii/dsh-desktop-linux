/**
 * dsh-browser-qa — headless-Chrome quality checks for DSH agents.
 *
 * One tool, seven actions:
 *   status   — detect Chrome/Edge and report its path/version;
 *   shot     — open a URL or local HTML file, set a viewport, save a PNG;
 *   audit    — at responsive widths measure horizontal overflow, list the
 *              overflowing elements and console errors, optionally save PNGs;
 *   interact — run a click/fill/expect scenario and catch covered controls;
 *   a11y     — accessibility checks (names, labels, contrast, tap targets,
 *              focus visibility) without axe-core;
 *   perf     — LCP/INP/CLS/FCP/TTFB against the web.dev budget;
 *   probe    — crawl internal links and empty sections for 404 and dead hrefs.
 *
 * Everything is Node-built-ins only: the DevTools protocol is spoken over the
 * WebSocket client built into Node 22+/24, so there is no Playwright dependency.
 */
import { runA11y, runCompare, runDesign, runFlow, runLocate, runPerf, runProbe } from "./lib/extras.js";
import { annotateReference, appendRule, runBenchmark, runConsistency, runContent, runReport, runStates, runTokens } from "./lib/design-more.js";
import { auditPages, captureShot, statusReport } from "./lib/pages.js";
import fs from "node:fs";
import path from "node:path";
import { createUiGate } from "./lib/ui-gate.js";
import { toLossless } from "./lib/lossless.js";
import { errorMessage, normalizeViewport, parseTimeout, parseWidths } from "./lib/qa.js";

export const inject = ["tools"];

const TOOL_NAME = "browser_qa";
const TOOL_TIMEOUT_MS = 240_000;
const MAX_RENDER_CHARS = 24_000;

function sessionCwd(exec) {
  const cwd = exec?.agent?.session?.header?.cwd;
  return typeof cwd === "string" && cwd.length > 0 ? cwd : process.cwd();
}

function sessionSignal(exec) {
  const signal = exec?.signal ?? exec?.abortSignal;
  return signal && typeof signal.addEventListener === "function" ? signal : undefined;
}

function failure(prefix, error) {
  const message = errorMessage(error);
  const result = { ok: false, error: message, text: message.startsWith(prefix) ? message : `${prefix}: ${message}` };
  if (error && typeof error.code === "string") result.code = error.code;
  if (error && Array.isArray(error.candidates)) result.candidates = error.candidates;
  return result;
}

function missingUrl(action) {
  return {
    ok: false,
    error: "url is required",
    text: `browser_qa ${action}: нужен параметр url — http(s)-адрес, file:// или путь к локальному HTML-файлу`,
  };
}

function makeToolDefinition() {
  return {
    name: TOOL_NAME,
    description:
      "Headless-Chrome quality checks without Playwright. status: detect Chrome and its version. shot: open an http(s) URL or local HTML file, set the viewport, save a PNG and return its path/size. audit: load the page at responsive viewports (matrix 'full' = phone 390x844 and 844x390, tablet 768x1024 and 1024x768, desktop 1440x900; default 390/768/1440) and report horizontal overflow (documentElement.scrollWidth vs clientWidth), the overflowing elements, per-viewport device labels, console errors, markup/accessibility issues (missing alt, unlabeled fields, nameless links/buttons, duplicate ids, heading order, lang/title/viewport, positive tabindex), and optionally one PNG per viewport (pass outDir). interact: run a scenario of click/fill/press/wait/expect/eval/shot/reload steps at one viewport — a click fails when the element is missing, invisible, disabled or covered by another element (the classic dead zone), so a green audit plus a broken menu can no longer happen. a11y: check accessible names, form labels, heading order, duplicate ids, contrast, tap targets (WCAG 2.2 AA 2.5.8 = 24px, 44px reported as advisory), zoom locks, aria-hidden focusables and focus visibility/obscuring for up to focusLimit elements. perf: LCP/INP/CLS/FCP/TTFB plus requests and bytes against the web.dev budget (LCP 2500 ms, INP 200 ms, CLS 0.1). probe: crawl same-origin links and sections, report 404/410, empty hrefs and sections without links. Uses the Chrome DevTools protocol over a temporary profile; no external network calls beyond the page itself.",
    parameters: {
      type: "object",
      additionalProperties: false,
      properties: {
        action: {
          type: "string",
          enum: ["shot", "audit", "status", "interact", "a11y", "perf", "probe", "design", "locate", "compare", "tokens", "consistency", "content", "states", "rule", "rules", "report", "visual", "benchmark", "reference"],
          description: "shot: one viewport PNG | audit: overflow/console report at responsive widths | interact: scenario steps | a11y: accessibility report | perf: LCP/INP/CLS | probe: link crawl | design: rhythm, duplicate selectors, layers, type scale | report: text design QA report | visual: text-only visual brief for models without image input | rule: append owner design rule | rules: list owner design rules | status: Chrome path/version",
        },
        url: {
          type: "string",
          description: "http(s) URL, file:// URL or local HTML file path (relative paths resolve from the Session cwd).",
        },
        width: { type: "integer", description: "Viewport width for shot, in CSS px (default 1440, range 200..3840)." },
        height: { type: "integer", description: "Viewport height, in CSS px (default 900, range 200..2160)." },
        widths: {
          type: "array",
          items: { type: "integer" },
          description: "Audit widths in CSS px (default [390, 768, 1440], at most 6 values).",
        },
        matrix: {
          type: "string",
          enum: ["default", "full"],
          description:
            "audit: 'full' covers the responsive matrix — phone 390x844 and 844x390, tablet 768x1024 and 1024x768, desktop 1440x900. Use it for any UI change.",
        },
        viewports: {
          type: "array",
          maxItems: 6,
          description: "audit: explicit {width, height} pairs; overrides widths and matrix (at most 6).",
          items: {
            type: "object",
            additionalProperties: false,
            required: ["width", "height"],
            properties: {
              width: { type: "integer" },
              height: { type: "integer" },
              label: { type: "string" },
            },
          },
        },
        outDir: {
          type: "string",
          description:
            "Directory for PNGs. shot default: <cwd>/.dsh/browser-qa. audit saves one PNG per width only when outDir is given.",
        },
        fullPage: { type: "boolean", description: "Capture the full page instead of the viewport (height capped at 16384 px)." },
        timeoutMs: { type: "integer", description: "Page load timeout per width in ms (default 30000, range 3000..120000)." },
        steps: {
          type: "array",
          maxItems: 40,
          description:
            "interact: scenario steps. {type:'click', selector}, {type:'fill', selector, value}, {type:'press', key}, {type:'wait', ms}, {type:'expect', selector, visible?, text?, count?, enabled?}, {type:'eval', code}, {type:'shot', name?, fullPage?}, {type:'reload'}.",
          items: {
            type: "object",
            additionalProperties: true,
            required: ["type"],
            properties: {
              type: { type: "string", enum: ["click", "fill", "press", "wait", "expect", "eval", "shot", "reload"] },
              selector: { type: "string" },
              value: { type: "string" },
              key: { type: "string" },
              ms: { type: "integer" },
              text: { type: "string" },
              count: { type: "integer" },
              visible: { type: "boolean" },
              enabled: { type: "boolean" },
              code: { type: "string" },
              name: { type: "string" },
              fullPage: { type: "boolean" },
            },
          },
        },
        focusLimit: { type: "integer", description: "a11y: how many focusable elements to walk for focus visibility (default 12, 0 disables)." },
        maxLinks: { type: "integer", description: "probe: how many links to check (default 40, max 80)." },
        internalOnly: { type: "boolean", description: "probe: check only same-origin links (default true)." },
        text: { type: "string", description: "locate: visible text of the element to find (e.g. «Записаться на приём»)." },
        index: { type: "integer", description: "locate: which match to take when the text repeats (default 0)." },
        scope: { type: "string", description: "locate: CSS selector to limit the search (default body)." },
        baselineDir: { type: "string", description: "compare: folder for baselines (default .dsh/browser-qa/baseline)." },
        threshold: { type: "number", description: "compare: allowed share of changed pixels (default 0.002 = 0.2 %)." },
        update: { type: "boolean", description: "compare: write the current screenshot as the new baseline." },
        urls: { type: "array", items: { type: "string" }, maxItems: 8, description: "consistency: 2+ page URLs to compare (container width, headings, paddings)." },
        rule: { type: "string", description: "rule: owner design rule text to append to .dsh/rules/design.md." },
        take: { type: "string", description: "reference: what exactly we take from this reference (grid, type, states)." },
      },
      required: ["action"],
    },
    timeoutMs: TOOL_TIMEOUT_MS,
    output: {
      schema: { type: "object", additionalProperties: true },
      render(_args, value) {
        const text =
          value !== null && typeof value === "object" && typeof value.text === "string"
            ? value.text
            : JSON.stringify(value);
        return [{ type: "text", text: text.length <= MAX_RENDER_CHARS ? text : `${text.slice(0, MAX_RENDER_CHARS)}\n…` }];
      },
    },
    async execute(args, exec) {
      const action = String(args?.action ?? "").trim().toLowerCase();
      const cwd = sessionCwd(exec);
      const signal = sessionSignal(exec);
      try {
        if (action === "status") {
          const status = await statusReport({ cwd });
          if (status.ok !== true) {
            status.error = status.chrome?.probeError ?? "Chrome is not available";
          }
          return status;
        }
        if (action === "shot") {
          if (typeof args?.url !== "string" || args.url.trim().length === 0) return missingUrl("shot");
          const viewport = normalizeViewport(args);
          return await captureShot({
            target: args.url,
            width: viewport.width,
            height: viewport.height,
            fullPage: args?.fullPage === true,
            outDir: args?.outDir,
            timeoutMs: parseTimeout(args?.timeoutMs),
            cwd,
            signal,
          });
        }
        if (action === "audit") {
          if (typeof args?.url !== "string" || args.url.trim().length === 0) return missingUrl("audit");
          const widths = parseWidths(args?.widths);
          const viewport = normalizeViewport(args);
          const hasOutDir = typeof args?.outDir === "string" && args.outDir.trim().length > 0;
          return await auditPages({
            target: args.url,
            widths,
            matrix: args?.matrix,
            viewports: args?.viewports,
            height: viewport.height,
            fullPage: args?.fullPage === true,
            outDir: hasOutDir ? args.outDir : null,
            screenshots: hasOutDir,
            timeoutMs: parseTimeout(args?.timeoutMs),
            cwd,
            signal,
          });
        }
        if (action === "interact") {
          if (typeof args?.url !== "string" || args.url.trim().length === 0) return missingUrl("interact");
          if (!Array.isArray(args?.steps) || args.steps.length === 0) {
            return { ok: false, error: "steps are required", text: "browser_qa interact: нужен массив steps (click/fill/press/wait/expect/eval/shot/reload)" };
          }
          const viewport = normalizeViewport(args);
          return await runFlow({
            target: args.url,
            width: viewport.width,
            height: viewport.height,
            steps: args.steps,
            outDir: args?.outDir,
            timeoutMs: parseTimeout(args?.timeoutMs),
            cwd,
            signal,
          });
        }
        if (action === "a11y") {
          if (typeof args?.url !== "string" || args.url.trim().length === 0) return missingUrl("a11y");
          const viewport = normalizeViewport(args);
          return await runA11y({
            target: args.url,
            width: viewport.width,
            height: viewport.height,
            focusLimit: args?.focusLimit,
            timeoutMs: parseTimeout(args?.timeoutMs),
            cwd,
            signal,
          });
        }
        if (action === "perf") {
          if (typeof args?.url !== "string" || args.url.trim().length === 0) return missingUrl("perf");
          const viewport = normalizeViewport(args);
          return await runPerf({
            target: args.url,
            width: viewport.width,
            height: viewport.height,
            timeoutMs: parseTimeout(args?.timeoutMs),
            cwd,
            signal,
          });
        }
        if (action === "probe") {
          if (typeof args?.url !== "string" || args.url.trim().length === 0) return missingUrl("probe");
          return await runProbe({
            target: args.url,
            maxLinks: args?.maxLinks,
            internalOnly: args?.internalOnly !== false,
            timeoutMs: parseTimeout(args?.timeoutMs),
            cwd,
            signal,
          });
        }
        if (action === "design") {
          if (typeof args?.url !== "string" || args.url.trim().length === 0) return missingUrl("design");
          const viewport = normalizeViewport(args);
          return await runDesign({
            target: args.url,
            width: viewport.width,
            height: viewport.height,
            timeoutMs: parseTimeout(args?.timeoutMs),
            cwd,
            signal,
          });
        }
        if (action === "locate") {
          if (typeof args?.url !== "string" || args.url.trim().length === 0) return missingUrl("locate");
          if (typeof args?.text !== "string" || args.text.trim().length === 0) {
            return { ok: false, error: "text is required", text: "browser_qa locate: нужен text — видимый текст элемента («Записаться на приём»)" };
          }
          const viewport = normalizeViewport(args);
          return await runLocate({
            target: args.url,
            width: viewport.width,
            height: viewport.height,
            text: args.text,
            index: args?.index,
            scope: args?.scope,
            outDir: args?.outDir,
            timeoutMs: parseTimeout(args?.timeoutMs),
            cwd,
            signal,
          });
        }
        if (action === "compare") {
          if (typeof args?.url !== "string" || args.url.trim().length === 0) return missingUrl("compare");
          const viewport = normalizeViewport(args);
          return await runCompare({
            target: args.url,
            width: viewport.width,
            height: viewport.height,
            fullPage: args?.fullPage === true,
            baselineDir: args?.baselineDir,
            outDir: args?.outDir,
            threshold: args?.threshold,
            update: args?.update === true,
            timeoutMs: parseTimeout(args?.timeoutMs),
            cwd,
            signal,
          });
        }
        if (action === "reference") {
          if (typeof args?.url !== "string" || typeof args?.take !== "string") {
            return { ok: false, error: "url and take are required", text: 'browser_qa reference: нужен url и take="что берём из референса"' };
          }
          return annotateReference(cwd, args.url, args.take);
        }
        if (action === "benchmark") {
          const urls = Array.isArray(args?.urls) ? args.urls : [];
          if (urls.length === 0) return { ok: false, error: "urls are required", text: "browser_qa benchmark: нужен urls=[…] с 2–6 референсами" };
          const viewport = normalizeViewport(args);
          return await runBenchmark({ urls, width: viewport.width, height: viewport.height, outDir: args?.outDir, timeoutMs: parseTimeout(args?.timeoutMs), cwd, signal });
        }
        if (action === "tokens") {
          if (typeof args?.url !== "string" || args.url.trim().length === 0) return missingUrl("tokens");
          const viewport = normalizeViewport(args);
          return await runTokens({ target: args.url, width: viewport.width, height: viewport.height, timeoutMs: parseTimeout(args?.timeoutMs), cwd, signal });
        }
        if (action === "consistency") {
          const urls = Array.isArray(args?.urls) ? args.urls : [];
          if (urls.length < 2) {
            return { ok: false, error: "urls are required", text: "browser_qa consistency: нужен массив urls (2+ страницы одного типа)" };
          }
          const viewport = normalizeViewport(args);
          return await runConsistency({ urls, width: viewport.width, height: viewport.height, timeoutMs: parseTimeout(args?.timeoutMs), cwd, signal });
        }
        if (action === "content") {
          if (typeof args?.url !== "string" || args.url.trim().length === 0) return missingUrl("content");
          const viewport = normalizeViewport(args);
          return await runContent({ target: args.url, width: viewport.width, height: viewport.height, timeoutMs: parseTimeout(args?.timeoutMs), cwd, signal });
        }
        if (action === "states") {
          if (typeof args?.url !== "string" || args.url.trim().length === 0) return missingUrl("states");
          const viewport = normalizeViewport(args);
          return await runStates({ target: args.url, width: viewport.width, height: viewport.height, timeoutMs: parseTimeout(args?.timeoutMs), cwd, signal });
        }
        if (action === "rule") {
          if (typeof args?.rule !== "string" || args.rule.trim().length === 0) {
            return { ok: false, error: "rule is required", text: "browser_qa rule: нужен текст правила, например rule=\"плитки в ряду одного цвета\"" };
          }
          return appendRule(cwd, args.rule);
        }
        if (action === "visual") {
          if (typeof args?.url !== "string" || args.url.trim().length === 0) return missingUrl("visual");
          const result = await runReport(
            { target: args.url, outDir: args?.outDir, timeoutMs: parseTimeout(args?.timeoutMs), cwd },
            { auditPages, runA11y, runDesign, runContent, runTokens },
          );
          const prefix = "Текстовый visual-brief (без чтения картинки моделью): используйте геометрию, шрифты, цвета и a11y из отчёта; скриншоты — только для человека.";
          return { ...result, text: `${prefix}\n\n${result?.text ?? ""}`, visualBrief: true };
        }
        if (action === "rules") {
          const file = path.join(cwd, ".dsh", "rules", "design.md");
          let content = "";
          try { content = fs.readFileSync(file, "utf8"); } catch { content = ""; }
          return {
            ok: true,
            path: file,
            text: content.trim().length > 0
              ? `Правила дизайна проекта (${file}):\n\n${content.trim()}`
              : `Правил дизайна пока нет. Добавить: browser_qa action=rule rule="…" (файл ${file}).`,
          };
        }
        if (action === "report") {
          if (typeof args?.url !== "string" || args.url.trim().length === 0) return missingUrl("report");
          return await runReport(
            { target: args.url, outDir: args?.outDir, timeoutMs: parseTimeout(args?.timeoutMs), cwd },
            { auditPages, runA11y, runDesign, runContent, runTokens },
          );
        }
        return {
          ok: false,
          error: `unknown action: ${action || "(empty)"}`,
          text: `browser_qa: неизвестное действие «${action || "(пусто)"}». Доступно: shot, audit, interact, a11y, perf, probe, design, locate, compare, tokens, consistency, content, states, rule, report, status.`,
        };
      } catch (error) {
        return failure("browser_qa", error);
      }
    },
  };
}

export function apply(ctx) {
  const tool = makeToolDefinition();
  const register = () => ctx.tools.register(tool);
  if (typeof ctx.effect === "function") {
    ctx.effect(register, "dsh-browser-qa: tool");
  } else {
    register();
  }
  try {
    const gate = createUiGate(ctx);
    if (typeof ctx.effect === "function") ctx.effect(() => () => gate.dispose(), "dsh-browser-qa: ui gate");
  } catch (error) {
    ctx.logger?.warn?.(`[browser-qa] ui gate skipped: ${errorMessage(error)}`);
  }
  ctx.logger?.info?.("[browser-qa] tool ready");
}
