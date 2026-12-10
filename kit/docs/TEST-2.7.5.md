# DSH Desktop Kit 2.7.5 — тест

Дата: 2026-11-11.

## Что проверено

- Все изображения README — абсолютные `https://cdn.jsdelivr.net/gh/Bulavackii/dsh-desktop-kit@v2.7.5/...`.
- Относительных `src`/Markdown-картинок не осталось.
- `npm test` — exit 0.
- `npm run build:client` / `check:client` — OK.
- Release tarball и SHA-256.

## Почему

Npm README не разрешает относительные пути (`docs/...`, `plugins/...`) — картинки на странице пакета были битыми. Абсолютный CDN URL работает и в npm, и на GitHub.
