#!/usr/bin/env node
/**
 * capture.mjs — скриншоты страниц для визуального QA.
 *
 * Подключается к уже запущенному headless Chrome по CDP (по умолчанию
 * http://127.0.0.1:9333, можно переопределить --cdp / CDP_URL). Если CDP
 * недоступен — сам запускает chromium из ms-playwright и подключается к нему.
 *
 * Usage:
 *   node capture.mjs <путь-к-html|url> --name <name> [--out <dir>]
 *       [--viewports desktop,tablet,mobile] [--themes light,dark] [--full]
 *       [--selector <css>] [--dpr 1] [--preset aurora] [--serve] [--json]
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs, csv, safeFileName, UsageError, printHelpAndExit } from './lib/args.mjs';
import {
  connectChrome,
  disposeChrome,
  resolveTarget,
  startStaticServer,
  openPage,
  closePage,
  gotoPage,
  wireDiagnostics,
  addThemeInitScript,
  preparePage,
  waitForFonts,
  parseViewportList,
  parseThemeList,
} from './lib/browser.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const WORKSPACE = path.resolve(HERE, '..', '..');
const DEFAULT_OUT = path.join(WORKSPACE, 'tmp', 'qa-artifacts');

const HELP = `
capture.mjs — PNG-скриншоты страницы в разных viewport и темах через headless Chrome (CDP).

Использование:
  node tools/design-qa/capture.mjs <путь-к-html|url> --name <name> [опции]

Опции:
  --name <name>        Имя префикса файлов (по умолчанию — имя html-файла)
  --out <dir>          Куда складывать PNG и shots.json (по умолчанию tmp/qa-artifacts)
  --viewports <list>   desktop,tablet,mobile или <ширина>x<высота> (по умолчанию все три)
  --themes <list>      light,dark (по умолчанию обе)
  --full / --no-full   Полная страница (по умолчанию включено; --no-full — только видимая часть)
  --selector <css>     Снимать только первый элемент, подходящий под CSS-селектор
  --dpr <n>            devicePixelRatio, 1..4 (по умолчанию 1)
  --preset <id>        Выставить data-preset на <html> (aurora|graphite|editorial|warm|swiss)
  --serve              Отдавать страницу по http://127.0.0.1 (нужно для <script type="module">)
  --cdp <url>          CDP-эндпоинт (по умолчанию env CDP_URL или http://127.0.0.1:9333)
  --timeout <ms>       Таймаут загрузки страницы (по умолчанию 30000)
  --json               Печатать манифест в stdout как JSON (логи — в stderr)
  -h, --help           Эта справка

Примеры:
  node tools/design-qa/capture.mjs projects/design-kit/showcase.html --name showcase
  node tools/design-qa/capture.mjs tools/design-qa/fixtures/test.html --viewports mobile --themes dark
  node tools/design-qa/capture.mjs projects/design-kit/pages/dashboard.html --name dashboard --selector "main"

Коды выхода: 0 — все скриншоты сняты, 1 — ошибка/частичный сбой (см. shots.json).
`;

async function main() {
  const args = parseArgs(process.argv.slice(2), {
    booleans: ['help', 'json', 'full', 'serve', 'motion', 'quiet'],
    values: ['name', 'out', 'viewports', 'themes', 'selector', 'dpr', 'preset', 'cdp', 'timeout'],
    aliases: { h: 'help' },
    defaults: {
      help: false,
      json: false,
      full: true,
      serve: false,
      motion: false,
      quiet: false,
      name: undefined,
      out: undefined,
      viewports: 'desktop,tablet,mobile',
      themes: 'light,dark',
      selector: undefined,
      dpr: '1',
      preset: undefined,
      cdp: undefined,
      timeout: '30000',
    },
  });

  if (args.help) printHelpAndExit(HELP);
  const log = args.json ? (...a) => console.error(...a) : (...a) => console.log(...a);

  const target = args._[0];
  if (!target) throw new UsageError('Не указан путь к HTML-файлу или URL (см. --help)');

  const viewports = parseViewportList(args.viewports);
  const themes = parseThemeList(args.themes);
  const dpr = parseNumber(args.dpr, '--dpr', 1, 4);
  const timeout = parseNumber(args.timeout, '--timeout', 1000, 180_000);
  const selector = args.selector ? String(args.selector) : null;
  const preset = args.preset ? String(args.preset) : null;
  const reducedMotion = args.motion ? 'no-preference' : 'reduce';

  const resolved = resolveTarget(String(target), { serve: args.serve });
  const name = safeFileName(args.name || defaultName(resolved), 'page');
  const outDir = path.resolve(process.cwd(), args.out || DEFAULT_OUT);
  fs.mkdirSync(outDir, { recursive: true });

  const startedAt = new Date();
  const t0 = Date.now();
  log(`[capture] ${resolved.source}`);
  log(`[capture] имя: ${name}; viewports: ${viewports.map((v) => `${v.id}(${v.width}x${v.height})`).join(', ')}; темы: ${themes.join(', ')}; dpr: ${dpr}`);
  log(`[capture] каталог: ${outDir}`);

  let conn = null;
  let server = null;
  const manifest = {
    tool: 'design-qa/capture',
    version: 1,
    name,
    source: resolved.source,
    url: resolved.url,
    targetKind: resolved.kind,
    startedAt: startedAt.toISOString(),
    finishedAt: null,
    durationMs: null,
    browser: null,
    options: {
      viewports: viewports.map((v) => ({ id: v.id, width: v.width, height: v.height })),
      themes,
      fullPage: selector ? false : Boolean(args.full),
      selector,
      dpr,
      preset,
      reducedMotion,
      serve: Boolean(args.serve),
    },
    shots: [],
    consoleErrors: [],
    pageErrors: [],
    failedRequests: [],
    totals: null,
    ok: false,
  };

  try {
    conn = await connectChrome({ cdpUrl: args.cdp || undefined, log });
    manifest.browser = {
      endpoint: conn.endpoint,
      launched: conn.launched,
      browser: conn.version?.Browser || conn.version?.browser || null,
    };
    log(`[capture] браузер: ${manifest.browser.browser || '?'} (${conn.launched ? 'запущен fallback' : 'CDP ' + conn.endpoint})`);

    if (args.serve) {
      if (!resolved.abs) throw new UsageError('--serve поддерживается только для локальных html-файлов');
      server = await startStaticServer(process.cwd());
      const rel = path.relative(process.cwd(), resolved.abs).split(path.sep).join('/');
      resolved.url = `${server.origin}/${rel}`;
      manifest.url = resolved.url;
      log(`[capture] локальный сервер: ${server.origin}`);
    }

    for (const vp of viewports) {
      for (const theme of themes) {
        const shot = {
          id: `${vp.id}-${theme}`,
          viewport: vp.id,
          width: vp.width,
          height: vp.height,
          theme,
          dpr,
          fullPage: selector ? false : Boolean(args.full),
          selector: selector || null,
          file: `${name}-${vp.id}-${theme}.png`,
          path: path.join(outDir, `${name}-${vp.id}-${theme}.png`),
          bytes: 0,
          widthPx: 0,
          heightPx: 0,
          page: null,
          fonts: null,
          consoleErrors: [],
          pageErrors: [],
          failedRequests: [],
          error: null,
          elapsedMs: 0,
        };
        const ts = Date.now();
        try {
          const handle = await openPage(conn.browser, { viewport: vp, dpr, theme, reducedMotion });
          const page = handle.page;
          const diag = wireDiagnostics(page);
          try {
            await addThemeInitScript(page, { theme, preset });
            await gotoPage(page, resolved.url, { timeout });
            const pageMetrics = await preparePage(page, { theme, preset, animations: true, scroll: true });
            const fonts = await waitForFonts(page);
            await takeScreenshot(page, shot, { selector, fullPage: shot.fullPage });
            const stat = fs.statSync(shot.path);
            shot.bytes = stat.size;
            shot.page = pageMetrics;
            shot.fonts = { status: fonts.status, size: fonts.size };
          } finally {
            shot.consoleErrors = diag.consoleErrors.slice();
            shot.pageErrors = diag.pageErrors.slice();
            shot.failedRequests = diag.failedRequests.slice();
            await closePage(handle);
          }
        } catch (err) {
          shot.error = err?.isUsageError ? err.message : `${err?.name || 'Error'}: ${err?.message || err}`;
          log(`[capture] ✖ ${shot.id}: ${shot.error}`);
        }
        shot.elapsedMs = Date.now() - ts;
        manifest.shots.push(shot);
        manifest.consoleErrors.push(...shot.consoleErrors.map((e) => ({ shot: shot.id, ...e })));
        manifest.pageErrors.push(...shot.pageErrors.map((e) => ({ shot: shot.id, ...e })));
        manifest.failedRequests.push(...shot.failedRequests.map((e) => ({ shot: shot.id, ...e })));

        if (!shot.error) {
          const kb = (shot.bytes / 1024).toFixed(1);
          const dims = shot.widthPx && shot.heightPx ? `${shot.widthPx}×${shot.heightPx}px` : '?';
          log(`[capture] ✔ ${shot.id}: ${dims}, ${kb} КБ → ${path.relative(process.cwd(), shot.path)}`);
        }
      }
    }
  } catch (err) {
    manifest.fatalError = err?.message || String(err);
    log(`[capture] ОШИБКА: ${manifest.fatalError}`);
  } finally {
    if (server) await server.close().catch(() => {});
    if (conn) await disposeChrome(conn);
  }

  manifest.finishedAt = new Date().toISOString();
  manifest.durationMs = Date.now() - t0;
  const okCount = manifest.shots.filter((s) => !s.error).length;
  manifest.totals = {
    shots: manifest.shots.length,
    ok: okCount,
    failed: manifest.shots.length - okCount,
    consoleErrors: manifest.consoleErrors.length,
    pageErrors: manifest.pageErrors.length,
    failedRequests: manifest.failedRequests.length,
  };
  manifest.ok = !manifest.fatalError && manifest.shots.length > 0 && manifest.totals.failed === 0;

  const manifestPath = path.join(outDir, 'shots.json');
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2), 'utf8');
  // Персональная копия на случай параллельных прогонов (shots.json перезаписывается каждым запуском).
  const perRunPath = path.join(outDir, `${name}-shots.json`);
  fs.writeFileSync(perRunPath, JSON.stringify(manifest, null, 2), 'utf8');
  log(
    `[capture] итог: ${okCount}/${manifest.shots.length} скриншотов, ошибок консоли ${manifest.totals.consoleErrors}, ` +
      `pageerror ${manifest.totals.pageErrors}, сбоев сети ${manifest.totals.failedRequests}`,
  );
  log(`[capture] манифест: ${manifestPath} (копия: ${perRunPath})`);

  if (args.json) process.stdout.write(JSON.stringify(manifest, null, 2) + '\n');
  process.exitCode = manifest.ok ? 0 : 1;
}

function parseNumber(raw, option, min, max) {
  const n = Number(raw);
  if (!Number.isFinite(n) || n < min || n > max) {
    throw new UsageError(`${option}: ожидается число ${min}..${max}, получено «${raw}»`);
  }
  return n;
}

function defaultName(resolved) {
  if (resolved.abs) return path.basename(resolved.abs, path.extname(resolved.abs));
  try {
    const u = new URL(resolved.url);
    const last = u.pathname.split('/').filter(Boolean).pop() || 'page';
    return path.basename(last, path.extname(last));
  } catch {
    return 'page';
  }
}

/**
 * Скриншот с деградацией при слишком высокой странице:
 * обычный fullPage -> fullPage со scale:'css' -> только viewport.
 */
async function takeScreenshot(page, shot, { selector, fullPage }) {
  const base = { path: shot.path, animations: 'disabled', caret: 'hide', type: 'png' };
  if (selector) {
    const locator = page.locator(selector).first();
    const count = await page.locator(selector).count();
    if (!count) throw new UsageError(`Селектор не найден: ${selector}`);
    await locator.scrollIntoViewIfNeeded().catch(() => {});
    await page.waitForTimeout(120);
    await locator.screenshot({ ...base, scale: 'device' });
    await measurePng(shot);
    return;
  }
  try {
    await page.screenshot({ ...base, fullPage, scale: 'device' });
  } catch (err) {
    // Очень длинная страница при dpr>1 может не поместиться в лимит CDP.
    try {
      await page.screenshot({ ...base, fullPage, scale: 'css' });
      shot.note = 'scale=css (страница слишком высокая для device-масштаба)';
    } catch (err2) {
      try {
        await page.screenshot({ ...base, fullPage: false, scale: 'device' });
        shot.note = `только видимая часть: ${err?.message || err2?.message || 'fullPage не удался'}`;
      } catch {
        throw err2;
      }
    }
  }
  await measurePng(shot);
}

/** Размер PNG из заголовка IHDR — без зависимостей. */
async function measurePng(shot) {
  const buf = fs.readFileSync(shot.path);
  if (buf.length >= 24 && buf.toString('ascii', 12, 16) === 'IHDR') {
    shot.widthPx = buf.readUInt32BE(16);
    shot.heightPx = buf.readUInt32BE(20);
  }
  shot.bytes = buf.length;
}

main().catch((err) => {
  if (err?.isUsageError) {
    console.error(`[capture] ${err.message}`);
    console.error('[capture] подсказка: запустите node tools/design-qa/capture.mjs --help');
    process.exitCode = 1;
    return;
  }
  console.error('[capture] НЕОЖИДАННАЯ ОШИБКА:', err);
  process.exitCode = 1;
});
