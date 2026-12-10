# dsh-remote-ops

Типизированные `ssh`/`scp` вместо тысячи собранных вручную команд.

## Профили хостов

`.dsh/hosts.json` — только адреса и пути к ключам, **никаких паролей**:

```json
{
  "hosts": {
    "prod": { "host": "193.111.204.110", "user": "root", "key": "~/.ssh/vps", "root": "/var/www/cms" },
    "demo": { "host": "193.111.204.110", "user": "demo", "key": "~/.ssh/vps", "root": "/var/www/demo",
              "probe": "echo \"php=$(php -v | head -1 | cut -d' ' -f2)\"; echo \"release=$(ls /var/www/updates/download | sort -V | tail -1)\"" }
  }
}
```

## Действия

```
remote_ops action=hosts
remote_ops action=state host=prod,demo                 # версии, git HEAD, ключи .env, канал обновлений
remote_ops action=diff  hosts=prod,demo                # «предпросмотр ВАУ, прод ФУ» ловится здесь
remote_ops action=run   host=prod command="php artisan cache:clear"
remote_ops action=dry-run host=prod command="systemctl reload php8.5-fpm"
remote_ops action=sync  host=prod from=dist to=/var/www/updates/download apply=true
remote_ops action=logs  host=prod unit=php8.5-fpm lines=80
```

## Правила

- Команда — argv без shell: `;`, `|`, `&`, `>`, `<`, `$`, бэктик запрещены.
- Деструктивное (`rm`, `dropdb`, `truncate`, `updates:apply`, `systemctl restart|reload|stop`,
  `chmod -R`, `git push --force`) требует `confirm=true`.
- `sync` сравнивает sha256 и копирует только изменённое (до 50 файлов за вызов).
- Каждый `run`/`sync`/`diff` пишется в `.dsh/quality/evidence.jsonl` и годится как evidence для гейта G13.
- Нет `hosts.json` → инструмент подсказывает шаблон. Ключ без `~/` берётся как абсолютный путь.
