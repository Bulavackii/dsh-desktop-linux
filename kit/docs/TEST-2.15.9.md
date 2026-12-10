# DSH Desktop Kit 2.15.9 — тест

Дата: 2026-11-12.

## Persistent transcript

- При завершении/отмене фонового run: `.dsh/agents/transcripts/<run>.json`, mode 0600.
- 80 записей, 4 КБ на сообщение, redaction.
- API: live session → snapshot → error.
- UI не менялся; кнопка «Транскрипт» работает после restart.

## Проверки

- `transcripts-tests` — OK.
- `npm test` — exit 0.
- `build:client` / `check:client` — OK.
