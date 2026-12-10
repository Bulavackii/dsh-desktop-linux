# TEST 2.39.2 — hero на npm

Дата: 2026-12-05 · Windows 11.

## Причина

Страница npm показывала сломанную картинку: `unpkg.com/dsh-desktop-kit@2.39.1/docs/images/hero-2.39.png` отдавал 404, хотя файл есть в tarball. `cdn.jsdelivr.net/npm/...` отдаёт 200.

## Исправлено

- README.md и README.en.md используют jsDelivr с точной версией.
- `check-release-consistency` принимает jsDelivr или unpkg и сверяет версию.
- Плагин 1.4.2.

## Проверки

| Проверка | Результат |
|---|---|
| HEAD jsDelivr hero 2.39.1 | 200 |
| `node tools/check-release-consistency.mjs` | OK для 2.39.2 |
| `node tools/run-tests.mjs --parallel` | 45/45 |
| `node plugins/dsh-profile-transfer/test/transfer.test.mjs` | 53 passed |
