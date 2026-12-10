import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const client = fs.readFileSync(path.join(root, "plugins/dsh-integrations/client.js"), "utf8");
const css = client.match(/const CSS = `([\s\S]*?)`;/u)[1];
const html = `<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Integrations — preview</title><style>body{margin:0;background:#f6f8f7;color:#17231f;font:14px/1.45 "Segoe UI",system-ui,sans-serif;padding:32px}@media(max-width:640px){body{padding:16px}}${css}</style></head><body>
<section class="int-root" aria-label="Интеграции">
  <div class="int-head"><div><p class="int-eyebrow">Integrations · marketplace, IDE, sandbox</p><h2 class="int-title">Интеграции</h2><p class="int-sub">Локальный marketplace с checksum и backup, localhost IDE bridge и честный sandbox-аудит.</p></div><button class="int-btn">Обновить</button></div>
  <div class="int-stats"><div class="int-stat"><b>3</b><span>в каталоге</span></div><div class="int-stat"><b>1</b><span>установлено</span></div><div class="int-stat"><b>on</b><span>IDE bridge</span></div></div>
  <div class="int-section"><h3>Marketplace</h3><p class="int-hint">Каталог: ~/.dsh/marketplace/catalog.json. sha256 проверяется; существующий навык уходит в backup.</p><div class="int-items">
    <article class="int-item"><div class="int-item-top"><code>security-review</code><span>1.2.0</span></div><p>OWASP-минимум, доступ, ввод, секреты и зависимости.</p><div class="int-row"><span class="int-hint">global</span><button class="int-btn">Установить</button></div></article>
    <article class="int-item"><div class="int-item-top"><code>ui-craft</code><span>installed</span></div><p>Сетка 4/8, типографика, адаптив 390/768/1440.</p><div class="int-row"><span class="int-hint">project</span><button class="int-btn" disabled>Уже установлен</button></div></article>
  </div></div>
  <div class="int-section"><h3>IDE bridge</h3><p class="int-hint">Localhost JSON API для будущего расширения редактора. Это протокол, не само расширение.</p><div class="int-box"><div class="int-row"><span><i class="int-dot on"></i>Работает</span><button class="int-btn">Остановить</button></div><div class="int-code">http://127.0.0.1:56021/health?token=••••••••</div><p class="int-hint">Токен живёт до остановки. Эндпоинты: /health, /context.</p></div></div>
  <div class="int-section"><h3>Sandbox</h3><p class="int-hint">DSH permission presets и kit guardrails — политика, не OS-sandbox. AppContainer/Job Objects требуют DSH core или нативного helper.</p><div class="int-box"><div class="int-row"><span>Policy audit</span><span class="int-ok">без иллюзий</span></div></div></div>
</section></body></html>`;
const out = path.join(root, ".dsh", "integrations-preview.html");
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, html, "utf8");
console.log(out);
