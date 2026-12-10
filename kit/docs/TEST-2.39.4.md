# TEST 2.39.4 — фоновый export/import

Дата: 2026-12-05 · Windows 11.

## Причина

Экспорт 10.41 ГБ выполнялся внутри RPC-запроса. Соединение жило минуты и падало `Failed to fetch`/`signal timed out`, даже с увеличенным клиентским таймаутом.

## Исправлено

- Host запускает `worker.js` в отдельном процессе и сразу возвращает `jobId`.
- Статус: `~/.dsh/profile-transfer-jobs/<id>.json` (`starting/running/done/error`).
- UI опрашивает `job` каждые 1.5 с; экспорт/импорт больше не держат HTTP-соединение.
- Импорт: worker применяет архив, клиент затем вызывает `install`, если нужен pnpm.
- Ошибки worker’а возвращаются в UI.

## Проверки

| Проверка | Результат |
|---|---|
| `node tools/profile-transfer-worker-tests.mjs` | OK: background export → background import |
| `node plugins/dsh-profile-transfer/test/transfer.test.mjs` | 53 passed |
| `node tools/run-tests.mjs --parallel` | 46/46 |
| `D:\DSH-обмен` существует | mkdir не вызывается |
| `check-release-consistency` | OK для 2.39.4 |

## Ограничения

Прогресс-бара пока нет: UI показывает «собираю», пока worker работает. Следующий шаг — процент/этапы из status-файла.
