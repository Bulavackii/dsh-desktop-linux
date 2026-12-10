# DSH Desktop Kit 2.19.0 — тест

Дата: 2026-11-12.

## MCP

- `mcp.json` остаётся пустым; deprecated команды не пишутся.
- `mcp.suggestions.json` содержит github/postgres с `docs` и `note`.
- Trust не автоматизируется.

## Auto provisioning

- `.dsh/kit.json` `provision:false` → skipped.
- Cache 30 с.
- 4 роли, 2 preset, swarm maxAgents.

## Swarm

- `maxAgents` 2–6; preset members slice.
- 2 участника при лимите 2.

## Проверки

- `agent-extensions-tests` — OK.
- `swarm-tests` — OK, включая budget.
- `npm test` — exit 0.
