# DSH Desktop for Linux

Полноценный настольный клиент **DeepSeek Harness** для Ubuntu и Debian в виде `.deb`: официальный
Electron-клиент из MIT-исходников DeepSeek Harness, портированный на Linux, с встроенным runtime,
подписанными обновлениями, плагинами, встроенным браузером и редактором кода.

> Это независимая community-сборка, а не официальный релиз DeepSeek. Исходный код DeepSeek Harness
> распространяется по лицензии MIT; Linux-порт основан на MIT-наборе патчей
> `ffyfox/dsh-desktop-linux`, включённом в `vendor/port/`.

## Что внутри

| Возможность | Как реализовано |
|---|---|
| Полный агент | Официальный Electron-клиент + Host + профиль `desktop`; сессии, субагенты, команды, workflow, цели, расписания, MCP, скиллы |
| Без внешних зависимостей | В `.deb` уже лежат Node.js 24.22.3, pnpm 11, Python, LibreOffice-kit, ripgrep, движок распознавания речи. Node/Docker/pnpm на машине не нужны, первый запуск ничего не докачивает |
| Плагины | Штатный Plugin Manager и `dsh plugin …`, включая офлайн-установку из `.tgz`; маркетплейс и профиль переживают обновления |
| Обновления | Подписанный Ed25519-манифест → скачивание `.deb` → проверка SHA-256 → установка через PolicyKit. Опционально — подписанный APT-репозиторий |
| Редактор кода | Отдельное окно **Code Editor…**: дерево файлов, вкладки, CodeMirror 6 с подсветкой, поиск, сохранение, защита от потери изменений. Работает только с папкой, выбранной через нативный диалог |
| Браузер | Штатная правая панель **Browser** (Electron `<webview>`): страницы, история, «открыть в системном браузере» |
| Терминал, файлы, документы | Штатные правые панели **Terminal**, **Files**, **Document Preview** (PDF, Office, изображения, код) |
| Безопасность | Изолированный Host только на loopback со случайным токеном, sandbox пользовательских namespace, блокировка навигации/попапов в редакторе и браузере, подписи обновлений |

## Установка одной командой

```sh
curl -fsSL https://raw.githubusercontent.com/Bulavackii/dsh-desktop-linux/master/install.sh | sudo bash
```

Скрипт скачивает актуальный `.deb` из последнего GitHub Release, сверяет SHA-256 и ставит через
`apt`. Постоянная прямая ссылка на последний пакет:
[deepseek-harness-linux-amd64.deb](https://github.com/Bulavackii/dsh-desktop-linux/releases/latest/download/deepseek-harness-linux-amd64.deb)
(рядом — `.sha256`).

Ещё два способа:

- вручную: скачать `.deb` из [Releases](https://github.com/Bulavackii/dsh-desktop-linux/releases) и
  `sudo apt install ./deepseek-harness-*.deb`;
- через APT (обновления вместе с системой):

  ```sh
  curl -fsSL https://bulavackii.github.io/dsh-desktop-linux/install-apt-repo.sh | sudo bash
  sudo apt update && sudo apt install deepseek-harness
  ```

> Сам `.deb` (≈340 МБ) в git-репозиторий не кладётся: GitHub ограничивает файлы 100 МБ. Пакет
> живёт в Releases, а APT-репозиторий — на GitHub Pages.

## Установка

```sh
sudo apt install ./deepseek-harness-<release>-linux-amd64.deb
```

Зависимости — только стандартные библиотеки рабочего стола; `apt` поставит недостающие. После
установки приложение доступно в меню («DeepSeek Harness») и командой `deepseek-harness`. CLI `dsh`
включается по желанию из меню **«Управление командой dsh…»** (создаёт `/usr/local/bin/dsh`);
встроенный launcher работает сразу:
`"/opt/DeepSeek Harness/resources/runtime/cli/bin/dsh" --version`.

Проверить целостность:

```sh
sha256sum -c SHA256SUMS
dpkg -I deepseek-harness-*.deb | head
```

## Обновления

В меню приложения: **Проверить наличие обновлений…**. Приложение:

1. читает подписанный манифест канала (`latest.json` + `latest.json.sig`);
2. проверяет Ed25519-подпись по ключу, встроенному в сборку;
3. скачивает `.deb` и сверяет размер и SHA-256 из манифеста;
4. показывает подтверждение и запускает `pkexec apt-get install --reinstall` — пароль вводится в
   системном диалоге PolicyKit;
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
