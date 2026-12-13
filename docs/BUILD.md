# Сборка

## Что и откуда берётся

| Слой | Источник | Фиксация |
|---|---|---|
| Ядро DSH | `github.com/deepseek-ai/deepseek-harness` | тег `dsh-v0.2.3-alpha.4`, commit `da0d9842537f4ce472691d53ad9467eaa5a0b0a8` |
| Linux-порт | `github.com/ffyfox/dsh-desktop-linux` (MIT) | `vendor/port/`, набор патчей 0001–0020 и скрипты сборки |
| Наш оверлей | этот репозиторий | `overlay/files/` + `overlay/patches/0100,0101` |
| Node/pnpm | nodejs.org / npm | Node 24.22.3, pnpm 11.28.5 (совпадает с требованиями upstream) |

Сборка воспроизводима: скрипт `build/ci-build.sh` скачивает ровно этот тег, проверяет commit,
накладывает патчи порта, затем оверлей, и собирает пакеты. По умолчанию — `.deb`; релизный CI
собирает все форматы одной сборкой:

```sh
DSH_BUILD_FORMATS=deb,rpm,arch bash build/ci-build.sh
```

Форматы: `deb`, `rpm`, `arch`, `appimage` (порт умеет и AppImage, но подписанного канала для него
пока нет). `arch` — это pacman-пакет `.pkg.tar.zst`: он собирается из того же payload, что `.deb`
(`build/arch/make-arch-package.sh`), поэтому требует и `deb` в списке форматов. Для `.rpm` в системе
сборки нужен `rpmbuild` (`apt-get install rpm` на Ubuntu/Debian), для `.pkg.tar.zst` — `zstd`
(`libarchive-tools` — опционально, для `.MTREE`).

## Локально в Docker (рекомендуется)

```sh
docker build -t dsh-builder:ubuntu2204 build/container

docker run --rm \
  -v "$PWD:/repo:ro" \
  -v dsh-build:/build \
  -v "$PWD/releases:/out" \
  dsh-builder:ubuntu2204 bash /repo/build/ci-build.sh
```

Особенности:

- образ содержит Node 24.22.3, pnpm, git, Python, build-essential и библиотеки Electron;
- для `.rpm` в образ добавлен пакет `rpm` (даёт `rpmbuild`);
- `/build` — постоянный volume: кэш pnpm (~/.pnpm-store) и скачанные runtime-артефакты переживают
  перезапуски, повторная сборка занимает минуты;
- готовые `.deb`/`.rpm`/`.pkg.tar.zst` и `build-info.json` появятся в `releases/artifacts/`.

Первый запуск скачивает Electron, Node-runtime, Python, LibreOffice-kit и колёса Python. Если ваша
сеть не открывает `files.pythonhosted.org`, укажите зеркало PyPI — хеши всё равно проверяются:

```sh
-e DSH_PYPI_MIRROR=https://pypi.tuna.tsinghua.edu.cn
```

## На чистой Ubuntu 22.04 (как CI)

```sh
sudo apt-get install -y git curl xz-utils python3 build-essential pkg-config fakeroot dpkg-dev \
  file unzip xvfb libgtk-3-0 libnotify4 libnss3 libxtst6 xdg-utils libatspi2.0-0 libuuid1 \
  libsecret-1-0 libgbm1 libasound2 libxss1 rpm zstd libarchive-tools
curl -fsSL https://nodejs.org/dist/v24.22.3/node-v24.22.3-linux-x64.tar.xz | sudo tar -xJ -C /opt
sudo ln -sf /opt/node-v24.22.3-linux-x64/bin/node /usr/local/bin/node
sudo ln -sf /opt/node-v24.22.3-linux-x64/bin/npm /usr/local/bin/npm
sudo npm i -g pnpm@11.28.5

git clone <this repo> dsh-desktop-linux && cd dsh-desktop-linux
bash build/ci-build.sh      # нужны ~15 ГБ диска и сеть
```

## Что делает оверлей

| Файл | Назначение |
|---|---|
| `overlay/files/apps/desktop/src/linux-update.ts` | подписанный канал обновлений Linux-пакетов |
| `overlay/files/apps/desktop/src/linux-update-packages.ts` | выбор `.deb`/`.rpm`/`.pkg.tar.zst` по семейству ОС и архитектуре, команды установки (чистые функции, тестируются `node --test`) |
| `overlay/files/apps/desktop/src/linux-update-key.ts` | публичный ключ + штамп релиза (подставляется при сборке) |
| `overlay/files/apps/desktop/src/linux-editor.ts` | окно редактора кода |
| `overlay/files/apps/desktop/resources/editor/` | страница редактора и CodeMirror-бандл |
| `overlay/files/apps/desktop/.env.linux` | APP_ID, maintainer, homepage для `.deb` |
| `overlay/patches/0100-linux-update.patch` | подключение updater/редактора к меню и жизненному циклу Electron |
| `overlay/patches/0101-linux-editor-packaging.patch` | упаковка ресурсов редактора в `.deb` |

Патчи — обычные unified diff поверх пропатченного upstream; генерируются из временных git-деревьев
(`.recon/patchgen*` не коммитятся). При обновлении upstream патчи нужно перегенерировать.

## Версия релиза

- Версия приложения остаётся upstream (`0.2.3-alpha.4`) — от неё зависят клиентские заголовки Platform.
- Наш релизный штамп (`0.2.3-alpha.4-linux.N`) вшивается в сборку и публикуется в манифесте; именно
  по нему работает сравнение обновлений.
- Номер сборки: `DSH_LINUX_RELEASE=0.2.3-alpha.4-linux.3` при сборке, либо `DSH_BUILD_NUMBER=3`.

```sh
docker run ... -e DSH_LINUX_RELEASE=0.2.3-alpha.4-linux.2 ... bash /repo/build/ci-build.sh
```

Deb-версия пакета остаётся `0.2.3-alpha.4`, поэтому updater ставит пакет с `--reinstall`
(это осознанно: dpkg не откажется переустановить ту же версию, а SHA-256 гарантирует нужный файл).
Для RPM то же самое: версия пакета (NEVRA) не меняется между Linux-релизами, поэтому updater
использует `dnf reinstall` / `rpm -Uvh --replacepkgs`, а не `install`.
В pacman-пакете дефисы релизного штампа заменяются на подчёркивания (`0.2.3_alpha.4_linux.6`):
Arch не допускает `-` в `pkgver`. Установка и обновление идут через `pacman -U`, который
переставляет ту же запись пакета.

## CI

`.github/workflows/build-linux.yml`:

1. checkout, Node 24.22.3, pnpm 11.28.5, системные зависимости;
2. гейт EOL: ни один отслеживаемый файл не должен быть CRLF (иначе shell-скрипты и патчи порта
   молча ломаются — так уже было), и все `.sh` проходят `bash -n`;
3. `node --test overlay/test/`, `build/test/release-channel.sh`, `build/test/install-detection.sh`,
   `build/test/glibc-gate-selftest.sh`;
4. `DSH_BUILD_FORMATS=deb,rpm,arch bash build/ci-build.sh` с release-штампом;
5. проверка метаданных и состава `.deb`, `.rpm` и `.pkg.tar.zst` (`dpkg-deb`, `rpm -qip/qlp`,
   `bsdtar -xOf … .PKGINFO`);
6. гейт glibc: ядро приложения ≤ 2.28 (Astra 1.7 / RED OS 7.3), движок речи ≤ 2.32;
7. структурная проверка pacman-пакета (`build/test/arch-package.sh`: метаданные, скриптлеты,
   совпадение файлов с `.deb`) и приёмка в одноразовом `archlinux`-контейнере
   (`build/test/arch-acceptance-docker.sh`: `pacman -U`, CLI, GUI под Xvfb, удаление);
8. подпись `latest.json` ключом из `LINUX_UPDATE_PRIVATE_KEY` (все пакеты в одном манифесте;
   при `arm64_run` — ещё и arm64-набор из отдельного workflow);
9. `tools/verify-update.mjs` (подпись + SHA-256 каждого пакета);
10. upload artifact и — при `publish: true` или push тега `v*` — GitHub Release.

Публикация репозиториев — отдельный workflow `publish-repos.yml`: один деплой Pages, APT в корне,
RPM в `/rpm`.

## Тесты

```sh
# приёмочные тесты в чистых Ubuntu 22.04/24.04 и Debian 12 (Xvfb, установка, окно, редактор)
pwsh -File build/test/run-all.ps1

# единичная проверка канала обновлений
node tools/verify-update.mjs --dir dist/update

# проверки без Docker и сети
node --test overlay/test/linux-update-packages.test.mjs
bash build/test/release-channel.sh
bash build/test/install-detection.sh
bash build/test/glibc-gate-selftest.sh

# Arch-пакет: структура и приёмка в одноразовом Arch-контейнере
bash build/test/arch-package.sh --package dist/artifacts/*.pkg.tar.zst --deb dist/artifacts/*-linux-amd64.deb
bash build/test/arch-acceptance-docker.sh --package dist/artifacts/*.pkg.tar.zst
```

Для запуска тестов нужен Docker Desktop/Engine. Результаты складываются в `releases/qa/<distro>/`
(логи и PNG-скриншоты).
