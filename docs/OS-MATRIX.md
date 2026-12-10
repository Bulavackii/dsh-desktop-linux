# Матрица поддерживаемых ОС

Клиент собирается из официальных MIT-исходников DeepSeek Harness и Linux-порта. Один релиз несёт
два пакета: `.deb` для Debian-семейства и `.rpm` для RPM-семейства; подписанный манифест обновлений
указывает каждому семейству свой файл.

Обозначения статуса:

- **проверено** — пакет собран, установлен и запущен в чистой среде этой ОС, приёмочные тесты
  пройдены;
- **упаковка готова** — формат и установщик поддерживают ОС, но приёмка в чистой среде этой версии
  ещё не прогонялась (нужна VM с лицензионной копией);
- **только сборка из исходников** — официального пакета нет.

## Матрица

| ОС | Версия | База | glibc | Формат | Канал обновлений | Статус |
|---|---|---|---|---|---|---|
| Ubuntu | 22.04 LTS | — | 2.35 | deb | GitHub Releases + APT | проверено (22/22) |
| Ubuntu | 24.04 LTS | — | 2.39 | deb | GitHub Releases + APT | проверено (22/22) |
| Debian | 12 bookworm | — | 2.36 | deb | GitHub Releases + APT | проверено (22/22) |
| Astra Linux SE | 1.8 | Debian 12 | 2.36 | deb | GitHub Releases + APT | упаковка готова |
| Astra Linux SE | 1.7 | Debian 10 | 2.28 | deb | GitHub Releases + APT | упаковка готова, см. ограничения |
| RED OS | 8.x | RHEL-совместимая | 2.36 | rpm | GitHub Releases + dnf | упаковка готова |
| RED OS | 7.3 | EL7 (rpm 4.11) | 2.28 | rpm | GitHub Releases + dnf | упаковка готова, см. ограничения |
| ALT Linux | 10 / 11 | ALT (apt-rpm) | 2.36+ | rpm | файл `.rpm` + `apt-get install ./…` | упаковка готова (dnf-репозитория нет) |
| ROSA Linux | 12.x+ | RHEL-совместимая | 2.36+ | rpm | GitHub Releases + dnf | упаковка готова |
| Fedora | 40/41 | — | 2.39 | rpm | файл `.rpm` | упаковка готова (эталон rpm-механики) |
| Arch Linux | текущая | — | — | PKGBUILD | makepkg | только сборка из исходников (`vendor/port/PKGBUILD`) |
| ARM64 (Baikal-M и др.) | — | — | — | deb/rpm arm64 | — | только сборка из исходников: порт умеет `aarch64`, публикуемых arm64-пакетов пока нет |
| Эльбрус (e2k) | — | — | — | — | — | не поддерживается: Electron не собирается под e2k |

## Требования

- glibc **не ниже 2.28** для ядра приложения (Astra 1.7, RED OS 7.3 — ровно на границе);
- графическая сессия X11 или Wayland, GTK 3;
- ~1,5 ГБ свободного места, права администратора для установки;
- Node.js, pnpm, Docker и Python на машине не нужны — runtime уже в пакете.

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
5. **Пакеты не подписаны GPG-ключом RPM/Debian.** Целостность обеспечивают Ed25519-подпись манифеста
   и SHA-256; репозиторий RPM отдаёт подписанный `repomd.xml` (`repo_gpgcheck=1`), APT — подписанный
   `InRelease`.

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
