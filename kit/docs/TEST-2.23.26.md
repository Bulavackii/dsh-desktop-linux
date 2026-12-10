# DSH Desktop Kit 2.23.26

Дата: 2026-11-13.

## Что это

Патч по итогам независимого ревью дельты v2.23.21→2.23.25 (reviewer + security): исправлены три реальные проблемы и добавлены регрессионные тесты.

## Исправлено

- **Шаблон роли tester.** `scaffold.js` создавал `tools: read, bash, team_board, team_message` — без `pwsh`, то есть на Windows новый проект получал тестировщика без shell. Теперь `read, grep, glob, bash, pwsh, team_board, team_message`.
- **`findDshDir` и `~/.dsh`.** Та же ошибка, что была в MCP: cwd внутри профиля пользователя находил `~/.dsh` как «проект». Теперь глобальный дом исключён, сравнение путей платформозависимое (Windows — без учёта регистра).
- **`team_message` relay.** Если живая доставка прошла, а запись в board упала, инструмент возвращает `via: "live"` с пометкой об ошибке board, а не дублирует сообщение relay-ем. Текст relay обрезается до лимита board (4000), ошибка board при неудачной живой доставке возвращается явно.
- **Тесты:** шаблонный tester с `pwsh`, `findDshDir` не считает DSH_HOME проектом, лимит relay-сообщения, output-контракт интеграций.

## Проверки

- `node tools/agent-extensions-tests.mjs` — OK.
- `node tools/team-messages-tests.mjs` — OK.
- `node tools/integrations-tests.mjs` — OK (оба инструмента с `output`).
- `node tools/mcp-manager-tests.mjs` — OK.
- `npm test` — exit 0.
- Артефакт сверен с рабочей копией по SHA-256, `release/checksums.txt` обновлён.
