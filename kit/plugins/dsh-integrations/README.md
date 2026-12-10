# dsh-integrations

Три интеграционных слоя в одном плагине:

## Marketplace (локальный)

- Каталог: `~/.dsh/marketplace/catalog.json` или `.dsh/marketplace.json`.
- Запись: `{ id, name, version, description, source, sha256 }`.
- `source` — **локальная папка** с `SKILL.md`.
- `sha256` проверяется до установки.
- Существующий навык уходит в `~/.dsh/.dsh-kit-backups/marketplace/`.
- Сеть не используется.

Это **не** удалённый реестр. Для публичного marketplace нужны подписи, trust и сервер — отдельный проект.

## IDE bridge

- Локальный HTTP JSON API на `127.0.0.1`, случайный порт.
- Bearer-токен на каждый запуск.
- `/health` — живость.
- `/context` — проект, pid, время.
- Запуск/остановка из Settings → **Интеграции**.

Это протокол для будущего расширения VS Code/JetBrains; самого расширения в пакете нет.

## Sandbox audit

Плагин **не** делает OS sandbox. Он показывает:

- DSH permission presets и kit guardrails — это политика;
- AppContainer/Job Objects требуют DSH core или нативного helper.

Честная маркировка важнее ложной кнопки «Sandbox».
