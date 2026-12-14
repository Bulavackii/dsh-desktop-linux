# Измерения DSH Desktop Kit

Число без метода — это украшение. Здесь каждая метрика воспроизводится командой из таблицы; машина и дата записаны в [measured.json](measured.json).

Обновление: `npm run measure`. Проверка: `npm run measure -- --check` (версия и набор полей), `npm run check:release` (версия во всех документах).

Отрицательный результат тоже результат: если метрика ухудшилась, она остаётся в таблице — с новой датой и честным объяснением, а не удаляется.

<!-- MEASURED:START -->
Версия **2.45.1** · замер 2026-12-14T19:42:45.399Z · Windows_NT 10.0.26200 · AMD Ryzen 5 9600X 6-Core Processor · 12 потоков · 31.2 ГБ RAM · Node v24.16.0.

| Метрика | Значение | Как измерено |
|---|---:|---|
| Плагинов | 25 | tools/measure.mjs → plugins/* |
| Навыков | 38 | tools/measure.mjs → skills/*/SKILL.md |
| Каталог навыков, токенов | 61611 | node tools/skill-cost.mjs |
| references, токенов | 235236 | node tools/skill-cost.mjs |
| Самое тяжёлое ядро | 2906 (visual-studio) | бюджет 6000 токенов |
| Документов в docs/ | 105 | tools/measure.mjs → docs/**/*.md |
| README.md, байт | 72821 | stat README.md |
| README.en.md, байт | 26022 | stat README.en.md |
| Tarball, байт | 19986846 | npm pack --dry-run --json |
| Файлов в tarball | 750 | npm pack --dry-run --json |
| Распакованный размер, байт | 25787328 | npm pack --dry-run --json |
<!-- MEASURED:END -->
