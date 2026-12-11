/**
 * dsh-workspace-attach — browser half.
 *
 * The Files panel in the right sidebar is a viewer: its rows are not draggable
 * and the composer drop zone accepts OS files only. This plugin gives the
 * composer a first-class "from the workspace" entry point: a searchable picker
 * over the same candidate source as `@` completion, inserting native
 * `@`-references for files and folders.
 */
window.__ModuleLoader__.load({
  id: "dsh-workspace-attach",
  factory: (require) => {
    var module = { exports: {} };
    var exports = module.exports;
    Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });
    const React = require("react");
    const h = React.createElement;
    const { useCallback, useEffect, useMemo, useRef, useState } = React;

    const NS = "workspace-attach";

    const RU = {
      button: "Файлы из рабочей области",
      title: "Файлы из рабочей области",
      subtitle: "Вставьте файл или папку как @-ссылку в сообщение",
      search: "Поиск файла или папки",
      placeholder: "Имя файла или папки…",
      loading: "Ищем в рабочей области…",
      empty: "Ничего не найдено",
      emptyHint: "Попробуйте другое имя. Можно также набрать @ в поле ввода — откроется встроенный выбор.",
      error: "Не удалось получить список файлов",
      errorHint: "Введите @ в поле ввода и выберите файл там.",
      retry: "Повторить",
      close: "Закрыть",
      insert: "Вставить",
      inserted: "Ссылка добавлена в сообщение",
      refused: "Не удалось вставить ссылку",
      refusedHint: "Скопируйте ссылку и вставьте её в сообщение вручную.",
      copy: "Скопировать ссылку",
      copied: "Скопировано",
      folder: "Папка",
      file: "Файл",
      hint: "Файл вставляется как @файл, папка — как @папка/",
      unavailable: "Выбор файлов недоступен в этой сборке",
    };
    const EN = {
      button: "Workspace files",
      title: "Workspace files",
      subtitle: "Insert a file or folder into the message as an @-reference",
      search: "Search files and folders",
      placeholder: "File or folder name…",
      loading: "Searching the workspace…",
      empty: "Nothing found",
      emptyHint: "Try another name. You can also type @ in the input to use the built-in picker.",
      error: "Could not load workspace files",
      errorHint: "Type @ in the input and pick the file there.",
      retry: "Retry",
      close: "Close",
      insert: "Insert",
      inserted: "Reference added to the message",
      refused: "Could not insert the reference",
      refusedHint: "Copy the reference and paste it into the message manually.",
      copy: "Copy reference",
      copied: "Copied",
      folder: "Folder",
      file: "File",
      hint: "A file becomes @file, a folder becomes @folder/",
      unavailable: "File picking is unavailable in this build",
    };
    const ZH = {
      button: "工作区文件",
      title: "工作区文件",
      subtitle: "将文件或文件夹作为 @ 引用插入消息",
      search: "搜索文件和文件夹",
      placeholder: "文件名或文件夹名…",
      loading: "正在搜索工作区…",
      empty: "未找到",
      emptyHint: "换一个名称试试。也可以在输入框中输入 @ 使用内置选择器。",
      error: "无法读取工作区文件",
      errorHint: "在输入框中输入 @ 并选择文件。",
      retry: "重试",
      close: "关闭",
      insert: "插入",
      inserted: "引用已添加到消息",
      refused: "无法插入引用",
      refusedHint: "复制引用并手动粘贴到消息中。",
      copy: "复制引用",
      copied: "已复制",
      folder: "文件夹",
      file: "文件",
      hint: "文件插入为 @file，文件夹插入为 @folder/",
      unavailable: "此版本不支持选择文件",
    };
    const DICTS = { ru: RU, en: EN, zh: ZH, ja: EN, es: EN, fr: EN, de: EN, pt: EN };

    const CSS = `
      .wsa{--wsa-line:var(--dsw-alias-border-l1,rgba(20,40,36,.14));--wsa-layer:var(--dsw-alias-bg-layer-1,#fff);--wsa-layer2:var(--dsw-alias-bg-layer-2,#f3f6f4);--wsa-text:var(--dsw-alias-label-primary,#17231f);--wsa-muted:var(--dsw-alias-label-secondary,#61706b);--wsa-accent:var(--dsw-alias-brand-primary,#0f766e);--wsa-err:var(--dsw-alias-state-error-primary,#b91c1c);display:flex;flex-direction:column;gap:10px;color:var(--wsa-text);font-size:13px}
      .wsa-head{display:flex;align-items:flex-start;justify-content:space-between;gap:12px}
      .wsa-title{margin:0;font-size:16px;font-weight:680;letter-spacing:-.01em}
      .wsa-sub{margin:3px 0 0;color:var(--wsa-muted);font-size:12px}
      .wsa-close{appearance:none;border:0;background:transparent;color:var(--wsa-muted);width:30px;height:30px;border-radius:8px;cursor:pointer;font:inherit;font-size:18px;line-height:1}
      .wsa-close:hover{background:var(--wsa-layer2);color:var(--wsa-text)}
      .wsa-close:focus-visible{outline:2px solid var(--wsa-accent);outline-offset:2px}
      .wsa-search{position:relative;display:flex;align-items:center}
      .wsa-search>svg{position:absolute;left:10px;color:var(--wsa-muted)}
      .wsa-search input{width:100%;height:38px;padding:0 12px 0 34px;border:1px solid var(--wsa-line);border-radius:10px;background:var(--wsa-layer2);color:var(--wsa-text);font:inherit;font-size:13px}
      .wsa-search input:focus-visible{outline:2px solid var(--wsa-accent);outline-offset:1px;border-color:transparent;background:var(--wsa-layer)}
      .wsa-list{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:2px;max-height:min(46vh,320px);overflow:auto}
      .wsa-row{appearance:none;display:flex;align-items:center;gap:9px;width:100%;padding:8px 10px;border:0;border-radius:8px;background:transparent;color:inherit;font:inherit;text-align:left;cursor:pointer;min-height:40px}
      .wsa-row:hover,.wsa-row.active{background:var(--wsa-layer2)}
      .wsa-row:focus-visible{outline:2px solid var(--wsa-accent);outline-offset:-2px}
      .wsa-icon{flex:none;display:inline-flex;color:var(--wsa-accent)}
      .wsa-name{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:600}
      .wsa-dir{flex:none;max-width:44%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--wsa-muted);font-size:11px}
      .wsa-kind{flex:none;font-size:10px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:var(--wsa-muted);border:1px solid var(--wsa-line);border-radius:999px;padding:1px 6px}
      .wsa-state{margin:0;padding:12px;border:1px solid var(--wsa-line);border-radius:10px;background:var(--wsa-layer2);color:var(--wsa-muted);font-size:12.5px;display:flex;flex-direction:column;gap:8px;align-items:flex-start}
      .wsa-state.error{color:var(--wsa-err);border-color:color-mix(in srgb,var(--wsa-err) 26%,transparent)}
      .wsa-btn{appearance:none;min-height:32px;padding:0 11px;border-radius:8px;border:1px solid var(--wsa-line);background:var(--wsa-layer);color:var(--wsa-text);font:inherit;font-size:12.5px;font-weight:650;cursor:pointer}
      .wsa-btn:hover{background:var(--wsa-layer2)}
      .wsa-btn:focus-visible{outline:2px solid var(--wsa-accent);outline-offset:2px}
      .wsa-foot{display:flex;justify-content:space-between;align-items:center;gap:10px;border-top:1px solid var(--wsa-line);padding-top:8px;color:var(--wsa-muted);font-size:11px}
      .wsa-toast{color:var(--wsa-accent);font-size:12px}
      .wsa-overlay{position:fixed;inset:0;z-index:81;display:flex;align-items:flex-start;justify-content:center;padding:12vh 20px 20px;background:color-mix(in srgb,#0b1512 44%,transparent);backdrop-filter:blur(2px)}
      .wsa-dialog{width:min(560px,100%);max-height:80vh;overflow:auto;border-radius:16px;border:1px solid var(--wsa-line);background:var(--dsw-alias-bg-overlay,#fff);box-shadow:0 22px 60px rgba(6,20,16,.32);padding:16px;outline:none;--wsa-line:var(--dsw-alias-border-l1,rgba(20,40,36,.14));--wsa-layer:var(--dsw-alias-bg-layer-1,#fff);--wsa-layer2:var(--dsw-alias-bg-layer-2,#f3f6f4);--wsa-text:var(--dsw-alias-label-primary,#17231f);--wsa-muted:var(--dsw-alias-label-secondary,#61706b);--wsa-accent:var(--dsw-alias-brand-primary,#0f766e);--wsa-err:var(--dsw-alias-state-error-primary,#b91c1c)}
      @media (max-width:520px){.wsa-overlay{padding:8vh 10px 10px}.wsa-dialog{padding:14px;border-radius:14px}.wsa-dir{max-width:36%}}
      .wsa-cbtn{appearance:none;display:inline-flex;align-items:center;justify-content:center;width:28px;height:28px;border:0;border-radius:8px;background:transparent;color:var(--dsw-alias-label-secondary,#61706b);cursor:pointer;transition:background .16s ease,color .16s ease}
      .wsa-cbtn:hover{background:var(--dsw-alias-bg-layer-2,#f3f6f4);color:var(--dsw-alias-label-primary,#17231f)}
      .wsa-cbtn:focus-visible{outline:2px solid var(--dsw-alias-brand-primary,#0f766e);outline-offset:2px}
      @media (prefers-reduced-motion:reduce){.wsa *{transition:none !important}}
    `;

    const ICON_PATHS = {
      clip: ["M9 12.5V7a3 3 0 0 1 6 0v8a5 5 0 0 1-10 0V8"],
      folder: ["M3.5 6.5A1.5 1.5 0 0 1 5 5h4l2 2h8a1.5 1.5 0 0 1 1.5 1.5v9A1.5 1.5 0 0 1 19 19H5a1.5 1.5 0 0 1-1.5-1.5z"],
      file: ["M7 3.5h6l4.5 4.5v12.5H7z", "M13 3.5V8h4.5"],
      search: ["M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14z", "m16.5 16.5 3.5 3.5"],
    };

    function Glyph({ name, size = 16 }) {
      const paths = ICON_PATHS[name] ?? ICON_PATHS.file;
      return h(
        "svg",
        { width: size, height: size, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.7, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": "true", focusable: "false" },
        paths.map((d, index) => h("path", { key: index, d })),
      );
    }

    /* ------------------------------------------------------------------ */
    /* Pure helpers (also exported for tests)                              */
    /* ------------------------------------------------------------------ */

    function basename(path) {
      const clean = String(path).replace(/[\\/]+$/, "");
      const index = Math.max(clean.lastIndexOf("/"), clean.lastIndexOf("\\"));
      return clean.slice(index + 1);
    }

    function dirname(path) {
      const clean = String(path).replace(/[\\/]+$/, "");
      const index = Math.max(clean.lastIndexOf("/"), clean.lastIndexOf("\\"));
      return index > 0 ? clean.slice(0, index) : "";
    }

    function isAbsolutePath(path) {
      return /^[\\/]/u.test(path) || /^[A-Za-z]:[\\/]/u.test(path);
    }

    function joinPath(cwd, relative) {
      const path = String(relative);
      if (isAbsolutePath(path)) return path;
      if (typeof cwd !== "string" || cwd.length === 0) return path;
      const windowsStyle = /^[A-Za-z]:[\\/]/u.test(cwd) || (/\\/u.test(cwd) && !/\//u.test(cwd));
      const separator = windowsStyle ? "\\" : "/";
      const root = cwd.replace(/[\\/]+$/u, "");
      const tail = path.replace(/^(?:\.?[\\/])+/u, "");
      return `${root}${separator}${tail}`;
    }

    function formatMention(path, kind) {
      let value = String(path);
      if (kind === "directory") value = value.replace(/[\\/]+$/u, "") + "/";
      if (/[\u0000-\u001f\u007f-\u009f"]/u.test(value)) return undefined;
      if (!/\s/u.test(value)) return `@${value}`;
      return `@"${value}"`;
    }

    function candidatePath(row) {
      if (typeof row === "string") return row;
      if (row === null || typeof row !== "object") return "";
      const value = row.path ?? row.absolutePath ?? row.value ?? row.name ?? "";
      return typeof value === "string" ? value : "";
    }

    function candidateKind(row) {
      if (typeof row === "string") return row.replace(/[\\/]+$/u, "") !== row ? "directory" : "file";
      if (row === null || typeof row !== "object") return "file";
      if (row.kind === "directory" || row.kind === "folder" || row.type === "directory" || row.isDirectory === true) return "directory";
      const path = candidatePath(row);
      return path.replace(/[\\/]+$/u, "") !== path ? "directory" : "file";
    }

    function unwrapRemote(result) {
      if (result === null || result === undefined) return null;
      if (result.ok === true) return result.value;
      if (result.ok === false) return null;
      return result;
    }

    function normalizeCandidates(result, cwd) {
      const value = unwrapRemote(result);
      const raw = Array.isArray(value)
        ? value
        : Array.isArray(value?.items)
          ? value.items
          : Array.isArray(value?.candidates)
            ? value.candidates
            : Array.isArray(value?.files)
              ? value.files
              : [];
      const items = [];
      for (const row of raw) {
        const rawPath = candidatePath(row);
        if (rawPath.length === 0) continue;
        const kind = candidateKind(row);
        const trimmed = kind === "directory" ? rawPath.replace(/[\\/]+$/u, "") : rawPath;
        if (trimmed.length === 0) continue;
        const absolute = joinPath(cwd ?? "", trimmed);
        items.push({
          path: absolute,
          relative: trimmed,
          kind,
          label: typeof row === "object" && row !== null && typeof row.label === "string" ? row.label : basename(trimmed),
          dir: dirname(trimmed),
        });
        if (items.length >= 40) break;
      }
      return items;
    }

    function sessionCwd(ctx, sessionId) {
      try {
        const sessions = ctx.get("sessions");
        const live = sessions?.binding?.(sessionId)?.session?.projections?.faceOf?.("workingDirectory")?.getSnapshot?.();
        if (typeof live === "string" && live.length > 0) return live;
        const row = sessions?.list?.getSnapshot?.()?.byId?.[sessionId];
        const fromRow = row?.cwd ?? row?.projectionValues?.workingDirectory;
        return typeof fromRow === "string" && fromRow.length > 0 ? fromRow : null;
      } catch {
        return null;
      }
    }

    function inputFor(ctx, sessionId) {
      try {
        const sessions = ctx.get("sessions");
        const binding = sessions?.binding?.(sessionId);
        if (binding === undefined) return null;
        const conversation = ctx.get("conversation");
        const input = conversation?.input?.for?.(binding.ctx);
        return input ?? null;
      } catch {
        return null;
      }
    }

    function insertMention(ctx, sessionId, item) {
      const input = inputFor(ctx, sessionId);
      if (input === null) return { ok: false, reason: "unavailable", mention: undefined };
      const mention = formatMention(item.path, item.kind);
      if (mention === undefined) return { ok: false, reason: "unrepresentable", mention: undefined };
      if (typeof input.addReferences !== "function") return { ok: false, reason: "unavailable", mention };
      let accepted = false;
      try {
        accepted = input.addReferences([
          {
            source: "reference",
            ref: mention,
            label: item.kind === "directory" && !item.label.endsWith("/") ? `${item.label}/` : item.label,
            appearance: item.kind === "directory" ? "folder" : "file",
            clipboardText: mention,
          },
        ]);
      } catch {
        accepted = false;
      }
      if (accepted === false) return { ok: false, reason: "refused", mention };
      try {
        input.focus?.();
      } catch {
        /* the input may already be focused */
      }
      return { ok: true, mention };
    }

    async function listCandidates(ctx, sessionId, query, signal) {
      let api;
      try {
        api = ctx.remote?.fileReferences;
      } catch {
        return { ok: false, reason: "unavailable" };
      }
      if (typeof api?.list !== "function") return { ok: false, reason: "unavailable" };
      try {
        const result = await api.list(sessionId, query, signal);
        const value = unwrapRemote(result);
        if (value === null && result?.ok === false) return { ok: false, reason: "remote" };
        return { ok: true, items: normalizeCandidates(result, sessionCwd(ctx, sessionId) ?? "") };
      } catch (error) {
        if (signal?.aborted) return { ok: false, reason: "aborted" };
        return { ok: false, reason: "remote", error: String(error?.message ?? error) };
      }
    }

    /* ------------------------------------------------------------------ */
    /* Overlay store                                                       */
    /* ------------------------------------------------------------------ */

    const attachStore = {
      open: false,
      sessionId: undefined,
      listeners: new Set(),
      set(next, sessionId) {
        if (typeof sessionId === "string") this.sessionId = sessionId;
        if (this.open === next) return;
        this.open = next;
        for (const listener of [...this.listeners]) listener(next);
      },
      subscribe(listener) {
        this.listeners.add(listener);
        return () => this.listeners.delete(listener);
      },
    };

    function useAttachOpen() {
      const [open, setOpen] = useState(attachStore.open);
      useEffect(() => attachStore.subscribe(setOpen), []);
      return open;
    }

    /* ------------------------------------------------------------------ */
    /* Registration                                                        */
    /* ------------------------------------------------------------------ */

    function apply(ctx) {
      ctx.effect(() => {
        const style = document.createElement("style");
        style.id = "dsh-workspace-attach";
        style.textContent = CSS;
        document.head.appendChild(style);
        return () => style.remove();
      }, "workspace-attach: styles");

      ctx.effect(() => ctx.locale.register(NS, DICTS), "workspace-attach: locale");

      try {
        window.__DSH_WORKSPACE_ATTACH_UI__ = {
          open: (sessionId) => attachStore.set(true, sessionId),
          close: () => attachStore.set(false),
          isOpen: () => attachStore.open,
          formatMention,
          normalizeCandidates,
        };
      } catch {
        /* hardened page */
      }

      function Picker({ t }) {
        const sessionId = attachStore.sessionId;
        const [query, setQuery] = useState("");
        const [state, setState] = useState({ phase: "loading", items: [], active: 0, toast: null, mention: null });
        const [attempt, setAttempt] = useState(0);
        const listRef = useRef(null);
        const searchRef = useRef(null);

        useEffect(() => {
          const timer = setTimeout(() => {
            try {
              searchRef.current?.focus();
            } catch {
              /* ignore */
            }
          }, 40);
          return () => clearTimeout(timer);
        }, []);

        useEffect(() => {
          if (sessionId === undefined) {
            setState({ phase: "error", items: [], active: 0, toast: null, mention: null });
            return undefined;
          }
          const controller = new AbortController();
          const timer = setTimeout(() => {
            setState((previous) => ({ ...previous, phase: "loading" }));
            listCandidates(ctx, sessionId, query, controller.signal).then(
              (result) => {
                if (controller.signal.aborted) return;
                if (!result.ok) {
                  setState({ phase: "error", items: [], active: 0, toast: null, mention: null });
                  return;
                }
                setState({ phase: "ready", items: result.items, active: 0, toast: null, mention: null });
              },
              () => {
                if (!controller.signal.aborted) setState({ phase: "error", items: [], active: 0, toast: null, mention: null });
              },
            );
          }, 160);
          return () => {
            controller.abort();
            clearTimeout(timer);
          };
        }, [sessionId, query, attempt]);

        const close = useCallback(() => attachStore.set(false), []);
        const pick = useCallback(
          (item) => {
            const result = insertMention(ctx, sessionId, item);
            if (result.ok) {
              attachStore.set(false);
              return;
            }
            setState((previous) => ({
              ...previous,
              toast: t("refused"),
              mention: result.mention ?? null,
            }));
          },
          [sessionId, t],
        );

        const onKeyDown = useCallback(
          (event) => {
            if (event.key === "Escape") {
              event.stopPropagation();
              close();
              return;
            }
            const items = state.items;
            if (state.phase !== "ready" || items.length === 0) return;
            if (event.key === "ArrowDown") {
              event.preventDefault();
              setState((previous) => ({ ...previous, active: (previous.active + 1) % items.length }));
            } else if (event.key === "ArrowUp") {
              event.preventDefault();
              setState((previous) => ({ ...previous, active: (previous.active - 1 + items.length) % items.length }));
            } else if (event.key === "Enter") {
              event.preventDefault();
              const item = items[Math.min(state.active, items.length - 1)];
              if (item !== undefined) pick(item);
            }
          },
          [state, close, pick],
        );

        const copyMention = useCallback(async () => {
          const mention = state.mention;
          if (mention === null) return;
          try {
            await navigator.clipboard.writeText(mention);
            setState((previous) => ({ ...previous, toast: t("copied") }));
          } catch {
            /* leave the hint as is */
          }
        }, [state.mention, t]);

        let body;
        if (state.phase === "loading") {
          body = h("p", { className: "wsa-state", role: "status" }, t("loading"));
        } else if (state.phase === "error") {
          body = h(
            "div",
            { className: "wsa-state error", role: "alert" },
            h("strong", null, t("error")),
            h("span", null, t("errorHint")),
            h(
              "button",
              { type: "button", className: "wsa-btn", onClick: () => setAttempt((value) => value + 1) },
              t("retry"),
            ),
          );
        } else if (state.items.length === 0) {
          body = h(
            "div",
            { className: "wsa-state" },
            h("strong", null, t("empty")),
            h("span", null, t("emptyHint")),
          );
        } else {
          body = h(
            "ul",
            { className: "wsa-list", ref: listRef, role: "listbox", "aria-label": t("search") },
            state.items.slice(0, 12).map((item, index) =>
              h(
                "li",
                { key: `${item.path}-${index}`, role: "option", "aria-selected": index === state.active },
                h(
                  "button",
                  {
                    type: "button",
                    className: `wsa-row${index === state.active ? " active" : ""}`,
                    onClick: () => pick(item),
                    onMouseEnter: () => setState((previous) => ({ ...previous, active: index })),
                  },
                  h("span", { className: "wsa-icon", "aria-hidden": "true" }, h(Glyph, { name: item.kind === "directory" ? "folder" : "file" })),
                  h("span", { className: "wsa-name" }, item.label),
                  item.dir.length > 0 ? h("span", { className: "wsa-dir" }, item.dir) : null,
                  h("span", { className: "wsa-kind" }, item.kind === "directory" ? t("folder") : t("file")),
                ),
              ),
            ),
          );
        }

        return h(
          "div",
          { className: "wsa", "data-workspace-attach": true, onKeyDown: onKeyDown },
          h(
            "div",
            { className: "wsa-head" },
            h(
              "div",
              null,
              h("h2", { className: "wsa-title" }, t("title")),
              h("p", { className: "wsa-sub" }, t("subtitle")),
            ),
            h("button", { type: "button", className: "wsa-close", "aria-label": t("close"), title: t("close"), onClick: close }, "×"),
          ),
          h(
            "div",
            { className: "wsa-search" },
            h(Glyph, { name: "search", size: 15 }),
            h("input", {
              ref: searchRef,
              type: "search",
              value: query,
              "aria-label": t("search"),
              placeholder: t("placeholder"),
              onChange: (event) => setQuery(event.target.value),
            }),
          ),
          body,
          state.toast !== null
            ? h(
                "div",
                { className: "wsa-toast", role: "status" },
                state.toast,
                state.toast === t("refused") ? h("span", null, ` ${t("refusedHint")}`) : null,
              )
            : null,
          state.mention !== null
            ? h(
                "button",
                { type: "button", className: "wsa-btn", onClick: copyMention },
                state.toast === t("copied") ? t("copied") : t("copy"),
              )
            : null,
          h(
            "footer",
            { className: "wsa-foot" },
            h("span", null, t("hint")),
            h("span", null, "↑↓ · Enter · Esc"),
          ),
        );
      }

      function AttachOverlay({ t }) {
        const open = useAttachOpen();
        const dialogRef = useRef(null);
        useEffect(() => {
          if (!open) return undefined;
          const onKeyDown = (event) => {
            if (event.key === "Escape") {
              event.stopPropagation();
              attachStore.set(false);
            }
          };
          document.addEventListener("keydown", onKeyDown, true);
          return () => document.removeEventListener("keydown", onKeyDown, true);
        }, [open]);
        if (!open) return null;
        return h(
          "div",
          { className: "wsa-overlay", onMouseDown: (event) => { if (event.target === event.currentTarget) attachStore.set(false); } },
          h(
            "div",
            { className: "wsa-dialog", role: "dialog", "aria-modal": "true", "aria-label": t("title"), tabIndex: -1, ref: dialogRef },
            h(Picker, { t }),
          ),
        );
      }

      ctx.effect(() =>
        ctx.slots.inject("shell.overlay", () =>
          ctx.slots.register({ name: "shell.overlay", id: "dsh-workspace-attach", order: 721, locale: NS }, AttachOverlay),
        ),
        "workspace-attach: overlay",
      );

      ctx.effect(() =>
        ctx.slots.inject("conversation.input.left", () =>
          ctx.slots.register(
            { name: "conversation.input.left", id: "dsh-workspace-attach", order: 39, locale: NS },
            function AttachButton({ t, sessionId }) {
              const label = t("button");
              return h(
                "button",
                {
                  type: "button",
                  className: "wsa-cbtn",
                  "aria-label": label,
                  title: label,
                  "data-workspace-attach-button": true,
                  onClick: () => attachStore.set(true, sessionId),
                },
                h(Glyph, { name: "clip", size: 16 }),
              );
            },
          ),
        ),
        "workspace-attach: composer button",
      );
    }

    exports.apply = apply;
    exports.inject = ["slots", "locale", "remote", "remote.fileReferences"];
    exports.__test = { formatMention, normalizeCandidates, joinPath, basename, dirname, isAbsolutePath };
    return module.exports;
  },
});
