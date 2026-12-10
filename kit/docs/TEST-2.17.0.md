# DSH Desktop Kit 2.17.0 — консолидированный тест

Дата: 2026-11-12.

## Включено

- `dsh-integrations` + исправление API.
- Board lock + concurrency test.
- MCP HTTP server-request test.
- Все team/swarm/transcript функции 2.15.x.
- Release workflow + verify tool.

## Проверки

- `npm test` — exit 0.
- `integrations-tests` — OK, включая fake mount routes.
- `team-board-tests` — OK, включая 4×10.
- `mcp-http-tests` — OK.
- UI 390/768/1440 — overflow 0.
- `npm run verify:release` после публикации.

## npm

Одна версия вместо цепочки 2.16.x; `latest` переключается на 2.17.0.
