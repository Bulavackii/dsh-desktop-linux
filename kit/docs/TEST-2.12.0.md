# DSH Desktop Kit 2.12.0 — тест

Дата: 2026-11-12.

## Team

- `project_agent action=team names=[...] task=...`.
- 2–6 уникальных read-only агентов.
- Каждый — отдельный background run; результаты в «Фоновых запусках».
- Пишущие роли, дубликаты и неверный размер отклоняются.
- Общий cwd безопасен, потому что write запрещён политикой роли.

## UI

- Секция «Параллельная команда» в Агентах.
- 390/768/1440: overflow 0, console 0, markup 0.

## Тесты

- `tools/team-agents-tests.mjs` — OK.
- `npm test` — exit 0.
- `build:client` / `check:client` — OK.

## Ограничение

Это параллельный анализ, не обмен сообщениями между агентами.
