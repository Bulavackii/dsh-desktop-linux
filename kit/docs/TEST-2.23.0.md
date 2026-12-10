# DSH Desktop Kit 2.23.0 — тест

Дата: 2026-11-12.

## Live HTTP

- Изолированный `DSH_HOME`, профиль web, установка tarball.
- `dsh --profile e2e --no-open --port 0`.
- Токен из `/?token=…` → cookie.
- `POST /api/dsh-integrations/status` → **200**, `result.ok=true`.
- Это поймало реальную причину 404: неверный registry (`rpc` вместо `fetch`) и отсутствие `connection` в inject.

## Trust

- Кнопка с confirm; пресеты untrusted.
- Deprecated presets удалены.

## Remote install

- `.tgz` HTTPS, SHA-256, 5 MB, path traversal.
- Loopback test.

## Sandbox

- Job Object: simple/timeout — OK.

## Проверки

- `e2e-http` — OK.
- `marketplace-remote-tests` — OK.
- `integrations-tests` — OK.
- `npm test` — exit 0.
