# Установка

## Требования

- Debian-семейство: Ubuntu 22.04 LTS / 24.04 LTS, Debian 12+, Astra Linux SE 1.7/1.8 (x64).
- RPM-семейство: RED OS 7.3+/8.x, ALT Linux 10/11, ROSA 12+, Fedora 40/41 (x64).
- Arch-семейство: Arch Linux, Manjaro, EndeavourOS (x64; пакет `.pkg.tar.zst`).
- glibc не ниже **2.28**; полная матрица и ограничения — [OS-MATRIX.md](OS-MATRIX.md).
- Графическая сессия (X11 или Wayland), GTK 3.
- ~1,5 ГБ свободного места (сам пакет ~345 МБ + распакованный runtime).
- Права администратора для установки (`apt`/`dnf`/`rpm`/`pacman` + `sudo`).

Node.js, pnpm, Docker и Python на машине **не нужны** — всё уже в пакете.

## Установка одной командой (сама определит ОС)

```sh
curl -fsSL https://raw.githubusercontent.com/Bulavackii/dsh-desktop-linux/master/install.sh | sudo bash
```

Скрипт читает `/etc/os-release`, выбирает `.deb`, `.rpm` или `.pkg.tar.zst` под вашу ОС и архитектуру, скачивает
подписанный манифест релиза и проверяет его Ed25519-подпись публичным ключом проекта (там, где
системный OpenSSL умеет Ed25519 — OpenSSL 3; на Astra 1.7/OpenSSL 1.1.1 скрипт честно предупреждает
и сверяет SHA-256 из `.sha256`, отказ от фолбэка — `DSH_INSTALL_REQUIRE_SIGNATURE=1`), затем ставит
пакет системным менеджером. Ничего не делает, если ОС не в матрице: скажите
`cat /etc/os-release` — поддержку добавляем одной строчкой.

## Установка из файла

Debian / Ubuntu / Astra Linux:

```sh
sudo apt install ./deepseek-harness-<release>-linux-amd64.deb
```

Почему `apt`, а не `dpkg -i`: apt сразу разрешает зависимости.

RED OS / ROSA / Fedora:

```sh
sudo dnf install --nogpgcheck ./deepseek-harness-<release>-linux-x86_64.rpm
```

ALT Linux (apt с rpm-бэкендом):

```sh
sudo apt-get install ./deepseek-harness-<release>-linux-x86_64.rpm
```

Arch Linux / Manjaro / EndeavourOS:

```sh
sudo pacman -U ./deepseek-harness-<release>-linux-x86_64.pkg.tar.zst
```

Пакет конфликтует с AUR-пакетом `deepseek-harness-desktop` (общий SVG-файл иконки): если он
установлен, удалите его (`sudo pacman -R deepseek-harness-desktop`) перед установкой. Пакеты из AUR
собирают тот же upstream, но не несут встроенный updater этого релизного канала.

`--nogpgcheck` — потому что это неподписанная community-сборка; целостность подтверждают Ed25519-подпись
манифеста обновлений и SHA-256 пакета (см. [UPDATES.md](UPDATES.md)).

Проверка перед установкой:

```sh
sha256sum -c SHA256SUMS
dpkg-deb -I deepseek-harness-*.deb
dpkg-deb -c deepseek-harness-*.deb | head
rpm -qip deepseek-harness-*.rpm
rpm -qlp deepseek-harness-*.rpm | head
pacman -Qip deepseek-harness-*.pkg.tar.zst
pacman -Qlp deepseek-harness-*.pkg.tar.zst | head
```

Обновление версии тем же способом:

```sh
sudo apt install ./deepseek-harness-<newer-release>-linux-amd64.deb
# или
sudo dnf install --nogpgcheck ./deepseek-harness-<newer-release>-linux-x86_64.rpm
# или
sudo pacman -U ./deepseek-harness-<newer-release>-linux-x86_64.pkg.tar.zst
```

или через встроенный updater (**меню → Проверить наличие обновлений…**).

## Каналы обновлений вместе с системой

```sh
# Debian / Ubuntu / Astra
curl -fsSL https://bulavackii.github.io/dsh-desktop-linux/install-apt-repo.sh | sudo bash
sudo apt update && sudo apt upgrade

# RED OS / ROSA (dnf); для ALT — см. OS-MATRIX.md
curl -fsSL https://bulavackii.github.io/dsh-desktop-linux/rpm/install-rpm-repo.sh | sudo bash
sudo dnf makecache && sudo dnf upgrade
```

Подробности и подписи — [UPDATES.md](UPDATES.md).

## Что появляется в системе

| Путь | Назначение |
|---|---|
| `/usr/bin/deepseek-harness` | запуск приложения |
| `/opt/DeepSeek Harness/resources/runtime/cli/bin/dsh` | встроенный CLI (работает сразу) |
| `/usr/local/bin/dsh` | CLI в PATH — по желанию, включается из меню **«Управление командой dsh…»** |
| `/usr/share/applications/deepseek-harness.desktop` | ярлык в меню и доке |
| `/opt/DeepSeek Harness/` | приложение, Electron, встроенный runtime |
| `~/.dsh/` | профиль пользователя: сессии, настройки, плагины, креды |

Данные пользователя общие с CLI `dsh` и не удаляются при обновлении приложения.

## Первый запуск

1. Запустите «DeepSeek Harness» из меню.
2. Войдите в аккаунт DeepSeek (откроется системный браузер; Google-вход доступен как на сайте) или
   нажмите **Add API Key** и вставьте официальный API-ключ.
3. Выберите рабочую папку и начните сессию.

Первый запуск не требует интернета для самого приложения; сеть нужна для аккаунта, моделей и
установки плагинов из маркетплейса.

## Трей и закрытие окна

На Linux трей работает через StatusNotifierItem. В GNOME по умолчанию его может не быть:
поставьте `gnome-shell-extension-appindicator` (в Ubuntu обычно уже стоит) и включите расширение.

- Закрытие окна **скрывает** его; задачи и сессии продолжают работать.
- Вернуть окно: иконка в трее, повторный запуск или пункт меню.
- Полностью выйти: трей → «Выйти».
- Если трея нет и окно скрыто, повторный запуск `deepseek-harness` сфокусирует существующий экземпляр.

## Удаление

```sh
sudo apt remove deepseek-harness
# или
sudo dnf remove deepseek-harness
```

Профиль `~/.dsh` остаётся. Полное удаление данных — вручную (`rm -rf ~/.dsh`), только если вы уверены.

## Если приложение не стартует

Пакет не несёт setuid `chrome-sandbox` и рассчитывает на непривилегированные user namespaces —
так безопаснее, но в закрытых сборках (Astra Linux с Parsec, отдельные конфигурации RED OS) их
может не быть. Проверка:

```sh
cat /proc/sys/kernel/unprivileged_userns_clone 2>/dev/null   # ожидается 1
sysctl kernel.apparmor_restrict_unprivileged_userns 2>/dev/null
```

Если user namespaces запрещены политикой, запуск без sandbox возможен только как осознанное
исключение для доверенной машины: `deepseek-harness --no-sandbox`. Для постоянной работы
предпочтительнее разрешить userns политикой ОС (в Astra — через настройки Parsec) — так сохраняется
изоляция рендерера.

## Частые проблемы

| Симптом | Решение |
|---|---|
| `libgtk-3-0`/`libnss3` не найдены | `sudo apt update && sudo apt install -f` |
| `dnf` сообщает о неудовлетворённых зависимостях | `sudo dnf install <пакет из сообщения>`, затем повторите установку |
| Приложение не стартует на старом ядре/в контейнере | проверьте sandbox: см. [SECURITY.md](SECURITY.md); в CI/контейнерах используйте `--no-sandbox` только для тестов |
| Пустой белый экран | удалите кэш `~/.config/DeepSeek Harness/Cache` и перезапустите |
| Нет трея в GNOME | установите и включите расширение AppIndicator |
| Astra Linux 1.7: не работает распознавание речи | движок требует glibc 2.32, на 1.7 недоступен — см. [OS-MATRIX.md](OS-MATRIX.md) |
| Не работает вход | проверьте, что системный браузер открывает `https://platform.deepseek.com`; ссылку из окна входа можно скопировать |

Диагностические логи: `~/.dsh/logs/` и `~/.config/DeepSeek Harness/logs/`.
