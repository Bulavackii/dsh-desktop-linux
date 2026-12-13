# Матрица поддерживаемых ОС

Клиент собирается из официальных MIT-исходников DeepSeek Harness и Linux-порта. Один релиз несёт
три пакета: `.deb` для Debian-семейства, `.rpm` для RPM-семейства и `.pkg.tar.zst` для Arch Linux;
подписанный манифест обновлений указывает каждому семейству свой файл.

Обозначения статуса:

- **проверено** — пакет собран, установлен и запущен в чистой среде этой ОС, приёмочные тесты
  пройдены;
- **упаковка готова** — формат и установщик поддерживают ОС, но приёмка в чистой среде этой версии
  ещё не прогонялась (нужна VM с лицензионной копией);
- **только сборка из исходников** — официального пакета нет.

## Рекомендация по приоритетам

- **Цели №1:** Astra Linux SE **1.8** (обновления 1.8.x, Debian 12, glibc 2.36) и RED OS **8** (glibc 2.36,
  современный dnf). На них стоит направлять приёмку и подпись пакетов.
- **Legacy:** Astra 1.7 и RED OS 7.3 (обе glibc 2.28) — ровно на полу приложения. Astra 1.7 выходит из
  поддержки 01.01.2027, RED OS 7.3 — 31.12.2026: собирать для них можно, но новые возможности и
  подпись под аттестованные ИС вкладывать туда не стоит.
- **x86_64 — обязательная архитектура.** ARM64 (Байкал-М) собирается нативно отдельным workflow и
  публикуется в тех же релизах; общего мульти-арх манифеста нет — arm64-пакеты подписываются в
  манифест релиза, собранного для соответствующей машины.
  Эльбрус/e2k — только ALT 11 на платформе e2k, готовых Electron-сборок нет.

## Матрица

| ОС | Версия | База | glibc | Формат | Канал обновлений | Статус |
|---|---|---|---|---|---|---|
| Ubuntu | 22.04 LTS | — | 2.35 | deb | GitHub Releases + APT | проверено (22/22) |
| Ubuntu | 24.04 LTS | — | 2.39 | deb | GitHub Releases + APT | проверено (22/22) |
| Debian | 12 bookworm | — | 2.36 | deb | GitHub Releases + APT | проверено (22/22) |
| Astra Linux SE | 1.8 (1.8.7) | Debian 12 | 2.36 | deb | GitHub Releases + APT | упаковка готова, цель №1 |
| Astra Linux SE | 1.7 | Debian 10 | 2.28 | deb | GitHub Releases + APT | legacy до 01.01.2027, см. ограничения |
| RED OS | 8.x (8.0.3) | RHEL-совместимая | 2.36 | rpm | GitHub Releases + dnf | упаковка готова, цель №1 |
| RED OS | 7.3 | EL7 (rpm 4.11) | 2.28 | rpm | GitHub Releases + dnf | legacy до 31.12.2026, см. ограничения |
| ALT Linux | 10 (p10) / 11 (p11) | ALT (apt-rpm) | 2.32 / 2.38 | rpm | файл `.rpm` + `apt-get install ./…` | упаковка готова (dnf-репозитория нет) |
| ROSA Linux | 12.7 / 13 | RHEL-совместимая | 2.33 / 2.40 | rpm | GitHub Releases + dnf | упаковка готова; РОСА 13 — IMA/ЗПС |
| Fedora | 40/41 | — | 2.39 | rpm | файл `.rpm` | упаковка готова (эталон rpm-механики) |
| ОС «Атлант» | Giant | Debian 12 | 2.36 | deb | GitHub Releases + APT (как Debian 12) | вероятно совместима, не проверялась |
| Arch Linux | текущая (rolling) | — | 2.38+ | pkg.tar.zst | GitHub Releases + встроенный updater (pacman) | собрано и проверено в Arch-контейнере: установка, CLI, GUI, удаление |
| Manjaro / EndeavourOS | текущая | Arch | 2.38+ | pkg.tar.zst | GitHub Releases + встроенный updater (pacman) | определяется как Arch (`ID_LIKE=arch`), приёмка на дистрибутиве не прогонялась |
| ARM64 (Байкал-М) | — | — | — | deb/rpm arm64 | GitHub Releases | публикуемые arm64-пакеты в релизах; отдельного arm64-репозитория нет |
| Эльбрус (e2k) | — | — | — | — | — | не поддерживается: готовых Electron-сборок под e2k нет |

## Требования

- glibc **не ниже 2.28** для ядра приложения (Astra 1.7, RED OS 7.3 — ровно на границе);
- графическая сессия X11 или Wayland, GTK 3;
- ~1,5 ГБ свободного места, права администратора для установки;
- Node.js, pnpm, Docker и Python на машине не нужны — runtime уже в пакете.
- На Arch Linux нужен `pacman` (базовая система): обновления ставятся через `pacman -U` после
  подтверждения PolicyKit.

## Зависимости пакетов

- **`.deb`** объявляет альтернативы, поэтому один пакет подходит и старым, и новым базам:
  `libgtk-3-0t64 | libgtk-3-0`, `libatspi2.0-0t64 | libatspi2.0-0`, `libasound2t64 | libasound2`
  (переименование `t64` есть только в Debian 13 / Ubuntu 24.04, в Astra 1.7/1.8 и Debian 12 остаются
  классические имена). Плюс `libgbm1`, `libsecret-1-0`, `libuuid1`, `libxtst6`, `xdg-utils`.
- **`.rpm`** объявляет простые имена без boolean-синтаксиса: `gtk3`, `libnotify`, `nss`, `libXtst`,
  `xdg-utils`, `at-spi2-core`, `libuuid`, `libsecret`, `alsa-lib`, `libdbusmenu-glib`. Последние три
  Electron загружает через `dlopen`, поэтому автоскан ELF их не видит (без них — пустое меню трея,
  нет звука, не работает keyring).
- **`.pkg.tar.zst`** объявляет имена Arch: `gtk3`, `nss`, `libnotify`, `libxtst`, `xdg-utils`,
  `at-spi2-core`, `libsecret`, `alsa-lib`, `dbus`, `libxcrypt-compat` (собранный Python грузит
  `libcrypt.so.1`, которого нет в glibc 2.38+) и `libdbusmenu-glib` (dlopen, нужен для меню трея).
  Пакет конфликтует с AUR-пакетом `deepseek-harness-desktop`: оба ставят один SVG-файл иконки,
  поэтому pacman откажется ставить их одновременно.
- На ALT Linux имена пакетов отличаются от EL: ставьте файл через `apt-get install ./…rpm` и проверяйте
  `apt-cache depends`.

## Ограничения, которые нужно знать

1. **Astra Linux SE 1.7 (glibc 2.28).** Ядро приложения работает, но встроенный движок распознавания
   речи собран под glibc 2.32 и на 1.7 не загрузится — распознавание речи недоступно. Также не
   проверены: режим замкнутой среды / Parsec, непривилегированные user namespaces (Electron sandbox)
   и PolicyKit. Если приложение не стартует — см. [INSTALL.md](INSTALL.md#если-приложение-не-стартует).
2. **RED OS 7.3 (EL7, rpm 4.11).** Зависимости `.rpm` намеренно записаны простыми именами без
   boolean-синтаксиса (`(libXtst or libXtst6)`), потому что rpm < 4.13 его не понимает. Проверьте
   установку в чистой системе: `rpm -qp --requires dist/artifacts/*.rpm`.
3. **ALT Linux.** Пакетный менеджер — `apt` с rpm-бэкендом: ставьте файл как
   `sudo apt-get install ./deepseek-harness-*.rpm` (или `epm install`). dnf-репозиторий проекта для
   ALT не подходит: ALT использует свои индексы, поэтому обновления — через встроенный updater или
   повторную установку файла.
4. **GitHub-канал и корпоративные сети.** Подпись и SHA-256 проверяются всегда, но сам трафик идёт на
   GitHub; при TLS-инспекции и подмене ассетов защиту даёт только подпись манифеста (её проверяет
   встроенный updater). Офлайн-канал: `file:`-источник в `~/.config/dsh-desktop/update.json`.
5. **Замкнутая программная среда и IMA.** В Astra (ЗПС), RED OS (контроль целостности IMA) и РОСА 13
   (IMA-подписи «из коробки») неподписанные сторонние бинарники могут быть заблокированы политикой. Для
   аттестованных ИС нужна подпись пакета ключами, признанными вендором ОС, а не только Ed25519-подпись
   нашего канала. Это организационный шаг: ключи запрашиваются у вендора.
6. **RED OS 7.3: сжатие payload.** rpm 4.11 не читает zstd-payload; проверяйте
   `rpm -qp --qf '%{PAYLOADCOMPRESSOR}\n'` и при `zstd` пересобирайте с xz.
7. **ALT Linux: имена rpm-зависимостей отличаются от EL** (например, пакет GTK называется иначе, чем
   `gtk3`). Установка файла через `apt-get install ./…rpm` подтянет зависимости apt-rpm; список из
   пакета проверяйте `apt-cache depends`.
8. **pkexec в hardened-конфигурациях.** После PwnKit в части инсталляций Astra pkexec поставляется без
   SUID; тогда встроенный updater честно сообщит, что установка невозможна, и предложит файл пакета —
   это ожидаемое поведение, а не баг.
9. **Пакеты не подписаны GPG-ключом RPM/Debian.** Целостность обеспечивают Ed25519-подпись манифеста
   и SHA-256; репозиторий RPM отдаёт подписанный `repomd.xml` (`repo_gpgcheck=1`), APT — подписанный
   `InRelease`.
10. **Arch: откуда берётся пакет.** `.pkg.tar.zst` собирается из того же payload, что `.deb`
    (`build/arch/make-arch-package.sh`), поэтому приложение байт-в-байт совпадает с Debian-сборкой.
    Нативная сборка из исходников на Arch остаётся доступной через `vendor/port/PKGBUILD`
    (`makepkg -si`), но она не применяет overlay этого репозитория (встроенный updater, окно
    редактора) — это путь порта ffyfox, а не релизный канал. Отдельного pacman-репозитория на
    GitHub Pages нет: обновления идут через встроенный updater или повторную установку файла.
11. **Arch: AUR-конфликты.** В AUR уже есть `deepseek-harness-desktop` (сборка из того же upstream) и
    `dsh-desktop-linux-bin`. Наш пакет ставится рядом только после удаления `deepseek-harness-desktop`;
    `dsh-desktop-linux-bin` ставит в другой префикс и конфликтов по файлам не даёт, но два клиента
    в системе лучше не держать.

## Проверка на своей машине

```sh
cat /etc/os-release          # ID, ID_LIKE, VERSION_ID
ldd --version | head -1      # glibc
uname -m                     # x86_64 / aarch64
```

Пришлите результат в issue, если вашей ОС нет в матрице: детекция семейства расширяется одной
строкой в `install.sh` и в `overlay/files/apps/desktop/src/linux-update-packages.ts`.

## Источники

- Astra Linux: [wiki.astralinux.ru — версии и базы](https://wiki.astralinux.ru/spaces/flyingpdf/pdfpageexport.action?pageId=79167834), [Astra 1.7 = Debian 10, libc6 2.28](https://docs.astra-automation.ru/1.1/_static/pdf/astra-automation-docs-1.1.pdf) — проверено 2026-12-10.
- RED OS: [список изменений RED OS 8 (glibc 2.36)](https://redos.red-soft.ru/base/update/changelog-redos/changelog-8/), [RED OS 7.3: glibc 2.28, el7-база](https://redos.red-soft.ru/support/secure/uyazvimosti/uyazvimost-glibc-cve-2026-4046-7.3/) — проверено 2026-12-10.
- ALT Linux: [apt-get как штатный менеджер (apt-rpm)](https://bugzilla.altlinux.org/show_bug.cgi?id=45743) — проверено 2026-12-10.
- ROSA: [DistroWatch ROSA](https://distrowatch.com/table.php?distribution=Rosa), [ABF branding-configs (`ID=rosa`)](https://abf.rosalinux.ru/import/branding-configs/blame/accc60fd7cc6aec20d8197fd02cf53633b4fb2c3/branding-configs.spec) — проверено 2026-12-10.
- Node.js 24: [BUILDING.md — linux-x64 собран на RHEL 8, glibc ≥ 2.28](https://github.com/nodejs/node/blob/v24.x/BUILDING.md) — проверено 2026-12-10.
- Electron 44.11.5: собственный замер ELF-пола — `GLIBC_2.25`, то есть пол приложения задаёт Node 24 (2.28),
  а не Electron. Официального списка российских ОС у Electron нет: [Electron README](https://github.com/electron/electron#platform-support) — проверено 2026-12-10.
- Astra: поддержка 1.8.x и EOL 1.7 (01.01.2027), репозитории и ЗПС — [wiki.astralinux.ru](https://wiki.astralinux.ru/) — проверено 2026-12-10.
- RED OS: 8.0.3 и поддержка 7.3 до 31.12.2026, dnf/polkit — [redos.red-soft.ru](https://redos.red-soft.ru/) — проверено 2026-12-10.
- ALT: p10 glibc 2.32, p11 2.38, apt-rpm — [basealt.ru](https://www.basealt.ru/) — проверено 2026-12-10.
- РОСА 12 (glibc 2.33) и РОСА 13 (2.40, IMA) — [rosalinux.ru](https://www.rosalinux.ru/) — проверено 2026-12-10.

## Фактические результаты приёмки (2026-12-10, linux.4)

Проверено в Docker (пакет установлен и запущен в чистой среде, GUI/редактор/CLI/sandbox):

- **Ubuntu 22.04, Ubuntu 24.04, Debian 12, Debian 13** — `.deb`, 23/23 PASS.
- **Debian 10 (база Astra 1.7, glibc 2.28)** — `.deb`, 23/23 PASS: ядро приложения работает,
  распознавание речи недоступно (нужна glibc 2.32) — совпадает с ограничением №1.
- **Fedora 40/41, Rocky Linux 9 (прокси RED OS 8)** — `.rpm`, 20/20 PASS.
- **AlmaLinux 8 (пол glibc 2.28)** — `.rpm`, 20/20 PASS (после устранения build-id-конфликта).
- **ALT Linux p10** — `.rpm` ALT-вариант, 20/20 PASS.
- **ALT Linux p11 (Sisyphus)** — установка успешна, но запуск требует `glibc-pthread`
  (`apt-get install glibc-pthread`); в p11 убран `libpthread.so.0` из базового набора ALT.
- **Astra Linux SE 1.8** — база Debian 12 покрыта прогоном; на реальном образе проверить Parsec/ЗПС.
- **ROSА 12/13, RED OS 7.3/8** — реальные образы недоступны без корпоративной авторизации;
  базы покрыты Rocky 9 / AlmaLinux 8 / Debian 10. Пакеты собираются и подписаны.
- **ALT p11, ROSA 13 (IMA)** — политики целостности могут блокировать сторонние бинарники;
  для аттестованных ИС нужна подпись пакета ключами вендора (организационный шаг).

## ARM64: публикуемый канал (2026-12-10)

- Сборка `linux.5` и далее публикует `arm64`/`aarch64` пакеты вместе с amd64 в одном подписанном
  манифесте; установщик и updater выбирают архитектуру сами.
- Нативная приёмка: GitHub arm64-раннер (Ubuntu 22.04 arm64) — установка deb, CLI, GUI под Xvfb,
  выбор пакета установщиком, инспекция aarch64 RPM — PASS.
- APT/dnf-репозитории на Pages — только amd64; arm64 ставится из GitHub Releases / `install.sh`.
- Эльбрус (e2k) по-прежнему не поддерживается: готовых Electron-сборок нет.
