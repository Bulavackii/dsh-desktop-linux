/**
 * dsh-mcp-manager — browser half.
 *
 * Adds a premium Settings section for MCP connections: live status, tools,
 * trusted/enabled switches, one-click presets and a manual server form.
 * Secrets are posted once and stored by the host in ~/.dsh/mcp.secrets.json.
 */
window.__ModuleLoader__.load({
  id: "dsh-mcp-manager",
  factory: (require) => {
    var module = { exports: {} };
    var exports = module.exports;
    Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });
    const React = require("react");
    const h = React.createElement;
    const useEffect = React.useEffect;
    const useState = React.useState;

    const RPC_NS = "dsh-mcp-manager";

    const CSS = `
      .mcp-root{--mcp-line:var(--dsw-alias-border-l1,rgba(20,40,36,.13));--mcp-soft:var(--dsw-alias-bg-layer-1,#f4f7f5);--mcp-panel:var(--dsw-alias-bg-layer-1,#fff);--mcp-text:var(--dsw-alias-label-primary,#17231f);--mcp-muted:var(--dsw-alias-label-secondary,#61706b);--mcp-accent:var(--dsw-alias-brand-primary,#0f766e);--mcp-accent-soft:color-mix(in srgb,var(--mcp-accent) 9%,transparent);--mcp-warn:#a16207;display:flex;flex-direction:column;gap:20px;max-width:1040px;min-width:0;color:var(--mcp-text)}
      .mcp-head{display:flex;align-items:flex-end;justify-content:space-between;gap:24px;flex-wrap:wrap}
      .mcp-eyebrow{font-size:11px;font-weight:700;letter-spacing:.14em;text-transform:uppercase;color:var(--mcp-accent);margin:0 0 6px}
      .mcp-title{font-size:clamp(24px,2.6vw,32px);line-height:1.12;letter-spacing:-.025em;margin:0;font-weight:680}
      .mcp-sub{margin:8px 0 0;max-width:64ch;color:var(--mcp-muted);font-size:14px;line-height:1.5}
      .mcp-toolbar{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
      .mcp-btn{appearance:none;border:1px solid var(--mcp-line);background:var(--mcp-panel);color:var(--mcp-text);border-radius:10px;padding:9px 13px;font:inherit;font-size:13px;font-weight:600;line-height:1;cursor:pointer;display:inline-flex;align-items:center;gap:7px;min-height:38px;transition:border-color .16s ease,background .16s ease,transform .16s ease}
      .mcp-btn:hover{border-color:rgba(15,118,110,.4);background:var(--mcp-accent-soft)}
      .mcp-btn:active{transform:translateY(1px)}
      .mcp-btn:focus-visible{outline:2px solid var(--mcp-accent);outline-offset:2px}
      .mcp-btn.primary{background:var(--mcp-accent);border-color:var(--mcp-accent);color:#fff}
      .mcp-btn.primary:hover{filter:brightness(1.06);background:var(--mcp-accent)}
      .mcp-btn.danger{color:#9f1239;border-color:rgba(159,18,57,.22)}
      .mcp-btn.ghost{background:transparent}
      .mcp-btn[disabled]{opacity:.5;cursor:not-allowed}
      .mcp-stats{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px}
      .mcp-stat{background:linear-gradient(150deg,var(--mcp-panel),var(--mcp-soft));border:1px solid var(--mcp-line);border-radius:14px;padding:14px 16px;min-width:0}
      .mcp-stat b{display:block;font-size:24px;letter-spacing:-.03em;line-height:1.1;font-variant-numeric:tabular-nums}
      .mcp-stat span{display:block;margin-top:5px;color:var(--mcp-muted);font-size:11px;font-weight:650;letter-spacing:.08em;text-transform:uppercase}
      .mcp-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
      .mcp-card{border:1px solid var(--mcp-line);background:var(--mcp-panel);border-radius:16px;padding:16px;min-width:0;display:flex;flex-direction:column;gap:12px;box-shadow:0 1px 0 rgba(20,40,36,.03)}
      .mcp-card-top{display:flex;align-items:flex-start;gap:10px;justify-content:space-between;min-width:0}
      .mcp-card-id{display:flex;align-items:center;gap:9px;min-width:0}
      .mcp-dot{width:8px;height:8px;border-radius:50%;background:#94a3b8;flex:0 0 auto;box-shadow:0 0 0 3px rgba(148,163,184,.16)}
      .mcp-dot.on{background:#0f9f6e;box-shadow:0 0 0 3px rgba(15,159,110,.14)}
      .mcp-dot.err{background:#dc2626;box-shadow:0 0 0 3px rgba(220,38,38,.12)}
      .mcp-name{font-size:15px;font-weight:680;letter-spacing:-.01em;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
      .mcp-badge{font-size:10px;font-weight:700;letter-spacing:.07em;text-transform:uppercase;color:var(--mcp-muted);border:1px solid var(--mcp-line);border-radius:999px;padding:3px 7px;white-space:nowrap}
      .mcp-badge.oauth-on{color:#0f766e;border-color:rgba(15,118,110,.25);background:rgba(15,118,110,.07)}
      .mcp-meta{display:flex;gap:10px;flex-wrap:wrap;color:var(--mcp-muted);font-size:12px;line-height:1.45}
      .mcp-meta code{font:inherit;color:var(--mcp-text);background:var(--mcp-soft);border-radius:5px;padding:1px 5px;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
      .mcp-error{color:#9f1239;background:rgba(159,18,57,.06);border:1px solid rgba(159,18,57,.16);border-radius:9px;padding:8px 10px;font-size:12px;line-height:1.4;word-break:break-word}
      .mcp-controls{display:flex;align-items:center;gap:12px;flex-wrap:wrap;border-top:1px solid var(--mcp-line);padding-top:10px;margin-top:auto}
      .mcp-switch{display:inline-flex;align-items:center;gap:7px;font-size:12px;color:var(--mcp-muted);cursor:pointer;min-height:32px}
      .mcp-switch input{position:absolute;opacity:0;width:1px;height:1px}
      .mcp-switch i{width:30px;height:18px;border-radius:999px;background:#cbd5e1;position:relative;transition:background .16s ease;flex:0 0 auto}
      .mcp-switch i:after{content:"";position:absolute;width:14px;height:14px;left:2px;top:2px;border-radius:50%;background:#fff;box-shadow:0 1px 2px rgba(0,0,0,.2);transition:transform .16s ease}
      .mcp-switch input:checked+i{background:var(--mcp-accent)}
      .mcp-switch input:checked+i:after{transform:translateX(12px)}
      .mcp-switch input:focus-visible+i{outline:2px solid var(--mcp-accent);outline-offset:2px}
      .mcp-actions{display:flex;gap:6px;margin-left:auto;flex-wrap:wrap}
      .mcp-actions .mcp-btn{padding:7px 9px;min-height:32px;font-size:12px}
      .mcp-tools{border-top:1px dashed var(--mcp-line);padding-top:10px;display:flex;flex-direction:column;gap:6px}
      .mcp-tool{display:flex;gap:8px;align-items:baseline;font-size:12px;line-height:1.45;min-width:0}
      .mcp-tool code{color:var(--mcp-accent);font:inherit;font-weight:650;white-space:nowrap}
      .mcp-tool span{color:var(--mcp-muted);overflow:hidden;text-overflow:ellipsis}
      .mcp-prompt-list{display:flex;flex-direction:column;gap:8px}
      .mcp-prompt-card{text-align:left;border:1px solid var(--mcp-line);background:var(--mcp-panel);border-radius:12px;padding:11px 12px;cursor:pointer;font:inherit;color:inherit;min-height:44px}
      .mcp-prompt-card:hover{border-color:rgba(15,118,110,.4);background:var(--mcp-accent-soft)}
      .mcp-prompt-card b{display:block;font-size:13px}
      .mcp-prompt-card span{display:block;color:var(--mcp-muted);font-size:12px;line-height:1.4;margin-top:3px}
      .mcp-prompt-output{margin:0;padding:12px;border:1px solid var(--mcp-line);border-radius:10px;background:var(--mcp-soft);color:var(--mcp-text);font:12px/1.55 ui-monospace,SFMono-Regular,Consolas,monospace;white-space:pre-wrap;overflow-wrap:anywhere;max-height:38vh;overflow:auto}
      .mcp-elicit{--mcp-line:var(--dsw-alias-border-l1,rgba(20,40,36,.13));--mcp-soft:var(--dsw-alias-bg-layer-1,#f4f7f5);--mcp-panel:var(--dsw-alias-bg-layer-2,#fff);--mcp-text:var(--dsw-alias-label-primary,#17231f);--mcp-muted:var(--dsw-alias-label-secondary,#61706b);--mcp-accent:var(--dsw-alias-brand-primary,#0f766e);--mcp-accent-soft:rgba(15,118,110,.07);pointer-events:auto;z-index:90}
      .mcp-elicit-message{margin:0;color:var(--mcp-text);font-size:13px;line-height:1.5;max-height:22vh;overflow:auto;overflow-wrap:anywhere}
      .mcp-empty{border:1px dashed var(--mcp-line);border-radius:18px;padding:26px;background:linear-gradient(160deg,var(--mcp-soft),transparent 75%);display:flex;flex-direction:column;gap:12px;align-items:flex-start}
      .mcp-empty h3{margin:0;font-size:18px;letter-spacing:-.015em}
      .mcp-empty p{margin:0;color:var(--mcp-muted);font-size:13px;line-height:1.5;max-width:60ch}
      .mcp-presets{display:flex;gap:8px;flex-wrap:wrap}
      .mcp-preset{border:1px solid var(--mcp-line);background:var(--mcp-panel);border-radius:12px;padding:10px 12px;cursor:pointer;text-align:left;min-width:150px;font:inherit;color:inherit}
      .mcp-preset:hover{border-color:rgba(15,118,110,.4);background:var(--mcp-accent-soft)}
      .mcp-preset b{display:block;font-size:13px}
      .mcp-preset small{display:block;color:var(--mcp-muted);font-size:11px;line-height:1.35;margin-top:3px}
      .mcp-note{color:var(--mcp-muted);font-size:11px;line-height:1.45;margin:0}
      .mcp-loading{color:var(--mcp-muted);font-size:13px;padding:18px 0}
      .mcp-overlay{position:fixed;inset:0;background:rgba(10,20,18,.42);backdrop-filter:blur(4px);z-index:80;display:flex;align-items:center;justify-content:center;padding:20px}
      .mcp-modal{box-sizing:border-box;width:min(640px,100%);max-height:min(86vh,820px);overflow:auto;background:var(--mcp-panel);border:1px solid var(--mcp-line);border-radius:20px;box-shadow:0 24px 80px rgba(10,20,18,.24);padding:22px;display:flex;flex-direction:column;gap:16px}
      .mcp-modal-head{display:flex;justify-content:space-between;gap:12px;align-items:flex-start}
      .mcp-modal h2{margin:0;font-size:20px;letter-spacing:-.02em}
      .mcp-modal p{margin:4px 0 0;color:var(--mcp-muted);font-size:13px;line-height:1.45}
      .mcp-form{display:grid;grid-template-columns:1fr 1fr;gap:12px}
      .mcp-field{display:flex;flex-direction:column;gap:5px;min-width:0}
      .mcp-field.wide{grid-column:1/-1}
      .mcp-field label{font-size:11px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:var(--mcp-muted)}
      .mcp-field input,.mcp-field select,.mcp-field textarea{width:100%;box-sizing:border-box;border:1px solid var(--mcp-line);border-radius:9px;background:var(--mcp-panel);color:var(--mcp-text);font:inherit;font-size:13px;padding:9px 10px;min-height:38px}
      .mcp-field textarea{min-height:74px;resize:vertical;line-height:1.45}
      .mcp-field input:focus,.mcp-field select:focus,.mcp-field textarea:focus{outline:2px solid var(--mcp-accent);outline-offset:1px;border-color:transparent}
      .mcp-check{display:flex;gap:8px;align-items:flex-start;font-size:12px;color:var(--mcp-muted);line-height:1.4}
      .mcp-check input{margin-top:2px}
      .mcp-form-actions{display:flex;justify-content:flex-end;gap:8px;flex-wrap:wrap;border-top:1px solid var(--mcp-line);padding-top:14px}
      .mcp-toast{font-size:12px;border-radius:9px;padding:8px 10px;background:var(--mcp-accent-soft);color:var(--mcp-accent);border:1px solid rgba(15,118,110,.18)}
      @media (max-width:860px){.mcp-grid{grid-template-columns:1fr}.mcp-stats{grid-template-columns:1fr 1fr}.mcp-form{grid-template-columns:1fr}.mcp-field.wide{grid-column:auto}}
      @media (max-width:520px){.mcp-stats{grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}.mcp-stat{padding:10px 12px}.mcp-stat b{font-size:20px}.mcp-stat span{font-size:9px;letter-spacing:.04em}.mcp-head{align-items:flex-start}.mcp-actions{margin-left:0;width:100%}.mcp-root{gap:16px}.mcp-modal{padding:18px;border-radius:16px}.mcp-overlay{padding:10px}}
      @media (prefers-reduced-motion:reduce){.mcp-btn,.mcp-switch i,.mcp-switch i:after{transition:none}}
    `;

    const PRESETS = [
      { id: "github", title: "GitHub", subtitle: "Официальный remote MCP", transport: "http", command: "npx", args: "", url: "https://api.githubcopilot.com/mcp/", tokenEnv: "GITHUB_PERSONAL_ACCESS_TOKEN", tokenLabel: "GitHub PAT", trusted: false },
      { id: "filesystem", title: "Filesystem", subtitle: "Папка проекта, без токена", transport: "stdio", command: "npx", args: "-y\n@modelcontextprotocol/server-filesystem\n.", trusted: false },
    ];

    function call(ctx, operation, payload, timeout = 60000) {
      let signal;
      try { signal = AbortSignal.timeout(timeout); } catch { signal = undefined; }
      return ctx.connection.rpc.call("/api", `${RPC_NS}/${operation}`, payload ?? {}, signal).then((result) => {
        if (!result || result.ok !== true) throw new Error(result?.error?.message || "Ошибка RPC");
        return result.value;
      });
    }

    function Toggle({ checked, onChange, label, disabled }) {
      return h("label", { className: "mcp-switch" },
        h("input", { type: "checkbox", checked, disabled, onChange: (event) => onChange(event.target.checked) }),
        h("i", { "aria-hidden": "true" }),
        label,
      );
    }

    function ServerCard({ server, busy, onToggle, onTrust, onTest, onTools, onPrompts, onOAuth, onRemove, tools }) {
      const [open, setOpen] = useState(false);
      const connected = server.connected;
      const status = connected ? "on" : (server.error ? "err" : "off");
      return h("article", { className: "mcp-card" },
        h("div", { className: "mcp-card-top" },
          h("div", { className: "mcp-card-id" },
            h("span", { className: `mcp-dot ${status}`, "aria-hidden": "true" }),
            h("span", { className: "mcp-name", title: server.id }, server.id),
            h("span", { className: "mcp-badge" }, server.scope === "project" ? "проект" : "глобально"),
          ),
          h("span", { className: "mcp-badge" }, server.transport === "http" ? "HTTP" : "stdio"),
        ),
        h("div", { className: "mcp-meta" },
          h("span", null, connected ? `подключён · ${server.tools} tools` : server.error ? "ошибка" : "не запущен"),
          server.url ? h("code", { title: server.url }, server.url) : h("code", { title: server.command }, server.command || "—"),
          server.transport === "http" ? h("span", { className: `mcp-badge${server.oauth?.hasToken ? " oauth-on" : ""}` }, server.oauth?.hasToken ? "OAuth ✓" : "OAuth") : null,
        ),
        server.error ? h("div", { className: "mcp-error" }, server.error) : null,
        h("div", { className: "mcp-controls" },
          h(Toggle, { checked: server.enabled, label: "Включён", disabled: busy, onChange: (value) => onToggle(server.id, { enabled: value }) }),
          h(Toggle, { checked: server.trusted, label: "Доверен", disabled: busy, onChange: (value) => onToggle(server.id, { trusted: value }) }),
          !server.trusted ? h("button", { className: "mcp-btn primary", disabled: busy, onClick: () => onTrust(server) }, "Проверить и доверять") : null,
          h("div", { className: "mcp-actions" },
            h("button", { className: "mcp-btn ghost", disabled: busy, onClick: () => onTest(server.id) }, "Проверить"),
            server.transport === "http" ? h("button", { className: "mcp-btn ghost", disabled: busy, onClick: () => onOAuth(server.id) }, server.oauth?.hasToken ? "OAuth" : "Войти") : null,
            h("button", { className: "mcp-btn ghost", disabled: busy, onClick: () => onPrompts(server.id) }, "Prompts"),
            h("button", { className: "mcp-btn ghost", disabled: busy, onClick: () => { setOpen(!open); if (!open) onTools(server.id); } }, open ? "Скрыть" : "Tools"),
            h("button", { className: "mcp-btn danger ghost", disabled: busy, onClick: () => onRemove(server.id) }, "Удалить"),
          ),
        ),
        open ? h("div", { className: "mcp-tools" },
          tools === undefined ? h("div", { className: "mcp-meta" }, "Загрузка…")
            : tools.length === 0 ? h("div", { className: "mcp-meta" }, "Нет tools.")
              : tools.map((tool) => h("div", { className: "mcp-tool", key: tool.name },
                h("code", null, tool.name),
                h("span", { title: tool.description }, tool.description || "без описания"),
              )),
        ) : null,
      );
    }

    function PromptModal({ state, onClose, onPick, onBack, onArg, onRun, onCopy }) {
      if (!state) return null;
      const prompt = state.prompt;
      const args = Array.isArray(prompt?.arguments) ? prompt.arguments : [];
      return h("div", { className: "mcp-overlay", onClick: onClose },
        h("div", {
          className: "mcp-modal",
          role: "dialog",
          "aria-modal": "true",
          "aria-labelledby": "mcp-prompts-title",
          onClick: (event) => event.stopPropagation(),
        },
          h("div", { className: "mcp-modal-head" },
            h("div", null,
              h("h2", { id: "mcp-prompts-title" }, prompt ? (prompt.title || prompt.name) : "Prompts"),
              h("p", null, prompt ? (prompt.description || "Промпт MCP-сервера") : `Промпты сервера «${state.serverId}».`),
            ),
            h("button", { className: "mcp-btn ghost", type: "button", onClick: onClose, "aria-label": "Закрыть" }, "Закрыть"),
          ),
          state.error ? h("div", { className: "mcp-error", role: "alert" }, state.error) : null,
          !prompt ? h("div", { className: "mcp-prompt-list" },
            state.prompts.length === 0 ? h("div", { className: "mcp-meta" }, "У сервера нет prompts.") : state.prompts.map((item) => h("button", {
              key: item.name,
              type: "button",
              className: "mcp-prompt-card",
              onClick: () => onPick(item),
            }, h("b", null, item.name), h("span", null, item.description || "Без описания"))),
          ) : h("div", { className: "mcp-form" },
            args.map((arg, index) => h("div", { className: `mcp-field${String(arg.description || "").length > 40 ? " wide" : ""}`, key: arg.name },
              h("label", { htmlFor: `mcp-prompt-arg-${index}` }, arg.name, arg.required ? " *" : ""),
              h("input", {
                id: `mcp-prompt-arg-${index}`,
                value: state.args[arg.name] ?? "",
                placeholder: arg.description || "",
                onChange: (event) => onArg(arg.name, event.target.value),
              }),
            )),
            args.length === 0 ? h("p", { className: "mcp-note", style: { gridColumn: "1/-1" } }, "У промпта нет аргументов.") : null,
            state.result ? h("div", { className: "mcp-field wide" },
              h("label", null, "Результат"),
              h("pre", { className: "mcp-prompt-output" }, state.result),
            ) : null,
            h("div", { className: "mcp-form-actions", style: { gridColumn: "1/-1" } },
              state.prompts.length > 1 ? h("button", { className: "mcp-btn ghost", type: "button", onClick: onBack }, "Назад") : null,
              state.result ? h("button", { className: "mcp-btn ghost", type: "button", onClick: onCopy }, "Копировать") : null,
              h("button", { className: "mcp-btn primary", type: "button", disabled: state.busy, onClick: onRun }, state.busy ? "Запрашиваем…" : "Получить"),
            ),
          ),
        ),
      );
    }

    function ServerForm({ initial, busy, onCancel, onSave }) {
      const [form, setForm] = useState(initial);
      const set = (patch) => setForm((current) => ({ ...current, ...patch }));
      const submit = (event) => {
        event.preventDefault();
        onSave({
          ...form,
          args: String(form.args ?? "").split(/\r?\n/u).map((line) => line.trim()).filter(Boolean),
        });
      };
      return h("div", { className: "mcp-overlay", onMouseDown: (event) => { if (event.target === event.currentTarget) onCancel(); } },
        h("form", { className: "mcp-modal", role: "dialog", "aria-modal": "true", "aria-label": "Добавить MCP-сервер", onSubmit: submit },
          h("div", { className: "mcp-modal-head" },
            h("div", null,
              h("h2", null, initial.edit ? "Настроить сервер" : "Новый MCP-сервер"),
              h("p", null, "Один раз добавьте подключение — дальше агент сам увидит его инструменты."),
            ),
            h("button", { type: "button", className: "mcp-btn ghost", onClick: onCancel, "aria-label": "Закрыть" }, "Закрыть"),
          ),
          h("div", { className: "mcp-form" },
            h("div", { className: "mcp-field" },
              h("label", { htmlFor: "mcp-id" }, "ID"),
              h("input", { id: "mcp-id", value: form.id, disabled: initial.edit, placeholder: "github", onChange: (event) => set({ id: event.target.value.toLowerCase().replace(/[^a-z0-9_-]/gu, "-") }) }),
            ),
            h("div", { className: "mcp-field" },
              h("label", { htmlFor: "mcp-transport" }, "Транспорт"),
              h("select", { id: "mcp-transport", value: form.transport, onChange: (event) => set({ transport: event.target.value }) },
                h("option", { value: "stdio" }, "stdio — локальная команда"),
                h("option", { value: "http" }, "HTTP — удалённый сервер"),
              ),
            ),
            form.transport === "stdio" ? h(React.Fragment, null,
              h("div", { className: "mcp-field wide" },
                h("label", { htmlFor: "mcp-command" }, "Команда"),
                h("input", { id: "mcp-command", value: form.command, placeholder: "npx", onChange: (event) => set({ command: event.target.value }) }),
              ),
              h("div", { className: "mcp-field wide" },
                h("label", { htmlFor: "mcp-args" }, "Аргументы — по одному в строке"),
                h("textarea", { id: "mcp-args", value: form.args, placeholder: "-y\n@modelcontextprotocol/server-github", onChange: (event) => set({ args: event.target.value }) }),
              ),
              h("div", { className: "mcp-field" },
                h("label", { htmlFor: "mcp-token-env" }, "Переменная токена"),
                h("input", { id: "mcp-token-env", value: form.tokenEnv, placeholder: "GITHUB_TOKEN", onChange: (event) => set({ tokenEnv: event.target.value }) }),
              ),
            ) : h(React.Fragment, null,
              h("div", { className: "mcp-field wide" },
                h("label", { htmlFor: "mcp-url" }, "URL"),
                h("input", { id: "mcp-url", value: form.url, placeholder: "https://example.com/mcp", onChange: (event) => set({ url: event.target.value }) }),
              ),
              h("div", { className: "mcp-field" },
                h("label", { htmlFor: "mcp-token-header" }, "Заголовок токена"),
                h("input", { id: "mcp-token-header", value: form.tokenHeader, placeholder: "Authorization", onChange: (event) => set({ tokenHeader: event.target.value }) }),
              ),
            ),
            h("div", { className: "mcp-field wide" },
              h("label", { htmlFor: "mcp-token" }, form.tokenLabel || "Токен / пароль"),
              h("input", { id: "mcp-token", type: "password", value: form.token, placeholder: form.tokenPlaceholder || "оставьте пустым, если не нужен", autoComplete: "off", onChange: (event) => set({ token: event.target.value }) }),
            ),
            h("label", { className: "mcp-check wide" },
              h("input", { type: "checkbox", checked: form.trusted, onChange: (event) => set({ trusted: event.target.checked }) }),
              h("span", null, "Я доверяю этому серверу. Он сможет выполнять команды и читать данные, к которым у него есть доступ."),
            ),
            form.transport === "stdio" ? h(React.Fragment, null,
              h("label", { className: "mcp-check wide" },
                h("input", { type: "checkbox", checked: form.sampling === true, onChange: (event) => set({ sampling: event.target.checked }) }),
                h("span", null, "Разрешить sampling: сервер сможет попросить модель сгенерировать текст. Каждый запрос показывает approval-карточку, tools запрещены, лимит 1024 токена."),
              ),
              h("label", { className: "mcp-check wide" },
                h("input", { type: "checkbox", checked: form.elicitation === true, onChange: (event) => set({ elicitation: event.target.checked }) }),
                h("span", null, "Разрешить elicitation: сервер сможет запросить структурированные данные через форму DSH. Каждый запрос можно принять или отклонить."),
              ),
            ) : null,
          ),
          h("p", { className: "mcp-note" }, "Секрет сохраняется в ~/.dsh/mcp.secrets.json с правами 0600 и не попадает в mcp.json или лог."),
          h("div", { className: "mcp-form-actions" },
            h("button", { type: "button", className: "mcp-btn", onClick: onCancel }, "Отмена"),
            h("button", { type: "submit", className: "mcp-btn primary", disabled: busy }, busy ? "Сохраняем…" : "Сохранить и подключить"),
          ),
        ),
      );
    }

    function McpSection() {
      const [data, setData] = useState(null);
      const [error, setError] = useState(null);
      const [busy, setBusy] = useState(false);
      const [form, setForm] = useState(null);
      const [tools, setTools] = useState({});
      const [toast, setToast] = useState("");
      const [promptModal, setPromptModal] = useState(null);

      const load = async () => {
        try {
          const value = await call(window.__DSH_MCP_CTX__, "status");
          setData(value);
          setError(null);
        } catch (cause) {
          setError(cause instanceof Error ? cause.message : String(cause));
        }
      };

      useEffect(() => { void load(); }, []);

      const run = async (operation, payload, message) => {
        setBusy(true);
        setError(null);
        try {
          await call(window.__DSH_MCP_CTX__, operation, payload);
          await load();
          if (message) { setToast(message); setTimeout(() => setToast(""), 3000); }
        } catch (cause) {
          setError(cause instanceof Error ? cause.message : String(cause));
        } finally {
          setBusy(false);
        }
      };

      const openPrompts = async (id) => {
        setBusy(true);
        setError(null);
        try {
          const result = await call(window.__DSH_MCP_CTX__, "prompts", { id });
          setPromptModal({
            serverId: id,
            prompts: Array.isArray(result.prompts) ? result.prompts : [],
            prompt: null,
            args: {},
            result: "",
            busy: false,
            error: result.error || "",
          });
        } catch (cause) {
          setError(cause instanceof Error ? cause.message : String(cause));
        } finally {
          setBusy(false);
        }
      };

      const pickPrompt = (prompt) => {
        setPromptModal((current) => current ? {
          ...current,
          prompt,
          args: Object.fromEntries((prompt.arguments ?? []).map((arg) => [arg.name, ""])),
          result: "",
          error: "",
        } : current);
      };

      const runPrompt = async () => {
        const current = promptModal;
        if (!current?.prompt) return;
        setPromptModal({ ...current, busy: true, error: "", result: "" });
        try {
          const result = await call(window.__DSH_MCP_CTX__, "prompt", {
            id: current.serverId,
            name: current.prompt.name,
            arguments: current.args,
          });
          setPromptModal((latest) => latest ? {
            ...latest,
            busy: false,
            result: result.text || "",
            error: result.text ? "" : "Сервер вернул пустой промпт",
          } : latest);
        } catch (cause) {
          setPromptModal((latest) => latest ? {
            ...latest,
            busy: false,
            error: cause instanceof Error ? cause.message : String(cause),
          } : latest);
        }
      };

      const copyPrompt = async () => {
        try {
          await navigator.clipboard.writeText(promptModal?.result ?? "");
          setToast("Промпт скопирован");
          setTimeout(() => setToast(""), 2500);
        } catch {
          setError("Не удалось скопировать — выделите текст вручную");
        }
      };

      const startOAuthFlow = async (id) => {
        const popup = window.open("", "_blank", "popup,width=720,height=780");
        setBusy(true);
        setError(null);
        try {
          const result = await call(window.__DSH_MCP_CTX__, "oauth-start", { id });
          if (popup) popup.location.href = result.authorizeUrl;
          else window.open(result.authorizeUrl, "_blank", "noopener,noreferrer");
          setToast("Браузер открыт — подтвердите доступ и вернитесь в DSH");
          const started = Date.now();
          const timer = setInterval(async () => {
            try {
              const status = await call(window.__DSH_MCP_CTX__, "oauth-status", { id });
              if (status.hasToken) {
                clearInterval(timer);
                setToast("OAuth подключён");
                setTimeout(() => setToast(""), 3000);
                await load();
              } else if (status.error) {
                clearInterval(timer);
                setError(status.error);
              } else if (Date.now() - started > 300_000) {
                clearInterval(timer);
                setError("OAuth не завершён за 5 минут");
              }
            } catch (cause) {
              clearInterval(timer);
              setError(cause instanceof Error ? cause.message : String(cause));
            }
          }, 2000);
        } catch (cause) {
          try { popup?.close(); } catch { /* ignore */ }
          setError(cause instanceof Error ? cause.message : String(cause));
        } finally {
          setBusy(false);
        }
      };

      const presets = PRESETS;
      const openPreset = (preset) => setForm({
        edit: false,
        id: preset.id,
        transport: preset.transport,
        command: preset.command || "",
        args: preset.args || "",
        url: "",
        tokenEnv: preset.tokenEnv || "",
        tokenHeader: "Authorization",
        tokenLabel: preset.tokenLabel || "Токен",
        tokenPlaceholder: preset.tokenPlaceholder || "",
        token: "",
        trusted: preset.trusted === true,
        sampling: false,
        elicitation: false,
      });
      const openManual = () => setForm({ edit: false, id: "", transport: "stdio", command: "npx", args: "-y\n", url: "", tokenEnv: "MCP_TOKEN", tokenHeader: "Authorization", tokenLabel: "Токен", tokenPlaceholder: "", token: "", trusted: false, sampling: false, elicitation: false });

      const servers = data?.servers ?? [];
      const connected = servers.filter((server) => server.connected).length;
      const totalTools = servers.reduce((sum, server) => sum + (Number(server.tools) || 0), 0);

      return h("section", { className: "mcp-root", "aria-label": "MCP-подключения" },
        h("div", { className: "mcp-head" },
          h("div", null,
            h("p", { className: "mcp-eyebrow" }, "MCP · Model Context Protocol"),
            h("h2", { className: "mcp-title" }, "Подключения"),
            h("p", { className: "mcp-sub" }, "Внешние системы для агента: GitHub, PostgreSQL, файлы и любые MCP-серверы. Добавьте один раз — инструменты появятся в новом чате."),
          ),
          h("div", { className: "mcp-toolbar" },
            h("button", { className: "mcp-btn primary", onClick: openManual, disabled: busy }, "Добавить сервер"),
          ),
        ),
        error ? h("div", { className: "mcp-error", role: "alert" }, error) : null,
        toast ? h("div", { className: "mcp-toast", role: "status" }, toast) : null,
        h("div", { className: "mcp-stats" },
          h("div", { className: "mcp-stat" }, h("b", null, servers.length), h("span", null, "серверов")),
          h("div", { className: "mcp-stat" }, h("b", null, connected), h("span", null, "подключено")),
          h("div", { className: "mcp-stat" }, h("b", null, totalTools), h("span", null, "инструментов")),
        ),
        data === null ? h("div", { className: "mcp-loading" }, "Загружаем подключения…") : null,
        data !== null && servers.length === 0 ? h("div", { className: "mcp-empty" },
          h("h3", null, "Пока пусто — но это быстро"),
          h("p", null, "Начните с готового пресета. Понадобится только токен, если он нужен серверу; для Filesystem — ничего."),
          h("div", { className: "mcp-presets" }, presets.map((preset) => h("button", { key: preset.id, className: "mcp-preset", onClick: () => openPreset(preset) },
            h("b", null, preset.title), h("small", null, preset.subtitle),
          ))),
          h("button", { className: "mcp-btn ghost", onClick: openManual }, "Настроить вручную"),
        ) : null,
        servers.length > 0 ? h("div", { className: "mcp-grid" }, servers.map((server) => h(ServerCard, {
          key: server.id,
          server,
          busy,
          tools: tools[server.id],
          onToggle: (id, flags) => run("toggle", { id, ...flags }, "Настройки сервера обновлены"),
          onTrust: (server) => {
            const target = server.url || server.command || server.id;
            if (window.confirm(`Доверять MCP-серверу «${server.id}»?\n\n${target}\n\nОн получит доступ к инструментам и сможет выполнять команды от твоего имени.`)) {
              void run("toggle", { id: server.id, trusted: true, enabled: true }, "Сервер включён и доверен");
            }
          },
          onTest: async (id) => {
            setBusy(true);
            try {
              const result = await call(window.__DSH_MCP_CTX__, "test", { id });
              setToast(result.connected ? `Подключён · ${result.tools} tools` : `Ошибка: ${result.error}`);
              setTimeout(() => setToast(""), 4000);
              await load();
            } catch (cause) { setError(cause instanceof Error ? cause.message : String(cause)); }
            finally { setBusy(false); }
          },
          onTools: async (id) => {
            try {
              const result = await call(window.__DSH_MCP_CTX__, "tools", { id });
              setTools((current) => ({ ...current, [id]: result.tools }));
              if (result.error) setError(result.error);
            } catch (cause) { setError(cause instanceof Error ? cause.message : String(cause)); }
          },
          onPrompts: openPrompts,
          onOAuth: startOAuthFlow,
          onRemove: (id) => {
            if (window.confirm(`Удалить MCP-сервер «${id}»?`)) void run("remove", { id }, "Сервер удалён");
          },
        }))) : null,
        servers.length > 0 ? h("p", { className: "mcp-note" }, `Секреты: ${data?.secretsFile || "~/.dsh/mcp.secrets.json"} · новые tools появятся в новом чате после подключения.`) : null,
        h(PromptModal, {
          state: promptModal,
          onClose: () => setPromptModal(null),
          onPick: pickPrompt,
          onBack: () => setPromptModal((current) => current ? { ...current, prompt: null, args: {}, result: "", error: "" } : current),
          onArg: (name, value) => setPromptModal((current) => current ? { ...current, args: { ...current.args, [name]: value } } : current),
          onRun: runPrompt,
          onCopy: copyPrompt,
        }),
        form ? h(ServerForm, {
          initial: form,
          busy,
          onCancel: () => setForm(null),
          onSave: async (payload) => {
            await run("save", payload, "Сервер сохранён и подключён");
            setForm(null);
          },
        }) : null,
      );
    }

    function ElicitationHost() {
      const [items, setItems] = useState([]);
      const [values, setValues] = useState({});
      const [busy, setBusy] = useState(false);
      const [error, setError] = useState("");
      const current = items[0];

      useEffect(() => {
        let stopped = false;
        const refresh = async () => {
          if (document.hidden) return;
          try {
            const result = await call(window.__DSH_MCP_CTX__, "elicitations");
            if (!stopped) setItems(Array.isArray(result.items) ? result.items : []);
          } catch { /* host may be restarting */ }
        };
        void refresh();
        const timer = setInterval(refresh, 2500);
        const onVisible = () => { if (!document.hidden) void refresh(); };
        document.addEventListener("visibilitychange", onVisible);
        return () => {
          stopped = true;
          clearInterval(timer);
          document.removeEventListener("visibilitychange", onVisible);
        };
      }, []);

      useEffect(() => {
        if (!current) { setValues({}); return; }
        const next = {};
        for (const [key, property] of Object.entries(current.schema?.properties ?? {})) {
          if (property?.type === "boolean") next[key] = false;
          else if (property?.enum?.length) next[key] = property.enum[0];
          else next[key] = "";
        }
        setValues(next);
        setError("");
      }, [current?.id]);

      if (!current) return null;
      const properties = Object.entries(current.schema?.properties ?? {});
      const required = Array.isArray(current.schema?.required) ? current.schema.required : [];

      const respond = async (action) => {
        setBusy(true);
        setError("");
        try {
          await call(window.__DSH_MCP_CTX__, "elicitation", {
            id: current.id,
            action,
            ...(action === "accept" ? { content: values } : {}),
          });
          setItems((list) => list.slice(1));
        } catch (cause) {
          setError(cause instanceof Error ? cause.message : String(cause));
        } finally {
          setBusy(false);
        }
      };

      return h("div", { className: "mcp-overlay mcp-elicit" },
        h("div", { className: "mcp-modal", role: "dialog", "aria-modal": "true", "aria-labelledby": "mcp-elicit-title" },
          h("div", { className: "mcp-modal-head" },
            h("div", null,
              h("h2", { id: "mcp-elicit-title" }, "Запрос данных"),
              h("p", null, `Сервер «${current.serverId}» просит заполнить форму.`),
            ),
            items.length > 1 ? h("span", { className: "mcp-badge" }, `${items.length} в очереди`) : null,
          ),
          h("p", { className: "mcp-elicit-message" }, current.message),
          error ? h("div", { className: "mcp-error", role: "alert" }, error) : null,
          h("div", { className: "mcp-form" },
            properties.length === 0 ? h("p", { className: "mcp-note", style: { gridColumn: "1/-1" } }, "Сервер не запросил полей — можно просто подтвердить.") : null,
            properties.map(([key, property], index) => {
              const id = `mcp-elicit-field-${index}`;
              if (property?.type === "boolean") {
                return h("label", { className: "mcp-check wide", key }, h("input", {
                  type: "checkbox",
                  checked: values[key] === true,
                  onChange: (event) => setValues((currentValues) => ({ ...currentValues, [key]: event.target.checked })),
                }), h("span", null, property.title || key, required.includes(key) ? " *" : ""));
              }
              if (Array.isArray(property?.enum)) {
                return h("div", { className: "mcp-field", key },
                  h("label", { htmlFor: id }, property.title || key, required.includes(key) ? " *" : ""),
                  h("select", {
                    id,
                    value: values[key] ?? "",
                    onChange: (event) => setValues((currentValues) => ({ ...currentValues, [key]: event.target.value })),
                  }, property.enum.map((option) => h("option", { key: String(option), value: String(option) }, String(option)))),
                );
              }
              if (property?.type === "number" || property?.type === "integer") {
                return h("div", { className: "mcp-field", key },
                  h("label", { htmlFor: id }, property.title || key, required.includes(key) ? " *" : ""),
                  h("input", {
                    id,
                    type: "number",
                    value: values[key] ?? "",
                    min: property.minimum,
                    max: property.maximum,
                    onChange: (event) => setValues((currentValues) => ({ ...currentValues, [key]: event.target.value === "" ? "" : Number(event.target.value) })),
                  }),
                );
              }
              if (property?.type === "string") {
                return h("div", { className: `mcp-field${String(property.description || "").length > 40 ? " wide" : ""}`, key },
                  h("label", { htmlFor: id }, property.title || key, required.includes(key) ? " *" : ""),
                  h("input", {
                    id,
                    value: values[key] ?? "",
                    placeholder: property.description || "",
                    onChange: (event) => setValues((currentValues) => ({ ...currentValues, [key]: event.target.value })),
                  }),
                );
              }
              return h("div", { className: "mcp-error wide", key }, `Поле «${key}» имеет неподдерживаемый тип.`);
            }),
            h("div", { className: "mcp-form-actions", style: { gridColumn: "1/-1" } },
              h("button", { className: "mcp-btn ghost", type: "button", disabled: busy, onClick: () => respond("decline") }, "Отклонить"),
              h("button", { className: "mcp-btn ghost", type: "button", disabled: busy, onClick: () => respond("cancel") }, "Отмена"),
              h("button", { className: "mcp-btn primary", type: "button", disabled: busy, onClick: () => respond("accept") }, busy ? "Отправляем…" : "Подтвердить"),
            ),
          ),
        ),
      );
    }

    function apply(ctx) {
      window.__DSH_MCP_CTX__ = ctx;
      ctx.effect(() => {
        const style = document.createElement("style");
        style.id = "dsh-mcp-manager";
        style.textContent = CSS;
        document.head.appendChild(style);
        return () => style.remove();
      }, "mcp-manager: styles");
      ctx.effect(() => ctx.slots.inject("settings.section", () => ctx.slots.register({
        name: "settings.section",
        id: "mcp-manager",
        order: 35,
        label: () => "MCP",
      }, McpSection)), "mcp-manager: settings");
      ctx.effect(() => ctx.slots.inject("shell.overlay", () => ctx.slots.register({
        name: "shell.overlay",
        id: "mcp-elicitation",
        order: 700,
      }, ElicitationHost)), "mcp-manager: elicitation overlay");
    }

    exports.apply = apply;
    exports.inject = ["slots", "connection"];
    return module.exports;
  }
});
