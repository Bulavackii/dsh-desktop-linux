# DSH Desktop Kit 2.15.3 — тест

Дата: 2026-11-12.

## Live messages

- `team_message action=send to=<run-id|parent> text=...`.
- Lead → any direct child run.
- Child → lead (`parent`/`lead`).
- Target resolution: run id, child session id, parent from runs registry.
- Self/unknown/empty rejected.
- Every successful message is copied to board (`teamId`).

## Ограничение

Sibling-to-sibling live messages API DSH не разрешает; board — общий канал.

## Проверки

- `team-messages-tests` — OK.
- `npm test` — exit 0.
- `build:client` / `check:client` — OK.
