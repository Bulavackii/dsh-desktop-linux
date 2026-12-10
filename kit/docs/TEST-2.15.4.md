# DSH Desktop Kit 2.15.4 — тест

Дата: 2026-11-12.

## Task graph

- `team_board add-task dependsOn=[id]`.
- `read` returns `ready`, `blockedBy`.
- `claim-task` rejected while blocked or owned by another agent.
- `done-task` rejected until dependencies are done.
- Unknown dependency/self dependency rejected.

## UI

- `⊘` blocked, `○` ready, `…` claimed, `✓` done.
- 390/768/1440: overflow 0, console 0, markup 0.

## Проверки

- `team-board-tests` — OK.
- `npm test` — exit 0.
- `build:client` / `check:client` — OK.
