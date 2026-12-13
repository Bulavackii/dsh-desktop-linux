# DSH Desktop for Linux

Полноценный настольный клиент **DeepSeek Harness** для Linux в виде `.deb`, `.rpm` и `.pkg.tar.zst`: официальный
Electron-клиент из MIT-исходников DeepSeek Harness, портированный на Linux, с встроенным runtime,
подписанными обновлениями, плагинами, встроенным браузером и редактором кода.

| Семейство | ОС | Пакет | Статус |
|---|---|---|---|
| Debian | Ubuntu 22.04/24.04, Debian 12+ | `.deb` | проверено: 22/22 приёмочных теста |
| Debian | Astra Linux SE 1.7/1.8 | `.deb` | упаковка готова, см. [ограничения](docs/OS-MATRIX.md) |
| RPM | RED OS 7.3/8, ROSA 12+, Fedora 40/41 | `.rpm` | упаковка готова |
| RPM | ALT Linux 10/11 | `.rpm` через `apt-get install ./…` | упаковка готова |
| Arch | Arch Linux, Manjaro, EndeavourOS | `.pkg.tar.zst` | собрано и проверено в Arch-контейнере (см. [QA-RESULTS](docs/QA-RESULTS.md)) |

Полная матрица версий, glibc и ограничений — [docs/OS-MATRIX.md](docs/OS-MATRIX.md).

> Это независимая community-сборка, а не официальный релиз DeepSeek. Исходный код DeepSeek Harness
> распространяется по лицензии MIT; Linux-порт основан на MIT-наборе патчей
> `ffyfox/dsh-desktop-linux`, включённом в `vendor/port/`.

![DSH Desktop для Linux — интерфейс клиента: боковая панель сессий, рабочая область и правые панели «Файлы», «Терминал», «Браузер»](docs/assets/readme/hero.png)

## Windows и macOS Intel

Linux-пакеты — основной канал этого репозитория, но рядом лежат установщики для двух других платформ:

| Платформа | Архитектура | Файл | Как получен |
|---|---|---|---|
| Windows 10/11 | x64 | `.exe` | официальный установщик DeepSeek Harness |
| macOS 12+ | **Intel (x86_64)** | `.dmg` | собран из upstream `dsh-v0.2.3-alpha.4` этим репозиторием (unsigned) |
| Linux | amd64 / arm64 | `.deb`, `.rpm`, `.pkg.tar.zst` | этот репозиторий |

Скачать: **pre-release** [`v0.2.3-alpha.4-desktop.1`](https://github.com/Bulavackii/dsh-desktop-linux/releases/tag/v0.2.3-alpha.4-desktop.1). Он помечен pre-release, чтобы не перебивать Linux-канал обновлений.

Инструкции, контрольные суммы и ограничения: [docs/DOWNLOADS-WINDOWS-MACOS.md](docs/DOWNLOADS-WINDOWS-MACOS.md). Intel-сборка воспроизводится скриптом [build/macos/build-macos-intel.sh](build/macos/build-macos-intel.sh) или workflow [`build-macos-intel.yml`](.github/workflows/build-macos-intel.yml).

## Репозиторий

Один репозиторий содержит оба продукта:

- **Linux-клиент** — корень репозитория (`build/`, `overlay/`, `docs/`, `install.sh`): `.deb`/`.rpm`/`.pkg.tar.zst`,
  подписанные обновления, APT и dnf репозитории.
- **`dsh-desktop-kit`** — каталог [`kit/`](kit/README.md): 22 плагина и 38 навыков для DeepSeek
  Harness, публикуется в npm. Его тесты и публикация — отдельные workflow: `kit-test.yml`,
  `kit-publish.yml`, `kit-release.yml` (в них задан `working-directory: kit`). Для публикации нужен
  секрет репозитория `NPM_TOKEN`.

Так у продукта один код, один набор issue/PR и один CI: клиентские релизы и npm-пакет выходят из
этого репозитория, а `kit/` остаётся самостоятельным npm-пакетом (`npm i dsh-desktop-kit`).

> **Комплект плагинов.** Рекомендуемый набор для клиента — [`dsh-desktop-kit`](https://www.npmjs.com/package/dsh-desktop-kit):
> 22 плагина и 38 навыков для DeepSeek Harness (миссия качества с гейтами, `browser_qa`, 14 ролей).
> [Как поставить комплект](#комплект-плагинов-dsh-desktop-kit).

## Что внутри

| Возможность | Как реализовано |
|---|---|
| Полный агент | Официальный Electron-клиент + Host + профиль `desktop`; сессии, субагенты, команды, workflow, цели, расписания, MCP, скиллы |
| Без внешних зависимостей | В пакете уже лежат Node.js 24.22.3, pnpm 11, Python, LibreOffice-kit, ripgrep, движок распознавания речи. Node/Docker/pnpm на машине не нужны, первый запуск ничего не докачивает |
| Плагины | Штатный Plugin Manager и `dsh plugin …`, включая офлайн-установку из `.tgz`; маркетплейс и профиль переживают обновления |
| Обновления | Подписанный Ed25519-манифест → выбор `.deb`/`.rpm`/`.pkg.tar.zst` под ОС → проверка SHA-256 → установка через PolicyKit. Опционально — подписанные APT и dnf репозитории |
| Редактор кода | Отдельное окно **Code Editor…**: дерево файлов, вкладки, CodeMirror 6 с подсветкой, поиск, сохранение, защита от потери изменений. Работает только с папкой, выбранной через нативный диалог |
| Браузер | Штатная правая панель **Browser** (Electron `<webview>`): страницы, история, «открыть в системном браузере» |
| Терминал, файлы, документы | Штатные правые панели **Terminal**, **Files**, **Document Preview** (PDF, Office, изображения, код) |
| Безопасность | Изолированный Host только на loopback со случайным токеном, sandbox пользовательских namespace, блокировка навигации/попапов в редакторе и браузере, подписи обновлений |

## Установка одной командой

```sh
curl -fsSL https://raw.githubusercontent.com/Bulavackii/dsh-desktop-linux/master/install.sh | sudo bash
```

Скрипт определяет дистрибутив по `/etc/os-release` и архитектуру, скачивает из последнего GitHub
Release нужный пакет (`.deb`, `.rpm` или `.pkg.tar.zst`), сверяет SHA-256 и ставит системным менеджером. Постоянные
прямые ссылки на последние пакеты:
[deepseek-harness-linux-amd64.deb](https://github.com/Bulavackii/dsh-desktop-linux/releases/latest/download/deepseek-harness-linux-amd64.deb) ·
[deepseek-harness-linux-x86_64.rpm](https://github.com/Bulavackii/dsh-desktop-linux/releases/latest/download/deepseek-harness-linux-x86_64.rpm) ·
[deepseek-harness-linux-x86_64.pkg.tar.zst](https://github.com/Bulavackii/dsh-desktop-linux/releases/latest/download/deepseek-harness-linux-x86_64.pkg.tar.zst)
(рядом — `.sha256`).

Ещё два способа:

- вручную: скачать `.deb`/`.rpm`/`.pkg.tar.zst` из [Releases](https://github.com/Bulavackii/dsh-desktop-linux/releases) и
  поставить: `sudo apt install ./deepseek-harness-*.deb` или
  `sudo dnf install --nogpgcheck ./deepseek-harness-*.rpm` (ALT — `sudo apt-get install ./…rpm`),
  на Arch — `sudo pacman -U ./deepseek-harness-*.pkg.tar.zst`;
- через APT (обновления вместе с системой):

  ```sh
  curl -fsSL https://bulavackii.github.io/dsh-desktop-linux/install-apt-repo.sh | sudo bash
  sudo apt update && sudo apt install deepseek-harness
  ```

- через dnf (RED OS / ROSA; ALT — см. [OS-MATRIX.md](docs/OS-MATRIX.md)):

  ```sh
  curl -fsSL https://bulavackii.github.io/dsh-desktop-linux/rpm/install-rpm-repo.sh | sudo bash
  sudo dnf makecache && sudo dnf install deepseek-harness
  ```

> Сам пакет (≈340 МБ) в git-репозиторий не кладётся: GitHub ограничивает файлы 100 МБ. Пакеты
> живут в Releases, а репозитории — на GitHub Pages: APT в корне, RPM в `/rpm`.

## Установка

```sh
sudo apt install ./deepseek-harness-<release>-linux-amd64.deb
# или
sudo dnf install --nogpgcheck ./deepseek-harness-<release>-linux-x86_64.rpm
# или
sudo pacman -U ./deepseek-harness-<release>-linux-x86_64.pkg.tar.zst
```

Требуется glibc ≥ 2.28; ограничения по ОС — [docs/OS-MATRIX.md](docs/OS-MATRIX.md). Зависимости —
только стандартные библиотеки рабочего стола; менеджер пакетов поставит недостающие. После
установки приложение доступно в меню («DeepSeek Harness») и командой `deepseek-harness`. CLI `dsh`
включается по желанию из меню **«Управление командой dsh…»** (создаёт `/usr/local/bin/dsh`);
встроенный launcher работает сразу:
`"/opt/DeepSeek Harness/resources/runtime/cli/bin/dsh" --version`.

Проверить целостность:

```sh
sha256sum -c SHA256SUMS
dpkg -I deepseek-harness-*.deb | head
rpm -qip deepseek-harness-*.rpm
pacman -Qip deepseek-harness-*.pkg.tar.zst
```

## Обновления

В меню приложения: **Проверить наличие обновлений…**. Приложение:

1. читает подписанный манифест канала (`latest.json` + `latest.json.sig`);
2. проверяет Ed25519-подпись по ключу, встроенному в сборку;
3. выбирает пакет своего формата (`.deb`/`.rpm`/`.pkg.tar.zst`) по семейству ОС и архитектуре, скачивает его и
   сверяет размер и SHA-256 из манифеста;
4. показывает подтверждение и запускает установку через PolicyKit (`apt-get install --reinstall`
   для `.deb`, `dnf reinstall`/`rpm -Uvh --replacepkgs` для `.rpm`, `pacman -U --noconfirm` для
   `.pkg.tar.zst`) — пароль вводится в системном
   диалоге PolicyKit;
5. перезапускается.

Канал настраивается файлом `~/.config/dsh-desktop/update.json` (или `/etc/dsh-desktop/update.json`):

```json
{
  "source": { "kind": "github", "owner": "Bulavackii", "repo": "dsh-desktop-linux" },
  "channel": "stable",
  "autoCheck": true,
  "intervalHours": 24
}
```

Репозиторий проекта публичный, поэтому по умолчанию обновления работают без токена. Для приватного форка добавьте `"token": "ghp_…"` в `source`. Для
статического/офлайн-канала: `{"source": {"kind": "url", "url": "https://…/latest.json"}}` — подпись
и хеши проверяются всегда, HTTP запрещён (только HTTPS или `file:`).

Подробности и настройка APT-канала: [docs/UPDATES.md](docs/UPDATES.md).

## Редактор кода

**Меню → Code Editor…** открывает отдельное окно. Кнопка «Открыть папку» (или `Ctrl+O`) выбирает
проект; дальше — дерево файлов, вкладки, `Ctrl+S`, `Ctrl+F`, `Ctrl+W`. Файлы больше 5 МБ и двоичные
файлы не открываются. Окно загружает только локальную страницу из пакета, без сети, навигации и
всплывающих окон; каждый путь проверяется на принадлежность выбранной папке.

## Аккаунт, Google-вход и пополнение

- Вход открывает официальную страницу DeepSeek в **системном браузере** (`shell.openExternal`),
  поэтому Google и другие web-способы входа работают так же, как в браузере. Ссылку можно
  скопировать, если браузер не открылся.
- Пополнение и «Использование» открывают официальную страницу Platform во встроенном изолированном
  `WebContentsView`. Если конкретный платёжный провайдер требует системный браузер, используйте
  «Открыть в браузере» — сессия аккаунта сохраняется.
- Без аккаунта можно работать по официальному API-ключу (**Add API Key**).

## Плагины

**Settings → Plugins** — установка, обновление, отключение; **Plugin Market** — каталог. Для машин
без интернета: скачайте `.tgz` плагина и установите через Plugin Manager или `dsh plugin add
./plugin.tgz`. Плагины и настройки лежат в `$DSH_HOME` (`~/.dsh`) и не перезаписываются обновлением
приложения.

### Комплект плагинов dsh-desktop-kit

[![dsh-desktop-kit: версия на npm](https://img.shields.io/npm/v/dsh-desktop-kit?color=4d6bfe&label=dsh-desktop-kit)](https://www.npmjs.com/package/dsh-desktop-kit) [![dsh-desktop-kit: лицензия MIT](https://img.shields.io/npm/l/dsh-desktop-kit?color=4d6bfe)](https://www.npmjs.com/package/dsh-desktop-kit)

[`dsh-desktop-kit`](https://www.npmjs.com/package/dsh-desktop-kit) — 22 плагина и 38 навыков для
DeepSeek Harness в одном npm-пакете: миссия качества с фазами и гейтами G0–G13, браузерная проверка
`browser_qa` (сценарии, WCAG 2.2 AA, перф-бюджеты, пиксельный дифф), 14 ролей и 7 пресетов роя, MCP
с OAuth, token lab, Skills Studio, память проекта, guardrails и перенос профиля. Внешних
runtime-зависимостей нет.

| Слой | Что даёт |
|---|---|
| Качество | миссия с фазами, гейты G0–G13, evidence-трейл, приёмка и handoff |
| Проверка UI | `browser_qa`: audit, interact, a11y WCAG 2.2 AA, перф-бюджеты, пиксельный дифф |
| Команда | 14 ролей, 7 пресетов роя, общая доска, worktrees, фоновые задачи |
| Контур проекта | бриф и референсы, IA и контент, план с зависимостями, риски, релиз, откат |
| Платформа | MCP с OAuth, token lab, Skills Studio, память проекта, guardrails, уточнённые переводы |

Ставится в профиль `desktop`, который использует клиент:

```sh
dsh plugin --profile desktop add dsh-desktop-kit
```

CLI `dsh` включается из меню **«Управление командой dsh…»**; без него — **Settings → Plugins → Add
plugin** и npm-имя `dsh-desktop-kit`. После установки перезапустите окно (`Ctrl+R`). Требования —
DSH 0.2.x и Node.js ≥ 20: в клиенте уже есть. Лицензия MIT.

## Сборка из исходников

Воспроизводимая сборка — Ubuntu 22.04, Node 24.22.3, pnpm 11.28.5:

```sh
# Docker (рекомендуется)
docker build -t dsh-builder:ubuntu2204 build/container
docker run --rm -v "$PWD:/repo:ro" -v dsh-build:/build -v "$PWD/releases:/out" \
  dsh-builder:ubuntu2204 bash /repo/build/ci-build.sh
```

Версии зафиксированы: upstream `dsh-v0.2.3-alpha.4` (commit `da0d9842…`), набор Linux-патчей
`ffyfox/dsh-desktop-linux` (MIT, `vendor/port/`), оверлей проекта в `overlay/`. Подробности —
[docs/BUILD.md](docs/BUILD.md).

## Структура репозитория

```
build/                  Docker-образ, воспроизводимая сборка, приёмочные тесты
overlay/files/          файлы, добавляемые в upstream-дерево (updater, редактор, .env.linux)
overlay/patches/        минимальные патчи поверх пропатченного upstream (main.ts, electron-builder)
editor-src/             исходник CodeMirror-бандла редактора
vendor/port/            MIT-набор Linux-патчей (атрибуция сохранена)
tools/                  подпись и проверка канала обновлений, APT-репозиторий
keys/                   публичный ключ подписи обновлений
docs/                   установка, обновления, безопасность, сборка, QA
```

## Лицензии и атрибуция

- DeepSeek Harness — © DeepSeek, MIT.
- Linux-порт (патчи, скрипты) — © ffyfox, MIT (`vendor/port/LICENSE`).
- Настоящий проект — MIT (см. `LICENSE`).

«DeepSeek Harness» — товарный знак DeepSeek. Проект использует название только для описания
совместимости; он не является официальным продуктом и не аффилирован с DeepSeek.

### ARM64 (Байкал-М и другие arm64-системы)

Начиная с релиза `0.2.3-alpha.4-linux.5` публикуются arm64-пакеты; `install.sh` сам выбирает
архитектуру по `uname -m`:

```sh
curl -fsSL https://raw.githubusercontent.com/Bulavackii/dsh-desktop-linux/master/install.sh | sudo bash
```

Прямые ссылки: [deepseek-harness-linux-arm64.deb](https://github.com/Bulavackii/dsh-desktop-linux/releases/latest/download/deepseek-harness-linux-arm64.deb),
[deepseek-harness-linux-aarch64.rpm](https://github.com/Bulavackii/dsh-desktop-linux/releases/latest/download/deepseek-harness-linux-aarch64.rpm)
(рядом — `.sha256`). Встроенный updater и подписанный манифест несут обе архитектуры.
APT/dnf-репозитории на GitHub Pages пока публикуют только amd64; для arm64 используйте
`.deb`/`.rpm` из Releases или `install.sh`.
