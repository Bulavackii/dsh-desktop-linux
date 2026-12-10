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
собирает оба формата одной сборкой:

```sh
DSH_BUILD_FORMATS=deb,rpm bash build/ci-build.sh
```

Форматы: `deb`, `rpm`, `appimage` (порт умеет и AppImage, но подписанного канала для него пока нет).
Для `.rpm` в системе сборки нужен `rpmbuild` (`apt-get install rpm` на Ubuntu/Debian).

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
- готовые `.deb`/`.rpm` и `build-info.json` появятся в `releases/artifacts/`.

Первый запуск скачивает Electron, Node-runtime, Python, LibreOffice-kit и колёса Python. Если ваша
сеть не открывает `files.pythonhosted.org`, укажите зеркало PyPI — хеши всё равно проверяются:

```sh
-e DSH_PYPI_MIRROR=https://pypi.tuna.tsinghua.edu.cn
```

## На чистой Ubuntu 22.04 (как CI)

```sh
sudo apt-get install -y git curl xz-utils python3 build-essential pkg-config fakeroot dpkg-dev \
  file unzip xvfb libgtk-3-0 libnotify4 libnss3 libxtst6 xdg-utils libatspi2.0-0 libuuid1 \
  libsecret-1-0 libgbm1 libasound2 libxss1 rpm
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
| `overlay/files/apps/desktop/src/linux-update.ts` | подписанный канал обновлений `.deb` |
| `overlay/files/apps/desktop/src/linux-update-packages.ts` | выбор `.deb`/`.rpm` по семейству ОС и архитектуре, команды установки (чистые функции, тестируются `node --test`) |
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

## CI

`.github/workflows/build-linux.yml`:

1. checkout, Node 24.22.3, pnpm 11.28.5, системные зависимости;
2. гейт EOL: ни один отслеживаемый файл не должен быть CRLF (иначе shell-скрипты и патчи порта
   молча ломаются — так уже было), и все `.sh` проходят `bash -n`;
3. `node --test overlay/test/`, `build/test/release-channel.sh`, `build/test/install-detection.sh`,
   `build/test/glibc-gate-selftest.sh`;
4. `DSH_BUILD_FORMATS=deb,rpm bash build/ci-build.sh` с release-штампом;
5. проверка метаданных и состава `.deb` и `.rpm` (`dpkg-deb`, `rpm -qip/qlp`);
6. гейт glibc: ядро приложения ≤ 2.28 (Astra 1.7 / RED OS 7.3), движок речи ≤ 2.32;
7. подпись `latest.json` ключом из `LINUX_UPDATE_PRIVATE_KEY` (оба пакета в одном манифесте);
8. `tools/verify-update.mjs` (подпись + SHA-256 каждого пакета);
9. upload artifact и — при `publish: true` или push тега `v*` — GitHub Release.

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
```

Для запуска тестов нужен Docker Desktop/Engine. Результаты складываются в `releases/qa/<distro>/`
(логи и PNG-скриншоты).
