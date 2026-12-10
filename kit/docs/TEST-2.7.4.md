# DSH Desktop Kit 2.7.4 — тест

Дата: 2026-11-11.

## Что проверено

- `npm test` — exit 0.
- `npm run build:client` — OK; `check:client` — OK.
- Agents API: `cwd` из workspace, fallback на последнюю живую сессию.
- UI: Agents, MCP; скриншоты 390/1440.

## Исправление

`C:\Users\bulav` в футере Agents был вызван fallback-ом на `process.cwd()`.
Теперь клиент передаёт путь текущего workspace, а хост проверяет его первым.

## Ограничения

- MCP OAuth/prompts/sampling и worktrees не входят в 2.7.4.
