# DSH Desktop Kit 2.7.6 — тест

Дата: 2026-11-11.

## Что проверено

- Все 15 изображений README отдаются через `https://unpkg.com/dsh-desktop-kit@2.7.4/...`.
- Проверка в Chrome: hero, MCP settings, Agents UI и Skills Studio реально отрисовались (не 404).
- GitHub raw и jsDelivr в текущей сети не открываются — unpkg работает.
- `npm test` — exit 0; `build:client` / `check:client` — OK.
- Release tarball и SHA-256.

## Почему 2.7.6

2.7.5 уже staged со старыми `cdn.jsdelivr.net/gh/...` URL. Опубликованную версию не перезаписываем; исправление — новой версией.
