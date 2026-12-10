# DSH Desktop Kit 2.15.10 — тест

Дата: 2026-11-12.

## Team presets

- `.dsh/teams/review.json`:
  `{ "members": ["reviewer","researcher","tester"], "lead": "coordinator" }`
- `project_agent action=team preset=review task=...`.
- Invalid presets (<2 members) and broken JSON are skipped.
- UI shows preset chips.

## Проверки

- `team-presets-tests` — OK.
- `npm test` — exit 0.
- `build:client` / `check:client` — OK.
