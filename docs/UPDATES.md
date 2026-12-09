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
4. **Скачивание.** `.deb` качается по URL из манифеста (или как GitHub asset с тем же именем) и
   сверяется с `size` и `sha256` из подписанного манифеста.
5. **Установка.** После подтверждения выполняется `pkexec apt-get install -y --reinstall
   --allow-downgrades <абсолютный путь>`. Пароль спрашивает системный PolicyKit. Приложение
   перезапускается.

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
  }
}
```

Манифест и подпись создаются `tools/sign-release.mjs`, проверяются `tools/verify-update.mjs`.

## APT-канал (второй способ)

Канал опубликован на GitHub Pages:

- репозиторий: `https://bulavackii.github.io/dsh-desktop-linux`
- помощник: `https://bulavackii.github.io/dsh-desktop-linux/install-apt-repo.sh`

```sh
curl -fsSL https://bulavackii.github.io/dsh-desktop-linux/install-apt-repo.sh | sudo bash
sudo apt update && sudo apt install deepseek-harness
# дальше обновления приходят с обычным:
sudo apt upgrade
```

Скрипт-помощник скачивает публичный ключ в `/usr/share/keyrings/dsh-desktop.gpg` и добавляет
`signed-by`-источник. Пакет называется `deepseek-harness`. Репозиторий пересобирается workflow
`publish-apt.yml` при каждом новом Release: он берёт `.deb` из релиза, подписывает `InRelease`
ключом `APT_GPG_PRIVATE_KEY` и выкладывает `dists/` + `pool/` на Pages. Pages хранит один сайт
(1 ГБ), поэтому канал держит актуальный пакет, а исторические версии остаются в Releases.

Если нужен свой статический хостинг, используйте тот же генератор:

```sh
bash tools/make-apt-repo.sh \
  --deb dist/artifacts/deepseek-harness-*.deb \
  --out dist/apt \
  --base-url https://<host>/<path> \
  --gpg-key <FPR> --gpg-home <keyring>
```

Каталог (`dists/`, `pool/`, `keyring/`, `install-apt-repo.sh`) выкладывается на любой статический
хостинг: GitHub Pages, S3, nginx.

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
# 1. Собрать пакет (в Docker/CI) — build/ci-build.sh
# 2. Подписать манифест
node tools/sign-release.mjs --deb dist/artifacts/*.deb \
  --release 0.2.3-alpha.4-linux.2 --upstream 0.2.3-alpha.4 \
  --notes-file docs/release-notes/0.2.3-alpha.4-linux.2.md \
  --key secrets/linux-update-private.pem --out dist/update
# 3. Проверить
node tools/verify-update.mjs --dir dist/update
# 4. Опубликовать latest.json, latest.json.sig и .deb в GitHub Release
gh release create v0.2.3-alpha.4-linux.2 dist/update/* dist/artifacts/*.deb --notes-file ...
```

Автоматизировано в `.github/workflows/build-linux.yml` (workflow_dispatch с `publish: true` или push
тега `v*`).
