# DSH Desktop Kit 2.7.3 — тест

Дата: 2026-11-11.

## Что проверено

- `npm test` — exit 0.
- Guardrails: 40 тестов, включая permission bridge.
- Agent extensions: allowlist и read-only enforcement, Agents UI.
- MCP manager: stdio, tools, resources, Settings RPC.
- `npm run build:client` — 8 клиентских частей.
- `npm run check:client` — OK.
- UI-аудит Agents UI: 390/768/1440 — overflow 0, console 0, markup 0.
- Release tarball содержит README, MCP screenshots и Agents screenshots.

## Ограничения

- MCP OAuth, prompts и sampling не реализованы.
- Worktrees и фоновые агенты не реализованы.
- Agents UI только читает `.dsh/agents`; запуск остаётся через `project_agent`.
