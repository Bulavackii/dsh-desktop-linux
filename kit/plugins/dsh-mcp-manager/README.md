## Auto-bootstrap

Опционально: `/mcp bootstrap on` добавляет memory, sequential-thinking и github в `mcp.json` с `trusted:false`; при старте добирает недостающие. Процессы не запускаются и trust не включается — это делается в Settings → MCP. `/mcp bootstrap off` выключает, серверы остаются.

## Marketplace

Встроенный каталог проверенных серверов: `/mcp catalog`, установка — `/mcp install filesystem` (или `memory`, `sequential-thinking`, `github`). Установленный сервер получает `trusted=false`; включить и доверить его нужно явно в Settings → MCP.

# dsh-mcp-manager

MCP-серверы для DSH без SDK-зависимости: stdio и streamable HTTP, tools, resources, prompts, **OAuth 2.1**, **sampling**, **elicitation**, trust-гейт и премиальный экран в Settings.

![MCP Settings](screenshots/settings-1440.png)

## Settings UI

Откройте **Настройки → MCP**:

- живые карточки серверов: статус, транспорт, число tools, ошибка;
- переключатели «Включён» и «Доверен»;
- «Проверить» — переподключение и health;
- «Tools» — список инструментов с описаниями;
- «Prompts» — промпты сервера: аргументы, запуск и копирование результата;
- **«Войти» / «OAuth»** у HTTP-сервера — authorization code + PKCE в браузере; токен хранится в `~/.dsh/mcp.oauth.json` (0600) и не попадает в `mcp.json`;
- **Sampling** — отдельный opt-in: сервер может попросить модель, но каждый запрос идёт через approval-карточку DSH;
- **Elicitation** — отдельный opt-in: сервер может запросить структурированные данные через глобальную форму DSH с Accept/Decline/Cancel;
- «Добавить сервер» — пресеты GitHub / PostgreSQL / Filesystem или ручная форма;
- токен сохраняется в `~/.dsh/mcp.secrets.json` (0600), а в `mcp.json` остаётся только `${secret:…}`;
- новые tools появляются в **новом чате** после подключения.

Пресеты — это один клик плюс токен, если он нужен серверу. Filesystem не требует токена.

<p><img src="screenshots/settings-390.png" alt="MCP Settings на 390px" width="390"> <img src="screenshots/modal-390.png" alt="Форма добавления MCP-сервера" width="390"></p>

### OAuth 2.1 для HTTP

Кнопка **Войти** запускает полный публичный client flow:

1. `/.well-known/oauth-protected-resource` (RFC 9728) — resource и issuer;
2. metadata authorization server (RFC 8414/OIDC);
3. dynamic client registration (RFC 7591), если сервер его поддерживает;
4. authorization code + **PKCE S256**, `state`, loopback `127.0.0.1:<random>/callback`;
5. обмен кода, `resource` parameter (RFC 8707), audience binding;
6. refresh при истечении, logout удаляет токен.

Токены лежат отдельно от конфига и не логируются. HTTP без TLS разрешён только для localhost. Если сервер не отдаёт metadata или не поддерживает dynamic registration, OAuth завершится понятной ошибкой — токен вручную не подставляется.

## Sampling

Sampling выключен по умолчанию. Включите его галочкой в форме сервера или в `mcp.json`:

```json
{
  "mcpServers": {
    "remote": {
      "url": "https://example.com/mcp",
      "trusted": true,
      "sampling": true
    }
  }
}
```

Что гарантирует kit:

- запрос обрабатывает **DSH approval** — «Allow once» или отказ; в карточке виден preview промпта;
- **tools в sampling запрещены** (сервер не получает исполнение инструментов через этот путь);
- лимит **1024 токена** и модель текущей сессии;
- approval/ошибка возвращаются серверу как JSON-RPC error, без утечки ключей;
- сервер без `sampling: true` получает `-32601`.

Это безопасный first version: prompt preview показывается, но не редактируется в approval-карточке.

## Elicitation

Elicitation тоже выключен по умолчанию (`"elicitation": true`). Запрос сервера появляется **глобальной формой** поверх DSH, а не только внутри Settings:

- поддержаны поля `string`, `number`/`integer`, `boolean`, `enum`;
- обязательные поля и границы (`minimum`/`maximum`) проверяются на хосте;
- неизвестные поля отклоняются, сообщение и значения ограничены по длине;
- `accept` отправляет только валидированный `content`, `decline`/`cancel` закрывают запрос;
- пять одновременных запросов — предел, таймаут 5 минут, при перезапуске менеджера очередь очищается.

## Prompts

Промпт — это готовый запрос с аргументами, который отдаёт сам MCP-сервер. Нажмите **Prompts**, заполните поля и получите текст. Результат можно скопировать одной кнопкой.

![MCP Prompts](screenshots/prompts-1440.png)

<img src="screenshots/prompts-390.png" alt="MCP Prompts на 390px" width="390">

## Конфиг

`~/.dsh/mcp.json` — глобальные серверы, стартуют автоматически при `trusted: true`.

```json
{
  "mcpServers": {
    "github": {
      "command": "npx",
      "args": ["-y", "@modelcontextprotocol/server-github"],
      "env": { "GITHUB_TOKEN": "${GITHUB_TOKEN}" },
      "trusted": true
    },
    "postgres": {
      "command": "npx",
      "args": ["-y", "@modelcontextprotocol/server-postgres", "postgresql://readonly@localhost/db"],
      "trusted": false
    }
  }
}
```

`<project>/.dsh/mcp.json` — проектные серверы. Они **не** стартуют автоматически; доступны через `/mcp` (list/tools/call/resources/read), чтобы не запускать чужой код при открытии репозитория. Проектные серверы дополнительно требуют маркер `.dsh/mcp.trusted`:

```text
/mcp trust
/mcp untrust
```

- `trusted` обязателен для запуска; без него сервер только отображается.
- `${VAR}` в `env` и `headers` подставляется из окружения; отсутствующая переменная — ошибка, а не пустая строка.
- `enabled: false` отключает сервер без удаления конфига.
- `timeoutMs` — 1–120 с.
- Секреты не логируются.

## Команды

```text
/mcp init
/mcp list
/mcp tools github
/mcp prompts github
/mcp prompt github review {"target":"src/app.js"}
/mcp call github search_repositories {"query":"dsh-desktop-kit"}
/mcp resources postgres
/mcp read postgres postgres://schema
/mcp reload
```

Глобальные tools регистрируются как `mcp__<server>__<tool>` при старте. Проектные tools не попадают в текущий toolset — для них есть `/mcp call`; после добавления в глобальный конфиг нужен перезапуск DSH.

## Ограничения

- Sampling: только opt-in, без tools; approval-карточка показывает preview, но не редактирует prompt.
- Elicitation: только opt-in, плоская схема; вложенные object/array не поддержаны.
- OAuth поддерживает dynamic registration; серверы только со статическим client_id пока не подключаются автоматически.
- HTTP-транспорт поддерживает JSON и простой SSE-ответ; интерактивный SSE-стрим с серверными запросами не реализован.
- MCP-сервер — произвольный процесс. Доверяйте только своим конфигам.


