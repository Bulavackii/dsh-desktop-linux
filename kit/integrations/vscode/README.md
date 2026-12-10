# DSH IDE Bridge — VS Code

Расширение показывает `/health` и `/context` локального DSH bridge.

## Установка

1. DSH → **Настройки → Интеграции** → **Запустить** IDE bridge.
2. Скопируйте URL и bearer-токен.
3. В VS Code:

```powershell
cd integrations/vscode
npm install
npm run package
code --install-extension dsh-ide-bridge-0.1.0.vsix
```

4. Settings → DSH → `bridgeUrl`, `token`.

Токен живёт только на время запуска bridge. URL разрешён только `http://127.0.0.1:<port>`.

## Команды

- `DSH: Проверить bridge`
- `DSH: Показать контекст проекта`

Это первый thin-client; запись файлов и LSP — следующий слой.
