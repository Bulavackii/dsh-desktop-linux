---
name: service-desk-db-safety
description: "PostgreSQL Service Desk: бэкап и проверка копии, запрещённые команды, восстановление, миграции — без потери данных."
whenToUse: "Перед миграциями, сидами, загрузкой данных, релизом или любым действием, которое может изменить/удалить данные БД."
user-invocable: true
---

# PostgreSQL: безопасность данных (Service Desk)

## 0. Когда применять
- Миграции, сиды, загрузка справочника/данных, релиз с изменениями схемы.
- Восстановление и очистка заявок.
- Любая запись/удаление на сервере.

## 1. Главное

**Железные правила**
- Боевая БД — PostgreSQL на `app-server` (`servicedesk`); локальный кластер — только тестовый.
- **Никогда** без прямого разрешения: `migrate:fresh|refresh|reset`, `db:wipe`, `db:seed` на боевой, `migrate:rollback`, `dropdb`, `TRUNCATE` `phonebook_entries` (каскад на `users` и связанные!), `composer run preview:reset` (без `.env.preview` берёт боевой `.env` → `migrate:fresh`), `clear-tickets.sh`/`tickets:purge` (удаляет все заявки и вложения).
- Перед рискованным — бэкап и проверка окружения; никогда не подключаться к боевой БД с локальных экспериментов.

**Бэкап (на сервере)**
```bash
sudo -u den php artisan backup:run --reason="before-<что>"
sudo -u postgres pg_dump -Fc -d servicedesk -f /var/backups/service-desk/pre-<версия>.dump
sudo -u postgres pg_restore -l /var/backups/service-desk/pre-<версия>.dump | head
sudo -u den php artisan backup:verify
```
- `backup:run` кладёт `database.dump`, `env.txt`, `files.zip` в `BACKUP_PATH` (`/var/backups/service-desk`); `backup:verify` проверяет восстановление.
- Копию скачать себе (WinSCP), не хранить только на сервере.
- `pg_dump` в PATH (на сервере есть; локально Windows — `C:\Program Files\PostgreSQL\18\bin`).

**Восстановление (только по разрешению)**
```bash
cd /var/www/service-desk && sudo -u den php artisan down
sudo -u postgres dropdb servicedesk && sudo -u postgres createdb servicedesk
sudo -u postgres pg_restore --no-owner --role=postgres -d servicedesk <dump>
sudo -u den php artisan migrate --force && sudo -u den php artisan optimize:clear
sudo -u den php artisan up
```
`dropdb` — только после подтверждения и проверенного дампа.

**Локальная проверка**
- Кластер PG 18: `...\default-workspace\pgruntime\data` (ICU ru-RU, 5432); БД `servicedesk` (dev), `servicedesk_test` (PHPUnit, RefreshDatabase — только на тестовой).
- Имитация обновления — по `pg-upgrade-verify`: отдельная папка/БД, counts/md5 до и после.

**Перед релизом с миграциями**
1. Сравнить списки миграций; прочитать новые: `dropColumn`, NOT NULL, переименования.
2. `migrate --pretend` на копии и посмотреть SQL.
3. Бэкап — только потом `migrate --force`.

**Сбой**
- Сайт в maintenance → `sudo -u den php artisan up`.
- Ошибки БД → `storage/logs/laravel.log`, `journalctl -u service-desk-queue`; не спешить с откатом/восстановлением.

## 2. Куда грузить дальше
`pg-upgrade-verify` — копия; `service-desk-release` — выкатка.

## 3. Гейт перед сдачей
- [ ] Окружение проверено, боевая БД не затронута.
- [ ] Свежий бэкап создан, читается (`pg_restore -l` / `backup:verify`), копия вне сервера.
- [ ] Запрещённые команды не выполнялись без разрешения.
- [ ] Новые миграции аддитивны и прогнаны на копии; план отката есть.
