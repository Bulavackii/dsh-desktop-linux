# TEST 2.38.0 — EOL-независимые хеши скиллов, ComfyUI и heal установок

Дата: 2026-12-03 · Windows 11 · Node 24.20.

## Проверки

| Команда | Результат |
|---|---|
| `node tools/skills-sync-tests.mjs` | OK: CRLF/LF-паритет, бинарники байт-в-байт, legacy raw-хеш, конфликты |
| `node tools/autopilot-route-tests.mjs` | 12/12: image → `visual-studio` |
| `node tools/check-release-consistency.mjs` | OK для 2.38.0 на CRLF-чекауте |
| `node tools/run-tests.mjs --parallel` | все группы зелёные |
| `node tools/check-client.mjs client.js` | OK |

## Что исправлено

- `lib/skills-sync.js`: `hashSkillDir` хеширует текст с LF (EOL-нормализация), бинарники — как есть; `hashSkillDirRaw` и сравнение в `syncSkills` узнают копии, установленные старым китом, и лечат их вместо конфликта.
- `skills/manifest.json` и `skills-baseline.json` пересобраны на EOL-независимых хешах (2.38.0), чтобы гейт и sync сходились на LF и CRLF-чекаутах.

## Ограничения

- Записи прошлых версий в `skills-baseline.json` остались в том виде, в каком их записал тогдашний кит; для них работает fallback по raw-хешу.
- Проверено на Windows 11; Linux/macOS не запускались, но нормализация делает результат платформо-независимым.
