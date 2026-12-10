# DSH Desktop Kit 2.15.8 — тест

Дата: 2026-11-12.

## Transcript

- Run card → «Транскрипт».
- Host читает `ctx.sessions.get(run.childId).ownEvents()`.
- Показывает user/assistant/tool/tool-result/error, лимит 80 записей.
- Live session only; после restart — ошибка «child session is not live».

## UI

- Модалка 390/768/1440, overflow 0, console 0, markup 0.
- Скриншоты transcript-1440/390 в README.

## Проверки

- `npm test` — exit 0.
- `build:client` / `check:client` — OK.
