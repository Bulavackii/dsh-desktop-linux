/**
 * dsh-agent-extensions — browser half.
 *
 * Settings → Agents: project-local roles, their enforced tools, permission
 * level and model. The project path is taken from the current session when the
 * host can resolve it; otherwise the kit falls back to the process cwd.
 */
window.__ModuleLoader__.load({
  id: "dsh-agent-extensions",
  factory: (require) => {
    var module = { exports: {} };
    var exports = module.exports;
    Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });
    const React = require("react");
    const h = React.createElement;
    const useEffect = React.useEffect;
    const useState = React.useState;

    const CSS = `
      .ag-root{--ag-line:var(--dsw-alias-border-l1,rgba(20,40,36,.13));--ag-soft:var(--dsw-alias-bg-layer-1,#f4f7f5);--ag-panel:var(--dsw-alias-bg-layer-2,#fff);--ag-text:var(--dsw-alias-label-primary,#17231f);--ag-muted:var(--dsw-alias-label-secondary,#61706b);--ag-accent:var(--dsw-alias-brand-primary,#0f766e);display:flex;flex-direction:column;gap:20px;max-width:1040px;min-width:0;color:var(--ag-text)}
      .ag-head{display:flex;align-items:flex-end;justify-content:space-between;gap:20px;flex-wrap:wrap}
      .ag-eyebrow{margin:0 0 6px;font-size:11px;font-weight:700;letter-spacing:.14em;text-transform:uppercase;color:var(--ag-accent)}
      .ag-title{margin:0;font-size:clamp(24px,2.6vw,32px);line-height:1.12;letter-spacing:-.025em;font-weight:680}
      .ag-sub{margin:8px 0 0;max-width:66ch;color:var(--ag-muted);font-size:14px;line-height:1.5}
      .ag-stats{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px}
      .ag-stat{padding:14px 16px;border:1px solid var(--ag-line);border-radius:14px;background:linear-gradient(150deg,var(--ag-panel),var(--ag-soft));min-width:0}
      .ag-stat b{display:block;font-size:24px;line-height:1.1;letter-spacing:-.03em;font-variant-numeric:tabular-nums}
      .ag-stat span{display:block;margin-top:5px;color:var(--ag-muted);font-size:11px;font-weight:650;letter-spacing:.08em;text-transform:uppercase}
      .ag-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
      .ag-card{display:flex;flex-direction:column;gap:12px;min-width:0;padding:16px;border:1px solid var(--ag-line);border-radius:16px;background:var(--ag-panel);box-shadow:0 1px 0 rgba(20,40,36,.03)}
      .ag-card-top{display:flex;justify-content:space-between;align-items:flex-start;gap:10px;min-width:0}
      .ag-name{font-size:15px;font-weight:680;letter-spacing:-.01em;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
      .ag-badge{flex:none;padding:3px 7px;border:1px solid var(--ag-line);border-radius:999px;font-size:10px;font-weight:700;letter-spacing:.07em;text-transform:uppercase;color:var(--ag-muted);white-space:nowrap}
      .ag-badge.read{color:#0f766e;border-color:rgba(15,118,110,.25);background:rgba(15,118,110,.07)}
      .ag-badge.write{color:#9a3412;border-color:rgba(154,52,18,.22);background:rgba(154,52,18,.06)}
      .ag-desc{margin:0;color:var(--ag-muted);font-size:12.5px;line-height:1.5;min-height:36px}
      .ag-meta{display:flex;gap:8px;flex-wrap:wrap;align-items:center;color:var(--ag-muted);font-size:11px}
      .ag-meta code{font:inherit;color:var(--ag-text);background:var(--ag-soft);border-radius:5px;padding:2px 6px;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
      .ag-tools{display:flex;gap:5px;flex-wrap:wrap;border-top:1px solid var(--ag-line);padding-top:10px;margin-top:auto}
      .ag-tool{padding:3px 7px;border-radius:6px;background:var(--ag-soft);color:var(--ag-muted);font-size:11px}
      .ag-empty{display:flex;flex-direction:column;align-items:flex-start;gap:12px;padding:26px;border:1px dashed var(--ag-line);border-radius:18px;background:linear-gradient(160deg,var(--ag-soft),transparent 75%)}
      .ag-empty h3{margin:0;font-size:18px;letter-spacing:-.015em}
      .ag-empty p{margin:0;max-width:62ch;color:var(--ag-muted);font-size:13px;line-height:1.5}
      .ag-code{width:100%;box-sizing:border-box;padding:12px;border:1px solid var(--ag-line);border-radius:10px;background:var(--ag-panel);color:var(--ag-text);font:12px/1.55 ui-monospace,SFMono-Regular,Consolas,monospace;white-space:pre;overflow:auto}
      .ag-overlay{position:fixed;inset:0;z-index:80;display:flex;align-items:center;justify-content:center;padding:10px;background:rgba(12,24,20,.34);backdrop-filter:blur(5px)}
      .ag-modal{box-sizing:border-box;width:min(720px,100%);max-height:min(86vh,820px);overflow:auto;background:var(--ag-panel);border:1px solid var(--ag-line);border-radius:18px;box-shadow:0 24px 80px rgba(10,20,18,.24);padding:20px;display:flex;flex-direction:column;gap:12px}
      .ag-modal-head{display:flex;align-items:flex-start;justify-content:space-between;gap:12px}
      .ag-modal-head h3{margin:0;font-size:18px;letter-spacing:-.015em}
      .ag-modal-head p{margin:4px 0 0;color:var(--ag-muted);font-size:12px;line-height:1.45}
      .ag-entry{display:grid;grid-template-columns:72px minmax(0,1fr);gap:10px;padding:9px 0;border-top:1px solid var(--ag-line);min-width:0}
      .ag-entry:first-of-type{border-top:0}
      .ag-entry b{font-size:10px;font-weight:750;letter-spacing:.06em;text-transform:uppercase;color:var(--ag-muted);padding-top:2px}
      .ag-entry p{margin:0;font-size:12px;line-height:1.5;color:var(--ag-text);white-space:pre-wrap;overflow-wrap:anywhere;min-width:0}
      .ag-entry.tool p,.ag-entry.tool-result p{font-family:ui-monospace,SFMono-Regular,Consolas,monospace;font-size:11px;color:var(--ag-muted)}
      .ag-entry.error p{color:#9f1239}
      .ag-error{padding:8px 10px;border:1px solid rgba(159,18,57,.16);border-radius:9px;background:rgba(159,18,57,.06);color:#9f1239;font-size:12px;line-height:1.4}
      .ag-loading{color:var(--ag-muted);font-size:13px;padding:18px 0}
      .ag-note{margin:0;color:var(--ag-muted);font-size:11px;line-height:1.45}
      .ag-btn{font:inherit;font-size:11px;font-weight:650;border:1px solid var(--ag-line);background:var(--ag-panel);color:var(--ag-text);border-radius:8px;padding:6px 9px;cursor:pointer;min-height:30px}
      .ag-btn:hover{border-color:rgba(15,118,110,.35);background:rgba(15,118,110,.05)}
      .ag-btn:focus-visible{outline:2px solid var(--ag-accent);outline-offset:2px}
      .ag-section{display:flex;flex-direction:column;gap:8px;min-width:0}
      .ag-section h3{margin:0;font-size:15px;letter-spacing:-.01em}
      .ag-hint{margin:0;color:var(--ag-muted);font-size:11.5px;line-height:1.45}
      .ag-items{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;min-width:0}
      .ag-item{border:1px solid var(--ag-line);border-radius:12px;background:var(--ag-panel);padding:11px 12px;min-width:0;display:flex;flex-direction:column;gap:5px}
      .ag-item-top{display:flex;justify-content:space-between;gap:8px;align-items:baseline;min-width:0}
      .ag-item-top code{font:inherit;font-weight:650;font-size:12px;color:var(--ag-text);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
      .ag-item-top span{flex:none;font-size:9.5px;font-weight:750;letter-spacing:.06em;text-transform:uppercase;color:var(--ag-muted)}
      .ag-item p{margin:0;color:var(--ag-muted);font-size:11px;line-height:1.4;overflow-wrap:anywhere}
      .ag-item p.ag-task{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
      .ag-status-running{color:#9a3412;border-color:rgba(154,52,18,.22);background:rgba(154,52,18,.06)}
      .ag-status-completed{color:#0f766e;border-color:rgba(15,118,110,.22);background:rgba(15,118,110,.06)}
      .ag-status-failed,.ag-status-canceled{color:#9f1239;border-color:rgba(159,18,57,.18);background:rgba(159,18,57,.05)}
      .ag-mini-empty{padding:12px;border:1px dashed var(--ag-line);border-radius:10px;color:var(--ag-muted);font-size:11.5px;line-height:1.45;background:linear-gradient(160deg,var(--ag-soft),transparent 80%)}
      .ag-actions{display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin-top:2px}
      .ag-kit{display:flex;flex-direction:column;gap:12px;padding:16px;border:1px solid color-mix(in srgb,var(--ag-accent) 22%,var(--ag-line));border-radius:16px;background:radial-gradient(120% 160% at 100% 0%,color-mix(in srgb,var(--ag-accent) 7%,transparent) 0%,transparent 55%),var(--ag-panel)}
      .ag-kit-head{display:flex;justify-content:space-between;align-items:flex-start;gap:12px;flex-wrap:wrap}
      .ag-kit-eyebrow{margin:0 0 3px;font-size:10px;font-weight:750;letter-spacing:.14em;text-transform:uppercase;color:var(--ag-accent)}
      .ag-kit-title{margin:0;font-size:16px;font-weight:680;letter-spacing:-.02em}
      .ag-kit-sub{margin:3px 0 0;font-size:11.5px;line-height:1.5;color:var(--ag-muted);max-width:640px}
      .ag-kit-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:10px}
      .ag-kit-card{display:flex;flex-direction:column;gap:7px;padding:12px;border:1px solid var(--ag-line);border-radius:12px;background:var(--ag-panel);min-width:0}
      .ag-kit-row{display:flex;align-items:flex-start;justify-content:space-between;gap:10px}
      .ag-kit-name{font-size:12.5px;font-weight:650;line-height:1.3}
      .ag-kit-hint{margin:0;font-size:10.5px;line-height:1.45;color:var(--ag-muted)}
      .ag-kit-ctl{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-top:2px}
      .ag-kit-select{font:inherit;font-size:11px;padding:4px 6px;border:1px solid var(--ag-line);border-radius:8px;background:var(--ag-panel);color:var(--ag-text);min-height:28px}
      .ag-switch{display:inline-flex;align-items:center;gap:7px;font-size:11px;color:var(--ag-text);cursor:pointer;user-select:none}
      .ag-switch input{width:14px;height:14px;accent-color:var(--ag-accent);margin:0}
      .ag-kit-status{font-size:10.5px;font-weight:650;color:var(--ag-accent)}
      .ag-kit-foot{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap}
      .ag-kit-saved{font-size:10.5px;color:var(--ag-muted)}
      @media(max-width:640px){.ag-kit{padding:13px}.ag-kit-grid{grid-template-columns:1fr}.ag-kit-row{align-items:flex-start}}
      @media(max-width:860px){.ag-grid{grid-template-columns:1fr}.ag-stats{grid-template-columns:1fr 1fr}.ag-items{grid-template-columns:1fr}}
      @media(max-width:520px){.ag-stats{grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}.ag-stat{padding:10px 12px}.ag-stat b{font-size:20px}.ag-stat span{font-size:9px;letter-spacing:.04em}.ag-root{gap:16px}}
      @media(prefers-reduced-motion:reduce){.ag-card{transition:none}}
    `;

    function fallbackError(value) {
      return value instanceof Error ? value.message : String(value);
    }

    async function call(ctx, operation, payload, timeout = 30000) {
      let signal;
      try { signal = AbortSignal.timeout(timeout); } catch { signal = undefined; }
      const result = await ctx.connection.rpc.call("/api", `dsh-agent-extensions/${operation}`, payload ?? {}, signal);
      if (!result || result.ok !== true) throw new Error(result?.error?.message || "Ошибка RPC");
      return result.value;
    }

    function AgentCard({ agent }) {
      const readOnly = agent.permission === "read-only";
      const tools = String(agent.tools || "").split(/[,\s]+/u).filter(Boolean);
      return h("article", { className: "ag-card" },
        h("div", { className: "ag-card-top" },
          h("span", { className: "ag-name", title: agent.name }, agent.name),
          h("span", { className: `ag-badge ${readOnly ? "read" : "write"}` }, readOnly ? "read-only" : agent.permission || "full"),
        ),
        h("p", { className: "ag-desc" }, agent.description || "Без описания — добавьте `description` в frontmatter."),
        h("div", { className: "ag-meta" },
          h("span", null, "model"),
          h("code", null, agent.model || "inherit"),
        ),
        h("div", { className: "ag-tools" },
          tools.length > 0 ? tools.map((tool) => h("span", { key: tool, className: "ag-tool" }, tool)) : h("span", { className: "ag-tool" }, "все tools"),
        ),
      );
    }

    function currentSessionSelector(state) {
      try {
        const sessions = Object.values(state.byId || {});
        const main = sessions.find((session) => session && session.retainedBy && (session.retainedBy.mainView || 0) > 0);
        if (main) return main.id;
        const ids = Array.isArray(state.ids) ? state.ids : [];
        return ids.length > 0 ? ids[ids.length - 1] : undefined;
      } catch { return undefined; }
    }

    function KitPanel({ kit, busy, onSave, onMcp }) {
      if (!kit) return null;
      const settings = kit.settings ?? {};
      const mcp = kit.mcpBootstrap ?? {};
      const swarm = settings.swarm ?? {};
      return h("section", { className: "ag-kit", "aria-label": "Глобальные настройки Kit" },
        h("div", { className: "ag-kit-head" },
          h("div", null,
            h("p", { className: "ag-kit-eyebrow" }, "Kit · global controls"),
            h("h3", { className: "ag-kit-title" }, "Автоматизация Kit"),
            h("p", { className: "ag-kit-sub" }, "Глобальные переключатели профиля. Действуют на новые чаты и проекты; проектные агенты и board остаются в `.dsh`."),
          ),
          busy ? h("span", { className: "ag-kit-status" }, "Сохраняем…") : null,
        ),
        h("div", { className: "ag-kit-grid" },
          h("div", { className: "ag-kit-card" },
            h("div", { className: "ag-kit-row" },
              h("div", null, h("div", { className: "ag-kit-name" }, "Research-first"), h("p", { className: "ag-kit-hint" }, "Перед каждой задачей — поиск лучших мировых практик, 2+ источника, 2–3 референса.")),
              h("label", { className: "ag-switch" }, h("input", { type: "checkbox", checked: settings.researchFirst !== false, disabled: busy, onChange: (event) => onSave({ researchFirst: event.target.checked }) }), settings.researchFirst !== false ? "вкл" : "выкл"),
            ),
          ),
          h("div", { className: "ag-kit-card" },
            h("div", { className: "ag-kit-row" },
              h("div", null, h("div", { className: "ag-kit-name" }, "Авто-инициализация проектов"), h("p", { className: "ag-kit-hint" }, "Первый чат в проекте создаёт `.dsh`, агентов, teams, verify и PROJECT.md.")),
              h("label", { className: "ag-switch" }, h("input", { type: "checkbox", checked: settings.autoScaffold !== false, disabled: busy, onChange: (event) => onSave({ autoScaffold: event.target.checked }) }), settings.autoScaffold !== false ? "вкл" : "выкл"),
            ),
          ),
          h("div", { className: "ag-kit-card" },
            h("div", { className: "ag-kit-row" },
              h("div", null, h("div", { className: "ag-kit-name" }, "Авто-рой"), h("p", { className: "ag-kit-hint" }, "`project_agent action=auto` сам решает, нужен ли read-only рой. Порог сложности и лимит агентов.")),
              h("label", { className: "ag-switch" }, h("input", { type: "checkbox", checked: swarm.enabled !== false, disabled: busy, onChange: (event) => onSave({ swarm: { enabled: event.target.checked } }) }), swarm.enabled !== false ? "вкл" : "выкл"),
            ),
            h("div", { className: "ag-kit-ctl" },
              h("label", { className: "ag-kit-hint" }, "Порог",
                h("select", { className: "ag-kit-select", value: swarm.threshold ?? 3, disabled: busy || swarm.enabled === false, onChange: (event) => onSave({ swarm: { threshold: Number(event.target.value) } }) }, [1, 2, 3, 4, 5].map((value) => h("option", { key: value, value }, String(value))))),
              h("label", { className: "ag-kit-hint" }, "Агентов",
                h("select", { className: "ag-kit-select", value: swarm.maxAgents ?? 4, disabled: busy || swarm.enabled === false, onChange: (event) => onSave({ swarm: { maxAgents: Number(event.target.value) } }) }, [2, 3, 4, 5, 6].map((value) => h("option", { key: value, value }, String(value))))),
            ),
          ),
          h("div", { className: "ag-kit-card" },
            h("div", { className: "ag-kit-row" },
              h("div", null, h("div", { className: "ag-kit-name" }, "MCP bootstrap"), h("p", { className: "ag-kit-hint" }, "Добавляет memory, sequential-thinking и github с trusted=false. Trust — только явно, серверы не запускаются сами.")),
              h("label", { className: "ag-switch" }, h("input", { type: "checkbox", checked: mcp.enabled === true, disabled: busy, onChange: (event) => onMcp(event.target.checked, mcp.trusted === true) }), mcp.enabled ? "вкл" : "выкл"),
            ),
            h("div", { className: "ag-kit-ctl" },
              h("label", { className: "ag-switch" }, h("input", { type: "checkbox", checked: mcp.trusted === true, disabled: busy, onChange: (event) => onMcp(mcp.enabled === true, event.target.checked) }), "Доверять подключённым"),
              h("button", { className: "ag-btn", type: "button", disabled: busy || mcp.trusted === true, onClick: () => onMcp(mcp.enabled === true, true) }, mcp.trusted ? "Доверено" : "Доверять все"),
            ),
          ),
        ),
        h("div", { className: "ag-kit-foot" },
          h("p", { className: "ag-kit-hint" }, "Trusted-серверы запускаются при старте DSH; настройки MCP — в разделе MCP."),
          h("span", { className: "ag-kit-saved" }, kit.mcpBootstrap?.trusted ? "MCP trusted" : "MCP untrusted"),
        ),
      );
    }

    function AgentsSection(props) {
      const [state, setState] = useState({ loading: true, error: null, data: null });
      const [kit, setKit] = useState(null);
      const [kitBusy, setKitBusy] = useState(false);
      const [canceling, setCanceling] = useState("");
      const [transcript, setTranscript] = useState(null);
      const useSessions = props && props.useSessions;
      const useWorkspaces = props && props.useWorkspaces;
      const sessionId = useSessions ? useSessions(currentSessionSelector) : undefined;
      const workspaceSnapshot = useWorkspaces ? useWorkspaces((snapshot) => snapshot) : undefined;
      const workspaces = (Array.isArray(workspaceSnapshot?.items) ? workspaceSnapshot.items : [])
        .filter((item) => item && typeof item === "object");
      const workspace = workspaces.find((item) => Array.isArray(item.sessionIds) && item.sessionIds.includes(sessionId))
        ?? workspaces.find((item) => Array.isArray(item.sessionIds) && item.sessionIds.length > 0)
        ?? workspaces[0];
      const cwd = typeof workspace?.path === "string" ? workspace.path : undefined;

      const load = async () => {
        try {
          const data = await call(window.__DSH_AGENTS_CTX__, "list", { sessionId, cwd });
          setState({ loading: false, error: null, data });
        } catch (error) {
          setState({ loading: false, error: fallbackError(error), data: null });
        }
      };

      useEffect(() => {
        let cancelled = false;
        (async () => {
          try {
            const data = await call(window.__DSH_AGENTS_CTX__, "list", { sessionId, cwd });
            if (!cancelled) setState({ loading: false, error: null, data });
          } catch (error) {
            if (!cancelled) setState({ loading: false, error: fallbackError(error), data: null });
          }
        })();
        return () => { cancelled = true; };
      }, [sessionId, cwd]);

      useEffect(() => {
        let cancelled = false;
        (async () => {
          try {
            const data = await call(window.__DSH_AGENTS_CTX__, "settings", {});
            if (!cancelled) setKit(data);
          } catch { /* controls stay hidden if host API is unavailable */ }
        })();
        return () => { cancelled = true; };
      }, []);

      const saveKit = async (patch) => {
        setKitBusy(true);
        try {
          const data = await call(window.__DSH_AGENTS_CTX__, "settings.update", { settings: patch });
          setKit(data);
        } catch (error) {
          setState((current) => ({ ...current, error: fallbackError(error) }));
        } finally {
          setKitBusy(false);
        }
      };

      const saveMcp = async (enabled, trusted) => {
        setKitBusy(true);
        setKit((current) => ({ ...(current ?? {}), mcpBootstrap: { enabled, trusted } }));
        try {
          const data = await call(window.__DSH_AGENTS_CTX__, "settings.update", { mcpBootstrap: { enabled, trusted } });
          setKit(data);
        } catch (error) {
          setState((current) => ({ ...current, error: fallbackError(error) }));
        } finally {
          setKitBusy(false);
        }
      };

      const cancel = async (id) => {
        setCanceling(id);
        try {
          await call(window.__DSH_AGENTS_CTX__, "cancel", { sessionId, cwd, id });
          await load();
        } catch (error) {
          setState((current) => ({ ...current, error: fallbackError(error) }));
        } finally {
          setCanceling("");
        }
      };

      const openTranscript = async (run) => {
        setTranscript({ runId: run.id, name: run.name, loading: true, entries: [], error: "" });
        try {
          const result = await call(window.__DSH_AGENTS_CTX__, "transcript", { sessionId, cwd, runId: run.id });
          setTranscript({ runId: run.id, name: run.name, loading: false, entries: result.entries ?? [], error: "" });
        } catch (error) {
          setTranscript({ runId: run.id, name: run.name, loading: false, entries: [], error: fallbackError(error) });
        }
      };

      const agents = Array.isArray(state.data?.agents) ? state.data.agents : [];
      const worktrees = Array.isArray(state.data?.worktrees) ? state.data.worktrees : [];
      const worktreeError = typeof state.data?.worktreeError === "string" ? state.data.worktreeError : "";
      const noGitWorktree = /not a git repository|not a git repo/iu.test(worktreeError);
      const runs = Array.isArray(state.data?.runs) ? state.data.runs : [];
      const rawBoard = state.data?.board ?? {};
      const board = {
        messages: Array.isArray(rawBoard.messages) ? rawBoard.messages : [],
        tasks: Array.isArray(rawBoard.tasks) ? rawBoard.tasks : [],
      };
      const readOnly = agents.filter((agent) => agent.permission === "read-only").length;
      const models = new Set(agents.map((agent) => agent.model).filter(Boolean)).size;
      return h("section", { className: "ag-root", "aria-label": "Агенты проекта" },
        h("div", { className: "ag-head" },
          h("div", null,
            h("p", { className: "ag-eyebrow" }, "Agents · project roles"),
            h("h2", { className: "ag-title" }, "Агенты"),
            h("p", { className: "ag-sub" }, "Проектные роли из `.dsh/agents/*.md`. Их `tools`, `permission` и `model` применяются к дочернему агенту при запуске `project_agent`. Фоновые запуски и worktrees — здесь же."),
          ),
          h("button", { className: "ag-btn", type: "button", onClick: () => void load() }, "Обновить"),
        ),
        state.error ? h("div", { className: "ag-error", role: "alert" }, state.error) : null,
        h(KitPanel, { kit, busy: kitBusy, onSave: saveKit, onMcp: saveMcp }),
        h("div", { className: "ag-stats" },
          h("div", { className: "ag-stat" }, h("b", null, agents.length), h("span", null, "агентов")),
          h("div", { className: "ag-stat" }, h("b", null, readOnly), h("span", null, "read-only")),
          h("div", { className: "ag-stat" }, h("b", null, models), h("span", null, "моделей")),
        ),
        state.loading ? h("div", { className: "ag-loading" }, "Загружаем агентов…") : null,
        !state.loading && agents.length === 0 ? h("div", { className: "ag-empty" },
          h("h3", null, "Пока нет проектных агентов"),
          h("p", null, "Создайте `.dsh/agents/reviewer.md` — и роль появится здесь. `tools` ограничивает инструменты, `permission: read-only` запрещает правки."),
          h("pre", { className: "ag-code" }, "---\nname: reviewer\ndescription: Ревью диффа\nmodel: deepseek-flash\ntools: read, grep\npermission: read-only\n---\n\nТы ревьюер. Верни только findings."),
        ) : null,
        agents.length > 0 ? h("div", { className: "ag-grid" }, agents.map((agent) => h(AgentCard, { key: agent.name, agent }))) : null,
        h("div", { className: "ag-section" },
          h("h3", null, "Параллельная команда"),
          h("p", { className: "ag-hint" }, "`project_agent action=auto` сам оценивает задачу: если она широкая, запускает read-only рой с лидом; `team` — вручную. `action=auto` также добавляет research-требование для внешних фактов."),
          agents.filter((agent) => agent.permission === "read-only").length > 0
            ? h("div", { className: "ag-tools" }, agents.filter((agent) => agent.permission === "read-only").map((agent) => h("span", { key: agent.name, className: "ag-tool" }, agent.name)))
            : h("div", { className: "ag-mini-empty" }, "Нужна хотя бы одна read-only роль: team не запускает пишущих агентов в общем cwd."),
          (state.data?.teams ?? []).length > 0
            ? h("div", { className: "ag-tools" }, state.data.teams.map((team) => h("span", { key: team.id, className: "ag-tool", title: team.description }, `preset:${team.id} · ${team.members.join(", ")}${team.lead ? ` + ${team.lead}` : ""}`)))
            : null,
        ),
        h("div", { className: "ag-section" },
          h("h3", null, "Доска команды"),
          h("p", { className: "ag-hint" }, "`team_board` — общий журнал сообщений и задач. Последние записи; полный журнал — `.dsh/agents/board.json`."),
          board.messages.length > 0
            ? h("div", { className: "ag-items" }, board.messages.slice(-6).reverse().map((message) => h("article", { className: "ag-item", key: message.id },
              h("div", { className: "ag-item-top" },
                h("code", { title: message.from }, message.from || "agent"),
                h("span", null, message.to ? `→ ${message.to}` : "board"),
              ),
              h("p", { className: "ag-task", title: message.text }, message.text),
            )))
            : h("div", { className: "ag-mini-empty" }, "Сообщений пока нет. Запустите team — board создастся автоматически."),
          board.tasks.length > 0
            ? h("div", { className: "ag-tools" }, board.tasks.slice(-8).map((task) => h("span", { key: task.id, className: "ag-tool", title: task.blockedBy?.length ? `blocked by ${task.blockedBy.join(", ")}` : task.title }, `${task.status === "done" ? "✓" : task.status === "claimed" ? "…" : task.ready ? "○" : "⊘"} ${task.title}`)))
            : null,
        ),
        h("div", { className: "ag-section" },
          h("h3", null, "Worktrees"),
          h("p", { className: "ag-hint" }, "Изолированные рабочие копии: `project_worktree create` или `project_agent` с `worktree=auto`."),
          state.data?.worktreeError && !noGitWorktree ? h("div", { className: "ag-error", role: "alert" }, state.data.worktreeError) : null,
          noGitWorktree ? h("div", { className: "ag-note" }, "Этот workspace не git-репозиторий, поэтому worktrees недоступны. Открой конкретный git-репозиторий (например, `dsh-desktop-kit`) — тогда `project_worktree` и `worktree=auto` заработают. Текущие агенты и рой работают без worktrees.") : null,
          worktrees.length > 0 ? h("div", { className: "ag-items" }, worktrees.map((tree) => h("article", { className: "ag-item", key: tree.id },
            h("div", { className: "ag-item-top" },
              h("code", { title: tree.branch || tree.id }, tree.branch || tree.id),
              h("span", { className: tree.dirty ? "ag-status-running" : "ag-status-completed" }, tree.dirty ? "dirty" : "clean"),
            ),
            h("p", { title: tree.path }, tree.path),
          ))) : h("div", { className: "ag-mini-empty" }, "Worktree пока нет. Создайте через инструмент `project_worktree`."),
        ),
        h("div", { className: "ag-section" },
          h("h3", null, "Фоновые запуски"),
          h("p", { className: "ag-hint" }, "`project_agent` с `background=true` возвращает id сразу; статус сохраняется в `.dsh/agents/runs.json`."),
          runs.length > 0 ? h("div", { className: "ag-items" }, runs.slice().reverse().map((run) => h("article", { className: "ag-item", key: run.id },
            h("div", { className: "ag-item-top" },
              h("code", { title: run.id }, run.name),
              h("span", { className: `ag-status-${run.status}` }, run.status),
            ),
            run.task ? h("p", { className: "ag-task", title: run.task }, run.task) : null,
            h("div", { className: "ag-actions" },
              run.worktree?.branch ? h("p", null, run.worktree.branch) : null,
              h("button", { className: "ag-btn", type: "button", onClick: () => void openTranscript(run) }, "Транскрипт"),
              run.status === "running" ? h("button", {
                className: "ag-btn",
                type: "button",
                disabled: canceling === run.id,
                onClick: () => void cancel(run.id),
              }, canceling === run.id ? "Останавливаем…" : "Остановить") : null,
            ),
          ))) : h("div", { className: "ag-mini-empty" }, "Фоновых запусков нет."),
        ),
        transcript ? h("div", { className: "ag-overlay", onMouseDown: (event) => { if (event.target === event.currentTarget) setTranscript(null); } },
          h("div", { className: "ag-modal", role: "dialog", "aria-modal": "true", "aria-labelledby": "ag-transcript-title" },
            h("div", { className: "ag-modal-head" },
              h("div", null,
                h("h3", { id: "ag-transcript-title" }, `Транскрипт · ${transcript.name}`),
                h("p", null, transcript.runId),
              ),
              h("button", { className: "ag-btn", type: "button", onClick: () => setTranscript(null) }, "Закрыть"),
            ),
            transcript.loading ? h("p", { className: "ag-note" }, "Читаем сессию ребёнка…") : null,
            transcript.error ? h("div", { className: "ag-error", role: "alert" }, transcript.error) : null,
            !transcript.loading && !transcript.error && transcript.entries.length === 0 ? h("p", { className: "ag-note" }, "В сессии пока нет сообщений.") : null,
            transcript.entries.map((entry, index) => h("div", { className: `ag-entry ${entry.role}`, key: `${entry.role}-${index}` },
              h("b", null, entry.role),
              h("p", null, entry.text),
            )),
          ),
        ) : null,
        h("p", { className: "ag-note" }, state.data?.project ? `Проект: ${state.data.project}` : "Проект определяется по текущей рабочей папке."),
      );
    }

    function apply(ctx) {
      window.__DSH_AGENTS_CTX__ = ctx;
      ctx.effect(() => {
        const style = document.createElement("style");
        style.id = "dsh-agent-extensions";
        style.textContent = CSS;
        document.head.appendChild(style);
        return () => style.remove();
      }, "agent-extensions: styles");
      ctx.effect(() => ctx.slots.inject("settings.section", () => ctx.slots.register({
        name: "settings.section",
        id: "dsh-project-agents",
        order: 34,
        label: () => "Агенты",
      }, AgentsSection)), "agent-extensions: settings");
    }

    exports.apply = apply;
    exports.inject = ["slots", "connection"];
    return module.exports;
  }
});
