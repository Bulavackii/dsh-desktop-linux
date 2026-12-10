# TEST 2.33.0 — approvals runtime, instructions, health, locks

Дата: 2026-12-02 · Windows 11 · Node v24.20.0 · DSH 0.2.x.

## Что проверялось

- **Approvals/runtime:** consequence-классификатор (`read/write/external/destructive/credential`), запись ask/deny без текста команды, `guardrails action=runtime`.
- **Instruction validator:** битый `@import`, устаревший навык, валидный навык, `<instructions-warning>` в prompt.
- **Project health:** `project_memory action=health` с git, `.dsh`, `PROJECT.md`, AGENTS/CLAUDE, scan warnings.
- **Writer locks:** конфликт двух owner, отказ чужому owner, освобождение, повторный захват, список.
- **Project OS dashboard:** `/doctor`, `/project health`, `/instructions`; регистрация команд.
- **Регрессии:** UI-гейт, роли, checkpoints, quality pipeline, memory, smoke.

## Команды и результаты

| Команда | Результат |
|---|---|
| `node plugins/dsh-guardrails/tools/guardrails-tests.mjs` | 43 tests OK |
| `node tools/agent-extensions-tests.mjs` | OK |
| `node tools/instructions-tests.mjs` | OK |
| `node tools/memory-tests.mjs` | OK (health action) |
| `node tools/ui-gate-tests.mjs` | OK |
| `node tools/quality-pipeline-tests.mjs` | 27 groups OK |
| `node tools/smoke-tests.mjs` | 3/3 |
| Полная test-цепочка | 43 шага, failed=0 |

## Ограничения

- Runtime хранится **в памяти процесса**: после перезапуска DSH история ask/deny пуста; это диагностика, не audit-log.
- Lock **advisory**: другие инструменты могут писать в проект, обходя `project_agent`; TTL 15 минут, heartbeat обновляется только при захвате/повторе.
- Валидатор инструкций — эвристика: проверяет явные `@import`, пути `skills/` и кодовые имена в строках со словом skill/навык; не доказывает смысловую непротиворечивость.
- `max_turns`, `skills`, `isolation` по-прежнему парсятся, но не принуждаются.
- Карты/OCR-toolchain не входят. npm publish/GitHub release — отдельным шагом после приёмки.
