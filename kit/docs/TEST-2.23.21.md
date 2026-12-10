# DSH Desktop Kit 2.23.21 — auto-swarm fix

Дата: 2026-11-13.

## Причина

При добавлении model fallback строка `const background = new Map()` была случайно удалена. `remember()` и `listRuns()` падали с `background is not defined`, поэтому auto-рой создавал board, но участники завершались ошибкой.

## Исправление

- восстановлен `background` registry;
- team/background tests — OK;
- один peak surface;
- flash default / pro manual.

## Проверки

- `team-agents-tests` — OK.
- `background-agents-tests` — OK.
- `agent-extensions-tests` — OK.
- `npm test` — exit 0.
- build/e2e-http — OK.
