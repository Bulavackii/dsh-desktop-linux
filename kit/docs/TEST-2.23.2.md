# DSH Desktop Kit 2.23.2 — агенты

Дата: 2026-11-12.

## Причина

В установленном `client.js` 2.23.1 секция «Агенты» и её регистрация присутствуют. Значит, панель могла исчезать из-за render-исключения:
- `workspaces.find` по `null`;
- `board.messages.slice` / `tasks.slice`, если API вернул не массив.

## Исправление

- Нормализация `agents`, `worktrees`, `runs`, `messages`, `tasks`.
- `workspaces.filter(Boolean)`.
- id секции `dsh-project-agents`.

Примечание: React error boundary не добавлен — в DSH client `React.Component` недоступен (`undefined`), это ломает bundle.

## Проверки

- build/check — OK.
- npm test — exit 0.
- client bundle содержит `AgentsGuard`, `dsh-project-agents`.
