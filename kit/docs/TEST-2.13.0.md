# DSH Desktop Kit 2.13.0 — тест

Дата: 2026-11-12.

## Team worktrees

- `project_agent action=team ... worktrees=true`.
- Пишущая роль получает `.dsh/worktrees/<slug>` и ветку `dsh/<slug>`.
- Read-only team по-прежнему работает в общем cwd.
- Без `worktrees=true` пишущая роль отклоняется.
- Merge автоматически не выполняется — это осознанно.

## Проверки

- `npm test` — exit 0.
- `build:client` / `check:client` — OK.
- UI-подсказка обновлена; layout не менялся, прежний аудит 390/768/1440 актуален.

## Ограничение

Нет обмена сообщениями между участниками и общей доски задач.
