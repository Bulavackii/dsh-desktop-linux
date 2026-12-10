# TEST 2.37.0 — поиск, UI preflight, timing, release queue

Дата: 2026-12-02 · Windows 11 · Node 24.20.

## Проверки

| Команда | Результат |
|---|---|
| `node tools/optimization-tests.mjs` | OK: source packs, search eval, ui lint, timing, release queue |
| `node tools/validate-skills.mjs` | 38 навыков, ссылки OK |
| `node tools/run-tests.mjs --parallel` | 45/45 |
| `node tools/check-release-consistency.mjs` | OK для 2.37.0 |

## Что добавлено

- Source packs: gov/law/med/stats/science, официальные домены, bounded query plan.
- Search eval: 5 тем, обязательный официальный домен.
- UI lint: focus, `!important`, spacing 4/8, hex-перебор, alt, lang.
- Timing: JSONL с label/command/exit/ms.
- Release queue: 1–5 пунктов, check/clear.

## Ограничения

- Search eval офлайн проверяет план, а не живой топ выдачи; живой поиск — `web_search` + `research_ledger`.
- UI lint — preflight, не замена browser_qa audit/a11y.
- Release queue — процесс, не автоматический publish.
