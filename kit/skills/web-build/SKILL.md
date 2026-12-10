---
name: web-build
description: "Конвейер веб-работы: миссия → ресёрч → план → дизайн-система → сборка → проверки → приёмка. Входная точка для нового сайта, редизайна, лендинга и «сделай премиально»."
whenToUse: "Любая работа с сайтом или интерфейсом целиком: новый сайт, редизайн, набор страниц, «сделай премиальный дизайн», «доведи до готовности»."
user-invocable: true
autoLoad: true
---

# web-build — конвейер, а не разговор

> ≈1 200 токенов. Цель: премиальный результат **с первого прохода**, а не за тридцать сообщений «улучши максимально».

## 0. Почему так

Текст «будь премиальным» не исполняется. Исполняется состояние: фазы, гейты и evidence.
Если миссии нет — ты не знаешь ни что считается «готово», ни что уже проверено.

## 1. Старт: миссия за один вызов

```
quality_gate action=start task="Редизайн сайта клиники: 8 страниц, формы, админка" \
  profile=turnkey type=web-site stack="wordpress, php" \
  units=["Главная","Услуги","Врачи","Документы","Запись","Отзывы"] \
  acceptance=[{"title":"audit matrix full","command":"node qa.mjs audit --matrix full","threshold":"overflow 0"}]
```

- `profile`: `fast` (правка), `standard` (фича), `turnkey` (сдача клиенту).
- `units` — очередь работы. Дальше идёшь по ней, а не по последнему сообщению.
- `acceptance` — что значит «сдано». Без команды с порогом пункт не считается.
- Дальше: `quality_gate action=status` — фаза, гейты, блокеры.

## 2. Семь фаз и что закрывает каждую

| Фаза | Сделать | Гейт и evidence |
|---|---|---|
| research | 3–4 премиальных референса, 4–6 инженерных практик, 3–5 норм; у каждого дата и ссылка | G1: `evidence="docs/01-research.md: 4 референса, 6 практик, 3 нормы"` |
| plan | прямой план, обратный план (демонтаж, rollback-first, пре-мортем) | G2: `evidence="docs/02-plan-forward.md + 03-plan-reverse.md"` |
| system | **арт-бриф**, `tokens.css`, шкала 4/8, типографика, слои, состояния; **2–3 варианта направления** и выбор | G3: `evidence="brief: палитра 6, шрифты 2, ритм 4/8; выбран v2"` |
| build | по одной единице: шапка → герой → секции → формы → пустые состояния | G4: `unit=u1 evidence="audit matrix=full: overflow 0 console 0 markup 0 4/4"` |
| verify | интеракции, доступность, перф, SEO, админка, право | G5–G10, у каждого своя команда |
| fix | только по findings с evidence, потом заново гейт | история в mission + evidence |
| handoff | `accept` PASS, отчёт «до/после», runbook, ограничения | G11, G12 |

### Арт-бриф до кода

```
quality_gate action=brief brief={"palette":[…],"typefaces":[…],"scale":"1.25",
  "rhythm":"4/8, --section-y 64","radii":"6px","motion":"180ms","tone":"…",
  "references":[{"url":"…","date":"2026-11-01","take":"сетка"}]} \
  variants=[{"title":"Тихая бумага"},{"title":"Строгий швейцарский"}]
quality_gate action=brief choose=v2
```

Два варианта обязательны при триггере: профиль `turnkey`, задача про премиум/редизайн, первая страница в фазе `system`/`build`. Мелкая правка проходит без вариантов, но бриф нужен любому профилю кроме `fast`.


## 3. Порядок, который нельзя менять

1. **Референсы до кода.** Первый `web_search` — до первого `write`. Иначе «премиальность» = вкус модели.
2. **Токены до экранов.** Цвет/отступ/шрифт задаются один раз, иначе отступы вернутся через 5 итераций.
3. **Аудит после каждой единицы**, не в конце: 143 прогона в конце не спасают 5 часов правок.
4. **Интеракции отдельно от геометрии.** `audit` зелёный ≠ меню работает: нужен `interact`.
5. **Рой на приёмке единицы**, а не на финале: `project_agent action=team preset=web-accept`.

## 4. Обязательные вызовы на единицу

```
browser_qa action=audit   url=… matrix=full outDir=.dsh/browser-qa
browser_qa action=interact url=… steps=[{"type":"click","selector":"[data-menu]"},{"type":"expect","selector":".nav","visible":true}]
browser_qa action=a11y    url=… focusLimit=12
browser_qa action=perf    url=…
browser_qa action=probe   url=… maxLinks=30
browser_qa action=design  url=…
browser_qa action=tokens  url=…                       # контраст палитры до вёрстки
browser_qa action=states  url=…                       # hover/focus/disabled реально меняются
browser_qa action=content url=…                       # демо-текст, заглушки, пустые секции
browser_qa action=consistency urls=[…, …, …]          # ширина и отступы как на главной
browser_qa action=report  url=…                       # docs/design-qa.md: 5 проверок + PNG
```

Потом закрытие гейтов:

```
quality_gate action=gate id=G4 unit=u1 evidence="audit matrix=full: overflow 0 console 0 markup 0 4/4"
quality_gate action=gate id=G5 unit=u1 evidence="interact: 5/5 шагов, меню и форма работают"
quality_gate action=gate id=G6 unit=u1 evidence="a11y: serious 0, фокус виден, тап-таргеты 24+"
```

## 5. Признаки брака (все встречались на реальном проекте)

- «Готово» при живых дефектах вёрстки → нет evidence.
- Одна страница за ход и 34 повтора брифа → нет `units`.
- Отступы возвращаются → нет токенов и `design-system`.
- Дубль CTA/двойные маркеры → правки без прогона `audit` после каждой.
- «Где это правится в админке» ×6 → нет карты владения (`cms-ops`).
- Меню перестроено трижды, удалён штатный пункт → нет инвариантов.

## 6. Финал

```
quality_gate action=accept run=true     # реальный прогон acceptance
quality_gate action=phase to=handoff    # откроется только при PASS
```

Отчёт: метрики до/после, PNG по 5 вьюпортам, список ограничений, runbook.
Правило: **нет записи в evidence — нет «готово»**.
