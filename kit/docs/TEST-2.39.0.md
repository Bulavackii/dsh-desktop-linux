# TEST 2.39.0 — полный перенос без лимитов

Дата: 2026-12-05 · Windows 11 · Node 24.20.

## Причина

Экспорт отказывался собирать архив: «171302 файлов, 10.41 ГБ. Лимит — 250000 файлов и 1.00 ГБ». Пользователю нужно перенести **всё** DSH на другую машину, включая память проектов, файлы проектов и вложения.

## Что изменено

- `DEFAULT_SELECTION` — все группы включены: workspaceFolders, projectsMemory, sessions, attachments, credentials.
- Удалены `MAX_WORKSPACE_FOLDER_FILES` / `MAX_WORKSPACE_FOLDER_BYTES` и проверка отказа.
- Никаких `maxFiles: 8000/4000/2000` для папок, сессий и вложений.
- Экспорт: staging-дерево из hardlink’ов (fallback copy) + системный `tar -czf`; память не зависит от размера.
- Импорт: `inspectBundle` извлекает только `manifest.json`; `applyBundle` распаковывает архив `tar -xzf` во временную папку рядом с архивом, затем восстанавливает по файлам.
- UI: все группы видны в полном режиме; кнопки «Выбрать всё»/«Снять всё»; проектная память не скрыта.
- Плагин: 1.4.0.

## Проверки

| Проверка | Результат |
|---|---|
| `node plugins/dsh-profile-transfer/test/transfer.test.mjs` | 53 passed, 0 failed |
| archive created / bootstrap present | PASS |
| default all selected | PASS |
| import/restore/backup | PASS |
| garbage archive rejected | PASS |
| `node tools/check-release-consistency.mjs` | OK для 2.39.0 |
| `node tools/run-tests.mjs --parallel` | 45/45 |

## Ограничение

Огромный архив распаковывается во временную папку рядом с архивом: на диске нужно место примерно на сам архив + распакованный объём. Это честная цена потоковой миграции без OOM.
