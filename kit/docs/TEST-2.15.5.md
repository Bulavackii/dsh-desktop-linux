# DSH Desktop Kit 2.15.5 — тест

Дата: 2026-11-12.

## Worktree merge

- `project_worktree action=merge slug=<id>`.
- Требования: main чистый, source worktree чистый, branch не detached.
- `git merge --no-ff`; при конфликте `merge --abort`, ветка остаётся.
- Branch после merge не удаляется.

## Тесты

- `worktrees-tests`: create → commit → merge → файл в main → commit message.
- `npm test` — exit 0.
- `build:client` / `check:client` — OK.
