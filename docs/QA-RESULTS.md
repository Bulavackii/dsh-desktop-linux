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
