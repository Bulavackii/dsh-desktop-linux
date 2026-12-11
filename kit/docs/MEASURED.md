# Измерения DSH Desktop Kit

Число без метода — это украшение. Здесь каждая метрика воспроизводится командой из таблицы; машина и дата записаны в [measured.json](measured.json).

Обновление: `npm run measure`. Проверка: `npm run measure -- --check` (версия и набор полей), `npm run check:release` (версия во всех документах).

Отрицательный результат тоже результат: если метрика ухудшилась, она остаётся в таблице — с новой датой и честным объяснением, а не удаляется.

<!-- MEASURED:START -->
Версия **2.41.1** · замер 2026-12-11T06:20:18.162Z · Linux 7.0.0-48-generic · Intel(R) Core(TM) i3-7100T CPU @ 3.40GHz · 4 потоков · 7.1 ГБ RAM · Node v24.24.0.

| Метрика | Значение | Как измерено |
|---|---:|---|
| Плагинов | 23 | tools/measure.mjs → plugins/* |
| Навыков | 38 | tools/measure.mjs → skills/*/SKILL.md |
| Каталог навыков, токенов | 61611 | node tools/skill-cost.mjs |
| references, токенов | 235236 | node tools/skill-cost.mjs |
| Самое тяжёлое ядро | 2906 (visual-studio) | бюджет 6000 токенов |
| Документов в docs/ | 99 | tools/measure.mjs → docs/**/*.md |
| README.md, байт | 46559 | stat README.md |
| README.en.md, байт | 14831 | stat README.en.md |
| Tarball, байт | 16547302 | npm pack --dry-run --json |
| Файлов в tarball | 722 | npm pack --dry-run --json |
| Распакованный размер, байт | 21908257 | npm pack --dry-run --json |
<!-- MEASURED:END -->
