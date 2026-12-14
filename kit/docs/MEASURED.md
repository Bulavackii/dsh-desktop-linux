# Измерения DSH Desktop Kit

Число без метода — это украшение. Здесь каждая метрика воспроизводится командой из таблицы; машина и дата записаны в [measured.json](measured.json).

Обновление: `npm run measure`. Проверка: `npm run measure -- --check` (версия и набор полей), `npm run check:release` (версия во всех документах).

Отрицательный результат тоже результат: если метрика ухудшилась, она остаётся в таблице — с новой датой и честным объяснением, а не удаляется.

<!-- MEASURED:START -->
Версия **2.43.0** · замер 2026-12-14T18:27:22.058Z · Windows_NT 10.0.26200 · AMD Ryzen 5 9600X 6-Core Processor · 12 потоков · 31.2 ГБ RAM · Node v24.16.0.

| Метрика | Значение | Как измерено |
|---|---:|---|
| Плагинов | 25 | tools/measure.mjs → plugins/* |
| Навыков | 38 | tools/measure.mjs → skills/*/SKILL.md |
| Каталог навыков, токенов | 61611 | node tools/skill-cost.mjs |
| references, токенов | 235236 | node tools/skill-cost.mjs |
| Самое тяжёлое ядро | 2906 (visual-studio) | бюджет 6000 токенов |
| Документов в docs/ | 100 | tools/measure.mjs → docs/**/*.md |
| README.md, байт | 52653 | stat README.md |
| README.en.md, байт | 17836 | stat README.en.md |
| Tarball, байт | 18180274 | npm pack --dry-run --json |
| Файлов в tarball | 743 | npm pack --dry-run --json |
| Распакованный размер, байт | 23796343 | npm pack --dry-run --json |
<!-- MEASURED:END -->
