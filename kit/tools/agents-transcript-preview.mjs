import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const client = fs.readFileSync(path.join(root, "plugins/dsh-agent-extensions/client.js"), "utf8");
const css = client.match(/const CSS = `([\s\S]*?)`;\n\n    function fallbackError/u)[1];
const html = `<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Agent transcript — preview</title><style>body{margin:0;background:#f6f8f7;color:#17231f;font:14px/1.45 "Segoe UI",system-ui,sans-serif;padding:24px}@media(max-width:640px){body{padding:12px}}${css}</style></head><body>
<section class="ag-root" aria-label="Агенты проекта">
  <div class="ag-overlay" style="position:static;padding:0;background:transparent;backdrop-filter:none">
    <div class="ag-modal" role="dialog" aria-modal="true" aria-labelledby="ag-transcript-title">
      <div class="ag-modal-head"><div><h3 id="ag-transcript-title">Транскрипт · reviewer</h3><p>run-7f3a2b · child session</p></div><button class="ag-btn" type="button">Закрыть</button></div>
      <div class="ag-entry user"><b>user</b><p>Проверь изменения MCP sampling и найди риск утечки токенов.</p></div>
      <div class="ag-entry assistant"><b>assistant</b><p>Сначала проверяю, где токен попадает в лог, затем прогоняю тесты.</p></div>
      <div class="ag-entry tool"><b>tool</b><p>→ read({"path":"plugins/dsh-mcp-manager/lib/sampling.js"})</p></div>
      <div class="ag-entry tool-result"><b>tool</b><p>sampling.js · approval.request → llm.stream; tokens не логируются.</p></div>
      <div class="ag-entry assistant"><b>assistant</b><p>Нашёл: заголовок Authorization может попасть в ошибку fetch. Нужен redaction в HttpTransport.</p></div>
      <div class="ag-entry error"><b>error</b><p>npm test: 1 failing — redaction test.</p></div>
    </div>
  </div>
</section></body></html>`;
const out = path.join(root, ".dsh", "agents-transcript-preview.html");
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, html, "utf8");
console.log(out);
