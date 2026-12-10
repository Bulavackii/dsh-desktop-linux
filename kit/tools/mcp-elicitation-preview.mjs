import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const client = fs.readFileSync(path.join(root, "plugins/dsh-mcp-manager/client.js"), "utf8");
const css = client.match(/const CSS = `([\s\S]*?)`;\n\n    const PRESETS/u)[1];
const html = `<!doctype html>
<html lang="ru">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>MCP elicitation — preview</title>
  <style>body{margin:0;background:#f6f8f7;color:#17231f;font:14px/1.45 "Segoe UI",system-ui,sans-serif;padding:24px}@media(max-width:640px){body{padding:12px}}${css}</style>
</head>
<body>
  <div class="mcp-overlay mcp-elicit">
    <div class="mcp-modal" role="dialog" aria-modal="true" aria-labelledby="mcp-elicit-title">
      <div class="mcp-modal-head">
        <div><h2 id="mcp-elicit-title">Запрос данных</h2><p>Сервер «github» просит заполнить форму.</p></div>
        <span class="mcp-badge">2 в очереди</span>
      </div>
      <p class="mcp-elicit-message">Чтобы создать issue, уточните название, приоритет и подтвердите публикацию.</p>
      <div class="mcp-form">
        <div class="mcp-field"><label for="e1">Название *</label><input id="e1" value="MCP sampling regression"></div>
        <div class="mcp-field"><label for="e2">Приоритет</label><select id="e2"><option>high</option><option>normal</option><option>low</option></select></div>
        <div class="mcp-field"><label for="e3">Оценка, часы</label><input id="e3" type="number" value="3" min="1" max="10"></div>
        <label class="mcp-check wide"><input type="checkbox" checked><span>Подтверждаю публикацию issue</span></label>
        <div class="mcp-form-actions" style="grid-column:1/-1"><button class="mcp-btn ghost">Отклонить</button><button class="mcp-btn ghost">Отмена</button><button class="mcp-btn primary">Подтвердить</button></div>
      </div>
    </div>
  </div>
</body>
</html>`;
const out = path.join(root, ".dsh", "mcp-elicitation-preview.html");
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, html, "utf8");
console.log(out);
