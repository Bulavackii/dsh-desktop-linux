# DSH Desktop Kit 2.15.11 — тест

Дата: 2026-11-12.

## Auto-swarm

- `project_agent action=auto task=...`.
- Score: broad/security/architecture/audit/research + length + multi-area.
- `.dsh/swarm.json`: `{ "enabled": true, "threshold": 3 }`.
- Narrow task → `swarm:false`, reason.
- Broad → preset/roles + lead; external facts → research suffix.

## Research policy

- System prompt: web_search + 2 sources + dates for external facts, versions, prices, standards, references.
- UI hint updated.

## Проверки

- `swarm-tests` — OK.
- `npm test` — exit 0.
- `build:client` / `check:client` — OK.
