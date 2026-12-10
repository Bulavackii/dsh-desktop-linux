# TEST 2.32.0 — роли, UI-гейт, checkpoint без git

Дата: 2026-12-02 · Платформа: Windows 11 · Node v24.20.0 · DSH 0.2.x.

## Что проверялось

- **Роли:** все 14 шаблонов провижены; у каждой роли в `tools` есть `skill`; `ui-critic`/`a11y`/`reviewer`/`builder`/`release-ops` получают `read_image`; `coordinator` — `list_agents`; `disallowed_tools` запрещает инструмент даже при разрешающем allowlist.
- **UI-гейт:** strict-профиль требует `audit matrix=full` + `a11y serious 0` + проходящий `interact`; отсутствие `interact` держит ход, падение сценария — тоже.
- **Checkpoints:** git-режим не двигает HEAD и индекс; не-git папка получает файловый snapshot; restore возвращает содержимое и не удаляет файлы, созданные позже; `.env`, `.ssh`, ключи и credentials в файловый snapshot не попадают.
- **`/quality start`:** команда создаёт миссию; без миссии объясняет следующий шаг (проверено синтаксически и по коду регистрации; отдельного command-теста пока нет).
- **Совместимость:** полный набор тестов kit и release-consistency.

## Команды и результаты

| Команда | Результат |
|---|---|
| `node tools/agent-extensions-tests.mjs` | OK |
| `node tools/ui-gate-tests.mjs` | OK |
| `node tools/quality-pipeline-tests.mjs` | 27 groups OK |
| `node tools/checkpoints-tests.mjs` | OK |
| `node tools/smoke-tests.mjs` | 3/3 OK |
| `node tools/integrations-tests.mjs` | OK |
| `node tools/onboarding-tests.mjs` | OK |
| `node tools/check-release-consistency.mjs` | OK для 2.32.0 |
| Полная test-цепочка (пошаговый прогон) | все шаги exit 0 |

## Ограничения

- `npm test` через `npm.ps1` на этой машине падает до запуска из-за ExecutionPolicy; использовать `npm.cmd test` или `-ExecutionPolicy Bypass`. Это окружение, не код.
- `max_turns`, `skills`, `isolation` парсятся из frontmatter, но **не** принуждаются в этом релизе; принуждение — следующий шаг.
- `interact` требует хотя бы один сценарий; покрытие всех ключевых сценариев остаётся на авторе.
- Инструменты OCR/PDF/DOCX/карт (Tesseract, Poppler, LibreOffice) **не устанавливались** и в релиз не входят.
