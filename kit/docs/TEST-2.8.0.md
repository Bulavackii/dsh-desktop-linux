# DSH Desktop Kit 2.8.0 — тест

Дата: 2026-11-12.

## MCP OAuth 2.1

- Protected Resource Metadata: `/.well-known/oauth-protected-resource`.
- Authorization Server Metadata: RFC 8414 / OIDC.
- Dynamic Client Registration (RFC 7591).
- Authorization Code + PKCE S256, state, loopback `127.0.0.1`.
- `resource` parameter (RFC 8707), audience binding при каждом запросе.
- Token endpoint: `none`, `client_secret_post`, `client_secret_basic`.
- Refresh за 60 секунд до истечения; refresh rotation.
- `mcp.oauth.json` 0600; logout.

## Тест

- `tools/mcp-oauth-tests.mjs`: fake AS + PRM + DCR + authorize + token + refresh.
- Проверено: код обменивается, `resource` сохраняется, refresh обновляет токен.
- `npm test` — exit 0; `build:client` / `check:client` — OK.

## Ограничения

- Серверы без dynamic registration и без статического client_id пока не подключаются.
- Sampling ещё не реализован.
