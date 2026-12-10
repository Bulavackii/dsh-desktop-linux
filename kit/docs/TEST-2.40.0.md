# DSH Desktop Kit 2.40.0 — проверка

**Дата:** 2026-12-09 · **Node:** v24.16.0 · **DSH:** 0.2.2-rc.5 · **Платформа:** Windows 11 (основная), CI — Windows + Ubuntu, Node 20/24.

## Что проверено

| Проверка | Команда | Результат |
|---|---|---|
| Синтаксис новых/изменённых файлов | `node --check` (index.js, scaffold, browser_qa, checkpoints, diagnostics, session-insights, kit-update, mcp-manager, guardrails) | OK |
| Роли: миграция, бэкап, сохранение body и пользовательских tools | `node tools/agent-roles-tests.mjs` | OK |
| browser_qa: lossless JSON (NaN/Infinity/undefined/Date/Error/circular) | `node tools/browser-qa-lossless-tests.mjs` | OK |
| session_insights: два zstd-фрейма, search/digest/list, redaction токена | `node tools/session-insights-tests.mjs` | OK |
| checkpoint без git: create/list/restore/delete, restore не удаляет новые файлы | `node tools/checkpoints-nongit-tests.mjs` | OK |
| checkpoint git (регрессия) | `node tools/checkpoints-tests.mjs` | OK |
| `/kit update`: link→npm, предупреждения, blocked при запущенном DSH, бэкап | `node tools/kit-update-tests.mjs` | OK |
| `/kit doctor`: корни проектов, `project-root-missing` | `node tools/kit-diagnostics-projects-tests.mjs` | OK |
| guardrails `explain`: deny/allow/protected path | `node tools/guardrails-explain-tests.mjs` | OK |
| MCP `addLocalServer`: запись `mcp.json`, enabled/trusted=false, remove | `node tools/mcp-local-tests.mjs` | OK |
| Регрессия диагностики | `node tools/kit-diagnostics-tests.mjs` | OK |
| Версии README/CHANGELOG/measured/manifest | `npm run check:release` | OK для 2.40.0 |
| Клиентский бандл | `npm run check:client` | OK |
| Полный набор | `npm test` (parallel) | **54/54 шагов, 67 с, OK** |

## Ручные проверки релиза

- `npm run measure` → 22 плагина, 38 навыков, токены каталога и ссылок, tarball.
- `npm pack --dry-run` → в пакет входят новый плагин `dsh-session-insights`, `tools/update.mjs`, docs и skills.
- `npm run verify:release 2.40.0` выполняется после публикации (registry + unpkg).

## Ограничения

- `session_insights` требует Node >= 22.15 (zstd); на Node 20 инструмент возвращает понятную ошибку, тест шага помечен skip.
- `guardrails explain` — объяснение правил, не ослабление политики; allow-once остаётся за DSH approval-карточкой.
- `/mcp add` пишет глобальный `mcp.json`; сервер по умолчанию выключен и недоверенный, включать в Settings → MCP.
