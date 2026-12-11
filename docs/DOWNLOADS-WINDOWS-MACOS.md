# DSH Desktop для Windows и macOS Intel

Этот репозиторий исторически собирает Linux-пакеты, но здесь же лежат установщики для двух платформ, которых нет в Linux-матрице:

| Платформа | Архитектура | Установщик | Происхождение | Подпись |
|---|---|---|---|---|
| **Windows** | x64 | `deepseek-harness-windows-x64.exe` | **официальный** установщик DeepSeek (`download.deepseek.com`) | Authenticode присутствует |
| **macOS** | Intel (x86_64) | `deepseek-harness-0.2.3-alpha.4-mac-x64-unsigned.dmg` | **собрано из upstream** `deepseek-ai/deepseek-harness` тега `dsh-v0.2.3-alpha.4` | нет (unsigned, без нотаризации) |
| Linux | amd64 | `.deb` / `.rpm` | этот репозиторий | Ed25519-манифест + GPG-репозитории |

Всё это лежит в GitHub Release **pre-release**: `v0.2.3-alpha.4-desktop.1`. Он помечен pre-release намеренно: Linux-клиенты проверяют обновления через `latest.json` у релиза, помеченного **latest**, и кросс-платформенный релиз не должен подменять Linux-канал.

## Windows x64

1. Скачайте `deepseek-harness-windows-x64.exe` из релиза (или официально с `https://download.deepseek.com/desktop/dsh-latest-windows-x64.exe`).
2. Проверьте SHA-256 из `deepseek-harness-windows-x64.exe.sha256`:

```powershell
Get-FileHash .\deepseek-harness-windows-x64.exe -Algorithm SHA256
```

3. Запустите установщик. Это официальный установщик DeepSeek Harness: издатель `Hangzhou DeepSeek Artificial Intelligence Co., Ltd.`
4. Windows 10/11 x64. После установки DSH продолжает работать в системном трее; полный выход — через меню трея.

Провенанс установщика зафиксирован в `windows-installer-info.json` (URL, ETag, Last-Modified, размер, SHA-256, наличие Authenticode).

## macOS Intel (x86_64)

Этот репозиторий собирает Intel-сборку сам: официальный macOS-дистрибутив на `download.deepseek.com` есть только для Apple Silicon.

1. Скачайте `.dmg` из релиза и проверьте SHA-256:

```bash
shasum -a 256 ~/Downloads/deepseek-harness-*-mac-x64.dmg
```

2. Откройте DMG и перетащите **DeepSeek Harness** в `/Applications`.
3. Сборка **unsigned** (нет платного Apple Developer аккаунта для подписи и нотаризации), поэтому Gatekeeper сначала заблокирует запуск. Варианты:
   - Finder → правый клик по приложению → **Открыть** → «Открыть»;
   - или `Системные настройки → Конфиденциальность и безопасность → Всё равно открыть`.
4. Требуется macOS 12+ на Intel. Первый запуск может занять дольше обычного.

Если нужен подписанный/нотаризованный DMG — соберите его тем же скриптом на машине с Apple Developer сертификатом, передав переменные подписи из `.env.macos` upstream-репозитория (см. `build/macos/build-macos-intel.sh`).

### Как собрано

```bash
# на macOS Intel (или Apple Silicon c Rosetta 2)
UPSTREAM_TAG=dsh-v0.2.3-alpha.4 bash build/macos/build-macos-intel.sh
```

Скрипт:
- клонирует upstream `deepseek-ai/deepseek-harness` ровно на тег `dsh-v0.2.3-alpha.4` и сверяет commit;
- ставит зависимости `pnpm install --frozen-lockfile`;
- собирает target `mac-x64` без подписи: `pnpm --dir apps/desktop run package:mac:x64:unsigned`;
- монтирует получившийся DMG, проверяет, что бинарник приложения — **только `x86_64`** (`lipo -archs`), и считает SHA-256.

В CI это делает workflow [`build-macos-intel.yml`](../../.github/workflows/build-macos-intel.yml) на GitHub-hosted раннере `macos-15-intel` — это последний hosted x86_64 macOS-образ (macos-13 снят в декабре 2025, macos-15-intel поддерживается до августа 2027).

## Проверка перед установкой

- Windows: размер ровно **299 594 368 байт**, SHA-256 `6482e4cab56c389c9dfa643a8e1dbc8c051d8e73944c6fca4a649234de4a5a2d`.
- macOS Intel: точный размер и SHA-256 публикуются в `SHA256SUMS` рядом с DMG в релизе.

## Ограничения

- Windows: официальный установщик — upstream-версия; наши Linux-патчи (РФ-ОС, glibc-пол, репозитории) к Windows неприменимы.
- macOS Intel: сборка не подписана и не нотаризована; автопродление/update-канал у неё не настроен (тестовый канал требует release ID upstream).
- Intel macOS-hosted раннеры GitHub исчезнут после августа 2027 — тогда Intel-сборку придётся делать локально на Mac.
