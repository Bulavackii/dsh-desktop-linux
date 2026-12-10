# DSH Desktop Kit 2.23.24

Дата: 2026-11-13.

## Что это

Патч поверх 2.23.21 (2.23.22/2.23.23 — неудачный эксперимент, 2.23.22 deprecated): восстановлено рабочее поведение и закрыты дефекты, найденные при проверке живого профиля.

## Исправлено

- **MCP не стартовал автоматически.** `findProject` больше не считает `~/.dsh` проектом, когда cwd приложения лежит внутри профиля пользователя; глобальные серверы сохраняют `scope=global` и `trusted=true`, автоподключение работает.
- **MCP-инструменты не регистрировались.** Динамические определения `mcp__*` теперь объявляют `output`-контракт (schema + render), как остальные инструменты кита.
- **Интеграции не регистрировались.** `integration_status` и `sandbox_run` объявляют `output`-контракт.
- **`team_message` падал** с `ctx is not defined`: инструмент получает `ctx` плагина; добавлен регрессионный тест.
- **Роль tester** на Windows: в allowlist добавлен `pwsh` (был только `bash`).
- **Smoke-тест:** актуализирован ассерт peak-guard (`conversation.composer.dock/peak-guard` вместо удалённого `peak-guard-toast`).

## Проверки

- `node tools/mcp-manager-tests.mjs` — OK, включая регрессию «cwd внутри профиля не делает `~/.dsh` проектом» и проверку `output`.
- `node tools/agent-extensions-tests.mjs` — OK, включая `team_message`.
- `node tools/integrations-tests.mjs` — OK.
- `node tools/smoke-tests.mjs` — 3/3.
- `npm test` — exit 0.
- Ручной коннект MCP `memory`: 9 инструментов (`create_entities`, `search_nodes`, …).
