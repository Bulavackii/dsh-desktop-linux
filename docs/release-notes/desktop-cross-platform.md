# DSH Desktop: Windows x64 + macOS Intel

Кросс-платформенный **pre-release** к Linux-релизу `0.2.3-alpha.4`. Он помечен pre-release намеренно, чтобы не подменять канал обновлений Linux-клиентов (`latest.json` живёт в релизе с меткой latest).

## Что внутри

| Файл | Платформа | Происхождение |
|---|---|---|
| `deepseek-harness-windows-x64.exe` | Windows 10/11 x64 | **официальный** установщик DeepSeek Harness с `download.deepseek.com` |
| `deepseek-harness-windows-x64.exe.sha256`, `windows-installer-info.json` | Windows | контрольная сумма и провенанс (URL, ETag, Last-Modified, Authenticode) |
| `deepseek-harness-0.2.3-alpha.4-mac-x64-unsigned.dmg` (305 713 425 Б, SHA-256 `0a6d3943…cac743e`) + `SHA256SUMS` + `build-info.json` | **macOS Intel (x86_64)** | собрано из upstream `deepseek-ai/deepseek-harness` тега `dsh-v0.2.3-alpha.4` в CI на `macos-15-intel` |

## Windows

Скачайте `.exe`, сверьте SHA-256:

```powershell
Get-FileHash .\deepseek-harness-windows-x64.exe -Algorithm SHA256
# 6482e4cab56c389c9dfa643a8e1dbc8c051d8e73944c6fca4a649234de4a5a2d
```

Издатель: `Hangzhou DeepSeek Artificial Intelligence Co., Ltd.`; установщик подписан (Authenticode).

## macOS Intel

Сборка **unsigned и notarized не проходила** (нет Apple Developer аккаунта):

1. Скачайте `.dmg`, сверьте `shasum -a 256` с `SHA256SUMS`.
2. Откройте DMG, перетащите приложение в `/Applications`.
3. Первый запуск: Finder → правый клик → **Открыть**, либо `Системные настройки → Конфиденциальность и безопасность → Всё равно открыть`.

Сборка намеренно x86_64-only (`lipo -archs` → `x86_64`), macOS 12+.

## Как собрано

```bash
UPSTREAM_TAG=dsh-v0.2.3-alpha.4 bash build/macos/build-macos-intel.sh
```

CI: workflow `build-macos-intel.yml`, GitHub-hosted `macos-15-intel` (последний x86_64 образ; macos-13 снят в декабре 2025).

Подробнее: [docs/DOWNLOADS-WINDOWS-MACOS.md](../DOWNLOADS-WINDOWS-MACOS.md).
