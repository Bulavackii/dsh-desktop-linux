# DSH Desktop Kit 2.9.0 — тест

Дата: 2026-11-12.

## Project instructions

- `AGENTS.md` / `CLAUDE.md` в root, вложенных папках до cwd и `.dsh/`.
- `@path` imports: внутри проекта, глубина ≤ 5, ≤ 20 файлов, ≤ 32 КБ.
- Symlink за пределы проекта игнорируется с пометкой.
- Рендер в `<project-instructions>` с source-атрибутом.

## MCP roots

- Клиент объявляет `roots` capability для stdio.
- `roots/list` → корень проекта (file URL + basename).
- `ping` → `{}`.
- `sampling/createMessage` и `elicitation/create` → `-32601` с понятным текстом.

## Проверки

- `tools/instructions-tests.mjs` — OK.
- `tools/mcp-manager-tests.mjs` — OK, включая roots request.
- `npm test` — exit 0.
- `build:client` / `check:client` — OK.

## Не входит

Sampling, elicitation UI, agent teams, marketplace, IDE bridge, OS sandbox.
