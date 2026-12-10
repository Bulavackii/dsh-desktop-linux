# dsh-i18n

Перевод интерфейса как процесс, а не 53 чата.

## Действия

```
i18n_sync action=coverage base=lang/ru
   → ключей 412 · в коде 455 · missing-in-dict 43 · unused 21

i18n_sync action=diff base=lang/ru extra=en,zh-CN,ar
   → en: missing 120 · extra 3 · untranslated 8 · placeholder-mismatch 1

i18n_sync action=plan lang=zh-CN            # список порций
i18n_sync action=plan lang=zh-CN batch=1    # JSON для перевода: .dsh/i18n-zh-CN-batch-1.json

i18n_sync action=apply lang=zh-CN file=.dsh/i18n-zh-CN-batch-1.json
   → проверка плейсхолдеров, запись, бэкап <file>.php.bak

i18n_sync action=check lang=ar              # плейсхолдеры + эвристика RTL
```

## Форматы

Laravel: `lang/<locale>/<file>.php` (`return ['key' => 'value'];`) и плоский JSON
`lang/<locale>/<file>.json`. Полный ключ — `<file>.<key>`, как в `__('admin.title')`.

## Правила

- `apply` не пишет перевод, если набор плейсхолдеров (`:count`, `{name}`, `%s`) не совпадает с базой,
  и не пишет пустые значения. Перед записью создаётся `.bak`.
- `coverage` ищет вызовы `__()`, `@lang`, `trans()`, `Lang::get()` в `resources/views`,
  `resources/js`, `app`, `src`, `templates`.
- `check lang=ar` дополнительно предупреждает о значениях без арабских символов (признак непереведённого).
- Вложенные PHP-массивы читаются плоско; для Laravel это норма (ключи и так плоские), для
  вложенных словарей используйте JSON.
