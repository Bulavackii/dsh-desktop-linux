# Кроссплатформенность 2.40.1

Аудит 2.40.0 (2026-12-10) на Ubuntu 26.04 с живыми прогонами: 1 P0, 11 P1, 11 P2. В 2.40.1 исправлено
всё, что блокировало Linux/macOS, и часть Windows-дефектов. Ниже — статус по каждому пункту.

## Матрица ОС

| ОС | Установка | Диагностика | browser_qa | Статус |
|---|---|---|---|---|
| Windows 10/11 | `install.ps1`, `01-INSTALL.cmd` | `doctor.ps1` | Chrome/Edge | работает (PS-версии) + Node-версии `tools/*.mjs` |
| Ubuntu 22.04/24.04, Debian 12+ | `./install.sh` | `./doctor.sh` | snap-Chromium, deb-Chromium, Chrome, flatpak | проверено живьём |
| macOS 13+ | `./install.sh` | `./doctor.sh` | Chrome/Chromium из `/Applications` | статически (нет macOS-хоста) |
| Fedora / RHEL-совместимые | `./install.sh` | `./doctor.sh` | chromium / google-chrome | статически |

Требования: Node.js ≥ 22. Встроенный Node клиента DeepSeek Harness подходит; `install.sh`/`doctor.sh`
находят его сами (`/opt/DeepSeek Harness/...`, macOS-бандл, `~/.dsh/dsh-runtimes/*`).

## Что исправлено

| ID | Приоритет | Было | Стало |
|---|---|---|---|
| KIT-CP-01 | **P0** | Linux + snap-Chromium: любое действие `browser_qa` падало «did not expose a DevTools port» (профиль в `/tmp` не виден snap-у) | Профиль в `~/Snap/chromium/dsh-browser-qa` (или `DSH_BROWSER_QA_TMP`), фолбэк на `os.tmpdir()`. Живая проверка: `/usr/bin/chromium-browser` и `/snap/bin/chromium` — OK за ~6 с |
| KIT-CP-02 | P1 | Из npm-пакета `install.ps1`/`doctor.ps1` всегда падали: `tools/kit-env.ps1` не публиковался | В `files` добавлены `tools/*.ps1`, `tools/*.mjs`, `*.sh`; PS-скрипты делегируют Node-драйверу, если helper отсутствует |
| KIT-CP-03 | P1 | На Linux/macOS не было установщика/доктора/удалятора | `install.sh`, `doctor.sh`, `uninstall.sh` + `tools/{install,doctor,kit-env,uninstall}.mjs` |
| KIT-CP-04 | P1 | `/kit doctor` на Linux писал «CLI dsh не найден», `/kit plan` блокировался | POSIX/macOS-кандидаты + `probeBinary`; в плане печатается найденный путь |
| KIT-CP-05 | P1 | MCP-каталог: `spawn cmd ENOENT` на Linux/macOS | `npxInvocation()`: `cmd.exe /d /s /c npx` только на Windows |
| KIT-CP-06 | P1 | Windows: `command:"npx"` без shell → `ENOENT` (`npx.cmd`) | Тот же `npxInvocation()`; host-пресет Filesystem платформенный |
| KIT-CP-07 | P1 | Windows: `node C:\projects\qa.mjs` → `C:projectsqa.mjs` | `\` — разделитель пути, а не escape; экранирование только для кавычки внутри кавычек |
| KIT-CP-08 | P1 | Windows: `npm`/`pnpm` (`.cmd`) не запускались без shell | ComSpec на win32; shell-метасимволы по-прежнему отвергаются токенизатором |
| KIT-CP-09 | P1 | Утечка Chromium после `browser_qa`: 41 процесс, ~1,2 ГБ | `detached` на POSIX → kill группы процессов; профили удаляются |
| KIT-CP-10 | P1 | `wow-design` шаг 5 → `ERR_MODULE_NOT_FOUND ./lib/args.mjs` | См. `skills/wow-design/SKILL.md`: шаг переведён на `browser_qa` (кроссплатформенный) |
| KIT-CP-11 | P1 | `seo`-скрипты импортировали непоставляемый `playwright-core` | Ленивый импорт с понятной ошибкой и инструкцией установки |
| KIT-CP-12 | P1 | PS 5.1 читал UTF-8 как ANSI → порча кириллических путей | `[System.IO.File]::ReadAllText` (UTF-8) в `install.ps1`, `doctor.ps1`, `uninstall.ps1`, bootstrap |
| KIT-CP-13/14 | P2 | `/kit doctor` не видел Chromium; `CHROME_PATH=~` не раскрывался, flatpak не искался | POSIX/Chrome/Chromium/flatpak/macOS-кандидаты в diagnostics; `~` раскрывается |
| KIT-CP-19 | P2 | `tools/update.mjs` использовал `where`/`LOCALAPPDATA` | Общий POSIX-резолвер (`tools/kit-env.mjs`) |
| KIT-CP-22 | P2 | `engines.node: >=20`, README обещал Linux/macOS без оговорок | `>=22`; матрица ОС в `docs/COMPATIBILITY.md` |
| — | — | В git-пакете не было `01-INSTALL.cmd` | Он в репозитории; в npm `files` добавлен шаблон `*.cmd` при необходимости |

Осталось на потом (P2, не блокирует): атомарные rename с ретраями по всем call-site, регистронезависимость
путей на macOS в guardrails, XDG Documents в `profile-transfer`, preflight `ssh` на Windows, tar с
кириллицей в `profile-transfer` — перечислены в отчёте аудита `KIT-CP-15…23`.

## Проверки

```sh
node --check <каждый .js/.mjs пакета>          # 131 файл, 0 ошибок
node --test tools/kit-crossplatform-tests.mjs   # 8/8
node /tmp/probe-chrome.mjs                      # snap-Chromium: OK 6.0 с и 6.4 с
```

Тесты: `tools/kit-crossplatform-tests.mjs` — пути/профиль/план, Windows-пути в `splitCommand`,
`npxInvocation`, наличие snap-фикса в `chrome.js`.
