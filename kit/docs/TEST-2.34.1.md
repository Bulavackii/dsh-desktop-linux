# TEST 2.34.1 — версия в description и hero

Дата: 2026-12-02 · Windows 11 · Node 24.20.

## Причина патча

В карточке плагина DSH отображалось: **«DeepSeek Harness desktop kit 2.31.0»** при версии 2.34.0. Источник — `package.json.description`, в который когда-то вписали версию. `version` была 2.34.0, строка описания — 2.31.0.

## Что исправлено

- `description` очищен от semver: «DeepSeek Harness desktop kit — 21 plugins and 35 skills…».
- `check-release-consistency` теперь проверяет, что в `description` нет `X.Y.Z`; регрессия не пройдёт релизный гейт.
- Hero README пересобран: `docs/images/hero-2.34.1.png`, 2400×1260, alt/H1/ссылки 2.34.1.
- README/CHANGELOG/docs синхронизированы с 2.34.1.

## Проверки

| Команда | Результат |
|---|---|
| `node tools/check-release-consistency.mjs` | OK для 2.34.1 |
| `node tools/run-tests.mjs` | 43/43 |
| `browser_qa shot` hero | 2400×1260, overflow 0, console 0 |
| npm pack | 545 файлов, `docs/analysis` отсутствует |

## Ограничение

Версия 2.34.0 immutable: исправление описания требует 2.34.1, перезаписать 2.34.0 нельзя.
