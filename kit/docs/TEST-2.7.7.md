# DSH Desktop Kit 2.7.7 — тест

Дата: 2026-11-12.

## MCP prompts

- `McpClient.listPrompts()` — `prompts/list` с пагинацией, только при capability `prompts`.
- `McpClient.getPrompt()` — `prompts/get` с аргументами.
- `McpManager.prompts/prompt`.
- RPC Settings: `prompts`, `prompt`.
- Команды: `/mcp prompts <server>`, `/mcp prompt <server> <name> [json]`.
- UI: модалка со списком, полями аргументов, результатом и копированием.

## Проверки

- `node tools/mcp-manager-tests.mjs` — OK, включая prompts/list и prompts/get.
- `npm test` — exit 0.
- `npm run build:client` / `check:client` — OK.
- browser_qa audit 390/768/1440 — overflow 0, console 0, markup 0.
- Скриншоты: `plugins/dsh-mcp-manager/screenshots/prompts-1440.png`, `prompts-390.png`.

## Ограничения

- OAuth и sampling по-прежнему не реализованы.
- Аргументы промпта — строковые поля; вложенные объекты задаются через `/mcp prompt` JSON.
