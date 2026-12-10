/**
 * dsh-guardrails — Permissions settings page (read-only).
 *
 * The DSH permission picker remains the only way to change the mode. This page
 * explains the effective preset and shows the kit's independent hard rules.
 */
window.__ModuleLoader__.load({
  id: "dsh-guardrails",
  factory: (require) => {
    var module = { exports: {} };
    var exports = module.exports;
    Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });
    const React = require("react");
    const h = React.createElement;
    const useEffect = React.useEffect;
    const useState = React.useState;

    const CSS = `
      .pr-root{--pr-line:var(--dsw-alias-border-l1,rgba(20,40,36,.13));--pr-soft:var(--dsw-alias-bg-layer-1,#f4f7f5);--pr-panel:var(--dsw-alias-bg-layer-2,#fff);--pr-text:var(--dsw-alias-label-primary,#17231f);--pr-muted:var(--dsw-alias-label-secondary,#61706b);--pr-accent:var(--dsw-alias-brand-primary,#0f766e);display:flex;flex-direction:column;gap:20px;max-width:1040px;min-width:0;color:var(--pr-text)}
      .pr-head{display:flex;align-items:flex-end;justify-content:space-between;gap:20px;flex-wrap:wrap}
      .pr-eyebrow{margin:0 0 6px;font-size:11px;font-weight:700;letter-spacing:.14em;text-transform:uppercase;color:var(--pr-accent)}
      .pr-title{margin:0;font-size:clamp(24px,2.6vw,32px);line-height:1.1;letter-spacing:-.025em;font-weight:680}
      .pr-sub{margin:8px 0 0;max-width:68ch;color:var(--pr-muted);font-size:14px;line-height:1.5}
      .pr-mode{padding:20px;border:1px solid var(--pr-line);border-radius:18px;background:linear-gradient(145deg,var(--pr-panel),var(--pr-soft));min-width:0}
      .pr-mode-top{display:flex;justify-content:space-between;align-items:flex-start;gap:12px;flex-wrap:wrap}
      .pr-mode h3{margin:0;font-size:24px;line-height:1.1;letter-spacing:-.03em}
      .pr-chips{display:flex;gap:6px;flex-wrap:wrap}
      .pr-chip{padding:3px 8px;border:1px solid var(--pr-line);border-radius:999px;background:var(--pr-panel);font-size:10px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:var(--pr-muted);white-space:nowrap}
      .pr-chip.sandbox{color:#0f766e;border-color:rgba(15,118,110,.25);background:rgba(15,118,110,.07)}
      .pr-chip.approval{color:#9a3412;border-color:rgba(154,52,18,.22);background:rgba(154,52,18,.06)}
      .pr-mode p{margin:8px 0 0;color:var(--pr-muted);font-size:13px;line-height:1.5;max-width:70ch}
      .pr-note{display:flex;gap:8px;align-items:flex-start;margin-top:14px;padding:10px 12px;border:1px solid rgba(15,118,110,.16);border-radius:10px;background:rgba(15,118,110,.05);color:var(--pr-muted);font-size:12px;line-height:1.45}
      .pr-note b{color:var(--pr-text);font-weight:650}
      .pr-stats{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px}
      .pr-stat{padding:14px 16px;border:1px solid var(--pr-line);border-radius:14px;background:var(--pr-panel);min-width:0}
      .pr-stat b{display:block;font-size:24px;line-height:1.1;letter-spacing:-.03em;font-variant-numeric:tabular-nums}
      .pr-stat span{display:block;margin-top:5px;color:var(--pr-muted);font-size:11px;font-weight:650;letter-spacing:.07em;text-transform:uppercase}
      .pr-section{display:flex;flex-direction:column;gap:10px;min-width:0}
      .pr-section h3{margin:0;font-size:15px;letter-spacing:-.01em}
      .pr-section .pr-hint{margin:0;color:var(--pr-muted);font-size:12px;line-height:1.45}
      .pr-presets{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}
      .pr-preset{padding:12px;border:1px solid var(--pr-line);border-radius:12px;background:var(--pr-panel);min-width:0}
      .pr-preset.active{border-color:rgba(15,118,110,.35);background:rgba(15,118,110,.06)}
      .pr-preset b{display:flex;justify-content:space-between;gap:8px;font-size:13px;align-items:center}
      .pr-preset span{display:block;margin-top:4px;color:var(--pr-muted);font-size:11.5px;line-height:1.4}
      .pr-preset em{font-style:normal;color:var(--pr-accent);font-size:10px;font-weight:700;letter-spacing:.08em;text-transform:uppercase}
      .pr-list{display:flex;flex-direction:column;border:1px solid var(--pr-line);border-radius:14px;overflow:hidden;background:var(--pr-panel)}
      .pr-row{display:flex;gap:10px;align-items:baseline;padding:9px 12px;border-top:1px solid var(--pr-line);font-size:12px;line-height:1.4;min-width:0}
      .pr-row:first-child{border-top:0}
      .pr-sev{flex:none;width:46px;font-size:9.5px;font-weight:750;letter-spacing:.08em;text-transform:uppercase}
      .pr-sev.deny{color:#9f1239}.pr-sev.ask{color:#9a3412}
      .pr-row code{flex:none;color:var(--pr-text);font:inherit;font-weight:650;white-space:nowrap}
      .pr-row span{color:var(--pr-muted);overflow:hidden;text-overflow:ellipsis;min-width:0}
      .pr-path{padding:9px 12px;border-top:1px solid var(--pr-line);font-size:12px;line-height:1.45;min-width:0}
      .pr-path:first-child{border-top:0}
      .pr-path b{display:block;font-size:12px}
      .pr-path code{display:block;margin-top:3px;color:var(--pr-muted);font:11.5px/1.4 ui-monospace,SFMono-Regular,Consolas,monospace;overflow-wrap:anywhere}
      .pr-error{padding:8px 10px;border:1px solid rgba(159,18,57,.16);border-radius:9px;background:rgba(159,18,57,.06);color:#9f1239;font-size:12px;line-height:1.4}
      .pr-loading{color:var(--pr-muted);font-size:13px;padding:18px 0}
      .pr-empty{padding:18px;border:1px dashed var(--pr-line);border-radius:14px;color:var(--pr-muted);font-size:12.5px;line-height:1.5;background:linear-gradient(160deg,var(--pr-soft),transparent 75%)}
      .pr-foot{display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap;color:var(--pr-muted);font-size:11px;line-height:1.4}
      @media(max-width:860px){.pr-presets{grid-template-columns:1fr 1fr}.pr-stats{grid-template-columns:1fr 1fr}}
      @media(max-width:520px){.pr-presets{grid-template-columns:1fr}.pr-stats{grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}.pr-stat{padding:10px 12px}.pr-stat b{font-size:20px}.pr-stat span{font-size:9px;letter-spacing:.04em}.pr-root{gap:16px}.pr-mode{padding:16px}.pr-note{flex-direction:column;gap:4px}.pr-row{display:flex;flex-wrap:wrap;gap:4px 8px}.pr-row code{white-space:normal;overflow-wrap:anywhere}.pr-row span{flex-basis:100%;padding-left:0}}
    `;

    const SEVERITY_ORDER = { deny: 0, ask: 1 };

    function currentSessionSelector(state) {
      try {
        const sessions = Object.values(state.byId || {});
        const main = sessions.find((session) => session && session.retainedBy && (session.retainedBy.mainView || 0) > 0);
        if (main) return main.id;
        const ids = Array.isArray(state.ids) ? state.ids : [];
        return ids.length > 0 ? ids[ids.length - 1] : undefined;
      } catch { return undefined; }
    }

    async function call(ctx, operation, payload) {
      let signal;
      try { signal = AbortSignal.timeout(30000); } catch { signal = undefined; }
      const result = await ctx.connection.rpc.call("/api", `dsh-guardrails/${operation}`, payload ?? {}, signal);
      if (!result || result.ok !== true) throw new Error(result?.error?.message || "Ошибка RPC");
      return result.value;
    }

    function errorOf(value) { return value instanceof Error ? value.message : String(value); }

    function SandboxChip({ value }) {
      const labels = {
        "read-only": "Read only",
        "workspace-write": "Workspace write",
        "danger-full-access": "Full access",
      };
      return h("span", { className: "pr-chip sandbox" }, labels[value] || value || "sandbox");
    }

    function PermissionsSection(props) {
      const [state, setState] = useState({ loading: true, error: null, data: null });
      const useSessions = props && props.useSessions;
      const useWorkspaces = props && props.useWorkspaces;
      const sessionId = useSessions ? useSessions(currentSessionSelector) : undefined;
      const workspaceSnapshot = useWorkspaces ? useWorkspaces((snapshot) => snapshot) : undefined;
      const workspaces = Array.isArray(workspaceSnapshot?.items) ? workspaceSnapshot.items : [];
      const workspace = workspaces.find((item) => Array.isArray(item.sessionIds) && item.sessionIds.includes(sessionId))
        ?? workspaces.find((item) => Array.isArray(item.sessionIds) && item.sessionIds.length > 0)
        ?? workspaces[0];
      const cwd = typeof workspace?.path === "string" ? workspace.path : undefined;

      useEffect(() => {
        let cancelled = false;
        (async () => {
          try {
            const data = await call(window.__DSH_GUARDRAILS_CTX__, "permissions", { sessionId, cwd });
            if (!cancelled) setState({ loading: false, error: null, data });
          } catch (error) {
            if (!cancelled) setState({ loading: false, error: errorOf(error), data: null });
          }
        })();
        return () => { cancelled = true; };
      }, [sessionId, cwd]);

      const preset = state.data?.preset;
      const guard = state.data?.guard;
      const options = Array.isArray(preset?.catalog?.options) ? preset.catalog.options : [];
      const rules = Array.isArray(guard?.rules)
        ? [...guard.rules].sort((a, b) => (SEVERITY_ORDER[a.severity] ?? 9) - (SEVERITY_ORDER[b.severity] ?? 9))
        : [];
      const protectedPaths = Array.isArray(guard?.protectedPaths) ? guard.protectedPaths : [];
      const current = preset?.current || "custom";
      const spec = preset?.spec;
      const option = preset?.option;
      const title = option?.name || current;

      return h("section", { className: "pr-root", "aria-label": "Права и ограничения" },
        h("div", { className: "pr-head" },
          h("div", null,
            h("p", { className: "pr-eyebrow" }, "Guardrails · effective permissions"),
            h("h2", { className: "pr-title" }, "Права"),
            h("p", { className: "pr-sub" }, "Что разрешено в этом чате и что kit запрещает в любом режиме. Режим переключается штатным picker DSH в композере — здесь только прозрачный срез."),
          ),
        ),
        state.error ? h("div", { className: "pr-error", role: "alert" }, state.error) : null,
        state.loading ? h("div", { className: "pr-loading" }, "Читаем эффективные права…") : null,
        !state.loading && state.data ? h(React.Fragment, null,
          h("div", { className: "pr-mode" },
            h("div", { className: "pr-mode-top" },
              h("div", null,
                h("h3", null, title),
                h("p", null, option?.description || spec?.description || "Эффективный режим этого чата."),
              ),
              h("div", { className: "pr-chips" },
                h(SandboxChip, { value: spec?.sandbox }),
                h("span", { className: "pr-chip approval" }, spec?.approval === "never" ? "approval never" : "approval ask"),
              ),
            ),
            h("div", { className: "pr-note" },
              h("b", null, "Не второй picker."),
              h("span", null, "Смена режима — только в DSH. Эта страница не меняет разрешения и не хранит approvals; каждая карточка подтверждения остаётся в чате."),
            ),
          ),
          h("div", { className: "pr-stats" },
            h("div", { className: "pr-stat" }, h("b", null, rules.length), h("span", null, "жёстких правил")),
            h("div", { className: "pr-stat" }, h("b", null, protectedPaths.length), h("span", null, "защищённых путей")),
            h("div", { className: "pr-stat" }, h("b", null, options.length), h("span", null, "пресетов DSH")),
          ),
          h("div", { className: "pr-section" },
            h("h3", null, "Пресеты DSH"),
            h("p", { className: "pr-hint" }, "Доступны в композере. Текущий выделен; kit не дублирует переключатель."),
            h("div", { className: "pr-presets" }, options.map((item) => h("div", { key: item.value, className: `pr-preset${item.value === current ? " active" : ""}` },
              h("b", null, h("span", null, item.name || item.value), item.value === current ? h("em", null, "сейчас") : null),
              h("span", null, item.description || "Без описания"),
            ))),
          ),
          h("div", { className: "pr-section" },
            h("h3", null, "Жёсткие правила kit"),
            h("p", { className: "pr-hint" }, "Действуют даже в Full access. Отключаются только политикой guardrails, не режимом DSH."),
            rules.length > 0 ? h("div", { className: "pr-list" }, rules.map((rule) => h("div", { className: "pr-row", key: rule.id },
              h("span", { className: `pr-sev ${rule.severity}` }, rule.severity),
              h("code", null, rule.id),
              h("span", { title: rule.description }, rule.description || ""),
            ))) : h("div", { className: "pr-empty" }, "Правила отключены политикой guardrails."),
          ),
          h("div", { className: "pr-section" },
            h("h3", null, "Защищённые пути"),
            h("p", { className: "pr-hint" }, "Запись, редактирование и удаление этих путей отклоняются до выполнения."),
            protectedPaths.length > 0 ? h("div", { className: "pr-list" }, protectedPaths.map((entry) => h("div", { className: "pr-path", key: entry.id },
              h("b", null, entry.id),
              h("code", null, `${entry.match} /${entry.pattern}/`),
            ))) : h("div", { className: "pr-empty" }, "Защищённые пути отключены."),
          ),
        ) : null,
        h("div", { className: "pr-foot" },
          h("span", null, guard?.policyPath ? `Политика: ${guard.policyPath}` : "Политика guardrails"),
          h("span", null, guard ? (guard.enabled ? "hooks активны" : "hooks отключены") : ""),
        ),
      );
    }

    function apply(ctx) {
      window.__DSH_GUARDRAILS_CTX__ = ctx;
      ctx.effect(() => {
        const style = document.createElement("style");
        style.id = "dsh-guardrails";
        style.textContent = CSS;
        document.head.appendChild(style);
        return () => style.remove();
      }, "guardrails: styles");
      ctx.effect(() => ctx.slots.inject("settings.section", () => ctx.slots.register({
        name: "settings.section",
        id: "guardrails",
        order: 35,
        label: () => "Права",
      }, PermissionsSection)), "guardrails: settings");
    }

    exports.apply = apply;
    exports.inject = ["slots", "connection"];
    return module.exports;
  },
});
