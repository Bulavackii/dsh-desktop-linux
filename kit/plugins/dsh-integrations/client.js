window.__ModuleLoader__.load({
  id: "dsh-integrations",
  factory: (require) => {
    var module = { exports: {} };
    var exports = module.exports;
    Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });
    const React = require("react");
    const h = React.createElement;
    const { useEffect, useState } = React;

    const CSS = `
      .int-root{--in-line:var(--dsw-alias-border-l1,rgba(20,40,36,.13));--in-soft:var(--dsw-alias-bg-layer-1,#f4f7f5);--in-panel:var(--dsw-alias-bg-layer-2,#fff);--in-text:var(--dsw-alias-label-primary,#17231f);--in-muted:var(--dsw-alias-label-secondary,#61706b);--in-accent:var(--dsw-alias-brand-primary,#0f766e);display:flex;flex-direction:column;gap:20px;max-width:1040px;min-width:0;color:var(--in-text)}
      .int-head{display:flex;align-items:flex-end;justify-content:space-between;gap:20px;flex-wrap:wrap}
      .int-eyebrow{margin:0 0 6px;font-size:11px;font-weight:700;letter-spacing:.14em;text-transform:uppercase;color:var(--in-accent)}
      .int-title{margin:0;font-size:clamp(24px,2.6vw,32px);line-height:1.12;letter-spacing:-.025em;font-weight:680}
      .int-sub{margin:8px 0 0;max-width:68ch;color:var(--in-muted);font-size:14px;line-height:1.5}
      .int-stats{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px}
      .int-stat{padding:14px 16px;border:1px solid var(--in-line);border-radius:14px;background:linear-gradient(150deg,var(--in-panel),var(--in-soft));min-width:0}
      .int-stat b{display:block;font-size:24px;line-height:1.1;letter-spacing:-.03em;font-variant-numeric:tabular-nums}
      .int-stat span{display:block;margin-top:5px;color:var(--in-muted);font-size:11px;font-weight:650;letter-spacing:.08em;text-transform:uppercase}
      .int-section{display:flex;flex-direction:column;gap:10px;min-width:0}
      .int-section h3{margin:0;font-size:15px;letter-spacing:-.01em}
      .int-hint{margin:0;color:var(--in-muted);font-size:12px;line-height:1.5}
      .int-items{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;min-width:0}
      .int-item{border:1px solid var(--in-line);border-radius:12px;background:var(--in-panel);padding:12px;min-width:0;display:flex;flex-direction:column;gap:6px}
      .int-item-top{display:flex;justify-content:space-between;gap:8px;align-items:baseline;min-width:0}
      .int-item-top code{font:inherit;font-weight:650;font-size:12px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
      .int-item-top span{flex:none;font-size:9.5px;font-weight:750;letter-spacing:.06em;text-transform:uppercase;color:var(--in-muted)}
      .int-item p{margin:0;color:var(--in-muted);font-size:11.5px;line-height:1.45;overflow-wrap:anywhere}
      .int-ok{color:#0f766e}.int-bad{color:#9f1239}
      .int-btn{font:inherit;font-size:11px;font-weight:650;border:1px solid var(--in-line);background:var(--in-panel);color:var(--in-text);border-radius:8px;padding:6px 9px;cursor:pointer;min-height:30px}
      .int-btn:hover{border-color:rgba(15,118,110,.35);background:rgba(15,118,110,.05)}
      .int-btn:focus-visible{outline:2px solid var(--in-accent);outline-offset:2px}
      .int-btn.primary{background:var(--in-accent);border-color:var(--in-accent);color:#fff}
      .int-btn:disabled{opacity:.55;cursor:default}
      .int-box{padding:14px;border:1px solid var(--in-line);border-radius:14px;background:linear-gradient(160deg,var(--in-panel),var(--in-soft));display:flex;flex-direction:column;gap:8px;min-width:0}
      .int-row{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}
      .int-dot{width:8px;height:8px;border-radius:999px;background:#9f1239;display:inline-block;margin-right:6px}
      .int-dot.on{background:#0f766e}
      .int-code{font:11px/1.5 ui-monospace,SFMono-Regular,Consolas,monospace;color:var(--in-muted);word-break:break-all;background:var(--in-panel);border:1px solid var(--in-line);border-radius:8px;padding:8px}
      .int-error{padding:8px 10px;border:1px solid rgba(159,18,57,.16);border-radius:9px;background:rgba(159,18,57,.06);color:#9f1239;font-size:12px;line-height:1.4}
      .int-empty{padding:18px;border:1px dashed var(--in-line);border-radius:12px;color:var(--in-muted);font-size:12px;line-height:1.5}
      @media(max-width:860px){.int-items{grid-template-columns:1fr}}
      @media(max-width:520px){.int-stats{grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}.int-stat{padding:10px 12px}.int-stat b{font-size:20px}.int-stat span{font-size:9px;letter-spacing:.04em}}
    `;

    async function call(operation, payload) {
      let signal;
      try { signal = AbortSignal.timeout(30000); } catch { signal = undefined; }
      const result = await window.__DSH_INTEGRATIONS_CTX__.connection.rpc.call("/api", `dsh-integrations/${operation}`, payload ?? {}, signal);
      if (!result || result.ok !== true) throw new Error(result?.error?.message || "Ошибка RPC");
      return result.value;
    }

    function IntegrationsSection(props) {
      const [state, setState] = useState({ loading: true, error: "", data: null });
      const [busy, setBusy] = useState("");
      const [notice, setNotice] = useState("");
      const useSessions = props && props.useSessions;
      const useWorkspaces = props && props.useWorkspaces;
      const workspaces = useWorkspaces ? useWorkspaces((snapshot) => snapshot) : undefined;
      const items = Array.isArray(workspaces?.items) ? workspaces.items : [];
      const cwd = typeof items[0]?.path === "string" ? items[0].path : undefined;

      const load = async () => {
        try {
          const data = await call("status", { cwd });
          setState({ loading: false, error: "", data });
        } catch (error) {
          setState({ loading: false, error: error instanceof Error ? error.message : String(error), data: null });
        }
      };

      useEffect(() => { void load(); }, [cwd]);

      const act = async (name, payload, okText) => {
        setBusy(name);
        setNotice("");
        try {
          await call(name, { ...payload, cwd });
          setNotice(okText);
          await load();
        } catch (error) {
          setState((current) => ({ ...current, error: error instanceof Error ? error.message : String(error) }));
        } finally {
          setBusy("");
        }
      };

      const catalog = state.data?.catalog ?? [];
      const bridge = state.data?.bridge ?? { running: false };
      const sandbox = state.data?.sandbox ?? { enforcement: false };
      const installed = catalog.filter((entry) => entry.installed).length;
      return h("section", { className: "int-root", "aria-label": "Интеграции" },
        h("div", { className: "int-head" },
          h("div", null,
            h("p", { className: "int-eyebrow" }, "Integrations · marketplace, IDE, sandbox"),
            h("h2", { className: "int-title" }, "Интеграции"),
            h("p", { className: "int-sub" }, "Локальный marketplace с checksum и backup, localhost IDE bridge и честный sandbox-аудит. Marketplace не тянет произвольный URL: только локальный каталог."),
          ),
          h("button", { className: "int-btn", type: "button", onClick: () => void load(), disabled: state.loading }, "Обновить"),
        ),
        state.error ? h("div", { className: "int-error", role: "alert" }, state.error) : null,
        notice ? h("div", { className: "int-hint", role: "status" }, notice) : null,
        h("div", { className: "int-stats" },
          h("div", { className: "int-stat" }, h("b", null, catalog.length), h("span", null, "в каталоге")),
          h("div", { className: "int-stat" }, h("b", null, installed), h("span", null, "установлено")),
          h("div", { className: "int-stat" }, h("b", null, bridge.running ? "on" : "off"), h("span", null, "IDE bridge")),
        ),
        h("div", { className: "int-section" },
          h("h3", null, "Marketplace"),
          h("p", { className: "int-hint" }, "Каталог: ~/.dsh/marketplace/catalog.json или .dsh/marketplace.json. Поле sha256 проверяется; существующий навык уходит в backup."),
          catalog.length > 0 ? h("div", { className: "int-items" }, catalog.map((entry) => h("article", { className: "int-item", key: entry.id },
            h("div", { className: "int-item-top" }, h("code", { title: entry.id }, entry.name), h("span", null, entry.installed ? "installed" : entry.version)),
            h("p", null, entry.description || entry.id),
            h("div", { className: "int-row" },
              h("span", { className: "int-hint" }, entry.scope),
              h("button", { className: "int-btn", type: "button", disabled: busy === `install:${entry.id}` || entry.installed, onClick: () => void act("install", { id: entry.id }, `Установлен ${entry.id}`) }, entry.installed ? "Уже установлен" : busy === `install:${entry.id}` ? "Устанавливаем…" : "Установить"),
            ),
          ))) : h("div", { className: "int-empty" }, "Каталог пуст. Добавьте записи в ~/.dsh/marketplace/catalog.json: id, source (локальная папка), sha256, version."),
        ),
        h("div", { className: "int-section" },
          h("h3", null, "IDE bridge"),
          h("p", { className: "int-hint" }, "Localhost JSON API для будущего расширения редактора. Это протокол, не само расширение."),
          h("div", { className: "int-box" },
            h("div", { className: "int-row" },
              h("span", null, h("i", { className: `int-dot${bridge.running ? " on" : ""}` }), bridge.running ? "Работает" : "Остановлен"),
              h("div", { className: "int-row" },
                bridge.running ? h("button", { className: "int-btn", type: "button", onClick: () => void act("bridge-stop", {}, "Bridge остановлен") }, "Остановить") : h("button", { className: "int-btn primary", type: "button", disabled: busy === "bridge-start", onClick: () => void act("bridge-start", {}, "Bridge запущен") }, busy === "bridge-start" ? "Запускаем…" : "Запустить"),
              ),
            ),
            bridge.running ? h(React.Fragment, null,
              h("div", { className: "int-code" }, `${bridge.url}/health?token=${bridge.token}`),
              h("p", { className: "int-hint" }, "Токен живёт до остановки. Эндпоинты: /health, /context."),
            ) : h("p", { className: "int-hint" }, "Слушает только 127.0.0.1 и требует bearer-токен."),
          ),
        ),
        h("div", { className: "int-section" },
          h("h3", null, "Sandbox"),
          h("p", { className: "int-hint" }, sandbox.note || "Политика DSH и kit guardrails; OS-level enforcement требует DSH core."),
          h("div", { className: "int-box" }, h("div", { className: "int-row" }, h("span", null, sandbox.enforcement ? "OS enforcement" : "Policy audit"), h("span", { className: "int-ok" }, "без иллюзий"))),
        ),
        h("p", { className: "int-hint" }, state.data?.project ? `Проект: ${state.data.project}` : "Проект определяется по рабочей папке."),
      );
    }

    function apply(ctx) {
      window.__DSH_INTEGRATIONS_CTX__ = ctx;
      ctx.effect(() => {
        const style = document.createElement("style");
        style.id = "dsh-integrations";
        style.textContent = CSS;
        document.head.appendChild(style);
        return () => style.remove();
      }, "integrations: styles");
      ctx.effect(() => ctx.slots.inject("settings.section", () => ctx.slots.register({
        name: "settings.section",
        id: "dsh-integrations",
        order: 36,
        label: () => "Интеграции",
      }, IntegrationsSection)), "integrations: settings");
    }

    exports.apply = apply;
    exports.inject = ["slots", "connection"];
    return module.exports;
  }
});
