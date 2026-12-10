# Интеграции: marketplace, IDE bridge, sandbox

## Marketplace

Локальный каталог:

```json
// ~/.dsh/marketplace/catalog.json
{
  "entries": [
    {
      "id": "security-review",
      "name": "Security Review",
      "version": "1.2.0",
      "description": "OWASP-минимум и проверка секретов",
      "source": "C:/skills/security-review",
      "sha256": "<sha256 SKILL.md>"
    }
  ]
}
```

Установка:

1. проверяется `sha256` файла `SKILL.md`;
2. существующий `~/.dsh/skills/<id>` копируется в backup;
3. папка копируется в `~/.dsh/skills/<id>`.

Нет загрузки по URL, нет исполнения install-скриптов.

## IDE bridge

Запуск: Settings → Интеграции → **Запустить**.

```text
GET http://127.0.0.1:<port>/health?token=<token>
GET http://127.0.0.1:<port>/context?token=<token>
```

Токен одноразовый на запуск, живёт до остановки. Расширение редактора — отдельный deliverable.

## Sandbox

`integration_status` возвращает:

- `sandbox.enforcement: false`;
- причину: policy ≠ OS sandbox;
- какие механизмы реально есть: DSH permission presets + kit guardrails.

OS-level sandbox требует изменений в DSH core (Windows Job Objects/AppContainer) или нативного helper. Пакет этого не имитирует.
