# Отчёт тестирования 2.7.2

Дата: **2026-11-10** · пакет: **dsh-desktop-kit 2.7.2** · ОС: Windows 11 · Node.js 24.20 · DSH `0.2.2-rc.1` (win-x64).

## Что изменилось

- Метаданные и документация приведены к фактической версии 2.7: README 2.7, 14 плагинов, 30 навыков, описание пакета, CHANGELOG 2.4–2.7.
- Картинки README переведены с npm CDN (`@2.3.0`, ещё не опубликован) на относительные пути.
- Обновлены `docs/ARCHITECTURE.md`, `docs/COMPATIBILITY.md`, `docs/INSTALL.md`, `docs/TOKENS.md`, `docs/TROUBLESHOOTING.md`, `docs/ROADMAP*`.
- Код плагинов не менялся относительно 2.7.1; `client.js` пересобран только из-за версии.

## Прогоны

| Проверка | Команда | Результат |
|---|---|---|
| Kit smoke | `node tools/smoke-tests.mjs` | 3/3: объединённый клиент, Token Lab, угловой peak-guard toast и праздники Китая |
| Память проектов | `node tools/memory-tests.mjs` | OK: автоскан, redaction, дайджест, адопция досье и переселение реестра |
| Синхронизация навыков | `node tools/skills-sync-tests.mjs` | OK: обновление, конфликт, бэкап, baseline |
| Обновление пакета | `node tools/kit-upgrade-tests.mjs` | OK: 30 навыков, правка пользователя сохранена, `/kit status` — 14/14 |
| Перенос профиля | `node plugins/dsh-profile-transfer/test/transfer.test.mjs` | **52 passed, 0 failed** |
| GitHub-мост | `node --test plugins/dsh-memory-bridge/test/*.test.mjs` | **36 passed, 0 failed** |
| Repo map / checkpoints / plan | `tools/repo-map-tests.mjs`, `tools/checkpoints-tests.mjs`, `tools/plan-mode-tests.mjs` | OK |
| Browser QA / GitHub review | `tools/browser-qa-tests.mjs`, `tools/github-review-tests.mjs` | OK |
| Guardrails | `plugins/dsh-guardrails/tools/guardrails-tests.mjs` | OK, **39 тестов** |
| Клиент | `node tools/build-client.mjs` + `check-client.mjs` | 6 частей, 511 979 байт, id и `apply` корректны |
| Навыки | `validate-skills.mjs` + `skill-cost.mjs --check` | 30 навыков; ядра 42 638 токенов, все в бюджете |
| Упаковка | `npm pack` / `npm publish --dry-run` | 358 файлов, 8.8 МБ (11.7 МБ распакованных) |
| Установка из tarball | `npm install dsh-desktop-kit-2.7.2.tgz` в чистый каталог | OK: `apply` — функция, все 14 плагинов и `client.js` на месте |

SHA-256 tarball: `1C98B26A4906F9E55585AB475A778A04DC630117497B2ACB18C9C22B405D6AD6`.

## Установка в профиль

`plugin_manager install_bundle` с локальной папкой репозитория обновляет профиль `desktop` с npm-версии 2.2.1 на 2.7.2. Host-часть монтирует 14 плагинов; клиентская графика требует `Ctrl+R` в окне DSH. Навыки синхронизируются при старте с бэкапом, правки пользователя не перезаписываются.

## Ограничения

- `browser-qa-tests.mjs` использует локальный Chrome/Edge; на машине без браузера часть проверок может быть пропущена.
- npm-публикация по-прежнему требует `npm login` под владельцем `dsh-desktop-kit`; в этой сессии токен возвращает `401`.
- Новые экраны (USB-память, режимы переноса, угловой toast) проверены ранее своими наборами скриншотов; в 2.7.2 визуальный код не менялся.

## Откат

- Профиль: `plugin_manager install_bundle` с предыдущим tarball 2.3.0/2.7.1 или `npm install dsh-desktop-kit@2.2.1`.
- Навыки: `.dsh-kit-backups/skills/`; состояние — `~/.dsh/skills/.dsh-kit-skills.json`.
- Память и переносы: бэкапы `~/.dsh/backup-import-*`, `memory-sync/backups/`.
