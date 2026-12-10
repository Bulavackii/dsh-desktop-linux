# DSH Desktop Kit 2.7.9 — тест

Дата: 2026-11-12.

## Worktrees

- `project_worktree action=list|create|remove`.
- `.dsh/worktrees/<slug>` + branch `dsh/<slug>`; путь исключён через `.git/info/exclude`.
- Грязный worktree не удаляется без `force`; ветка остаётся.
- Тест: `tools/worktrees-tests.mjs` (создание, dirty, force remove, ветка).

## Фоновые агенты

- `project_agent background=true` возвращает id сразу.
- `.dsh/agents/runs.json` — durable-реестр (id, childId, branch, status, preview).
- `status` и `cancel`; отмена через `subagents.interrupt` + dispose.
- Тест: `tools/background-agents-tests.mjs` (running → completed, cancel).

## UI

- Настройки → Агенты: Worktrees и Фоновые запуски.
- browser_qa audit 390/768/1440 — overflow 0, console 0, markup 0.
- Скриншоты обновлены.

## Полный прогон

- `npm test` — exit 0.
- `build:client` — 9 частей; `check:client` — OK.
