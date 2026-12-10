# DSH Desktop Kit 2.14.0 — тест

Дата: 2026-11-12.

## Team board

- `team_board action=post|read|add-task|claim-task|done-task`.
- `.dsh/agents/board.json`, mode 0600, atomic rename.
- 200 messages, 100 tasks, 4 КБ на сообщение.
- Redaction ключей и токенов.
- Team автоматически создаёт `teamId`, пишет задачу lead и передаёт teamId детям.

## Обмен

- Read-only swarm использует общий board в корне проекта.
- Worktree-участники видят собственный `.dsh` worktree; их board локальный (ограничение).
- Прямой sibling messaging в DSH недоступен; board — durable канал.

## Тесты

- `team-board-tests` — OK.
- `npm test` — exit 0.
- `build:client` / `check:client` — OK.
