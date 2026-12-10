# DSH Desktop Kit 2.15.2 — тест

Дата: 2026-11-12.

## Board UI

- Секция «Доска команды» в Агентах.
- Последние 6 сообщений: from, to, текст.
- Задачи: open / claimed / done.
- Пустое состояние, если team ещё не запускалась.

## API

- `/list` возвращает `board` из `.dsh/agents/board.json`.

## Проверки

- `npm test` — exit 0.
- `build:client` / `check:client` — OK.
- UI 390/768/1440: overflow 0, console 0, markup 0.
