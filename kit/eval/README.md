# Harness Eval

Детерминированный гейт качества **обвязки**, а не модели.

```powershell
node tools/eval-run.mjs          # быстрый набор
node tools/eval-run.mjs --full   # + bridge tests
node tools/eval-run.mjs --json   # машинный отчёт
```

Проверяет: skills/frontmatter, repo map, checkpoints, plan mode, smoke,
profile-transfer; при `--full` — bridge.

Отчёт: `eval/latest.json`. Baseline: `eval/baseline.json` (создайте вручную
после стабильного прогона; eval покажет дельту по skills и размеру bundle).

## Что это даёт

- до/после изменения скиллов, autopilot, hooks и плагинов видно регрессии;
- нет «зелёного» релиза без прохождения гейта;
- позже сюда добавляются browser-QA и PR-сценарии.

## Ограничения

Это не SWE-bench и не оценка интеллекта модели. Для оценки агента нужны
отдельные задачи с эталонными diff/тестами; каркас под это — `eval/cases/`.
