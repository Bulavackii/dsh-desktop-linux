# DSH Desktop Kit 2.7.10 — тест

Дата: 2026-11-12.

## Hardening worktrees

- `repoRoot()` берёт главный worktree из `git worktree list --porcelain`; запуск из linked worktree создаёт worktree в главном repo.
- `gitRoot` и пути нормализуются через `path.resolve`; фильтрация — `path.relative`, без ложных prefix-совпадений.
- Тесты: bad slug, missing base, duplicate, linked-worktree anchor.

## Redaction

- `runs.json` не хранит `sk-*`, GitHub-токены, Bearer и `password/token=...`; заменяются на `[redacted]` до clip.
- Тест: task с секретом не содержит исходного значения.

## Background errors

- Старт с ошибкой возвращает `ok:false` (tool), запись run получает `failed`.

## Doctor

- `Dependency` / `Package` разделены.
- Junction показывается как development link.
- Stale `dsh-desktop-kit_tmp_*` обнаруживается и увеличивает issue count.

## Прогон

- `worktrees-tests`, `background-agents-tests`, `agent-extensions-tests`, `npm test` — OK.
- `build:client` / `check:client` — OK.
