# DSH Desktop Kit 2.18.1 — тест

Дата: 2026-11-12.

## Existing project

- При каждом system-prompt вызывается `ensureProjectScaffold(cwd)`.
- Уже открытая сессия получает auto roles/team/swarm/MCP suggestions без нового агента.
- Идемпотентно: второй вызов `created.length=0`.

## Проверки

- `agent-extensions-tests` — OK.
- `npm test` — exit 0.
- build/check — OK.
