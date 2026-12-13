# Результаты приёмки

Дата: 2026-12-09. Пакет: `deepseek-harness-0.2.3-alpha.4-linux-amd64-unsigned.deb`
(339 587 656 байт, SHA-256 `12f9dd4ffbdc3bfc3def1c42a06c76d821044538f6cc3eeb1df540ab59c267e8`).

## Итог

| Дистрибутив | PASS | FAIL | Скриншоты |
|---|---|---|---|
| Ubuntu 22.04 (jammy) | 22 | 0 | `releases/qa/ubuntu-22.04/screens/` |
| Ubuntu 24.04 (noble) | 22 | 0 | `releases/qa/ubuntu-24.04/screens/` |
| Debian 12 (bookworm) | 22 | 0 | `releases/qa/debian-12/screens/` |

Каждый прогон: чистая Docker-среда (`build/test/Dockerfile.qa`), офлайн-установка пакета через
`apt-get install ./deb` с предустановленными зависимостями, Xvfb + openbox, `--no-sandbox
--disable-gpu` только для тестового запуска.

## Что проверяется (`build/test/in-container.sh`)

1. `apt install ./deb`; метаданные (`Package`, `Depends`, `Maintainer`, `Homepage`).
2. Установленная раскладка: `/usr/bin/deepseek-harness`, desktop-файл, встроенный launcher `dsh`,
   каталог приложения, primary runtime, ассеты редактора, встроенный Node.
3. `dsh --version` → `0.2.3-alpha.4`; наличие подсистемы `dsh plugin` (`plugin --help`).
4. GUI: окно приветствия открывается, скриншот снимается.
5. Окно редактора: открытие папки, файл из дерева, ввод текста, `Ctrl+S`, проверка изменений на
   диске; раскрытие вложенного каталога (`src/nested.txt`); скриншоты `02`–`04`, `07`.
6. Подписанный канал: валидный `latest.json` принимается (диалог «Check for Updates»), изменённый
   манифест отвергается (диалог «Update failed»).
7. Встроенный Node = 24.22.3, `runtime/versions.json` = Node 24.22.3 + pnpm 11.28.5.
8. Sandbox: пакет не несёт setuid `chrome-sandbox`, рассчитывает на непривилегированные user
   namespaces (upstream-порт).

## Отдельно проверено вне контейнеров

- **APT-канал на GitHub Pages**: `publish-apt.yml` подписал репозиторий и выложил его на Pages.
  В чистой Ubuntu 24.04 `curl …/install-apt-repo.sh | bash` добавил источник, `apt-get update`
  принял `InRelease` без предупреждений, `apt-cache policy` показал `0.2.3~alpha.4` из
  `https://bulavackii.github.io/dsh-desktop-linux`, а полная установка
  `apt-get install deepseek-harness` завершилась успешно; `dpkg -s` — `install ok installed`,
  встроенный `dsh --version` → `0.2.3-alpha.4`.
- **Установка одной командой**: стабильный asset `deepseek-harness-linux-amd64.deb` и его
  `.sha256` опубликованы в Release, `install.sh` скачивает их по постоянному URL, проверяет хеш и
  ставит пакет через apt.
- **Подпись канала**: `node tools/verify-update.mjs --dir releases/update` → OK; изменённый
  манифест → FAIL (signature invalid).
- **Живой анонимный канал**: после публикации репозитория приложение без токена обратилось к
  GitHub Releases API, скачало `latest.json`, проверило подпись встроенным ключом и показало
  «You are up to date. Installed release: 0.2.3-alpha.4-linux.1» (скриншот
  `releases/qa/live-update/live-update.png`).
- **APT-канал**: подписанный `InRelease` собирается `tools/make-apt-repo.sh`; `apt-get update`
  принимает репозиторий, `apt-cache policy` видит версию, `apt-get install -s` разрешает
  зависимости; подмена `Packages.gz` отвергается (`Hash Sum mismatch`).
- **Smoke-тесты упаковщика**: Office-конвертация DOCX/XLSX/PPTX → PDF, установка и удаление
  плагинов офлайн, `dsh web` — пройдены в процессе сборки.
- **Проверка зависимостей**: симуляция установки на Ubuntu 24.04 выбирает `libasound2t64`,
  `libgtk-3-0t64`, `libatspi2.0-0t64` (а не OSS-совместимую заглушку `liboss4-salsa-asound2`,
  которая ломала Electron отсутствующим символом ALSA).

## Замечания

- В тестовой среде без GPU окно рендерится артефактами, поэтому тесты запускают Electron с
  `--disable-gpu`; на реальном рабочем столе GPU/software compositing работает штатно.
- Полный OAuth-вход и оплата требуют живого аккаунта и не автоматизируются. Вход выполняется в
  системном браузере (Google-вход как на сайте), страница пополнения — официальная Platform.
- Трудоустройство CI: `.github/workflows/build-linux.yml` собирает пакет, подписывает канал,
  проверяет подпись и публикует GitHub Release (нужны секреты `LINUX_UPDATE_PRIVATE_KEY`,
  опционально `APT_GPG_PRIVATE_KEY`).

## Расширение матрицы: RPM и российские ОС (2026-12-10)

Добавлена поддержка RPM-дистрибутивов и Astra Linux на уровне сборки, подписи, установщика и
каналов обновлений. Приёмочные прогоны на этих ОС **ещё не выполнялись** (нужны лицензионные VM
образы Astra/RED OS/ALT/ROSA), поэтому статус в матрице — «упаковка готова», а не «проверено».

Что теперь проверяется автоматически без VM и Docker (входит в CI):

| Проверка | Команда | Что ловит |
|---|---|---|
| Канал обновлений (подпись, оба формата, подмена пакета, чужая архитектура) | `bash build/test/release-channel.sh` | ошибки `sign-release.mjs`/`verify-update.mjs` |
| Детекция дистрибутива установщиком | `bash build/test/install-detection.sh` | Astra/RED OS/ALT/ROSA/Fedora/openSUSE, arm64, неизвестная ОС |
| Выбор пакета и команды установки в приложении | `node --test overlay/test/linux-update-packages.test.mjs` | семейство/архитектура/команда (deb, dnf, yum, apt-rpm, rpm) |
| Бюджет glibc | `bash build/test/glibc-gate.sh --package <артефакт>` | тихое повышение требований выше 2.28 (речь — 2.32) |
| Переводы строк | CI-гейт `git ls-files --eol` | CRLF в скриптах и патчах порта (раньше ломал сборку полностью) |

Публикация репозиториев теперь одним workflow (`publish-repos.yml`): APT в корне Pages, RPM в
`/rpm`, две подписи одним ключом `APT_GPG_PRIVATE_KEY`.

### Что осталось проверить на реальных системах

1. Astra Linux SE 1.7/1.8: установка `.deb`, запуск без `--no-sandbox`, Parsec/замкнутая среда,
   работа PolicyKit при обновлении, недоступность распознавания речи на 1.7 (glibc 2.32).
2. RED OS 7.3: `rpm -qp --requires` нового пакета, установка при rpm 4.11, `PAYLOADCOMPRESSOR`.
3. RED OS 8, ROSA 12+: `dnf install --nogpgcheck`, повторная установка (`dnf reinstall`).
4. ALT Linux 10/11: `apt-get install ./…rpm`, зависимости `libgtk+3`-имен.
5. ARM64 (Baikal-M): сборка на native arm64 runner и запуск; публикуемого канала пока нет.

## Выпуск 0.2.3-alpha.4-linux.2 — подтверждение канала (2026-12-10)

Собран из `master` workflow `build-linux` (run 48567155388), опубликован GitHub Release
[v0.2.3-alpha.4-linux.2](https://github.com/Bulavackii/dsh-desktop-linux/releases/tag/v0.2.3-alpha.4-linux.2),
репозитории — workflow `publish-repos` (run 48574274208).

| Артефакт | Размер | SHA-256 (совпадает с подписанным манифестом) |
|---|---|---|
| `deepseek-harness-linux-amd64.deb` | 339 818 260 | `7df5e0c6…fc28bf` |
| `deepseek-harness-linux-x86_64.rpm` | 290 469 401 | `b73bb4d7…770d4c` |
| `latest.json` + `latest.json.sig` | 5 009 + 89 | Ed25519, проверено встроенным ключом |

Проверки на этом выпуске:

1. **Сборка обоих пакетов** из зафиксированного upstream `dsh-v0.2.3-alpha.4` (commit `da0d9842…`) — `.deb` и `.rpm`
   собраны за один проход (`DSH_BUILD_FORMATS=deb,rpm`), внутри пакета прошли smoke-тесты Office-конвертации,
   CLI-плагинов и `dsh web`.
2. **glibc-гейт** по 133 ELF-бинарникам каждого пакета: худшее требование ядра — **2.28**, движка речи
   (`sherpa-onnx.node`) — **2.32**. Это эмпирически подтверждает пол матрицы: Astra 1.7 / RED OS 7.3 (glibc 2.28)
   совместимы, речь на них недоступна.
3. **Канал обновлений**: `node tools/verify-update.mjs` с production-ключом → `OK 0.2.3-alpha.4-linux.2 (deb + rpm)`,
   размеры и SHA-256 обоих пакетов совпали.
4. **Установщик**: `install.sh` с подписанным манифестом выбрал и проверил `.deb` для Ubuntu и Astra x86_64,
   `.rpm` для RED OS; для arm64 (пакет не публикуется) выдал понятную ошибку со списком опубликованных форматов.
5. **Живые каналы**: APT `InRelease` подписан, `Packages.gz` содержит `deepseek-harness 0.2.3~alpha.4` с зависимостями
   `libgtk-3-0t64 | libgtk-3-0`, `libasound2t64 | libasound2`; RPM `repodata/repomd.xml` + подпись и
   `deepseek-harness.repo` с `repo_gpgcheck=1` отдаются по HTTPS.
6. **npm**: `dsh-desktop-kit@2.40.1` опубликован (latest) из bridge-workflow старого репозитория — токен
   `NPM_TOKEN` остаётся там, пока он не добавлен в общий репозиторий.

Что осталось: приёмка на реальных Astra Linux / RED OS / ALT / ROSA (нужны VM с лицензиями) и arm64-канал.

## Приёмка 0.2.3-alpha.4-linux.4 (2026-12-10, Docker-матрица)

Итог: **11 окружений, 10 зелёных**. Все прогоны — чистая среда, пакет ставится системным
менеджером из реальных репозиториев дистрибутива, GUI под Xvfb, редактор, CLI, sandbox.

| Окружение | Пакет | Результат |
|---|---|---|
| Ubuntu 22.04 | deb | PASS 23/23 |
| Ubuntu 24.04 | deb | PASS 23/23 |
| Debian 12 | deb | PASS 23/23 |
| Debian 13 (t64) | deb | PASS 23/23 |
| Debian 10 = база Astra 1.7, glibc 2.28 | deb | PASS 23/23 |
| Fedora 40 | rpm (capabilities) | PASS 20/20 |
| Fedora 41 | rpm (capabilities) | PASS 20/20 |
| Rocky Linux 9 = прокси RED OS 8 | rpm (capabilities) | PASS 20/20 |
| AlmaLinux 8 = пол glibc 2.28 | rpm (capabilities) | PASS 20/20 |
| ALT Linux p10 | rpm (alt-вариант) | PASS 20/20 |
| ALT Linux p11 (Sisyphus) | rpm (alt-вариант) | FAIL: в образе нет `libpthread.so.0`; `apt-get install glibc-pthread` — и приложение работает |

Найденные и исправленные дефекты:

1. `libdbusmenu-glib` не существует в EL/Fedora (пакет называется `libdbusmenu`) → RPM-зависимости
   переведены на SONAME-возможности `libgtk-3.so.0()(64bit)` и т. п.; для ALT добавлен отдельный
   вариант с ALT-именами (`libgtk+3`, `libalsa`, `libdbusmenu`, `libgbm`), потому что apt-rpm не
   умеет resolver capability-зависимостей. Манифест несёт `variant: alt`, установщик и updater
   выбирают его по `ID` из `/etc/os-release`.
2. Конфликт build-id: пакет ставил `/usr/lib/.build-id/…`, совпадающий с `libXau` на AlmaLinux 8 →
   `%_build_id_links none`, build-id-ссылки больше не создаются.
3. `in-container.sh`: не обновлял списки APT на чистом образе (Debian 13/10), не работал без `su`
   (ALT), не знал про отсутствие `xvfb-run` в ALT (Xvfb есть) — добавлены apt-get update, runuser/
   setpriv-fallback, минимальный `xvfb-run`, PATH-обёртка для абсолютного launcher ALT.
4. Deb- и rpm-приёмка сведены в один format-aware скрипт; добавлены `qa-provision.sh` (deb/fedora/el/
   alt), `Dockerfile.qa-generic`, `build/test/run-matrix.ps1`; сборка выпускает три пакета.

Не проверено вживую (нет доступа к лицензионным образам вендоров): Astra SE, RED OS, ROSA.
Их базы покрыты прокси-прогонами Debian 10/12, Rocky 9 и AlmaLinux 8; пакеты для них собираются и
подписаны. ALT p11 — rolling Sisyphus, требует `glibc-pthread` (одна команда).

## ARM64 — приёмка (2026-12-10, linux.5)

Сборка — нативно на GitHub arm64-раннере (`ubuntu-22.04-arm`), workflow `build-linux-arm64.yml`:
`deepseek-harness-0.2.3-alpha.4-linux.5-linux-arm64.deb` (317 369 352 байт) и
`…-linux-aarch64.rpm` (270 675 189 байт), ALT-вариант aarch64, подписаны в общий multi-arch
манифест вместе с amd64.

Нативная приёмка (`test-arm64.yml`, прогон 48643950220) — **PASS**:

- `sudo apt-get install ./deepseek-harness-linux-arm64.deb` → пакет `0.2.3~alpha.4`, Architecture `arm64`;
- CLI: `dsh --version` → `0.2.3-alpha.4`, `dsh plugin --help` работает, встроенный Node отвечает;
- GUI: окно приветствия открылось под Xvfb (`windows=1`), скриншот снят;
- `rpm -qip` для aarch64-RPM: Name/Version/Architecture и Requires корректны;
- `install.sh` выбирает `deepseek-harness-linux-arm64.deb` из подписанного манифеста (`VERIFY OK`);
- ALT aarch64: `install.sh` выбирает `deepseek-harness-linux-alt-aarch64.rpm`.

Под qemu-user (Docker `--platform linux/arm64`) установка arm64-пакетов проходит, но Electron
падает с SIGTRAP — это ограничение эмуляции, а не пакета; поэтому GUI проверен на нативном
arm64-раннере.

## Arch Linux — упаковка и приёмка (2026-12-13, linux.5 / linux.6)

Добавлен третий формат: `.pkg.tar.zst` для Arch Linux, Manjaro и EndeavourOS. Пакет собирается из
того же payload, что `.deb`, скриптом `build/arch/make-arch-package.sh`; это гарантирует одинаковые
файлы приложения на всех семействах. Установщик (`install.sh`), встроенный updater и подписанный
манифест получили семейство `pkg`.

Структурные проверки `build/test/arch-package.sh` (linux.5, пакет 333 587 696 байт, установленный
размер 1 269 555 149 байт) — **PASS**:

- `.PKGINFO`: `pkgname=deepseek-harness`, `pkgver=0.2.3_alpha.4_linux.5-1`, `arch=x86_64`, 11
  runtime-зависимостей (Arch-имена), `conflict=deepseek-harness-desktop`;
- `.INSTALL` содержит `post_install`, `post_upgrade`, `pre_remove`, `post_remove` и логику
  `chrome-sandbox`/AppArmor/кэшей;
- состав: бинарник, `resources/runtime/primary-runtime`, desktop-entry, symlink
  `/usr/bin/deepseek-harness` → `/opt/DeepSeek Harness/deepseek-harness`;
- файловый набор совпадает с `.deb` (30 293 файла, сравнивались все пути);
- в архиве у `chrome-sandbox` нет setuid-бита — режим выставляет `.INSTALL` при установке.

Приёмка в одноразовом `archlinux:latest` (Docker, `build/test/arch-acceptance.sh`) — **PASS**:

- `pacman -U` ставит `deepseek-harness 0.2.3_alpha.4_linux.5-1`; `pacman -Qi` показывает gtk3 в
  зависимостях и конфликт с AUR-пакетом;
- `desktop-file-validate` проходит;
- встроенный CLI: `dsh --version` → `0.2.3-alpha.4`;
- GUI: Electron стартует под Xvfb, окно мапится (`xdotool search` + `xwininfo`), `chrome-sandbox`
  получает режим 4755 на ядре без user-namespace;
- удаление `pacman -R` не оставляет файлов: `/opt/DeepSeek Harness`, symlink и desktop-entry
  исчезают.

Финальный пакет linux.6 (`deepseek-harness-0.2.3-alpha.4-linux.6-linux-x86_64.pkg.tar.zst`,
333 537 640 байт, установленный размер 1 269 595 690 байт) прошёл ту же приёмку в чистом
`archlinux:latest`, включая **апгрейд поверх linux.5**:

- baseline: `pacman -U` linux.5 → `0.2.3_alpha.4_linux.5-1`;
- апгрейд: `pacman -U` linux.6 → `0.2.3_alpha.4_linux.6-1` (in-place, без удаления);
- далее — метаданные, desktop-entry, CLI `0.2.3-alpha.4`, GUI под Xvfb, чистое удаление — PASS.

Не проверено: приёмка на реальном рабочем столе Arch (KDE/GNOME/Wayland) и обновление через
встроенный updater с диалогом PolicyKit — для второго нужна интерактивная аутентификация. В
контейнере проверены установка, апгрейд, запуск, GUI и удаление.
