# TEST 2.35.0 — editorial pipeline и visual studio

Дата: 2026-12-02 · Windows 11 · Node 24.20.

## Что проверялось

- `skills/editorial-pipeline`: frontmatter, 7 references, факт-таблица, запрет выдуманных отзывов.
- `skills/visual-studio`: frontmatter, 5 references, маршруты, ИИ-подпись.
- `skills/manifest.json`: 37 навыков, обе новые записи.
- `tools/visual-studio.mjs`: HTML-обложка, metadata, viewport, route=design, aiGenerated=false, license=original.
- `tools/editorial-tests.mjs`: контракт навыков и генератора.
- Полный test runner: 44 шага.

## Результаты

| Команда | Результат |
|---|---|
| `node tools/validate-skills.mjs` | 37 навыков, ссылки OK |
| `node tools/skill-cost.mjs --check` | бюджет OK |
| `node tools/editorial-tests.mjs` | OK |
| `node tools/run-tests.mjs` | 44/44 |
| `browser_qa audit` hero 2.35 | 2400×1260, overflow 0, console 0 |
| `npm pack` | 37 навыков, `docs/analysis` отсутствует |

## Ограничения

- `visual-studio.mjs` — локальный дизайн-маршрут; API/ComfyUI подключаются по инструкции навыка, но не входят в kit.
- Стиль-карта и факт-таблица — процесс, а не автоматический факт-чекер; финальную ответственность за источник проверяет человек.
- ИИ-генерация не установлена и не оплачивается автоматически.
