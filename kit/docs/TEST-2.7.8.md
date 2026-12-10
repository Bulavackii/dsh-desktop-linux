# DSH Desktop Kit 2.7.8 — тест

Дата: 2026-11-12.

## Permissions UI

- Настройки → **Права**.
- RPC `/api/dsh-guardrails/permissions` — read-only.
- `permissionPresets.catalog/current/resolve/optionOf` + `loadPolicy`.
- Каталог пресетов, текущий режим, sandbox/approval, жёсткие правила, защищённые пути.
- Смена режима не дублируется: только штатный picker DSH.

## MCP prompts (из 2.7.7)

- `prompts/list`, `prompts/get`, UI-модалка, `/mcp prompts`, `/mcp prompt`.

## Проверки

- `node tools/permissions-ui-tests.mjs` — OK.
- `node tools/mcp-manager-tests.mjs` — OK.
- `npm test` — exit 0.
- `build:client` — 9 частей; `check:client` — OK.
- browser_qa audit 390/768/1440 (Permissions): overflow 0, console 0, markup 0.
- Скриншоты: `plugins/dsh-guardrails/screenshots/permissions-1440.png`, `permissions-390.png`.

## Ограничения

- История approvals не хранится: DSH показывает карточку в чате, kit её не дублирует.
- OAuth и sampling MCP не реализованы.
