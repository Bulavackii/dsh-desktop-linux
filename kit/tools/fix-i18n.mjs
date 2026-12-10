import fs from "node:fs";

const file = "plugins/dsh-gkb-ru-ui/lib/client.js";
let text = fs.readFileSync(file, "utf8");
const replacements = [
  ['"message.turnError":"Этот поворот не удался"', '"message.turnError":"Не удалось выполнить ход"'],
  ['"stats.cacheHit":"Кэш поврежден {percent}%"', '"stats.cacheHit":"Кэш попаданий {percent}%"'],
  ['"stats.counts":"{turns} повороты {steps} шагов"', '"stats.counts":"{turns} ходов · {steps} шагов"'],
  ['"stats.dialog.usageTitle":"Использование токена"', '"stats.dialog.usageTitle":"Использование токенов"'],
  ['"stats.dialog.llmTime":"время магистратуры"', '"stats.dialog.llmTime":"Время модели"'],
  ['"stats.dialog.title":"Статистика сеансов"', '"stats.dialog.title":"Статистика сессии"'],
  ['"queue.count":"{n} сообщений в очереди"', '"queue.count":"В очереди: {n}"'],
  ['"details.running":"Бег…"', '"details.running":"Выполняется…"'],
  ['"message.stepProcess.done.search":"Искомый код"', '"message.stepProcess.done.search":"Поиск по коду"'],
  ['"message.stepProcess.done.thinking":"Анализ завершен"', '"message.stepProcess.done.thinking":"Анализ завершён"'],
  ['"message.retry.failure":"Причина неисправности: "', '"message.retry.failure":"Причина ошибки: "'],
  ['"action.decline":"Снижение"', '"action.decline":"Отклонить"'],
  ['"action.run":"Беги"', '"action.run":"Запустить"'],
  ['"action.inspect":"Осмотреть"', '"action.inspect":"Проверить"'],
  ['"detail.status.exited":"Вышел"', '"detail.status.exited":"Завершён"'],
  ['"detail.schedule.once":"Однажды"', '"detail.schedule.once":"Однократно"'],
  ['"message.retry.active":"Повторный запрос модели"', '"message.retry.active":"Повтор запроса к модели"'],
  ['"message.retry.started":"Повторный запрос модели"', '"message.retry.started":"Повтор запроса к модели"'],
  ['"message.retry.cancelled":"Повтор запроса модели отменен."', '"message.retry.cancelled":"Повтор запроса к модели отменён."'],
  ['"message.retry.scheduled":"Ожидание повторного запроса модели"', '"message.retry.scheduled":"Ожидание повтора запроса к модели"'],
  ['"message.retry.delay":"Задержка повтора: "', '"message.retry.delay":"Пауза перед повтором: "'],
];
let applied = 0;
for (const [from, to] of replacements) {
  if (text.includes(from)) {
    text = text.split(from).join(to);
    applied += 1;
  } else {
    console.warn("MISS", from);
  }
}
fs.writeFileSync(file, text, "utf8");
console.log(`applied ${applied}/${replacements.length}`);
