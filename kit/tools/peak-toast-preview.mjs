/**
 * Preview generator for the dsh-peak-guard corner toast.
 * Extracts the real toast CSS from client.js and composes a static DSH-like
 * frame, then Chrome can screenshot peak-toast-active/soon.
 */
import fs from "node:fs";
import path from "node:path";

const repo = path.resolve(import.meta.dirname, "..");
const client = fs.readFileSync(path.join(repo, "plugins/dsh-peak-guard/client.js"), "utf8");
const start = client.indexOf("/* corner toast");
const end = client.indexOf("@media (prefers-reduced-motion:reduce){.dpg-toast", start);
if (start < 0 || end < 0) throw new Error("toast CSS block not found");
const toastCss = client.slice(start, end);
const out = path.join(repo, "docs/preview");
fs.mkdirSync(out, { recursive: true });

const html = `<!doctype html>
<html lang="ru">
<head>
<meta charset="utf-8">
<title>dsh-peak-guard · пример уведомления</title>
<style>
:root{
  --dsw-alias-bg-base:#fff;--dsw-alias-bg-layer-1:#fff;--dsw-alias-bg-layer-2:#f6f7f9;
  --dsw-alias-label-primary:#14161a;--dsw-alias-label-secondary:#6b7280;
  --dsw-alias-border-l1:rgba(20,22,26,.08);--dsw-alias-border-l2:rgba(20,22,26,.14);
  --dsw-alias-state-error-primary:#d64545;--dsw-alias-state-warn-primary:#b45309;
  --dsw-alias-brand-primary:#2f7df6;
}
*{box-sizing:border-box}
html,body{height:100%;margin:0}
body{font-family:"Segoe UI Variable","Segoe UI",system-ui,sans-serif;color:#14161a;background:#dfe3e8;overflow:hidden}
.mock-app{position:fixed;inset:0;display:flex;background:#f4f5f7}
.mock-sidebar{width:268px;flex:none;background:#f8f9fb;border-right:1px solid #e6e8ec;padding:14px 12px;display:flex;flex-direction:column;gap:8px}
.mock-brand{display:flex;align-items:center;gap:8px;padding:5px 7px 18px;font-weight:700;font-size:15px;letter-spacing:-.02em}
.mock-logo{width:19px;height:19px;border-radius:6px;background:#101216;color:#fff;display:flex;align-items:center;justify-content:center;font-size:11px}
.mock-tag{margin-left:auto;font-size:8px;letter-spacing:.1em;color:#8b919a;border:1px solid #d7dbe1;padding:2px 5px;border-radius:4px}
.mock-new{display:flex;align-items:center;gap:7px;background:#fff;border:1px solid #e2e5ea;border-radius:9px;padding:8px 10px;font-size:12px;color:#3a3f47;box-shadow:0 1px 2px rgba(20,22,26,.03)}
.mock-label{font-size:8.5px;letter-spacing:.12em;color:#9aa0a9;margin:12px 6px 2px;font-weight:700}
.mock-ws{display:flex;align-items:center;gap:7px;padding:7px 8px;border-radius:7px;font-size:11.5px;color:#4b515a}
.mock-ws.active{background:#eceef2;color:#14161a;font-weight:600}
.mock-dot{width:5px;height:5px;border-radius:50%;background:#8f959e;flex:none}
.mock-session{display:flex;gap:7px;align-items:center;margin-left:8px;padding:5px 8px;border-radius:6px;font-size:11px;color:#6b7280}
.mock-session.active{background:#e7eaf0;color:#14161a;font-weight:600}
.mock-session .mock-dot{background:#aab0b8}
.mock-session.active .mock-dot{background:#2f7df6}
.mock-bottom{margin-top:auto;border-top:1px solid #e6e8ec;padding-top:8px;display:flex;flex-direction:column;gap:6px}
.mock-tool{display:flex;align-items:center;gap:8px;font-size:11px;color:#6b7280;padding:5px 8px;border-radius:6px}
.mock-tools{margin-top:4px;background:#fff;border:1px solid #e6e8ec;border-radius:9px;padding:8px 9px;font-size:9.5px;line-height:15px;color:#7b818a}
.mock-tools b{display:block;color:#2e333a;font-size:10.5px;margin-bottom:2px}
.mock-main{flex:1;min-width:0;display:flex;flex-direction:column;background:#fff}
.mock-head{height:57px;flex:none;border-bottom:1px solid #eceef1;display:flex;align-items:center;gap:10px;padding:0 22px;font-size:12px;font-weight:650;color:#23262b}
.mock-tabs{display:flex;gap:16px;margin-left:16px;font-size:11px;font-weight:500;color:#8a9098;height:100%;align-items:center}
.mock-tab{padding:0 1px;height:100%;display:flex;align-items:center;border-bottom:2px solid transparent}
.mock-tab.active{color:#16181c;border-color:#16181c}
.mock-chat{flex:1;padding:24px 22px 150px;overflow:hidden;position:relative}
.mock-message{max-width:760px;margin:0 auto 14px;font-size:12px;line-height:20px;color:#3e444c}
.mock-user{background:#f1f3f6;border:1px solid #e7e9ee;border-radius:11px;padding:10px 13px}
.mock-assistant{padding:4px 2px 4px 13px;border-left:2px solid #e4e7ec}
.mock-line{height:8px;border-radius:4px;background:#eceef2;margin:7px 0}
.mock-line.w1{width:86%}.mock-line.w2{width:72%}.mock-line.w3{width:54%}.mock-line.dark{background:#dfe3e9}
.mock-composer{position:absolute;left:50%;bottom:20px;transform:translateX(-50%);width:min(850px,calc(100% - 44px));background:#fff;border:1px solid #dfe3e8;border-radius:13px;box-shadow:0 16px 40px -24px rgba(20,22,26,.28);padding:11px 13px;display:flex;align-items:center;gap:10px;font-size:11px;color:#9aa0a9}
.mock-send{margin-left:auto;width:26px;height:26px;border-radius:50%;background:#eef1f5;display:flex;align-items:center;justify-content:center;color:#8b9199}
.mock-caption{position:fixed;left:22px;top:18px;z-index:20;font-size:10px;letter-spacing:.12em;text-transform:uppercase;color:#7c838d;background:rgba(255,255,255,.82);border:1px solid #e2e5ea;border-radius:999px;padding:6px 10px;backdrop-filter:blur(8px)}
.mock-caption b{color:#2c3138;letter-spacing:.02em;text-transform:none;font-size:11px;font-weight:600}
.mock-hint{position:fixed;left:50%;bottom:16px;transform:translateX(-50%);z-index:20;font-size:9.5px;color:#a1a7b0}
.dpg-toast-details[hidden]{display:none}
.dpg-toast, .dpg-toast-fill{animation:none!important;transition:none!important}
.dpg-dot{width:6px;height:6px;border-radius:50%;background:var(--dpg-toast-accent);box-shadow:0 0 0 3px color-mix(in srgb,var(--dpg-toast-accent) 14%,transparent);animation:none}
.dpg-chip{display:inline-flex;align-items:center;height:22px;padding:0 8px;border-radius:6px;border:1px solid color-mix(in srgb,var(--dpg-toast-accent) 24%,transparent);background:color-mix(in srgb,var(--dpg-toast-accent) 7%,transparent);color:var(--dsw-alias-label-primary,#111);font-size:10.5px;font-weight:650;font-variant-numeric:tabular-nums;white-space:nowrap}
${toastCss}
</style>
</head>
<body>
<div class="mock-app">
  <aside class="mock-sidebar">
    <div class="mock-brand"><span class="mock-logo">◈</span>deepseek<span class="mock-tag">HARNESS</span></div>
    <div class="mock-new">＋ Новая сессия</div>
    <div class="mock-label">РАБОЧИЕ ПРОСТРАНСТВА</div>
    <div class="mock-ws active"><span class="mock-dot" style="background:#6b7280"></span>Доработки</div>
    <div class="mock-session active"><span class="mock-dot"></span>Доработка dsh-memory-bridge</div>
    <div class="mock-session"><span class="mock-dot"></span>Nexum-core</div>
    <div class="mock-session"><span class="mock-dot"></span>Доработка UI и шаблонов</div>
    <div class="mock-bottom">
      <div class="mock-tool">⚙ Плагины</div>
      <div class="mock-tool">◷ Задачи автоматизации</div>
      <div class="mock-tools"><b>НАВЫКИ · 25</b>40 запусков · 16 из 38k</div>
    </div>
  </aside>
  <main class="mock-main">
    <header class="mock-head">Доработка dsh-memory-bridge …<div class="mock-tabs"><span class="mock-tab active">Чат</span><span class="mock-tab">Траектория</span><span class="mock-tab">Статистика</span></div></header>
    <section class="mock-chat">
      <div class="mock-message mock-user">Сделай премиальное уведомление в углу о двойном тарифе.</div>
      <div class="mock-message mock-assistant"><div class="mock-line dark w1"></div><div class="mock-line w2"></div><div class="mock-line w3"></div><div style="height:6px"></div><div class="mock-line w1"></div><div class="mock-line w2"></div></div>
      <div class="mock-message mock-user" style="max-width:520px">Покажи, как это будет выглядеть в пик.</div>
      <div class="mock-message mock-assistant"><div class="mock-line w1"></div><div class="mock-line w2"></div><div class="mock-line w3"></div></div>
      <div class="mock-composer">＋ <span>Сообщение или команда…</span><span class="mock-send">↑</span></div>
    </section>
  </main>
</div>
${toastMarkup()}
<script>
const params = new URLSearchParams(location.search);
const mode = params.get("mode") === "soon" ? "soon" : "peak";
const details = params.get("details") === "1";
const toast = document.querySelector(".dpg-toast");
toast.dataset.mode = mode;
if (mode === "soon") {
  document.querySelector(".js-kicker").textContent = "Скоро пик";
  document.querySelector(".js-title").textContent = "Пиковый тариф через 4 мин";
  document.querySelector(".js-meta").textContent = "начнётся через 4 мин · 04:00–07:00 МСК";
  document.querySelector(".dpg-toast-fill").style.width = "18%";
  document.querySelector(".dpg-toast-track").setAttribute("aria-valuenow", "18");
}
if (details) document.querySelector(".dpg-toast-details")?.removeAttribute("hidden");
</script>
</body>
</html>`;

function toastMarkup() {
  return `<div class="dpg-toast-wrap">
  <div class="dpg-toast" data-mode="peak" role="status" aria-live="polite" aria-atomic="true" aria-label="Предупреждение о пиковом тарифе">
    <div class="dpg-toast-head">
      <span class="dpg-toast-icon" aria-hidden="true"><svg viewBox="0 0 20 20" width="17" height="17" fill="none"><path d="M11.2 2.6 5.8 11h4.1l-1.1 6.4 5.4-8.4H10l1.2-6.4Z" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round"/></svg></span>
      <div class="dpg-toast-copy">
        <div class="dpg-toast-kicker"><span class="dpg-dot"></span><span class="js-kicker">Пиковый тариф</span><span class="dpg-toast-chip">×2</span></div>
        <div class="dpg-toast-title js-title">Токены сейчас стоят вдвое дороже</div>
        <div class="dpg-toast-meta js-meta">осталось 2 ч 48 мин · 04:00–07:00 МСК</div>
      </div>
      <button class="dpg-toast-close" type="button" aria-label="Скрыть">×</button>
    </div>
    <div class="dpg-toast-track" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="38" aria-label="до конца пикового окна"><span class="dpg-toast-fill" style="display:block;width:38%"></span></div>
    <div class="dpg-toast-details" hidden>
      <span>В пиковые часы стоимость всех типов токенов для deepseek-flash и deepseek-v4-pro увеличивается вдвое. Вне этих часов действует скидка 50% (off-peak).</span>
      <span class="dpg-toast-schedule"><b>Окна пика</b><span class="dpg-chip">04:00–07:00</span><span class="dpg-chip">09:00–13:00</span></span>
      <span>Пиковые окна не действуют по выходным и в государственные праздники Китая (календарь 2026–2027 встроен); всё остальное время — off-peak.</span>
      <span>Расписание проверено 2026-11-09</span>
    </div>
    <div class="dpg-toast-actions">
      <button class="dpg-toast-btn" type="button">Подробнее</button>
      <button class="dpg-toast-btn" type="button" data-emphasis="true">Скрыть</button>
    </div>
  </div>
</div>`;
}

fs.writeFileSync(path.join(out, "peak-toast.html"), html, "utf8");
console.log("wrote", path.join(out, "peak-toast.html"));
