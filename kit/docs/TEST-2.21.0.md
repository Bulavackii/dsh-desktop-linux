# DSH Desktop Kit 2.21.0 — тест

Дата: 2026-11-12.

## Job Objects

- `sandbox_run` запускает команду в Windows Job Object.
- Лимиты: memoryMb, processLimit, timeoutMs; kill-on-close.
- cwd только внутри проекта.
- Тест: простой процесс, timeout 1s → exit 124.

## MCP trust

- GitHub preset переведён на официальный remote `https://api.githubcopilot.com/mcp/`.
- Archived `server-github`/`server-postgres` больше не пресеты.
- `trusted:false` у пресетов: trust только вручную.

## Remote marketplace

- HTTPS + SHA-256 sync, atomic remote.json, backup.

## IDE

- VS Code thin client: health/context.

## E2E

- profile mount через реальный CLI — OK.
- HTTP routes под GUI auth — не автоматизированы.
