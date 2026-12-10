# DSH Desktop Kit 2.18.0 — тест

Дата: 2026-11-12.

## Auto provisioning

- Новый проект → `.dsh/agents/{reviewer,researcher,tester,coordinator}.md`.
- `.dsh/teams/{review,research}.json`.
- `.dsh/swarm.json` → `{enabled:true,threshold:3}`.
- GitHub remote → `mcpServers.github` disabled/untrusted.
- pg/postgres/DATABASE_URL → `mcpServers.postgres` disabled/untrusted.
- Пользовательские агенты не перезаписываются.

## Проверки

- `agent-extensions-tests` — 4 роли, presets, swarm, MCP suggestions — OK.
- `npm test` — exit 0.
- build/check — OK.
