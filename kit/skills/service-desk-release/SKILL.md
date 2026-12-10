---
name: service-desk-release
description: "Релиз Service Desk: версия в config/app.php, tgz без мусора, SHA-256, deploy/update.sh, smoke после выкатки и откат."
whenToUse: "При подготовке обновления, сборке архива, выкатке на app-server, проверке после релиза и откате."
user-invocable: true
---

# Релиз Service Desk (tgz + update.sh)

## 0. Когда применять
- Готовишь обновление Service Desk: версия, сборка, checksums.
- Выкатываешь на `app-server` или нужен план отката.
- В релизе есть миграции — сначала `service-desk-db-safety` и `pg-upgrade-verify`.

## 1. Главное

**Версия**
- `config/app.php`: `env('APP_VERSION', 'X.Y.Z')`. feature → minor (1.39.0 → 1.40.0), fix → patch (1.39.0 → 1.39.1), breaking → major.
- `deploy-ubuntu.sh` берёт RELEASE из `config/app.php` и записывает в `.env`; версия видна внизу меню.
- Версия, тег и имя архива совпадают; версия поднята **до** сборки.

**Сборка**
1. `php scripts/test.php` зелёный, UI-скриншоты сделаны.
2. Собрать tgz **без** `vendor/ node_modules/ public/build/ storage/ .env .env.preview .git .claude`.
3. Надёжно: распаковать предыдущую версию в staging, наложить изменённые файлы, `tar -czf`.
4. `sha256sum` → `checksums.txt`; архив и checksums — на Рабочий стол.
5. Проверить листинг: нет секретов/мусора, все изменённые файлы на месте.

**Выкатка (сервер `app-server`, пользователь `den`)**
```bash
cd /tmp && sha256sum service-desk-X.Y.Z.tgz     # сверить с локальным
sudo tar --no-same-owner -xzf /tmp/service-desk-X.Y.Z.tgz -C /var/www/service-desk
cd /var/www/service-desk && sudo APP_ADDR=127.0.0.1 bash deploy/update.sh
```
`update.sh` сам: backup → maintenance → composer/npm/build → migrate → seed (идемпотентен) → services/caches → up. При сбое сайт остаётся в maintenance — исправить и `php artisan up`.

**Проверки после «Готово»**
1. Ctrl+F5 → версия внизу меню = X.Y.Z.
2. Число заявок прежнее, старые номера/вложения открываются.
3. Затронутый раздел/фича работает (сценарий из задачи).
4. Админ и обычный пользователь — оба сценария.
5. `php artisan migrate:status`, логи без ошибок; при желании `sudo -u den php artisan launch:check`.

**Откат**
- Код: папка `Task.old-<дата>` (если копировали) или предыдущий архив; распаковать, вернуть версию.
- БД: только если релиз менял данные/схему (см. `service-desk-db-safety`); обычно не нужно.
- `sudo -u den php artisan up`, повторить smoke.

**Журнал**
- Записать факт выкатки и проверки в `%USERPROFILE%\.dsh\memory\SESSIONS.md` и досье.
- Пример структуры — `...\memory\projects\service-desk\release\UPDATE-1.39.0.md`.

## 2. Куда грузить дальше
`service-desk-db-safety` — бэкап/восстановление; `pg-upgrade-verify` — миграции на копии; `release-and-deploy` — общие правила; `git-and-ci` — тег.

## 3. Гейт перед сдачей
- [ ] Версия поднята в `config/app.php`; тег и архив совпадают.
- [ ] Тесты зелёные, скриншоты сделаны; архив без секретов/мусора.
- [ ] sha256 локально и на сервере совпал; бэкап перед выкаткой есть.
- [ ] `update.sh` прошёл; версия, заявки/вложения, фича, админ + пользователь проверены.
- [ ] Логи и `migrate:status` чистые; откат описан; запись в память сделана.
