# dsh-quality-pipeline

Миссия качества: фазы, гейты, единицы работы и приёмка с доказательствами.
Состояние — `.dsh/quality/mission.json`, доказательства — `.dsh/quality/evidence.jsonl`.

## Зачем

Текст «будь премиальным» не исполняется. Исполняется состояние: нельзя перейти в
следующую фазу, пока гейты предыдущей не зелёные, и нельзя закрыть гейт без
доказательства (команда, метрика или путь к отчёту).

## Инструмент `quality_gate`

```
quality_gate action=start task="Редизайн сайта клиники" profile=turnkey stack="wordpress, php" \
             units=["Главная","Услуги","Врачи"] \
             acceptance=[{"title":"audit matrix full","command":"node qa.mjs audit --matrix full","threshold":"overflow 0"}]
quality_gate action=status
quality_gate action=plan name="Отзывы"
quality_gate action=gate id=G4 unit=u1 evidence="browser_qa audit matrix=full: overflow 0, console 0, markup 0, 4/4"
quality_gate action=gate id=G6 unit=u1 evidence="a11y: critical 0, contrast 0, tap<24 0"
quality_gate action=accept run=true
quality_gate action=phase
quality_gate action=evidence kind=perf value="LCP 740" note="node qa.mjs perf --url …"
```

## Фазы и гейты

| Фаза | Гейты |
|---|---|
| research | G0 миссия и приёмка · G1 референсы и нормы |
| plan | G2 прямой план, обратный план, пре-мортем |
| system | G3 токены, шкала, слои, состояния |
| build | G4 аудит единицы (overflow/console/markup/матрица) |
| verify | G5 интеракции · G6 доступность · G7 перф · G8 SEO · G9 админка · G10 право |
| fix | без гейта: возврат в build по findings |
| handoff | G11 приёмка (acceptance PASS) · G12 отчёт и runbook |

Профили: `fast` — G0, G4, G11; `standard` — G0, G1, G2, G4, G5, G6, G11; `turnkey` — все.

## Правила

- Гейт проходит только с evidence ≥ 12 символов; «готово» доказательством не считается.
- `handoff` требует `acceptance` PASS: в миссии должна быть хотя бы одна проверка с командой.
- `unit ... status=done` закрывается только когда его unit-scoped гейты (G4, G5, G6) зелёные.
- Команды приёмки разбираются без shell (`execFile`), `; | & > $` запрещены — инъекция невозможна.
- Каждый результат `browser_qa` автоматически попадает в evidence.

## Команда

```
/quality status | next | accept
```
