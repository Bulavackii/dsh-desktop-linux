# dsh-plan-mode

План проекта в `.dsh/PLAN.md` с явным гейтом `draft → approved`.

## Инструмент `plan`

```
plan action=create content="# План\n1. ..."
plan action=status
plan action=read
plan action=update content="..."
plan action=approve confirm=true   # только после явного согласия пользователя
```

Пока план в статусе `draft`, плагин вставляет в системный промпт запрет на
редактирование кода и просит сначала согласовать план. После `approve` в промпт
попадает сам план, и можно выполнять шаги.

## Ограничения

- `approve` требует `confirm: true`; модель обязана сначала спросить пользователя.
- План — файл проекта; не храните в нём секреты.
- Это prompt-гейт, а не жёсткая блокировка инструментов: жёсткая блокировка —
  в `dsh-guardrails` (pre-execute hooks).
