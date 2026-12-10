# DSH Desktop Kit 2.11.0 — тест

Дата: 2026-11-12.

## MCP elicitation

- Per-server `elicitation: true` (по умолчанию false).
- `elicitation/create` → global `shell.overlay` форма.
- Accept/Decline/Cancel; accept валидируется по схеме.
- Поддержаны string, number/integer, boolean, enum.
- Required, minimum, maximum, unknown field проверяются.
- Лимиты: message/value 4000, 5 pending, timeout 5 минут.
- Очередь пересоздаётся после restart manager.

## UI

- Глобальный overlay поверх всех колонок, pointer-events auto.
- Счётчик очереди, ошибки, адаптив 390/768/1440.
- Скриншоты/аудит: overflow 0, console 0, markup 0.

## Тесты

- `tools/mcp-elicitation-tests.mjs` — OK.
- `npm test` — exit 0.
- `build:client` / `check:client` — OK.

## Ограничение

Плоская схема; вложенные object/array не поддержаны. Только stdio transport.
