# Разведка проекта: команды и источники

> Часть навыка project-deep-dive. ≈2 000 токенов. Читать, когда: нужны команды разведки по стеку, трассировка потоков, проверка git-свежести или критерий `[проверено]`.

> Только чтение. Ничего не запускай на изменение (миграции, seed, деплой, install) ради досье.
> Если `rg` нет — используй инструменты `glob`/`grep` или `Get-ChildItem -Recurse`.
> Значения `.env` не читай: имена переменных бери из `.env.example` или из кода.

## 0. Подготовка
```powershell
$root = "C:\path\to\project"     # абсолютный путь, проверить Test-Path
Test-Path (Join-Path $root "AGENTS.md")
Test-Path (Join-Path $root ".git")
```

## 1. Универсальный минимум (любой стек)
```powershell
Get-ChildItem $root -Name
git -C $root rev-parse --abbrev-ref HEAD
git -C $root rev-parse --short HEAD
git -C $root log -5 --oneline
git -C $root status --short
rg --files $root -g '!node_modules' -g '!vendor' -g '!dist' -g '!build' -g '!.git' | Select-Object -First 300
```
- `AGENTS.md` — правила работы в проекте (читать первым).
- `README*`, `docs/`, `CONTRIBUTING*` — заявленный процесс; проверяй кодом, а не верь на слово.
- Манифесты: `composer.json`, `package.json`, `pnpm-lock.yaml`, `yarn.lock`, `pyproject.toml`, `requirements.txt`, `go.mod`, `Cargo.toml`, `pom.xml`, `Dockerfile`, `docker-compose.yml`, `Makefile`, `.env.example`.
- CI: `.github/workflows/`, `.gitlab-ci.yml`, `Jenkinsfile` — какие проверки реально гоняются.

## 1a. Трассировка потоков
Цепочка: точка входа → маршрут → обработчик → домен → данные → тесты. Фиксируй только то, что объясняет запуск, бизнес-логику, данные и хрупкие места.
```powershell
rg -n "Route::|router\.|app\.(get|post)|urlpatterns" $root -g '!node_modules' -g '!vendor'
rg --files $root | rg "migrations|schema|models|entities"
rg -n "class \w+(Service|Controller|Handler|Repository)\b" $root -g '!vendor' -g '!node_modules'
rg -n "process\.env|config\(|ENV\[|getenv\(" $root -g '!node_modules' -g '!vendor'
rg --files $root | rg "(^|/)(tests?|spec|__tests__|phpunit|playwright)/"
```

## 2. Laravel / PHP
```powershell
rg -n "Route::|->group\(|middleware\(" routes app -g '*.php'
rg -n "class \w+Controller|class \w+Service|class \w+Repository|function handle" app -g '*.php'
php artisan about            # безопасно: версии и окружение
php artisan route:list --except-vendor
php artisan migrate:status
rg --files database/migrations
rg -n "validate\(|Validator::|FormRequest|authorize\(" app -g '*.php'
rg -n "DB::transaction|lockForUpdate|queue|dispatch\(" app -g '*.php'
rg --files tests; rg -n "class \w+Test" tests -g '*.php'
```
- Модули/провайдеры: `config/`, `app/Providers/`, `bootstrap/app.php` (Laravel 11+).
- Тесты: `php artisan test`, `php scripts/test.php`, `make test` — фиксируй команду из README/AGENTS, но не запускай полный прогон ради анализа.
- Не выполняй `migrate:fresh`, `db:wipe`, `db:seed`, `config:cache` и прочие изменяющие команды.

## 3. JS / TS (Node, React, Vite, Next)
```powershell
Get-Content (Join-Path $root "package.json") -Raw | ConvertFrom-Json | Select-Object -ExpandProperty scripts
rg -n "process\.env\.|import\.meta\.env\." $root -g '!node_modules' -g '*.{ts,tsx,js,jsx}'
rg --files $root -g '!node_modules' | rg "(^|/)(src|app|pages|routes|components|store|lib|services)/"
rg -n "createRoot|Router|createBrowserRouter|NextPage|defineConfig" $root -g '!node_modules' -g '!dist'
rg --files $root -g '!node_modules' | rg "\.(test|spec)\.(ts|tsx|js|jsx)$"
```
- Точки входа: `src/main.*`, `src/index.*`, `app/layout.*`, `pages/api/`.
- Сборка/проверки: скрипты `build`, `lint`, `typecheck`, `test` из `package.json`.

## 4. Bitrix / Aspro
- Файлы сайта обычно только на сервере: фиксируй, что локально есть (`local/`, `bitrix/templates/aspro-*`), а что нет.
- `local/php_interface/init.php`, `local/templates/<шаблон>/`, `bitrix/templates`, компоненты `local/components`, инфоблоки — по названиям и вызовам.
- Не трогай ядро `bitrix/`; не запускай агенты, кеш-сбросы, обновления без разрешения.

## 5. Python / Go / прочее
- Python: `pyproject.toml`, `manage.py` (Django), `main.py`, роуты Flask/FastAPI (`@app.get`, `APIRouter`), `alembic/versions`.
- Go: `go.mod`, `main.go`, `internal/`, `cmd/`, `*_test.go`.

## 6. Свежесть и git
```powershell
git -C $root rev-parse --abbrev-ref HEAD
git -C $root rev-parse HEAD
git -C $root log -1 --format="%h %ad %s" --date=short
git -C $root tag --sort=-v:refname | Select-Object -First 5
```
- Сравни с `INDEX.json` досье (`status`): другой `git.head`/ветка — досье устарело.
- `lastAnalyzedAt` старше ~30 дней — предупреди пользователя.

## 7. Что считать `[проверено]`
- Прочитал файл и увидел реализацию — да, со ссылкой `path:line`.
- Запустил безопасную read-only команду (`git`, `route:list`, `--version`) и увидел вывод — да.
- Вывел из соглашений фреймворка без прямого источника — только `[выведено]`.
- Изменил проект ради проверки — так делать нельзя: досье не повод править код.
