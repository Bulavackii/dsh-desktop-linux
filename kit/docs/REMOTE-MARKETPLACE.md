# Remote marketplace sync

`syncCatalog(url, sha256)` загружает каталог по HTTPS и проверяет SHA-256 до записи.

Правила:

- HTTPS обязателен; HTTP разрешён только loopback для тестов.
- SHA-256 обязателен; без него синхронизация отклоняется.
- Каталог пишется в `~/.dsh/marketplace/remote.json` атомарно.
- Предыдущий каталог уходит в `~/.dsh/.dsh-kit-backups/marketplace/`.
- `installFromCatalog` по-прежнему устанавливает только локальные `SKILL.md`; URL-источники не исполняются.

API: `POST /api/dsh-integrations/sync` с `{ url, sha256 }`.
