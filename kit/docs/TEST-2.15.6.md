# DSH Desktop Kit 2.15.6 — тест

Дата: 2026-11-12.

## Team lead

- `project_agent action=team names=[...] lead=<name> task=...`.
- Lead must be read-only and not a member.
- Members start first; lead gets `name=run-id` context.
- Lead can use `team_board` and `team_message to=<run-id>`.

## Проверки

- `npm test` — exit 0.
- `build:client` / `check:client` — OK.
- UI 390/768/1440 (hint-only change) — прежний чистый аудит.
