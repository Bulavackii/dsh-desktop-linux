# Обновления

Канал обновлений Linux-сборки подписан. Приложение не устанавливает ничего, что не подтверждено
Ed25519-подписью и SHA-256 из подписанного манифеста.

## Как это работает

1. **Проверка канала.** Приложение читает `latest.json` (GitHub Releases API или статический URL) и
   `latest.json.sig`.
2. **Подпись.** `latest.json.sig` — Ed25519-подпись точных байтов `latest.json`. Публичный ключ
   встроен в приложение (`apps/desktop/src/linux-update-key.ts`) и в `keys/linux-update-public.mjs`.
   Неподписанный или изменённый манифест отвергается до чтения полей.
3. **Версия.** Сравнивается `release` (semver, например `0.2.3-alpha.4-linux.2`) с версией текущей
   сборки. Обновлением считается только больший semver.
4. **Выбор пакета.** Манифест несёт список `packages`; приложение определяет семейство ОС по
   `/etc/os-release` (`ID`, `ID_LIKE`, запасной вариант — наличие `dpkg`/`rpm`) и архитектуру по
   `process.arch`, затем берёт пакет своего формата: `.deb` на Debian/Ubuntu/Astra, `.rpm` на
   RED OS/ALT/ROSA/Fedora, `.pkg.tar.zst` на Arch/Manjaro/EndeavourOS. Если выпуск не содержит
   пакета для этой машины, обновление не предлагается — вместо «скачали и не поставили»
   показывается понятная ошибка.
5. **Скачивание.** Пакет качается по URL из манифеста (или как GitHub asset с тем же именем) и
   сверяется с `size` и `sha256` из подписанного манифеста.
6. **Установка.** После подтверждения пакет ставится через PolicyKit:
   `.deb` — `pkexec apt-get install -y --reinstall --allow-downgrades <путь>`;
   `.rpm` — `pkexec dnf reinstall -y --nogpgcheck <путь>` (RED OS/ROSA), затем `yum reinstall`,
   `apt-get install --reinstall` (ALT) или `rpm -Uvh --replacepkgs --oldpackage` как запасной путь.
   `.pkg.tar.zst` — `pkexec pacman -U --noconfirm <путь>` (Arch; пакет ставится поверх той же
   установки, отдельный репозиторий не нужен).
   `reinstall`/`--replacepkgs` обязательны: версия RPM-пакета равна версии приложения, и обычный
   `install` для той же NEVRA был бы пустой операцией. Если `pkexec` нет, используется
   `sudo -n` (когда он настроен), иначе показывается инструкция открыть файл пакета вручную.
   После установки приложение перезапускается.

Автопроверка: через 30 секунд после старта и далее раз в `intervalHours` (по умолчанию 24 ч).
При наличии обновления показывается системное уведомление. Ручная проверка — в меню приложения.

## Конфигурация

Порядок поиска (первый найденный файл выигрывает):

1. `$DSH_DESKTOP_LINUX_UPDATE_CONFIG`;
2. `$XDG_CONFIG_HOME/dsh-desktop/update.json` (обычно `~/.config/dsh-desktop/update.json`);
3. `/etc/dsh-desktop/update.json` (администратор);
4. переменные `DSH_DESKTOP_LINUX_UPDATE_FEED` (URL) и `DSH_DESKTOP_LINUX_UPDATE_TOKEN`.

Полный запрет обновлений: `DSH_DESKTOP_LINUX_UPDATE_DISABLE=1`.

### GitHub-источник (по умолчанию)

```json
{
  "source": { "kind": "github", "owner": "Bulavackii", "repo": "dsh-desktop-linux" },
  "channel": "stable",
  "autoCheck": true,
  "intervalHours": 24
}
```

Репозиторий публичный — токен не нужен. Если вы форкнули проект в приватный репозиторий, добавьте `"token": "ghp_…"` в `source`. Токену достаточно `repo` (чтение
релизов). Файл конфигурации должен быть `0600`; приложение не печатает токен.

### Статический или офлайн-канал

```json
{ "source": { "kind": "url", "url": "https://example.org/dsh/latest.json" } }
```

Для офлайн-машины: `file:///media/usb/dsh/latest.json` и `deb` рядом (или абсолютный `deb.url` в
манифесте). Подпись и SHA-256 проверяются и для `file:`.

Ограничения: только `https:` и `file:`; HTTP запрещён.

## Формат манифеста

```json
{
  "schema": 1,
  "release": "0.2.3-alpha.4-linux.2",
  "upstreamVersion": "0.2.3-alpha.4",
  "channel": "stable",
  "publishedAt": "2026-12-10T12:00:00.000Z",
  "notes": "Что нового…",
  "deb": {
    "name": "deepseek-harness-0.2.3-alpha.4-linux.2-linux-amd64.deb",
    "size": 361234567,
    "sha256": "0123…"
  },
  "packages": [
    {
      "format": "deb",
      "arch": "amd64",
      "name": "deepseek-harness-0.2.3-alpha.4-linux.2-linux-amd64.deb",
      "size": 361234567,
      "sha256": "0123…"
    },
    {
      "format": "rpm",
      "arch": "x86_64",
      "name": "deepseek-harness-0.2.3-alpha.4-linux.2-linux-x86_64.rpm",
      "size": 358901234,
      "sha256": "4567…"
    },
    {
      "format": "pkg",
      "arch": "x86_64",
      "name": "deepseek-harness-0.2.3-alpha.4-linux.2-linux-x86_64.pkg.tar.zst",
      "size": 333586295,
      "sha256": "789a…"
    }
  ]
}
```

Поле `deb` оставлено для клиентов, поставленных до мультиформатных выпусков: они читают только его.
Новые клиенты используют `packages`. Манифест может описывать обе машины (`amd64`/`x86_64` и
`arm64`/`aarch64`): updater выбирает свой формат и архитектуру. Архитектуры одной машины пишутся
по-разному для разных форматов (`amd64` deb, `x86_64` rpm и pkg), это нормально.

Манифест и подпись создаются `tools/sign-release.mjs`, проверяются `tools/verify-update.mjs`
(проверяются все пакеты из списка). Тест канала без секретов:

```sh
bash build/test/release-channel.sh
```

## Каналы пакетов (второй способ)

Каналы опубликованы на GitHub Pages одним сайтом:

- APT-репозиторий (корень): `https://bulavackii.github.io/dsh-desktop-linux`
- RPM-репозиторий: `https://bulavackii.github.io/dsh-desktop-linux/rpm`
- помощник: `https://bulavackii.github.io/dsh-desktop-linux/install-apt-repo.sh`
- помощник RPM: `https://bulavackii.github.io/dsh-desktop-linux/rpm/install-rpm-repo.sh`

```sh
curl -fsSL https://bulavackii.github.io/dsh-desktop-linux/install-apt-repo.sh | sudo bash
sudo apt update && sudo apt install deepseek-harness
# дальше обновления приходят с обычным:
sudo apt upgrade
```

Для RED OS, ALT (см. ограничение в [OS-MATRIX.md](OS-MATRIX.md)) и ROSA:

```sh
curl -fsSL https://bulavackii.github.io/dsh-desktop-linux/rpm/install-rpm-repo.sh | sudo bash
sudo dnf makecache && sudo dnf install deepseek-harness
# дальше обновления приходят с обычным:
sudo dnf upgrade
```

Репозиторий RPM отдаёт подписанный `repodata/repomd.xml` (`repo_gpgcheck=1`); сами пакеты не
подписаны GPG, их целостность подтверждает Ed25519-манифест встроенного updater'а.

Скрипт-помощник скачивает публичный ключ в `/usr/share/keyrings/dsh-desktop.gpg` и добавляет
`signed-by`-источник. Пакет называется `deepseek-harness`. Оба репозитория пересобираются одним
workflow `publish-repos.yml` при каждом новом Release: он берёт `.deb` и `.rpm` из релиза,
подписывает `InRelease` и `repomd.xml` ключом `APT_GPG_PRIVATE_KEY` и выкладывает APT в корень
сайта, RPM — в `/rpm`. Один workflow — потому что GitHub Pages публикует один сайт: второй деплой
затёр бы первый канал. Pages хранит один сайт (1 ГБ), поэтому канал держит актуальный пакет, а
исторические версии остаются в Releases. Arch-пакет в эти два репозитория не входит: он
публикуется в Releases, а обновления ставит встроенный updater через `pacman -U`.

Если нужен свой статический хостинг, используйте тот же генератор:

```sh
bash tools/make-apt-repo.sh \
  --deb dist/artifacts/deepseek-harness-*.deb \
  --out dist/apt \
  --base-url https://<host>/<path> \
  --gpg-key <FPR> --gpg-home <keyring>
```

Для RPM — тот же генератор:

```sh
bash tools/make-rpm-repo.sh \
  --rpm dist/artifacts/deepseek-harness-*.rpm \
  --out dist/rpm \
  --base-url https://<host>/<path>/rpm \
  --gpg-key <FPR> --gpg-home <keyring>
```

Каталоги (`dists/`, `pool/`, `keyring/`, `install-apt-repo.sh` и `repodata/`, `Packages/`,
`install-rpm-repo.sh` для RPM) выкладываются на любой статический хостинг: GitHub Pages, S3, nginx.

## Ключи подписи

- Приватный ключ обновлений: `secrets/linux-update-private.pem` (не в git), в CI —
  `LINUX_UPDATE_PRIVATE_KEY`.
- Публичный: `keys/linux-update-public.mjs` + встроенная копия в сборке.
- Для APT: отдельный GPG-ключ; приватная часть — в CI-секрете `APT_GPG_PRIVATE_KEY`, публичная —
  `keyring/dsh-desktop-archive-keyring.asc` в репозитории.

Ротация ключа обновлений означает выпуск новой сборки с новым встроенным публичным ключом; старые
сборки перестанут принимать новые манифесты. Держите резервную копию приватного ключа офлайн.

## Выпуск релиза

```sh
# 1. Собрать пакеты (в Docker/CI) — build/ci-build.sh
#    DSH_BUILD_FORMATS=deb,rpm,arch (arch требует deb: pacman-пакет собирается из того же payload)
# 2. Подписать манифест
node tools/sign-release.mjs --deb dist/artifacts/*.deb --rpm dist/artifacts/*.rpm \
  --pkg dist/artifacts/*.pkg.tar.zst \
  --release 0.2.3-alpha.4-linux.2 --upstream 0.2.3-alpha.4 \
  --notes-file docs/release-notes/0.2.3-alpha.4-linux.2.md \
  --key secrets/linux-update-private.pem --out dist/update
# 3. Проверить
node tools/verify-update.mjs --dir dist/update
# 4. Опубликовать latest.json, latest.json.sig, .deb, .rpm и .pkg.tar.zst в GitHub Release
gh release create v0.2.3-alpha.4-linux.2 dist/update/* --notes-file ...
```

Архитектура arm64: `build-linux-arm64.yml` собирает `.deb`/`.rpm`/`.pkg.tar.zst` нативным
runner'ом и отдаёт их как Actions artifact. Чтобы получить общий мульти-арх манифест, запустите
`build-linux.yml` с параметром `arm64_run=<id запуска arm64>`: workflow скачает artifact,
добавит пакеты в манифест (`--package format:arch:path`) и опубликует оба набора в одном релизе.

Автоматизировано в `.github/workflows/build-linux.yml` (workflow_dispatch с `publish: true` или push
тега `v*`).
