# TEST 2.31.0 — диагностика, план, замеры, интерактивная установка

**Дата релизной проверки:** 2026-12-02 · **Kit:** 2.31.0 · **DSH:** 0.2.2-rc.1
**Машина замера:** Windows 11 Pro 10.0.26200 · AMD Ryzen 7 4800H · 16 потоков · 7.4 ГБ RAM · Node v24.20.0
**Профиль:** `desktop`, пакет 2.31.0 собирается из этого дерева; публикация — после проверки.

## Что нового в этой версии

- `/kit doctor` — read-only диагностика окружения и профиля.
- `/kit plan` — план установки/обновления до изменений (`--json`).
- `/kit tune` — замеры каталога навыков, использования и MCP (`~/.dsh/kit-tune.json`, `--apply`).
- Интерактивная установка: `install.ps1`/`01-INSTALL.cmd` — план и один вопрос; `-Plan`, `-Plan -Json`, `-Yes`.
- Измеряемые доки: `docs/measured.json`, `docs/MEASURED.md`, `npm run measure`.
- Гейт версий: `npm run check:release` + проверка в `npm test`; `verify-release.mjs` без хардкода версии.
- English README: `README.en.md` + переключатель языков.
- Hero README обновлён на 2.31 (`docs/images/hero-2.31.png`).

## Windows PowerShell 5.1

На стандартной Windows 11 `powershell.exe` 5.1 читает UTF-8 без BOM как ANSI и ломает разбор строк с кириллицей и кавычками. Исправлено в этом релизе:

- все tracked `.ps1` с не-ASCII сохранены в **UTF-8 с BOM** (`install.ps1`, `doctor.ps1`, `tools/kit-env.ps1`, `uninstall.ps1`, два bootstrap-скрипта плагинов);
- `tools/onboarding-tests.mjs` запускает PowerShell с `-ExecutionPolicy Bypass`, не меняя политику машины;
- `01-INSTALL.cmd` уже использует `-ExecutionPolicy Bypass`; README показывает ручную команду.

Проверка: `install.ps1 -Plan -Json` на временном `DSH_HOME` — exit 0, 7 шагов, ничего не записано; без профиля — `blocked=true`, без падения.

## Прогоны

| Проверка | Команда | Результат |
|---|---|---|
| Полный набор | `npm test` | **exit 0** — 21 плагин смонтирован (21/21), memory-bridge, profile transfer, quality-pipeline, browser QA (живой Chrome, 390/768/1440 + matrix), guardrails 40, `kit-diagnostics-tests`, `onboarding-tests`, `check-release-consistency` |
| Клиент | `node tools/check-client.mjs client.js` | OK: `dsh-desktop-kit`, inject list, `apply` — функция |
| Бюджет навыков | `node tools/skill-cost.mjs --check` | 35 навыков; все ядра ≤ 6 000 токенов (максимум `web-build` — 2 417) |
| Валидация навыков | `node tools/validate-skills.mjs` | OK: 35 навыков, frontmatter и ссылки в порядке |
| Замеры | `npm run measure` | 21 плагин · 35 навыков · каталог 53 460 токенов · references 224 412 · tarball 540 файлов (см. `docs/measured.json`) |
| Проверка замеров | `npm run measure -- --check` | OK — 14 метрик, версия 2.31.0 |
| Гейт версий | `npm run check:release` | 12/12 OK: package.json, README.md, README.en.md, hero-теги, CHANGELOG, measured.json |
| Установщик, план | `install.ps1 -Plan -Json -SkipExternal` на временном `DSH_HOME` | exit 0 · steps=7 · blocked=false · **ни один файл не изменён** |
| Установщик, блокер | то же без профиля | exit 0 · blocked=true · шаг `environment` = `blocked` |
| Doctor JSON | `doctor.ps1 -Json -SkipExternal` | exit 0 · `environment.ok=true` · план 7 шагов |
| Человеческий план | `install.ps1 -Plan` | печатает `[ok]/[todo]/[skip]`, «Итого: …», без JSON |
| Hero 2.31 | `browser_qa action=shot` 2400×1260 | PNG 2400×1260, overflow 0, console 0 |

## Новые тесты

- `tools/kit-diagnostics-tests.mjs` — окружение (профиль, навыки, конфликты, MCP, pinned), план (7 шагов, блокеры, `%DSH_HOME%`), `readSkillCost`/`readSkillUsage`, `collectTuneMetrics`, `writeTuneReport`, `applyTune` с бэкапом настроек.
- `tools/onboarding-tests.mjs` — `install.ps1 -Plan -Json` и `doctor.ps1 -Json` на временном `DSH_HOME`; проверка, что режим плана ничего не пишет; блокировка без профиля; человеческий план.
- `tools/check-release-consistency.mjs` — версия и ссылки во всех документах, hero-теги и `docs/measured.json`.

## Ограничения

- **npm publish на момент проверки не выполнялся.** `verify:release` проверяет уже опубликованный артефакт; после публикации запускается отдельным шагом.
- **Живой DSH не перезапускался.** Новые команды появятся после перезапуска окна DSH.
- **Внешние пробы** (`dsh`, `gh auth`, Chrome, процесс DSH) в автотестах отключены через `-SkipExternal`; на живой машине они выполняются при ручном `/kit doctor`.
- `/kit tune --apply` пишет только блок `tuning` в `kit.settings.json` (с бэкапом) — замеры фиксируются, поведение не меняется; проверено unit-тестом.
- Скриншоты UI не нужны: интерфейс не менялся; новый hero — статическая схема, проверена браузером.

## Итог

**PASS.** Полный `npm test` зелёный после фикса PowerShell 5.1, гейт версий и замеры согласованы, интерактивный установщик проверен на временном профиле. Готово к публикации npm и GitHub-релизу.
