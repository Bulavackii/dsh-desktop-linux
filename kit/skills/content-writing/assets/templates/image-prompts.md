# Готовые промпты для иллюстраций (FLUX / RealVisXL)

> Промпты — по-английски; текст на картинку не просить (модели ломают буквы), добавлять в редакторе.
> Формула: **субъект → контекст/действие → свет → оптика → стиль**.
> FLUX: `steps 4, cfg 1.0`; SDXL/RealVisXL: `steps 28–32, cfg 5`. Проверять глазами (руки, артефакты, смысл).

## Сайт больницы / госсайт

**Корпус/интерьер (обложка новости):**
```
photo of a modern hospital building exterior, clean architecture, morning soft light, wide angle 24mm,
blue sky, no people, no text, editorial photography, realistic
```

**Кабинет/отделение (без людей):**
```
photo of a clean modern hospital room, white and warm beige interior, soft window light, 35mm,
shallow depth of field, no people, no text, realistic editorial photography
```

**Оборудование (обобщённо, без конкретной модели):**
```
photo of a CT scanner in a bright clean room, medical equipment, soft cool light, wide angle,
architectural photography, no people, no text, realistic
```

**Осмотр/консультация (только как иллюстрация, не выдавать за реальное фото):**
```
photo of a doctor in a white coat talking with a patient at a desk, over-the-shoulder angle,
warm office light, 50mm, shallow depth of field, realistic, natural, no text
```

## Статья о здоровье / научпоп

**Кардиология (абстрактно):**
```
flat vector illustration of a human heart with a stethoscope, limited palette of emerald green and
warm beige, clean lines, white background, no text
```

**Сосуды/кровоток (метафора):**
```
minimal illustration of blood vessels and red blood cells, soft red and cream palette, clean vector
style, white background, no text
```

**Мозг/память:**
```
minimal line illustration of a human brain with connected nodes, teal and warm grey palette,
clean lines, white background, no text
```

**Абстрактный медицинский фон (обложка карусели):**
```
abstract medical background, soft emerald and warm paper tones, subtle geometric lines and circles,
minimal, light, no text, high resolution
```

## Соцсети

**Вертикальная обложка поста (4:5):**
```
editorial photo of a doctor's hands writing in a medical chart on a table, warm natural light,
shallow depth of field, 50mm, vertical composition, realistic, no text
```

**Фон под типографику (карусель):**
```
minimal textured paper background, warm cream color, very subtle grain, soft light, no objects, no text
```

**Превью для клипа (9:16):**
```
vertical photo of a hospital corridor with morning light, clean interior, wide angle, no people,
cinematic, realistic, no text
```

## Научпоп

**Лаборатория (обобщённо):**
```
photo of a modern research laboratory, glassware and instruments, cool blue-white light,
shallow depth of field, no people, no text, realistic
```

**Исследование/статистика (метафора):**
```
flat vector illustration of a bar chart and a magnifying glass, limited palette of navy and warm
beige, clean lines, white background, no text
```

**Природа/здоровье:**
```
photo of green leaves and sunlight, soft bokeh, macro 85mm, fresh natural mood, no text
```

## Портреты (только иллюстрация!)

```
editorial portrait of a middle-aged female doctor in a white coat, neutral light grey background,
soft studio light, 85mm f/1.8, natural skin texture, catchlights in eyes, professional, no text
```
Важно: не выдавать сгенерированный портрет за реального врача; для сайта больницы — только реальные
фото с согласия.

## Негативные ориентиры (чего избегать в промпте)
- `text, letters, logo, watermark, brand names` — текст и бренды.
- `extra fingers, deformed hands, distorted face` — можно указать как минус, но лучше проверять глазами.
- Противоречия: `dark bright sunny night`.
- Слишком много объектов: «врач, пациент, аппарат, окно, цветы, кот» — каша.
- Реальные люди и знаменитости: `like <имя>` — не использовать.

## Размеры
| Задача | Размер |
|---|---|
| Публикация 16:9 | 1216×832 / 1344×768 |
| Вертикаль 4:5 | 832×1216 / 896×1120 |
| Квадрат | 1024×1024 |
| Баннер 2:1 | 1536×768 |
| Клип 9:16 | 768×1344 (апскейл до 1080×1920) |

## Проверка результата
- [ ] Анатомия в порядке (руки, глаза, зубы), нет артефактов.
- [ ] Смысл совпадает с текстом; нет «стоковой фальши».
- [ ] Нет текста-каши и чужих логотипов.
- [ ] Этично: нет узнаваемых пациентов, шока, ложной документальности.
- [ ] Формат/размер под площадку; превью читается в миниатюре.
- [ ] Seed сохранён в отчёте (для воспроизводимости).
