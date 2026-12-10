# VS Code extension

`integrations/vscode` — thin client for the DSH IDE bridge.

## Build

```powershell
cd integrations/vscode
npm install
npm run package
code --install-extension dsh-ide-bridge-0.1.0.vsix
```

Then Settings → DSH:

- `bridgeUrl`: `http://127.0.0.1:7777`
- `token`: bearer from Settings → Интеграции

## Scope

- `/health` → status message.
- `/context` → JSON document.
- No file writes, no LSP, no auto-start of the bridge.

The bridge URL is restricted to `127.0.0.1`; the token is per-start and is not stored by the bridge.
