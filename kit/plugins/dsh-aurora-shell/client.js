/**
 * dsh-aurora-shell — browser half.
 *
 * Aurora Shell is the interface layer of DSH Desktop Kit 2.43:
 *
 *  1. The right dock (Start guide, Files, Terminal, Browser, session log,
 *     tools hub) is removed: its trigger button is hidden, the dock is
 *     collapsed through its own collapse control and the column is hidden so
 *     no width is ever reserved. The floating Session panel is removed too.
 *     A keyboard shortcut that tries to open the dock is suppressed.
 *     Escape hatches: localStorage["dsh-aurora:rightbar"] = "on" restores the
 *     dock, localStorage["dsh-aurora:session-panel"] = "on" restores the
 *     panel, localStorage["dsh-aurora:off"] = "1" disables the whole plugin.
 *  2. The Start launchpad is replaced by a Ctrl/Cmd+K command palette:
 *     actions (new session, workspace files, skills, tools hub, plugins,
 *     sidebar, themes, settings) plus full-text session search. Accessible
 *     dialog (role=dialog, listbox/option, aria-activedescendant, focus trap,
 *     Esc, focus restore), mouse + keyboard, ru/en/zh.
 *  3. The interface redesign: AURORA tokens mapped onto the DSH theme tokens,
 *     refined sidebar, header with a segmented view switcher, chat typography
 *     and message bubbles, elevated composer, hero, dialogs, visible focus,
 *     reduced motion and responsive rules.
 *
 * Everything is additive and reversible: a failing DOM lookup never throws,
 * and unloading the plugin removes its style, attributes and listeners.
 */
window.__ModuleLoader__.load({
  id: "dsh-aurora-shell",
  factory: (require) => {
    var module = { exports: {} };
    var exports = module.exports;
    Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });
    const React = require("react");
    const h = React.createElement;
    const { useCallback, useEffect, useMemo, useRef, useState } = React;

    const NS = "aurora-shell";
    const STORAGE = {
      off: "dsh-aurora:off",
      rightbar: "dsh-aurora:rightbar",
      sessionPanel: "dsh-aurora:session-panel",
    };
    const SESSION_PANEL_PINNED = "dsh.sessionPanel.pinned";

    /* ------------------------------------------------------------------ */
    /* Dictionaries: ru/en/zh complete, the rest falls back to English.    */
    /* ------------------------------------------------------------------ */

    const RU = {
      commands: "Команды",
      commandsAria: "Открыть команды и поиск",
      searchLabel: "Поиск команд и сеансов",
      searchPlaceholder: "Поиск команд и сеансов…",
      paletteTitle: "Команды и поиск",
      close: "Закрыть",
      previewLabel: "Просмотр файла",
      previewCloseAria: "Закрыть просмотр файла",
      groupActions: "Действия",
      groupSessions: "Сеансы",
      hintSessions: "Введите запрос — найдём сеансы по содержимому",
      hintKeys: "↑↓ выбрать · Enter открыть · Esc закрыть",
      searching: "Ищем по истории сеансов…",
      searchFailed: "Поиск по сеансам сейчас недоступен",
      searchFallback: "Полнотекстовый поиск в DSH выключен — ниже сеансы, найденные по названию",
      noSessions: "В истории сеансов ничего не найдено",
      empty: "Ничего не найдено. Попробуйте другой запрос.",
      cmdNew: "Новая сессия",
      cmdNewHint: "Начать диалог в текущей рабочей области",
      cmdAttach: "Файлы из рабочей области",
      cmdAttachHint: "Прикрепить файл или папку как @-ссылку",
      cmdSkills: "Каталог навыков",
      cmdSkillsHint: "Навыки kit: описание, категории, редактор",
      cmdTools: "Инструменты DSH",
      cmdToolsHint: "Статусы kit и где что открыть",
      cmdPlugins: "Плагины",
      cmdPluginsHint: "Установленные плагины и маркетплейс",
      cmdSidebar: "Свернуть или развернуть левую панель",
      cmdSidebarHint: "Больше места для диалога",
      cmdSettings: "Настройки",
      cmdSettingsHint: "Профиль, модели, тема, MCP",
      cmdThemeLight: "Тема: светлая",
      cmdThemeDark: "Тема: тёмная",
      cmdThemeSystem: "Тема: как в системе",
      cmdThemeHint: "Оформление интерфейса",
      openSessionHint: "Открыть сеанс",
      shortcutLabel: "Команды и поиск (Aurora)",
    };

    const EN = {
      commands: "Commands",
      commandsAria: "Open commands and search",
      searchLabel: "Search commands and sessions",
      searchPlaceholder: "Search commands and sessions…",
      paletteTitle: "Commands and search",
      close: "Close",
      previewLabel: "File preview",
      previewCloseAria: "Close file preview",
      groupActions: "Actions",
      groupSessions: "Sessions",
      hintSessions: "Type to search sessions by content",
      hintKeys: "↑↓ choose · Enter open · Esc close",
      searching: "Searching session history…",
      searchFailed: "Session search is unavailable right now",
      searchFallback: "Full-text search is off in DSH — showing sessions matched by title",
      noSessions: "No sessions matched",
      empty: "Nothing found. Try another query.",
      cmdNew: "New session",
      cmdNewHint: "Start a chat in the current workspace",
      cmdAttach: "Workspace files",
      cmdAttachHint: "Attach a file or folder as an @-reference",
      cmdSkills: "Skills catalog",
      cmdSkillsHint: "Kit skills: overview, categories, editor",
      cmdTools: "DSH tools",
      cmdToolsHint: "Kit status and where to open everything",
      cmdPlugins: "Plugins",
      cmdPluginsHint: "Installed plugins and marketplace",
      cmdSidebar: "Toggle left sidebar",
      cmdSidebarHint: "More room for the conversation",
      cmdSettings: "Settings",
      cmdSettingsHint: "Profile, models, theme, MCP",
      cmdThemeLight: "Theme: light",
      cmdThemeDark: "Theme: dark",
      cmdThemeSystem: "Theme: system",
      cmdThemeHint: "Interface appearance",
      openSessionHint: "Open session",
      shortcutLabel: "Aurora command palette",
    };

    const ZH = {
      commands: "命令",
      commandsAria: "打开命令与搜索",
      searchLabel: "搜索命令和会话",
      searchPlaceholder: "搜索命令和会话…",
      paletteTitle: "命令与搜索",
      close: "关闭",
      previewLabel: "文件预览",
      previewCloseAria: "关闭文件预览",
      groupActions: "操作",
      groupSessions: "会话",
      hintSessions: "输入关键词，按内容搜索会话",
      hintKeys: "↑↓ 选择 · Enter 打开 · Esc 关闭",
      searching: "正在搜索会话历史…",
      searchFailed: "会话搜索暂不可用",
      searchFallback: "DSH 未启用全文搜索 — 以下按标题匹配会话",
      noSessions: "没有匹配的会话",
      empty: "未找到结果，换个关键词试试。",
      cmdNew: "新会话",
      cmdNewHint: "在当前工作区开始对话",
      cmdAttach: "工作区文件",
      cmdAttachHint: "以 @ 引用附加文件或文件夹",
      cmdSkills: "技能目录",
      cmdSkillsHint: "Kit 技能：概览、分类、编辑器",
      cmdTools: "DSH 工具",
      cmdToolsHint: "Kit 状态与打开方式",
      cmdPlugins: "插件",
      cmdPluginsHint: "已安装插件与插件市场",
      cmdSidebar: "折叠/展开左侧栏",
      cmdSidebarHint: "为对话留出更多空间",
      cmdSettings: "设置",
      cmdSettingsHint: "配置文件、模型、主题、MCP",
      cmdThemeLight: "主题：浅色",
      cmdThemeDark: "主题：深色",
      cmdThemeSystem: "主题：跟随系统",
      cmdThemeHint: "界面外观",
      openSessionHint: "打开会话",
      shortcutLabel: "Aurora 命令面板",
    };

    const DICTS = { ru: RU, en: EN, zh: ZH, ja: EN, es: EN, fr: EN, de: EN, pt: EN };

    /* ------------------------------------------------------------------ */
    /* Glyphs: 1.6px stroke, currentColor, no external assets.             */
    /* ------------------------------------------------------------------ */

    const GLYPHS = {
      search: [["circle", { cx: 11, cy: 11, r: 6.5 }], ["path", { d: "M15.8 15.8 20 20" }]],
      plus: [["path", { d: "M12 5v14" }], ["path", { d: "M5 12h14" }]],
      sparkles: [["path", { d: "M12 3l2.2 5.8L20 11l-5.8 2.2L12 19l-2.2-5.8L4 11l5.8-2.2L12 3z" }]],
      hub: [
        ["rect", { x: 4, y: 4, width: 7, height: 7, rx: 2 }],
        ["rect", { x: 13, y: 4, width: 7, height: 7, rx: 2 }],
        ["rect", { x: 4, y: 13, width: 7, height: 7, rx: 2 }],
        ["rect", { x: 13, y: 13, width: 7, height: 7, rx: 2 }],
      ],
      clip: [["path", { d: "M20 11.5l-8.2 8.2a5 5 0 0 1-7.1-7.1l8.5-8.5a3.4 3.4 0 0 1 4.8 4.8l-8.2 8.2a1.8 1.8 0 0 1-2.6-2.6l7.5-7.5" }]],
      grid: [
        ["rect", { x: 4, y: 4, width: 16, height: 16, rx: 3 }],
        ["path", { d: "M4 10h16" }],
        ["path", { d: "M10 4v16" }],
      ],
      panel: [["rect", { x: 3, y: 4, width: 18, height: 16, rx: 3 }], ["path", { d: "M9 4v16" }]],
      sun: [
        ["circle", { cx: 12, cy: 12, r: 4 }],
        ["path", { d: "M12 2v2" }],
        ["path", { d: "M12 20v2" }],
        ["path", { d: "M4.9 4.9l1.4 1.4" }],
        ["path", { d: "M17.7 17.7l1.4 1.4" }],
        ["path", { d: "M2 12h2" }],
        ["path", { d: "M20 12h2" }],
        ["path", { d: "M4.9 19.1l1.4-1.4" }],
        ["path", { d: "M17.7 6.3l1.4-1.4" }],
      ],
      moon: [["path", { d: "M20 14.5A8.5 8.5 0 1 1 9.5 4a7 7 0 0 0 10.5 10.5z" }]],
      monitor: [
        ["rect", { x: 3, y: 4, width: 18, height: 12, rx: 2 }],
        ["path", { d: "M8 20h8" }],
        ["path", { d: "M12 16v4" }],
      ],
      gear: [
        ["circle", { cx: 12, cy: 12, r: 3 }],
        ["path", { d: "M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1A1.7 1.7 0 0 0 9 19.4a1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1A1.7 1.7 0 0 0 4.6 9a1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" }],
      ],
      chat: [["path", { d: "M4 5h16v11H9l-5 4V5z" }]],
      enter: [["path", { d: "M5 12h13" }], ["path", { d: "M12 6l6 6-6 6" }]],
    };

    function Glyph({ name, size }) {
      const shapes = GLYPHS[name] || GLYPHS.sparkles;
      return h(
        "svg",
        {
          width: size || 18,
          height: size || 18,
          viewBox: "0 0 24 24",
          fill: "none",
          stroke: "currentColor",
          strokeWidth: 1.6,
          strokeLinecap: "round",
          strokeLinejoin: "round",
          "aria-hidden": "true",
          focusable: "false",
        },
        shapes.map((shape, index) => h(shape[0], Object.assign({ key: index }, shape[1]))),
      );
    }

    /* ------------------------------------------------------------------ */
    /* Small helpers                                                       */
    /* ------------------------------------------------------------------ */

    function safeStorageGet(key) {
      try {
        return typeof localStorage !== "undefined" ? localStorage.getItem(key) : null;
      } catch {
        return null;
      }
    }

    function safeStorageSet(key, value) {
      try {
        if (typeof localStorage !== "undefined") localStorage.setItem(key, value);
      } catch {
        /* storage disabled — the plugin still works in memory */
      }
    }

    function service(ctx, name) {
      try {
        return ctx && typeof ctx.get === "function" ? ctx.get(name) : undefined;
      } catch {
        return undefined;
      }
    }

    function clickFirst(selectors) {
      for (const selector of selectors) {
        try {
          const element = document.querySelector(selector);
          if (element) {
            element.click();
            return true;
          }
        } catch {
          /* selector unsupported in this build */
        }
      }
      return false;
    }

    function findByLabel(needles, scope) {
      let list = [];
      try {
        list = Array.from((scope || document).querySelectorAll("button, a, [role='button'], [role='menuitem']"));
      } catch {
        return null;
      }
      for (const element of list) {
        const text = (
          (element.getAttribute("aria-label") || "") +
          " " +
          (element.getAttribute("title") || "") +
          " " +
          (element.innerText || "")
        ).toLowerCase();
        if (needles.some((needle) => text.indexOf(needle) >= 0)) return element;
      }
      return null;
    }

    function isMac() {
      try {
        return /Mac|iPhone|iPad/i.test(navigator.platform || "");
      } catch {
        return false;
      }
    }

    function shortcutText() {
      return isMac() ? "⌘K" : "Ctrl K";
    }

    /* Segmented view switcher: ArrowLeft/Right wrap around, Home/End jump. */
    function nextTabIndex(key, index, length) {
      if (!Number.isFinite(index) || !Number.isFinite(length) || length < 2) return -1;
      if (index < 0 || index >= length) return -1;
      if (key === "Home") return 0;
      if (key === "End") return length - 1;
      if (key === "ArrowRight") return (index + 1) % length;
      if (key === "ArrowLeft") return (index - 1 + length) % length;
      return -1;
    }

    function makeT(t) {
      return (key) => {
        let value;
        try {
          value = typeof t === "function" ? t(key) : undefined;
        } catch {
          value = undefined;
        }
        if (typeof value === "string" && value.length > 0 && value !== key) return value;
        return RU[key] || key;
      };
    }

    /* ------------------------------------------------------------------ */
    /* Actions                                                             */
    /* ------------------------------------------------------------------ */

    function newSession(ctx) {
      if (clickFirst([".wtg9ga_newSession", "[class*='_newSession']"])) return true;
      const workspace = service(ctx, "uiWorkspace");
      if (workspace && typeof workspace.startSession === "function") {
        workspace.startSession();
        return true;
      }
      return false;
    }

    function openSession(ctx, sessionId) {
      if (!sessionId) return false;
      const workspace = service(ctx, "uiWorkspace");
      if (workspace && typeof workspace.openSession === "function") {
        try {
          workspace.openSession(sessionId);
          return true;
        } catch {
          /* fall back to the sidebar row */
        }
      }
      try {
        const row = document.querySelector('[data-row-key="session:' + String(sessionId).replace(/["\\]/g, "\\$&") + '"]');
        if (row) {
          row.click();
          return true;
        }
      } catch {
        /* ignore */
      }
      return false;
    }

    function toggleSidebar(ctx) {
      const layout = service(ctx, "layout");
      if (layout && typeof layout.toggleSidebar === "function") {
        layout.toggleSidebar();
        return true;
      }
      return clickFirst(["[data-sidebar-toggle]"]);
    }

    function setTheme(ctx, themeId) {
      const theme = service(ctx, "theme");
      if (theme && typeof theme.setTheme === "function") {
        theme.setTheme(themeId);
        return true;
      }
      return false;
    }

    function openSettings() {
      const visible = (element) => {
        try {
          const rect = element.getBoundingClientRect();
          return rect.width > 0 && rect.height > 0;
        } catch {
          return false;
        }
      };
      const findVisible = (needles) => {
        let list = [];
        try {
          list = Array.from(document.querySelectorAll("button, a, [role='button'], [role='menuitem']"));
        } catch {
          return null;
        }
        for (const element of list) {
          if (!visible(element)) continue;
          const text = (
            (element.getAttribute("aria-label") || "") +
            " " +
            (element.getAttribute("title") || "") +
            " " +
            (element.innerText || "")
          ).toLowerCase();
          if (needles.some((needle) => text.indexOf(needle) >= 0)) return element;
        }
        return null;
      };
      /* A directly visible control wins; otherwise open the account menu and
       * pick its visible item (the menu content may already sit in the DOM
       * hidden, so visibility is what tells a working control from a ghost). */
      const direct = findVisible(["настройки", "settings", "设置"]);
      if (direct) {
        direct.click();
        return true;
      }
      const account =
        document.querySelector("[aria-label='Меню аккаунта']") ||
        document.querySelector("[aria-label='Account menu']") ||
        findVisible(["меню аккаунта", "account menu"]);
      if (!account) return false;
      account.click();
      setTimeout(() => {
        const item = findVisible(["настройки", "settings", "设置"]);
        if (item) item.click();
      }, 220);
      return true;
    }

    /* Session titles for the palette. Full-text search is opt-in in shipped
     * DSH compositions (`session-query-sqlite openAt: never`), so the palette
     * always keeps a title search over the session catalog (`ctx.sessions.list`)
     * with the sidebar rows as a last-resort fallback. */
    function sessionTitleMatches(ctx, query) {
      const fromCatalog = [];
      try {
        const sessionsService = service(ctx, "sessions");
        const snapshot =
          sessionsService && sessionsService.list && typeof sessionsService.list.getSnapshot === "function"
            ? sessionsService.list.getSnapshot()
            : null;
        const ids = snapshot && Array.isArray(snapshot.ids) ? snapshot.ids : [];
        const byId = snapshot && snapshot.byId ? snapshot.byId : {};
        for (const id of ids) {
          const row = byId[id];
          if (!row || row.blank) continue;
          const title = String(row.displayTitle || row.title || id).replace(/\s+/g, " ").trim();
          if (!title) continue;
          if (query && title.toLowerCase().indexOf(query) < 0) continue;
          fromCatalog.push({ sessionId: id, title, updatedAt: Number(row.updatedAt) || 0 });
        }
        fromCatalog.sort((left, right) => right.updatedAt - left.updatedAt);
        if (fromCatalog.length > 0) return fromCatalog.slice(0, 12);
      } catch {
        /* fall through to the sidebar rows */
      }
      const matched = [];
      const seen = new Set();
      try {
        const rows = document.querySelectorAll("[data-row-key^='session:']");
        for (const row of rows) {
          const key = row.getAttribute("data-row-key") || "";
          const sessionId = key.slice("session:".length);
          if (!sessionId || seen.has(sessionId)) continue;
          const titleNode = row.querySelector(".wnFoaW_title");
          const title = String((titleNode && titleNode.innerText) || row.innerText || "")
            .replace(/\s+/g, " ")
            .trim();
          if (!title) continue;
          if (query && title.toLowerCase().indexOf(query) < 0) continue;
          seen.add(sessionId);
          matched.push({ sessionId, title });
        }
      } catch {
        /* DOM unavailable — no title fallback */
      }
      return matched.slice(0, 12);
    }

    function openToolsHub() {
      try {
        const api = window.__DSH_TOOLS_HUB_UI__;
        if (api && typeof api.open === "function") {
          api.open();
          return true;
        }
      } catch {
        /* fall through */
      }
      return clickFirst(["[data-tools-hub-button]"]);
    }

    /* ------------------------------------------------------------------ */
    /* Palette command model                                               */
    /* ------------------------------------------------------------------ */

    function makeCommands(ctx, tr) {
      const list = [];
      const add = (spec) => list.push(spec);

      add({
        id: "new-session",
        kind: "command",
        icon: "plus",
        label: tr("cmdNew"),
        hint: tr("cmdNewHint"),
        keywords: ["новая сессия", "new session", "new chat", "создать", "диалог", "chat"],
        run: () => newSession(ctx),
      });
      add({
        id: "attach",
        kind: "command",
        icon: "clip",
        label: tr("cmdAttach"),
        hint: tr("cmdAttachHint"),
        keywords: ["файл", "файлы", "attach", "file", "workspace", "рабочая область", "@"],
        when: () => !!document.querySelector("[data-workspace-attach-button]"),
        run: () => clickFirst(["[data-workspace-attach-button]"]),
      });
      add({
        id: "skills",
        kind: "command",
        icon: "sparkles",
        label: tr("cmdSkills"),
        hint: tr("cmdSkillsHint"),
        keywords: ["навык", "навыки", "skills", "skill", "каталог", "catalog"],
        when: () => !!document.querySelector("[data-gkb-skills], .gkb-fab"),
        run: () => clickFirst(["[data-gkb-skills]", ".gkb-fab"]),
      });
      add({
        id: "tools",
        kind: "command",
        icon: "hub",
        label: tr("cmdTools"),
        hint: tr("cmdToolsHint"),
        keywords: ["инструменты", "tools", "kit", "статус", "status"],
        when: () => {
          try {
            return !!(window.__DSH_TOOLS_HUB_UI__ || document.querySelector("[data-tools-hub-button]"));
          } catch {
            return false;
          }
        },
        run: () => openToolsHub(),
      });
      add({
        id: "plugins",
        kind: "command",
        icon: "grid",
        label: tr("cmdPlugins"),
        hint: tr("cmdPluginsHint"),
        keywords: ["плагины", "plugins", "маркетплейс", "market", "marketplace"],
        run: () => {
          const el = document.querySelector("[aria-label='Плагины'], [aria-label='Plugins']") || findByLabel(["плагины", "plugins"]);
          if (!el) return false;
          el.click();
          return true;
        },
      });
      add({
        id: "sidebar",
        kind: "command",
        icon: "panel",
        label: tr("cmdSidebar"),
        hint: tr("cmdSidebarHint"),
        keywords: ["панель", "сайдбар", "sidebar", "свернуть", "развернуть", "toggle"],
        run: () => toggleSidebar(ctx),
      });
      add({
        id: "theme-light",
        kind: "command",
        icon: "sun",
        label: tr("cmdThemeLight"),
        hint: tr("cmdThemeHint"),
        keywords: ["тема", "theme", "светлая", "light"],
        run: () => setTheme(ctx, "light"),
      });
      add({
        id: "theme-dark",
        kind: "command",
        icon: "moon",
        label: tr("cmdThemeDark"),
        hint: tr("cmdThemeHint"),
        keywords: ["тема", "theme", "тёмная", "темная", "dark"],
        run: () => setTheme(ctx, "dark"),
      });
      add({
        id: "theme-system",
        kind: "command",
        icon: "monitor",
        label: tr("cmdThemeSystem"),
        hint: tr("cmdThemeHint"),
        keywords: ["тема", "theme", "система", "system", "auto"],
        run: () => setTheme(ctx, "system"),
      });
      add({
        id: "settings",
        kind: "command",
        icon: "gear",
        label: tr("cmdSettings"),
        hint: tr("cmdSettingsHint"),
        keywords: ["настройки", "settings", "профиль", "модели", "preferences"],
        run: () => openSettings(),
      });
      return list;
    }

    /* ------------------------------------------------------------------ */
    /* Palette store + component                                           */
    /* ------------------------------------------------------------------ */

    const paletteStore = {
      state: { open: false },
      listeners: new Set(),
      get() {
        return this.state;
      },
      subscribe(listener) {
        this.listeners.add(listener);
        return () => {
          this.listeners.delete(listener);
        };
      },
      set(patch) {
        this.state = Object.assign({}, this.state, patch);
        for (const listener of Array.from(this.listeners)) {
          try {
            listener();
          } catch {
            /* a broken subscriber must not block the palette */
          }
        }
      },
    };

    function openPalette() {
      paletteStore.set({ open: true });
    }

    function closePalette() {
      paletteStore.set({ open: false });
    }

    function togglePalette() {
      paletteStore.set({ open: !paletteStore.state.open });
    }

    function Palette({ ctx, t }) {
      const tr = useMemo(() => makeT(t), [t]);
      const snapshot = React.useSyncExternalStore(
        paletteStore.subscribe.bind(paletteStore),
        paletteStore.get.bind(paletteStore),
        paletteStore.get.bind(paletteStore),
      );
      const open = !!snapshot.open;
      const [query, setQuery] = useState("");
      const [index, setIndex] = useState(0);
      const [sessions, setSessions] = useState([]);
      const [searchState, setSearchState] = useState("idle");
      const inputRef = useRef(null);
      const dialogRef = useRef(null);
      const restoreRef = useRef(null);

      /* Reset on open, focus the field, restore focus on close. */
      useEffect(() => {
        if (!open) return undefined;
        try {
          restoreRef.current = document.activeElement;
        } catch {
          restoreRef.current = null;
        }
        setQuery("");
        setIndex(0);
        setSessions([]);
        setSearchState("idle");
        const timer = setTimeout(() => {
          try {
            if (inputRef.current) inputRef.current.focus();
          } catch {
            /* focus is best-effort */
          }
        }, 16);
        return () => {
          clearTimeout(timer);
          const previous = restoreRef.current;
          restoreRef.current = null;
          if (previous && typeof previous.focus === "function") {
            try {
              previous.focus();
            } catch {
              /* ignore */
            }
          }
        };
      }, [open]);

      /* Full-text session search, debounced and cancellable. */
      useEffect(() => {
        if (!open) return undefined;
        const text = query.trim();
        if (text.length === 0) {
          setSessions([]);
          setSearchState("idle");
          return undefined;
        }
        const controller = typeof AbortController === "function" ? new AbortController() : null;
        const sessionsService = service(ctx, "sessions");
        if (!sessionsService || typeof sessionsService.search !== "function") {
          setSessions([]);
          setSearchState("error");
          return undefined;
        }
        setSearchState("loading");
        const timer = setTimeout(() => {
          Promise.resolve()
            .then(() => sessionsService.search(text, controller ? controller.signal : undefined))
            .then((result) => {
              if (controller && controller.signal.aborted) return;
              const payload = result && result.ok === true && result.value ? result.value : result;
              const items = payload && Array.isArray(payload.items) ? payload.items : [];
              setSessions(
                items
                  .filter((item) => item && item.sessionId)
                  .map((item) => ({
                    id: "session:" + item.sessionId,
                    kind: "session",
                    icon: "chat",
                    label: String(item.snippet || item.sessionId).replace(/\s+/g, " ").trim() || String(item.sessionId),
                    hint: tr("openSessionHint"),
                    keywords: "",
                    sessionId: item.sessionId,
                    run: () => openSession(ctx, item.sessionId),
                  })),
              );
              setSearchState("ready");
            })
            .catch(() => {
              if (controller && controller.signal.aborted) return;
              setSessions([]);
              setSearchState("error");
            });
        }, 160);
        return () => {
          clearTimeout(timer);
          if (controller) controller.abort();
        };
      }, [open, query, tr, ctx]);

      const commands = useMemo(
        () =>
          makeCommands(ctx, tr).filter((command) => {
            try {
              return !command.when || command.when();
            } catch {
              return false;
            }
          }),
        [ctx, tr, open],
      );

      const normalized = query.trim().toLowerCase();
      const matched = useMemo(() => {
        if (normalized.length === 0) return commands;
        return commands.filter((command) => {
          const haystack = (command.label + " " + command.hint + " " + command.keywords + " " + command.id).toLowerCase();
          return haystack.indexOf(normalized) >= 0;
        });
      }, [commands, normalized]);

      /* Title matches from the sidebar come first (they work even when the
       * opt-in full-text index is off), then content hits from the search
       * service, deduplicated by session id. */
      const titleMatches = useMemo(() => {
        if (!open || normalized.length === 0) return [];
        return sessionTitleMatches(ctx, normalized).map((entry) => ({
          id: "session:" + entry.sessionId,
          kind: "session",
          icon: "chat",
          label: entry.title,
          hint: tr("openSessionHint"),
          keywords: "",
          sessionId: entry.sessionId,
          run: () => openSession(ctx, entry.sessionId),
        }));
      }, [open, normalized, tr, ctx]);

      const extraSessions = useMemo(() => {
        if (normalized.length === 0) return [];
        const seen = new Set();
        const combined = [];
        for (const item of titleMatches.concat(sessions)) {
          if (!item || seen.has(item.sessionId)) continue;
          seen.add(item.sessionId);
          combined.push(item);
        }
        return combined;
      }, [normalized, titleMatches, sessions]);

      const items = useMemo(
        () => (normalized.length === 0 ? matched.slice() : matched.concat(extraSessions)),
        [matched, extraSessions, normalized],
      );

      useEffect(() => {
        setIndex((current) => (current >= items.length ? 0 : current));
      }, [items.length]);

      const runAt = useCallback(
        (position) => {
          const item = items[position];
          if (!item) return;
          closePalette();
          setTimeout(() => {
            try {
              item.run();
            } catch (error) {
              console.error("[dsh-aurora-shell] command failed:", error);
            }
          }, 0);
        },
        [items],
      );

      const onKeyDown = useCallback(
        (event) => {
          if (event.isComposing) return;
          if (event.key === "ArrowDown") {
            event.preventDefault();
            setIndex((current) => (items.length > 0 ? (current + 1) % items.length : 0));
            return;
          }
          if (event.key === "ArrowUp") {
            event.preventDefault();
            setIndex((current) => (items.length > 0 ? (current - 1 + items.length) % items.length : 0));
            return;
          }
          if (event.key === "Home") {
            event.preventDefault();
            setIndex(0);
            return;
          }
          if (event.key === "End") {
            event.preventDefault();
            setIndex(Math.max(0, items.length - 1));
            return;
          }
          if (event.key === "Enter") {
            event.preventDefault();
            event.stopPropagation();
            runAt(index);
            return;
          }
          if (event.key === "Escape") {
            event.preventDefault();
            event.stopPropagation();
            closePalette();
            return;
          }
          if (event.key === "Tab") {
            const focusables = dialogRef.current
              ? Array.from(dialogRef.current.querySelectorAll("input, button")).filter(
                  (element) => !element.disabled && element.getAttribute("tabindex") !== "-1",
                )
              : [];
            if (focusables.length > 0) {
              event.preventDefault();
              const position = focusables.indexOf(document.activeElement);
              const next = event.shiftKey
                ? position <= 0
                  ? focusables.length - 1
                  : position - 1
                : (position + 1) % focusables.length;
              try {
                focusables[next].focus();
              } catch {
                /* ignore */
              }
            }
          }
        },
        [items, index, runAt],
      );

      if (!open) return null;

      const activeId = items.length > 0 ? "aurora-palette-opt-" + index : undefined;
      const rows = [];
      let cursor = 0;

      const renderOption = (item, position) => {
        const active = position === index;
        return h(
          "button",
          {
            key: item.id,
            type: "button",
            id: "aurora-palette-opt-" + position,
            role: "option",
            "aria-selected": active ? "true" : "false",
            className: "aurora-palette-item",
            "data-active": active ? "true" : "false",
            "data-kind": item.kind,
            tabIndex: -1,
            onMouseEnter: () => setIndex(position),
            onClick: () => runAt(position),
          },
          [
            h(
              "span",
              { key: "icon", className: "aurora-palette-item-icon", "aria-hidden": "true" },
              h(Glyph, { name: item.icon, size: 17 }),
            ),
            h("span", { key: "text", className: "aurora-palette-item-text" }, [
              h("span", { key: "label", className: "aurora-palette-item-label" }, item.label),
              item.hint ? h("span", { key: "hint", className: "aurora-palette-item-hint" }, item.hint) : null,
            ]),
            h(
              "span",
              { key: "enter", className: "aurora-palette-item-enter", "aria-hidden": "true" },
              h(Glyph, { name: "enter", size: 15 }),
            ),
          ],
        );
      };

      if (matched.length > 0) {
        rows.push(
          h("div", { key: "group-actions", className: "aurora-palette-group", role: "presentation" }, tr("groupActions")),
        );
        for (const item of matched) {
          rows.push(renderOption(item, cursor));
          cursor += 1;
        }
      }

      if (normalized.length > 0) {
        rows.push(
          h("div", { key: "group-sessions", className: "aurora-palette-group", role: "presentation" }, tr("groupSessions")),
        );
        if (searchState === "error" && extraSessions.length === 0) {
          rows.push(h("div", { key: "sessions-error", className: "aurora-palette-note", role: "status" }, tr("searchFailed")));
        } else {
          for (const item of extraSessions) {
            rows.push(renderOption(item, cursor));
            cursor += 1;
          }
          if (searchState === "loading") {
            rows.push(h("div", { key: "sessions-loading", className: "aurora-palette-note", role: "status" }, tr("searching")));
          } else if (searchState === "error") {
            rows.push(h("div", { key: "sessions-fallback", className: "aurora-palette-note", role: "status" }, tr("searchFallback")));
          } else if (searchState === "ready" && extraSessions.length === 0) {
            rows.push(h("div", { key: "sessions-empty", className: "aurora-palette-note", role: "status" }, tr("noSessions")));
          }
        }
      }

      /* The empty screen only speaks for a completed search: a running or
       * failed search keeps its own status row visible below the actions. */
      const showEmpty = normalized.length > 0 && matched.length === 0 && extraSessions.length === 0 && searchState === "ready";

      return h(
        "div",
        {
          className: "aurora-palette-layer",
          "data-aurora-palette-layer": "1",
          onMouseDown: (event) => {
            if (event.target === event.currentTarget) closePalette();
          },
        },
        h(
          "div",
          {
            ref: dialogRef,
            className: "aurora-palette",
            role: "dialog",
            "aria-modal": "true",
            "aria-label": tr("paletteTitle"),
            "data-aurora-palette": "1",
            onKeyDown,
          },
          [
            h("div", { key: "search", className: "aurora-palette-search" }, [
              h("span", { key: "icon", className: "aurora-palette-search-icon", "aria-hidden": "true" }, h(Glyph, { name: "search", size: 18 })),
              h("input", {
                key: "input",
                ref: inputRef,
                className: "aurora-palette-input",
                type: "text",
                value: query,
                placeholder: tr("searchPlaceholder"),
                "aria-label": tr("searchLabel"),
                role: "combobox",
                "aria-expanded": "true",
                "aria-controls": "aurora-palette-listbox",
                "aria-activedescendant": activeId,
                "aria-autocomplete": "list",
                autoComplete: "off",
                spellCheck: false,
                onChange: (event) => {
                  setQuery(event.target.value);
                  setIndex(0);
                },
              }),
              h(
                "button",
                {
                  key: "close",
                  type: "button",
                  className: "aurora-palette-esc",
                  "aria-label": tr("close"),
                  title: tr("close"),
                  onClick: closePalette,
                },
                h("kbd", null, "Esc"),
              ),
            ]),
            h(
              "div",
              {
                key: "list",
                id: "aurora-palette-listbox",
                className: "aurora-palette-body",
                role: "listbox",
                "aria-label": tr("paletteTitle"),
                "aria-activedescendant": activeId,
              },
              showEmpty
                ? h("div", { className: "aurora-palette-empty", role: "status" }, tr("empty"))
                : rows.length > 0
                  ? rows
                  : h("div", { className: "aurora-palette-note", role: "status" }, tr("hintSessions")),
            ),
            normalized.length === 0 && rows.length > 0
              ? h("div", { key: "hint", className: "aurora-palette-note aurora-palette-note--hint" }, tr("hintSessions"))
              : null,
            h("div", { key: "foot", className: "aurora-palette-foot" }, [
              h("span", { key: "brand", className: "aurora-palette-brand" }, [
                h(Glyph, { key: "dot", name: "sparkles", size: 12 }),
                "Aurora",
              ]),
              h("span", { key: "keys", className: "aurora-palette-keys" }, tr("hintKeys")),
            ]),
          ],
        ),
      );
    }

    function CommandsButton({ t, variant }) {
      const tr = useMemo(() => makeT(t), [t]);
      const label = tr("commands");
      const aria = tr("commandsAria") + " (" + shortcutText() + ")";
      return h(
        "button",
        {
          type: "button",
          className: "aurora-cmd" + (variant === "hero" ? " aurora-cmd--hero" : ""),
          "data-aurora-commands": variant || "header",
          "aria-label": aria,
          title: aria,
          onClick: () => openPalette(),
        },
        [
          h("span", { key: "icon", className: "aurora-cmd-icon", "aria-hidden": "true" }, h(Glyph, { name: "search", size: variant === "hero" ? 16 : 15 })),
          h("span", { key: "label", className: "aurora-cmd-label" }, label),
          h("kbd", { key: "kbd", className: "aurora-cmd-kbd" }, shortcutText()),
        ],
      );
    }

    /* ------------------------------------------------------------------ */
    /* Styles: AURORA tokens over the DSH theme tokens.                    */
    /* ------------------------------------------------------------------ */

    const CSS = `
/* ---------- Aurora tokens ---------- */
html[data-aurora="on"] {
  --aurora-accent: #0b6b5c;
  --aurora-accent-ink: #ffffff;
  --aurora-accent-soft: color-mix(in oklab, #0b6b5c 10%, transparent);
  --aurora-accent-line: color-mix(in oklab, #0b6b5c 30%, transparent);
  --aurora-seg-track: color-mix(in oklab, #0f1115 6%, transparent);
  --aurora-seg-track-line: color-mix(in oklab, #0f1115 9%, transparent);
  --aurora-seg-thumb: #ffffff;
  --aurora-seg-thumb-line: color-mix(in oklab, #0f1115 10%, transparent);
  --aurora-seg-ink: #0b6b5c;
  --aurora-card: #ffffff;
  --aurora-shadow-sm: 0 1px 2px rgba(15, 23, 20, 0.05);
  --aurora-shadow-md: 0 1px 2px rgba(15, 23, 20, 0.05), 0 14px 34px -22px rgba(15, 23, 20, 0.32);
  --aurora-shadow-lg: 0 28px 72px -28px rgba(8, 24, 20, 0.5);
  --aurora-ease: cubic-bezier(0.2, 0.8, 0.2, 1);
  --aurora-dur: 180ms;
}
html[data-aurora="on"][data-aurora-theme="dark"] {
  --aurora-accent: #4fd1b5;
  --aurora-accent-ink: #04211b;
  --aurora-accent-soft: color-mix(in oklab, #4fd1b5 14%, transparent);
  --aurora-accent-line: color-mix(in oklab, #4fd1b5 36%, transparent);
  --aurora-seg-track: rgba(255, 255, 255, 0.07);
  --aurora-seg-track-line: rgba(255, 255, 255, 0.10);
  --aurora-seg-thumb: #34353b;
  --aurora-seg-thumb-line: rgba(255, 255, 255, 0.14);
  --aurora-seg-ink: #4fd1b5;
  --aurora-card: #1d1d1f;
  --aurora-shadow-sm: 0 1px 2px rgba(0, 0, 0, 0.35);
  --aurora-shadow-md: 0 1px 2px rgba(0, 0, 0, 0.35), 0 16px 38px -22px rgba(0, 0, 0, 0.7);
  --aurora-shadow-lg: 0 28px 72px -24px rgba(0, 0, 0, 0.8);
}

/* ---------- Right dock + Session panel removed ---------- */
html[data-aurora="on"][data-aurora-rightbar="off"] [data-rightbar-col],
html[data-aurora="on"][data-aurora-rightbar="off"] [data-sidebar-right-panel],
html[data-aurora="on"][data-aurora-rightbar="off"] [data-sidebar-right-expand],
html[data-aurora="on"][data-aurora-rightbar="off"] [data-sidebar-right-session] {
  display: none !important;
}
html[data-aurora="on"][data-aurora-session-panel="off"] [data-session-panel],
html[data-aurora="on"][data-aurora-session-panel="off"] [data-session-panel-probe],
html[data-aurora="on"][data-aurora-session-panel="off"] [data-session-panel-toggle],
html[data-aurora="on"][data-aurora-session-panel="off"] [data-chat-aside] {
  display: none !important;
}

/* ---------- File preview: the dock returns as a temporary drawer ---------- */
/*
 * A click on a chat file link makes DSH open its right dock with a document
 * preview. Aurora keeps the chat full width and shows that dock as an overlay
 * drawer: the layout row stays «sidebar | chat | 0», the dock column is fixed
 * to the right edge, and the preview keeps all of its native controls.
 */
html[data-aurora="on"][data-aurora-rightbar="off"][data-aurora-preview="on"] :has(> [data-rightbar-col]) {
  grid-template-columns: auto minmax(0, 1fr) 0px !important;
}
/*
 * Windows desktop draws its caption and the minimise/maximise/close controls
 * over the top ~40–42 px of the window (html[data-windows-titlebar] plus the
 * --dsh-windows-titlebar-height variable DSH publishes). The drawer and the
 * Aurora bar must start below that strip — otherwise the native controls sit
 * on top of our Close button and it cannot be clicked.
 */
html[data-aurora="on"] {
  --aurora-titlebar-top: 0px;
}
html[data-aurora="on"][data-windows-titlebar]:not([data-fullscreen]) {
  --aurora-titlebar-top: var(--dsh-windows-titlebar-height, 0px);
}
html[data-aurora="on"][data-aurora-rightbar="off"][data-aurora-preview="on"] [data-rightbar-col] {
  display: block !important;
  position: fixed !important;
  top: var(--aurora-titlebar-top, 0px);
  right: 0;
  bottom: 0;
  width: min(820px, 94vw) !important;
  /* Below DSH's overlay layer (z-index 20) so the palette and menus open above the drawer. */
  z-index: 15 !important;
  background: var(--dsw-alias-bg-base);
  border-left: 1px solid var(--dsw-alias-border-l1);
  box-shadow: var(--aurora-shadow-lg);
}
html[data-aurora="on"][data-aurora-rightbar="off"][data-aurora-preview="on"] [data-rightbar-col]::before {
  content: "";
  position: fixed;
  inset: 0;
  z-index: -1;
  background: rgba(8, 16, 13, 0.36);
  -webkit-backdrop-filter: blur(2px);
  backdrop-filter: blur(2px);
  animation: aurora-preview-fade var(--aurora-dur) var(--aurora-ease);
}
html[data-aurora="on"][data-aurora-rightbar="off"][data-aurora-preview="on"] [data-sidebar-right-session] {
  display: block !important;
  height: 100% !important;
  padding-top: 48px !important;
  box-sizing: border-box !important;
  animation: aurora-preview-in 220ms var(--aurora-ease);
}
html[data-aurora="on"][data-aurora-rightbar="off"][data-aurora-preview="on"] [data-sidebar-right-panel] {
  display: flex !important;
  width: 100% !important;
  max-width: 100% !important;
  height: 100% !important;
  --dsh-sidebar-right-panel-width: 100% !important;
}
/* The dock's tab strip (tabs, +, split, fullscreen, collapse) is replaced by the
 * single-file Aurora bar: one file at a time, one obvious Close button. */
html[data-aurora="on"][data-aurora-rightbar="off"][data-aurora-preview="on"] [data-rightbar-col] :is(.qBtc6G_tabHostHeader, [data-dockkit-strip], [role="tablist"]) {
  display: none !important;
}
html[data-aurora="on"][data-aurora-rightbar="off"][data-aurora-preview="on"] .an3WzG_widthHandle,
html[data-aurora="on"][data-aurora-rightbar="off"][data-aurora-preview="on"] [data-rightbar-col] [class*="resize"],
html[data-aurora="on"][data-aurora-rightbar="off"][data-aurora-preview="on"] .gkb-fab {
  display: none !important;
}
html[data-aurora="on"] .aurora-preview-bar {
  position: fixed;
  top: var(--aurora-titlebar-top, 0px);
  right: 0;
  width: min(820px, 94vw);
  height: 48px;
  z-index: 16;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 0 10px 0 14px;
  box-sizing: border-box;
  background: var(--dsw-alias-bg-base);
  border-left: 1px solid var(--dsw-alias-border-l1);
  border-bottom: 1px solid var(--dsw-alias-border-l1);
  color: var(--dsw-alias-label-primary);
  font-family: inherit;
  animation: aurora-preview-fade var(--aurora-dur) var(--aurora-ease);
}
html[data-aurora="on"] .aurora-preview-bar-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 30px;
  height: 30px;
  flex: none;
  border-radius: 9px;
  background: var(--aurora-accent-soft);
  color: var(--aurora-accent);
}
html[data-aurora="on"] .aurora-preview-bar-text {
  min-width: 0;
  flex: 1 1 auto;
  display: flex;
  flex-direction: column;
  gap: 0;
  line-height: 1.25;
}
html[data-aurora="on"] .aurora-preview-bar-name {
  font-size: 13.5px;
  font-weight: 650;
  letter-spacing: -0.01em;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
html[data-aurora="on"] .aurora-preview-bar-meta {
  font-size: 11px;
  font-weight: 500;
  color: var(--dsw-alias-label-secondary);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
html[data-aurora="on"] .aurora-preview-bar-esc {
  flex: none;
  font-family: inherit;
  font-size: 11px;
  font-weight: 600;
  color: var(--dsw-alias-label-secondary);
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: 6px;
  padding: 2px 7px;
  line-height: 1.4;
}
html[data-aurora="on"] .aurora-preview-close {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  height: 34px;
  padding: 0 13px;
  flex: none;
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: 10px;
  background: var(--dsw-alias-bg-base);
  color: var(--dsw-alias-label-primary);
  font: inherit;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
  transition: background var(--aurora-dur) var(--aurora-ease), border-color var(--aurora-dur) var(--aurora-ease), color var(--aurora-dur) var(--aurora-ease);
}
html[data-aurora="on"] .aurora-preview-close:hover {
  background: var(--aurora-accent-soft);
  border-color: var(--aurora-accent-line);
  color: var(--aurora-accent);
}
html[data-aurora="on"] .aurora-preview-close:active {
  transform: translateY(1px);
}
html[data-aurora="on"] .aurora-preview-close svg {
  display: block;
  flex: none;
}
@media (max-width: 560px) {
  html[data-aurora="on"] .aurora-preview-bar-esc {
    display: none;
  }
  html[data-aurora="on"] .aurora-preview-close {
    padding: 0 11px;
  }
}
@media (max-width: 420px) {
  html[data-aurora="on"] .aurora-preview-bar-meta {
    display: none;
  }
}
@keyframes aurora-preview-in {
  from { opacity: 0; transform: translateX(24px); }
  to { opacity: 1; transform: none; }
}
@keyframes aurora-preview-fade {
  from { opacity: 0; }
  to { opacity: 1; }
}

/* ---------- Focus: always visible ---------- */
html[data-aurora="on"] :is(button, a, [role="button"], [role="option"], [role="menuitem"], select, summary):not(.aurora-palette-input):focus-visible {
  outline: 2px solid var(--aurora-accent) !important;
  outline-offset: 2px !important;
  border-radius: 8px;
}
html[data-aurora="on"] .aurora-palette-input:focus-visible {
  outline: none !important;
}

/* ---------- Sidebar ---------- */
html[data-aurora="on"] [class*="_sidebarCol"] {
  border-right: 1px solid var(--dsw-alias-border-l1);
}
html[data-aurora="on"] .wtg9ga_root {
  background: var(--dsw-specific-sidebar-fill);
}
html[data-aurora="on"] .wtg9ga_newSessionRow {
  margin-bottom: 10px !important;
}
html[data-aurora="on"] .wtg9ga_newSession {
  height: 40px !important;
  border-radius: 12px !important;
  border: 1px solid transparent !important;
  background: var(--aurora-accent) !important;
  color: var(--aurora-accent-ink) !important;
  font-weight: 600 !important;
  font-size: 13.5px !important;
  box-shadow: 0 12px 24px -18px var(--aurora-accent) !important;
  transition: filter var(--aurora-dur) var(--aurora-ease), transform var(--aurora-dur) var(--aurora-ease) !important;
}
html[data-aurora="on"] .wtg9ga_newSession:hover {
  filter: brightness(1.07);
}
html[data-aurora="on"] .wtg9ga_newSession:active {
  transform: translateY(1px);
}
html[data-aurora="on"] .wtg9ga_newSession kbd,
html[data-aurora="on"] .wtg9ga_newSession [class*="kbd"],
html[data-aurora="on"] .wtg9ga_newSession [class*="shortcut"] {
  color: inherit !important;
  opacity: 0.72 !important;
  background: transparent !important;
  border-color: transparent !important;
}
html[data-aurora="on"] .wtg9ga_panelList {
  gap: 2px;
  margin-bottom: 10px;
}
html[data-aurora="on"] .wtg9ga_panelRow {
  height: 34px !important;
  border-radius: 10px !important;
  font-size: 13px;
  font-weight: 500;
}
html[data-aurora="on"] .wtg9ga_panelList::before {
  content: "Инструменты";
  text-transform: uppercase;
  letter-spacing: 0.09em;
  font-size: 10px;
  font-weight: 650;
  opacity: 0.6;
  padding: 4px 12px 2px;
}
html[data-aurora="on"] .wtg9ga_panelRow:hover {
  background: color-mix(in oklab, currentColor 6%, transparent) !important;
}
html[data-aurora="on"] .wtg9ga_iconButton,
html[data-aurora="on"] .wtg9ga_toggle {
  border-radius: 9px;
}
html[data-aurora="on"] .GAkraW_sectionHeader {
  font-size: 10.5px;
  font-weight: 650;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--dsw-alias-label-secondary);
  border-bottom: 1px solid var(--dsw-alias-border-l1) !important;
  padding-bottom: 6px;
}
html[data-aurora="on"] .GAkraW_iconButton,
html[data-aurora="on"] .GAkraW_searchButton {
  border-radius: 9px;
}
html[data-aurora="on"] .GAkraW_searchButton:hover,
html[data-aurora="on"] .GAkraW_iconButton:hover {
  background: color-mix(in oklab, currentColor 6%, transparent);
}
html[data-aurora="on"] ._4X0SsW_row {
  border-radius: 10px;
}
html[data-aurora="on"] .wnFoaW_projectRow {
  height: 36px !important;
  border-radius: 10px !important;
  padding-left: 8px !important;
}
html[data-aurora="on"] .wnFoaW_projectRow:hover {
  background: color-mix(in oklab, currentColor 5%, transparent) !important;
}
html[data-aurora="on"] .wnFoaW_sessionRow {
  height: 34px !important;
  border-radius: 10px !important;
  margin: 1px 2px !important;
  padding-left: 8px !important;
  transition: background var(--aurora-dur) var(--aurora-ease), box-shadow var(--aurora-dur) var(--aurora-ease);
}
html[data-aurora="on"] .wnFoaW_sessionRow:hover {
  background: color-mix(in oklab, currentColor 6%, transparent) !important;
}
html[data-aurora="on"] .wnFoaW_sessionRow.wnFoaW_selected {
  background: var(--aurora-accent-soft) !important;
  box-shadow: inset 2px 0 0 var(--aurora-accent) !important;
}
html[data-aurora="on"] .wnFoaW_sessionRow.wnFoaW_selected .wnFoaW_title {
  color: var(--dsw-alias-label-primary);
  font-weight: 600;
}
html[data-aurora="on"] .wnFoaW_title {
  font-size: 13px;
}
html[data-aurora="on"] .wnFoaW_time {
  font-size: 11px;
  font-variant-numeric: tabular-nums;
  opacity: 0.72;
}
html[data-aurora="on"] .wtg9ga_footArea [data-gkb-tiles] {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
/* Collapsed rail (768–1024): the kit tiles and the group label cannot fit in
 * 56px and would clip, so they stay hidden until the sidebar is expanded. */
html[data-aurora="on"] [data-sidebar-collapsed] [data-gkb-tiles] {
  display: none !important;
}
html[data-aurora="on"] [data-sidebar-collapsed] .wtg9ga_panelList::before {
  display: none !important;
}
html[data-aurora="on"] .wtg9ga_footArea .tl-tile,
html[data-aurora="on"] .wtg9ga_footArea [data-gkb-balance],
html[data-aurora="on"] .wtg9ga_footArea [data-gkb-spend] {
  border-radius: 12px !important;
  transition: border-color var(--aurora-dur) var(--aurora-ease), background var(--aurora-dur) var(--aurora-ease);
}
html[data-aurora="on"] .wtg9ga_footArea .tl-tile:hover,
html[data-aurora="on"] .wtg9ga_footArea [data-gkb-balance]:hover {
  border-color: var(--aurora-accent-line) !important;
}

/* ---------- Conversation header ---------- */
html[data-aurora="on"] .an3WzG_header {
  background: color-mix(in srgb, var(--dsw-alias-bg-base) 88%, transparent);
  -webkit-backdrop-filter: blur(12px);
  backdrop-filter: blur(12px);
  border-bottom: 1px solid var(--dsw-alias-border-l1);
}
html[data-aurora="on"] .an3WzG_titleRow {
  align-items: center;
  gap: 10px;
}
html[data-aurora="on"] .an3WzG_crumb {
  font-size: 14.5px;
  font-weight: 650;
  letter-spacing: -0.01em;
}
html[data-aurora="on"] .an3WzG_headerActions {
  margin-left: 2px;
}
html[data-aurora="on"] .an3WzG_headerActions .dscfja_label,
html[data-aurora="on"] .an3WzG_headerActions [class*="label"] {
  font-size: 11.5px;
  font-weight: 550;
  color: var(--dsw-alias-label-secondary);
  background: color-mix(in oklab, currentColor 5%, transparent);
  padding: 2px 8px;
  border-radius: 999px;
}
html[data-aurora="on"] .an3WzG_headerUtilities {
  align-items: center;
  gap: 4px;
}
html[data-aurora="on"] .an3WzG_headerUtilities button {
  height: 32px;
  min-width: 32px;
  border-radius: 9px;
}
/*
 * View switcher: the three views sit in a segmented pill, «⋯» sits next to it.
 * DSH ships underline tabs with negative hit margins (margin: -10px -10px 0,
 * --dsh-tab-hit-inline: 10px); those must be reset before the tabs can sit in
 * a segmented track. The row itself must stay full width: DSH measures it and
 * collapses views into «⋯» as soon as the row looks narrow (fit-content would
 * hide «Траектория» and «Статистика»).
 */
html[data-aurora="on"] .an3WzG_tabs {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  width: 100%;
  margin-top: 6px;
  padding: 0;
}
html[data-aurora="on"] .an3WzG_viewTabs {
  display: inline-flex;
  align-items: center;
  flex-wrap: nowrap;
  gap: 2px;
  min-height: 0;
  padding: 3px;
  border-radius: 12px;
  background: var(--aurora-seg-track);
  box-shadow: inset 0 0 0 1px var(--aurora-seg-track-line);
}
html[data-aurora="on"] .an3WzG_tab {
  height: 30px;
  min-height: 30px;
  margin: 0 !important;
  padding: 0 14px !important;
  border: none !important;
  border-radius: 9px;
  font-size: 13px;
  font-weight: 500;
  line-height: 1;
  color: var(--dsw-alias-label-secondary);
  background: transparent;
  transition: background var(--aurora-dur) var(--aurora-ease), color var(--aurora-dur) var(--aurora-ease), box-shadow var(--aurora-dur) var(--aurora-ease);
}
html[data-aurora="on"] .an3WzG_tab::after {
  display: none !important;
}
html[data-aurora="on"] .an3WzG_tab:hover {
  color: var(--dsw-alias-label-primary);
  background: color-mix(in oklab, var(--dsw-alias-label-primary) 7%, transparent);
}
html[data-aurora="on"] .an3WzG_tab:active {
  transform: translateY(0.5px);
}
html[data-aurora="on"] .an3WzG_tabActive,
html[data-aurora="on"] .an3WzG_tabActive:hover {
  background: var(--aurora-seg-thumb) !important;
  color: var(--aurora-seg-ink) !important;
  font-weight: 650;
  box-shadow: var(--aurora-shadow-sm), 0 0 0 1px var(--aurora-seg-thumb-line);
}
html[data-aurora="on"] .an3WzG_viewsMoreAnchor {
  flex: 0 0 auto;
  display: inline-flex;
  margin-left: 0;
}
html[data-aurora="on"] .an3WzG_viewsMore {
  width: 36px;
  height: 36px;
  min-height: 36px;
  margin-top: 0;
  padding: 0;
  border: none;
  border-radius: 12px;
  background: var(--aurora-seg-track);
  box-shadow: inset 0 0 0 1px var(--aurora-seg-track-line);
  color: var(--dsw-alias-label-secondary);
  transition: background var(--aurora-dur) var(--aurora-ease), color var(--aurora-dur) var(--aurora-ease), box-shadow var(--aurora-dur) var(--aurora-ease);
}
html[data-aurora="on"] .an3WzG_viewsMore:hover {
  color: var(--dsw-alias-label-primary);
  background: var(--aurora-accent-soft);
  box-shadow: inset 0 0 0 1px var(--aurora-accent-line);
}
html[data-aurora="on"] .an3WzG_viewsMoreActive {
  color: var(--aurora-seg-ink);
  background: var(--aurora-seg-thumb);
  box-shadow: var(--aurora-shadow-sm), inset 0 0 0 1px var(--aurora-seg-thumb-line);
}

/* ---------- Aurora command trigger ---------- */
html[data-aurora="on"] .aurora-cmd {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 32px;
  padding: 0 10px;
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: 10px;
  background: var(--dsw-alias-bg-base);
  color: var(--dsw-alias-label-secondary);
  font: inherit;
  font-size: 12.5px;
  font-weight: 500;
  cursor: pointer;
  transition: border-color var(--aurora-dur) var(--aurora-ease), color var(--aurora-dur) var(--aurora-ease), background var(--aurora-dur) var(--aurora-ease);
}
html[data-aurora="on"] .aurora-cmd:hover {
  color: var(--dsw-alias-label-primary);
  border-color: var(--aurora-accent-line);
  background: var(--aurora-accent-soft);
}
html[data-aurora="on"] .aurora-cmd-icon {
  display: inline-flex;
  color: var(--aurora-accent);
}
html[data-aurora="on"] .aurora-cmd-kbd {
  font: inherit;
  font-size: 10.5px;
  line-height: 1;
  padding: 3px 5px;
  border-radius: 5px;
  border: 1px solid var(--dsw-alias-border-l1);
  background: color-mix(in oklab, currentColor 5%, transparent);
  font-variant-numeric: tabular-nums;
}
html[data-aurora="on"] .aurora-cmd--hero {
  height: 32px;
  font-size: 12.5px;
  background: var(--dsw-alias-bg-base);
}

/* ---------- Hero (new session) ---------- */
html[data-aurora="on"] .an3WzG_composerHero {
  max-width: 840px;
  gap: 12px;
}
html[data-aurora="on"] .WOwLGG_root {
  gap: 10px;
}
html[data-aurora="on"] .WOwLGG_headline {
  align-items: center;
  gap: 12px;
}
html[data-aurora="on"] .WOwLGG_titleGroup {
  font-size: 26px;
  font-weight: 650;
  letter-spacing: -0.02em;
  line-height: 1.2;
}
html[data-aurora="on"] .WOwLGG_previewBadge {
  font-size: 11px;
  font-weight: 600;
  padding: 3px 8px;
  border-radius: 999px;
  background: var(--aurora-accent-soft);
  color: var(--aurora-accent);
  border: 1px solid var(--aurora-accent-line);
}
html[data-aurora="on"] .an3WzG_heroWorkspaceRow {
  gap: 8px;
  padding: 4px 0 2px;
}
html[data-aurora="on"] .WOwLGG_workspace {
  height: 32px;
  border-radius: 10px;
  padding: 0 10px;
  border: 1px solid var(--dsw-alias-border-l1);
  background: var(--dsw-alias-bg-base);
  font-size: 13px;
  transition: border-color var(--aurora-dur) var(--aurora-ease), background var(--aurora-dur) var(--aurora-ease);
}
html[data-aurora="on"] .WOwLGG_workspace:hover {
  border-color: var(--aurora-accent-line);
  background: var(--aurora-accent-soft);
}
html[data-aurora="on"] .an3WzG_heroOptions {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin-left: auto;
}

/* ---------- Composer ---------- */
html[data-aurora="on"] .GRgSLq_root {
  padding-bottom: 8px;
}
html[data-aurora="on"] .GRgSLq_card {
  border-radius: 18px !important;
  border: 1px solid var(--dsw-alias-border-l2) !important;
  background: var(--dsw-alias-bg-base) !important;
  box-shadow: var(--aurora-shadow-md) !important;
  transition: border-color var(--aurora-dur) var(--aurora-ease), box-shadow var(--aurora-dur) var(--aurora-ease);
}
html[data-aurora="on"] .GRgSLq_card:focus-within {
  border-color: var(--aurora-accent-line) !important;
  box-shadow: 0 0 0 3px var(--aurora-accent-soft), var(--aurora-shadow-md) !important;
}
html[data-aurora="on"] .GRgSLq_root.GRgSLq_hero .GRgSLq_card {
  box-shadow: var(--aurora-shadow-md) !important;
}
html[data-aurora="on"] .GRgSLq_input {
  font-size: 14.5px;
  line-height: 1.6;
}
html[data-aurora="on"] .GRgSLq_placeholder {
  color: var(--dsw-alias-label-secondary);
  opacity: 0.9;
}
html[data-aurora="on"] .GRgSLq_row {
  gap: 8px;
  padding: 8px 8px 8px 10px;
}
html[data-aurora="on"] .GRgSLq_add {
  width: 34px;
  height: 34px;
  border-radius: 10px;
  border: 1px solid var(--dsw-alias-border-l1);
  background: color-mix(in oklab, currentColor 4%, transparent);
  transition: border-color var(--aurora-dur) var(--aurora-ease), background var(--aurora-dur) var(--aurora-ease), color var(--aurora-dur) var(--aurora-ease);
}
html[data-aurora="on"] .GRgSLq_add:hover {
  border-color: var(--aurora-accent-line);
  background: var(--aurora-accent-soft);
  color: var(--aurora-accent);
}
html[data-aurora="on"] .GRgSLq_tools,
html[data-aurora="on"] .GRgSLq_trailing {
  gap: 4px;
  align-items: center;
}
html[data-aurora="on"] .GRgSLq_row :is(._86kJGG_trigger, ._9r0rkG_trigger, .fD5ZVa_trigger, .wsa-cbtn, .kithub-cbtn) {
  height: 32px;
  border-radius: 9px;
  padding: 0 8px;
  font-size: 12.5px;
  color: var(--dsw-alias-label-secondary);
  transition: background var(--aurora-dur) var(--aurora-ease), color var(--aurora-dur) var(--aurora-ease);
}
html[data-aurora="on"] .GRgSLq_row :is(._86kJGG_trigger, ._9r0rkG_trigger, .fD5ZVa_trigger, .wsa-cbtn, .kithub-cbtn):hover {
  background: color-mix(in oklab, currentColor 6%, transparent);
  color: var(--dsw-alias-label-primary);
}
html[data-aurora="on"] .GRgSLq_primary {
  width: 34px;
  height: 34px;
  border-radius: 999px !important;
  background: var(--aurora-accent) !important;
  color: var(--aurora-accent-ink) !important;
  box-shadow: 0 10px 20px -12px var(--aurora-accent);
  transition: transform var(--aurora-dur) var(--aurora-ease), filter var(--aurora-dur) var(--aurora-ease);
}
html[data-aurora="on"] .GRgSLq_primary:hover {
  filter: brightness(1.08);
}
html[data-aurora="on"] .GRgSLq_primary:active {
  transform: scale(0.96);
}
html[data-aurora="on"] .GRgSLq_primary:disabled {
  opacity: 0.45;
  box-shadow: none;
  filter: grayscale(0.4);
}
html[data-aurora="on"] .GRgSLq_dock {
  gap: 6px;
  padding-top: 2px;
}
html[data-aurora="on"] .hNGZaa_pill {
  font-size: 11px;
  padding: 2px 8px;
  border-radius: 999px;
  border: 1px solid var(--dsw-alias-border-l1);
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  font-variant-numeric: tabular-nums;
}

/* ---------- Chat ---------- */
html[data-aurora="on"] [data-conversation-scroll] {
  background: var(--dsw-alias-bg-base);
}
html[data-aurora="on"] .GRA1Wq_markdown,
html[data-aurora="on"] .WnIAvG_root {
  font-size: 14.5px;
  line-height: 1.68;
  letter-spacing: 0.004em;
}
html[data-aurora="on"] .GRA1Wq_markdown > :first-child {
  margin-top: 0;
}
html[data-aurora="on"] .GRA1Wq_markdown h1 {
  font-size: 22px;
  line-height: 1.25;
  letter-spacing: -0.02em;
  font-weight: 650;
  margin: 24px 0 10px;
}
html[data-aurora="on"] .GRA1Wq_markdown h2 {
  font-size: 18px;
  line-height: 1.3;
  letter-spacing: -0.015em;
  font-weight: 650;
  margin: 22px 0 8px;
}
html[data-aurora="on"] .GRA1Wq_markdown h3 {
  font-size: 15.5px;
  font-weight: 650;
  margin: 18px 0 6px;
}
html[data-aurora="on"] .GRA1Wq_markdown p {
  margin: 0 0 12px;
}
html[data-aurora="on"] .GRA1Wq_markdown :is(ul, ol) {
  margin: 0 0 12px;
  padding-left: 22px;
}
html[data-aurora="on"] .GRA1Wq_markdown li {
  margin: 4px 0;
}
html[data-aurora="on"] .GRA1Wq_markdown a,
html[data-aurora="on"] .WnIAvG_root a {
  color: var(--aurora-accent);
  text-decoration: underline;
  text-underline-offset: 2px;
}
html[data-aurora="on"] .GRA1Wq_markdown code {
  font-size: 0.92em;
  padding: 2px 6px;
  border-radius: 6px;
  background: color-mix(in oklab, currentColor 6%, transparent);
}
html[data-aurora="on"] .GRA1Wq_markdown pre {
  border-radius: 12px;
  border: 1px solid var(--dsw-alias-border-l1);
  background: color-mix(in oklab, currentColor 4%, transparent);
  padding: 12px 14px;
  overflow: auto;
}
html[data-aurora="on"] .GRA1Wq_markdown pre code {
  background: transparent;
  padding: 0;
}
html[data-aurora="on"] .GRA1Wq_markdown blockquote {
  margin: 12px 0;
  padding: 4px 0 4px 14px;
  border-left: 2px solid var(--aurora-accent);
  color: var(--dsw-alias-label-secondary);
}
html[data-aurora="on"] .GRA1Wq_markdown hr {
  border: none;
  border-top: 1px solid var(--dsw-alias-border-l1);
  margin: 20px 0;
}
html[data-aurora="on"] .LOmM4q_userStack {
  margin: 12px 0;
}
html[data-aurora="on"] ._0b_jRq_bubble {
  background: var(--aurora-accent-soft) !important;
  border: 1px solid var(--aurora-accent-line);
  border-radius: 16px 16px 4px 16px !important;
  padding: 8px 14px;
  font-size: 14.5px;
  line-height: 1.55;
}
html[data-aurora="on"] .xMeOpW_root {
  margin-bottom: 14px;
}
html[data-aurora="on"] .BE0jCW_root {
  border-radius: 12px;
}
html[data-aurora="on"] .BE0jCW_title {
  font-size: 12.5px;
  color: var(--dsw-alias-label-secondary);
  border-radius: 8px;
  transition: background var(--aurora-dur) var(--aurora-ease), color var(--aurora-dur) var(--aurora-ease);
}
html[data-aurora="on"] .BE0jCW_title:hover {
  background: color-mix(in oklab, currentColor 5%, transparent);
  color: var(--dsw-alias-label-primary);
}
html[data-aurora="on"] .hKdVjq_root {
  border-radius: 10px;
  border: 1px solid transparent;
  transition: background var(--aurora-dur) var(--aurora-ease);
}
html[data-aurora="on"] .hKdVjq_root:hover {
  background: color-mix(in oklab, currentColor 3%, transparent);
}
html[data-aurora="on"] .n-Yh7q_error {
  background: color-mix(in oklab, var(--dsw-alias-state-error-primary) 7%, transparent);
  border-radius: 12px;
  padding: 10px 14px;
  border-left: 2px solid var(--dsw-alias-state-error-primary);
}
html[data-aurora="on"] ._1KfHza_action,
html[data-aurora="on"] .Hyy-Wa_action {
  border-radius: 8px;
}
html[data-aurora="on"] .hKdVjq_fileLink {
  color: var(--aurora-accent);
}

/* ---------- Dialogs ---------- */
html[data-aurora="on"] [class*="TLFO4W_dialog"] {
  border-radius: 18px !important;
  border: 1px solid var(--dsw-alias-border-l1) !important;
  box-shadow: var(--aurora-shadow-lg) !important;
}
html[data-aurora="on"] [class*="YND1Ca_mask"] {
  background: color-mix(in srgb, #08120f 44%, transparent) !important;
  -webkit-backdrop-filter: blur(4px);
  backdrop-filter: blur(4px);
}

/* ---------- Command palette ---------- */
html[data-aurora="on"] .aurora-palette-layer {
  position: fixed;
  inset: 0;
  z-index: 9500;
  display: flex;
  align-items: flex-start;
  justify-content: center;
  padding: 10vh 16px 24px;
  background: color-mix(in srgb, #06100d 40%, transparent);
  -webkit-backdrop-filter: blur(6px);
  backdrop-filter: blur(6px);
  animation: aurora-fade 160ms var(--aurora-ease);
}
html[data-aurora="on"] .aurora-palette {
  width: min(680px, 100%);
  max-height: min(72vh, 640px);
  display: flex;
  flex-direction: column;
  overflow: hidden;
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: 18px;
  background: var(--aurora-card);
  color: var(--dsw-alias-label-primary);
  box-shadow: var(--aurora-shadow-lg);
  animation: aurora-rise 180ms var(--aurora-ease);
}
html[data-aurora="on"] .aurora-palette-search {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 14px 16px;
  border-bottom: 1px solid var(--dsw-alias-border-l1);
}
html[data-aurora="on"] .aurora-palette-search-icon {
  display: inline-flex;
  flex: none;
  color: var(--aurora-accent);
}
html[data-aurora="on"] .aurora-palette-input {
  flex: 1 1 auto;
  min-width: 0;
  border: none !important;
  background: transparent !important;
  color: var(--dsw-alias-label-primary);
  font: inherit;
  font-size: 16px;
  line-height: 1.4;
  padding: 2px 0;
  box-shadow: none !important;
}
html[data-aurora="on"] .aurora-palette-input::placeholder {
  color: var(--dsw-alias-label-secondary);
}
html[data-aurora="on"] .aurora-palette-esc {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 36px;
  height: 32px;
  padding: 0 8px;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 8px;
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  font: inherit;
  font-size: 11px;
  cursor: pointer;
}
html[data-aurora="on"] .aurora-palette-esc:hover {
  color: var(--dsw-alias-label-primary);
  border-color: var(--aurora-accent-line);
}
html[data-aurora="on"] .aurora-palette-body {
  flex: 1 1 auto;
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: 8px;
}
html[data-aurora="on"] .aurora-palette-group {
  padding: 8px 8px 4px;
  font-size: 10.5px;
  font-weight: 650;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--dsw-alias-label-secondary);
}
html[data-aurora="on"] .aurora-palette-item {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  min-height: 44px;
  padding: 9px 10px;
  border: 0;
  border-radius: 10px;
  background: transparent;
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
  transition: background var(--aurora-dur) var(--aurora-ease);
}
html[data-aurora="on"] .aurora-palette-item[data-active="true"] {
  background: var(--aurora-accent-soft);
  box-shadow: inset 2px 0 0 var(--aurora-accent);
}
html[data-aurora="on"] .aurora-palette-item-icon {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  border-radius: 9px;
  background: color-mix(in oklab, currentColor 5%, transparent);
  color: var(--dsw-alias-label-secondary);
  transition: background var(--aurora-dur) var(--aurora-ease), color var(--aurora-dur) var(--aurora-ease);
}
html[data-aurora="on"] .aurora-palette-item[data-active="true"] .aurora-palette-item-icon {
  background: var(--aurora-accent);
  color: var(--aurora-accent-ink);
}
html[data-aurora="on"] .aurora-palette-item-text {
  flex: 1 1 auto;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
html[data-aurora="on"] .aurora-palette-item-label {
  font-size: 13.5px;
  font-weight: 550;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
html[data-aurora="on"] .aurora-palette-item-hint {
  font-size: 11.5px;
  color: var(--dsw-alias-label-secondary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
html[data-aurora="on"] .aurora-palette-item-enter {
  flex: none;
  display: inline-flex;
  color: var(--aurora-accent);
  opacity: 0;
  transition: opacity var(--aurora-dur) var(--aurora-ease);
}
html[data-aurora="on"] .aurora-palette-item[data-active="true"] .aurora-palette-item-enter {
  opacity: 1;
}
html[data-aurora="on"] .aurora-palette-note {
  padding: 8px 10px;
  font-size: 12px;
  line-height: 1.5;
  color: var(--dsw-alias-label-secondary);
}
html[data-aurora="on"] .aurora-palette-note--hint {
  border-top: 1px solid var(--dsw-alias-border-l1);
}
html[data-aurora="on"] .aurora-palette-empty {
  padding: 28px 16px;
  text-align: center;
  font-size: 13px;
  color: var(--dsw-alias-label-secondary);
}
html[data-aurora="on"] .aurora-palette-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 8px 14px;
  border-top: 1px solid var(--dsw-alias-border-l1);
  font-size: 11px;
  color: var(--dsw-alias-label-secondary);
}
html[data-aurora="on"] .aurora-palette-brand {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 10px;
  font-weight: 650;
  letter-spacing: 0.09em;
  text-transform: uppercase;
  color: var(--dsw-alias-label-secondary);
}
html[data-aurora="on"] .aurora-palette-brand svg {
  color: var(--aurora-accent);
}

@keyframes aurora-fade {
  from { opacity: 0; }
  to { opacity: 1; }
}
@keyframes aurora-rise {
  from { opacity: 0; transform: translateY(-8px) scale(0.99); }
  to { opacity: 1; transform: none; }
}

/* ---------- Responsive ---------- */
@media (max-width: 760px) {
  html[data-aurora="on"] .aurora-palette-layer {
    align-items: flex-end;
    padding: 8px;
  }
  html[data-aurora="on"] .aurora-palette {
    width: 100%;
    max-height: 86vh;
    border-radius: 18px 18px 14px 14px;
  }
  html[data-aurora="on"] .aurora-palette-item {
    min-height: 48px;
    padding: 10px;
  }
  html[data-aurora="on"] .aurora-palette-foot {
    display: none;
  }
  html[data-aurora="on"] .aurora-cmd {
    width: 40px;
    height: 40px;
    padding: 0;
    justify-content: center;
  }
  html[data-aurora="on"] .aurora-cmd-label,
  html[data-aurora="on"] .aurora-cmd-kbd {
    display: none;
  }
  html[data-aurora="on"] .GRgSLq_card {
    border-radius: 16px !important;
  }
  html[data-aurora="on"] .GRgSLq_add,
  html[data-aurora="on"] .GRgSLq_primary {
    width: 40px;
    height: 40px;
  }
  html[data-aurora="on"] .GRgSLq_row :is(._86kJGG_trigger, ._9r0rkG_trigger, .fD5ZVa_trigger, .wsa-cbtn, .kithub-cbtn) {
    min-height: 40px;
    min-width: 40px;
  }
  /* The kit's mobile skills pill floats above the composer instead of over it. */
  html[data-aurora="on"] .gkb-fab {
    bottom: 172px;
    right: 12px;
  }
  html[data-aurora="on"] .WOwLGG_titleGroup {
    font-size: 22px;
  }
}

@media (prefers-reduced-motion: reduce) {
  html[data-aurora="on"] *,
  html[data-aurora="on"] *::before,
  html[data-aurora="on"] *::after {
    animation-duration: 0.01ms !important;
    animation-iteration-count: 1 !important;
    transition-duration: 0.01ms !important;
  }
  html[data-aurora="on"] .aurora-palette-layer,
  html[data-aurora="on"] .aurora-palette {
    animation: none !important;
  }
}
`;

    /* ------------------------------------------------------------------ */
    /* apply                                                               */
    /* ------------------------------------------------------------------ */

    function apply(ctx) {
      let t = (key) => RU[key] || key;

      const optOff = safeStorageGet(STORAGE.off) === "1";
      const rightbarRemoved = !optOff && safeStorageGet(STORAGE.rightbar) !== "on";
      const sessionPanelRemoved = !optOff && safeStorageGet(STORAGE.sessionPanel) !== "on";

      if (optOff) {
        /* The explicit kill switch: leave DSH exactly as shipped. */
        try {
          window.__DSH_AURORA_UI__ = {
            version: "1.0.0",
            disabled: true,
            open: openPalette,
            close: closePalette,
            toggle: togglePalette,
            isOpen: () => paletteStore.state.open,
          };
        } catch {
          /* hardened page */
        }
        return;
      }

      ctx.effect(() => ctx.locale.register(NS, DICTS), "aurora: locale");
      try {
        t = ctx.locale.bind(NS);
      } catch {
        /* fall back to the bundled Russian dictionary */
      }

      /* 1. Style + root flags. */
      ctx.effect(() => {
        if (typeof document === "undefined" || !document.documentElement || !document.head) return undefined;
        const style = document.createElement("style");
        style.id = "dsh-aurora-shell";
        style.textContent = CSS;
        document.head.appendChild(style);

        const html = document.documentElement;
        html.dataset.aurora = "on";
        html.dataset.auroraRightbar = rightbarRemoved ? "off" : "on";
        html.dataset.auroraSessionPanel = sessionPanelRemoved ? "off" : "on";
        if (sessionPanelRemoved) safeStorageSet(SESSION_PANEL_PINNED, "false");

        const syncTheme = () => {
          let dark = false;
          try {
            const scheme = getComputedStyle(document.documentElement).colorScheme || "";
            if (scheme.indexOf("dark") >= 0) dark = true;
            else if (scheme.indexOf("light") >= 0) dark = false;
            else if (window.matchMedia) dark = window.matchMedia("(prefers-color-scheme: dark)").matches;
          } catch {
            dark = false;
          }
          try {
            document.documentElement.dataset.auroraTheme = dark ? "dark" : "light";
          } catch {
            /* ignore */
          }
        };
        syncTheme();

        let media = null;
        try {
          media = window.matchMedia ? window.matchMedia("(prefers-color-scheme: dark)") : null;
        } catch {
          media = null;
        }
        const onMedia = () => syncTheme();
        if (media && typeof media.addEventListener === "function") media.addEventListener("change", onMedia);
        const themeObserver =
          typeof MutationObserver === "function"
            ? new MutationObserver(syncTheme)
            : null;
        if (themeObserver) {
          themeObserver.observe(document.documentElement, {
            attributes: true,
            attributeFilter: ["style", "class", "data-ds-theme-source"],
          });
        }

        return () => {
          try {
            if (media && typeof media.removeEventListener === "function") media.removeEventListener("change", onMedia);
          } catch {
            /* ignore */
          }
          if (themeObserver) themeObserver.disconnect();
          style.remove();
          try {
            delete document.documentElement.dataset.aurora;
            delete document.documentElement.dataset.auroraRightbar;
            delete document.documentElement.dataset.auroraSessionPanel;
            delete document.documentElement.dataset.auroraTheme;
          } catch {
            /* ignore */
          }
        };
      }, "aurora: styles and theme");

      /*
       * 2. Right dock guard + file preview drawer.
       *
       * The dock is collapsed through its own control whenever it opens — with
       * one exception: a click on a chat file link makes DSH open the dock with
       * a document preview. That preview is kept and shown as an overlay drawer
       * (data-aurora-preview="on"), with Esc / backdrop / focus trap and focus
       * returning to the file link. Every other dock open is still collapsed.
       */
      ctx.effect(() => {
        if (!rightbarRemoved) return undefined;
        if (typeof document === "undefined" || !document.body || typeof MutationObserver !== "function") return undefined;
        let timer = null;
        let previewOverlay = false;
        let previewAt = 0;
        let previewReturnFocus = null;
        let bar = null;
        const html = document.documentElement;
        const getPanel = () => document.querySelector("[data-sidebar-right-panel]");
        const isOpen = (panel) => {
          if (!panel) return false;
          const value = panel.getAttribute("data-sidebar-right-open");
          return value !== null && value !== "false";
        };
        const toggleDock = () => {
          try {
            const toggle = document.querySelector("[data-sidebar-right-toggle]");
            if (toggle) {
              toggle.click();
              return true;
            }
          } catch {
            /* ignore */
          }
          return false;
        };
        const previewActive = (panel) => {
          if (!isOpen(panel)) return false;
          const activeTab = panel.querySelector('[role="tab"][aria-selected="true"]');
          if (activeTab && activeTab.querySelector('[data-plugin*="sidebar-documentpreview"]')) return true;
          const pane = panel.querySelector('[data-dockkit-pane-active="true"]');
          return !!(pane && pane.querySelector('[data-plugin*="sidebar-documentpreview"]'));
        };
        const isFileLink = (target) => {
          if (!target || typeof target.closest !== "function") return null;
          return target.closest('[class*="fileLink"], [data-file-link]');
        };
        const restoreFocus = () => {
          const target = previewReturnFocus;
          previewReturnFocus = null;
          if (target && typeof target.focus === "function" && document.contains(target)) {
            try {
              target.focus({ preventScroll: true });
            } catch {
              /* ignore */
            }
          }
        };
        const removeBar = () => {
          try {
            if (bar && bar.parentNode) bar.parentNode.removeChild(bar);
          } catch {
            /* ignore */
          }
          bar = null;
        };
        const ensureBar = () => {
          if (bar && document.body.contains(bar)) return bar;
          bar = document.createElement("div");
          bar.className = "aurora-preview-bar";
          bar.setAttribute("data-aurora-preview-bar", "1");
          const icon = document.createElement("span");
          icon.className = "aurora-preview-bar-icon";
          icon.innerHTML =
            '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M7 3.5h6.3L18 8.2V19.5a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1v-15a1 1 0 0 1 1-1Z" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><path d="M13.3 3.5v4.7H18" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/></svg>';
          const text = document.createElement("span");
          text.className = "aurora-preview-bar-text";
          const name = document.createElement("span");
          name.className = "aurora-preview-bar-name";
          name.textContent = t("previewLabel");
          const meta = document.createElement("span");
          meta.className = "aurora-preview-bar-meta";
          meta.textContent = t("previewLabel");
          text.appendChild(name);
          text.appendChild(meta);
          const esc = document.createElement("kbd");
          esc.className = "aurora-preview-bar-esc";
          esc.textContent = "Esc";
          const close = document.createElement("button");
          close.type = "button";
          close.className = "aurora-preview-close";
          close.setAttribute("aria-label", t("previewCloseAria"));
          close.title = t("close") + " (Esc)";
          close.innerHTML =
            '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
          const label = document.createElement("span");
          label.textContent = t("close");
          close.appendChild(label);
          close.addEventListener("click", (event) => {
            event.preventDefault();
            event.stopPropagation();
            closeOverlay();
          });
          bar.appendChild(icon);
          bar.appendChild(text);
          bar.appendChild(esc);
          bar.appendChild(close);
          document.body.appendChild(bar);
          return bar;
        };
        const updateBar = (panel) => {
          try {
            const el = ensureBar();
            const nameEl = panel ? panel.querySelector('[class*="lTlk7a_name"]') : null;
            const activeTab = panel ? panel.querySelector('[role="tab"][aria-selected="true"]') : null;
            const titleEl = activeTab ? activeTab.querySelector('[class*="tabTitle"], [data-dockkit-tab-title]') : null;
            let name = nameEl ? (nameEl.textContent || "").trim() : "";
            if (!name && titleEl) name = (titleEl.textContent || "").replace(/\s+/g, " ").trim();
            if (!name) name = t("previewLabel");
            const nameNode = el.querySelector(".aurora-preview-bar-name");
            if (nameNode) nameNode.textContent = name;
            const pathEl = panel ? panel.querySelector('[class*="lTlk7a_path"]') : null;
            el.title = pathEl ? (pathEl.textContent || "").trim() : name;
          } catch {
            /* ignore */
          }
        };
        /* One file at a time: close every tab except the active preview. */
        const pruneTabs = (panel) => {
          try {
            const tabs = Array.from(panel.querySelectorAll('[role="tab"]'));
            if (tabs.length < 2) return false;
            const active = tabs.find((tab) => tab.getAttribute("aria-selected") === "true") || tabs[tabs.length - 1];
            const extra = tabs.find((tab) => tab !== active);
            if (!extra) return false;
            const close = extra.querySelector('[class*="tabClose"], button[aria-label="Закрыть"], button[aria-label="Close"]');
            if (!close) return false;
            close.click();
            return true;
          } catch {
            return false;
          }
        };
        const setOverlay = (on) => {
          try {
            if (on) {
              if (html.dataset.auroraPreview === "on") return;
              html.dataset.auroraPreview = "on";
              const col = document.querySelector("[data-rightbar-col]");
              if (col) {
                if (!previewReturnFocus) previewReturnFocus = document.activeElement;
                col.setAttribute("role", "dialog");
                col.setAttribute("aria-modal", "true");
                col.setAttribute("aria-label", t("previewLabel"));
                updateBar(col.querySelector("[data-sidebar-right-panel]"));
                const focusTarget = col.querySelector('[role="tab"][aria-selected="true"], button, [tabindex="0"]');
                if (focusTarget) {
                  setTimeout(() => {
                    try {
                      focusTarget.focus({ preventScroll: true });
                    } catch {
                      /* ignore */
                    }
                  }, 70);
                }
              }
            } else {
              if (html.dataset.auroraPreview !== "on") return;
              delete html.dataset.auroraPreview;
              const col = document.querySelector("[data-rightbar-col]");
              if (col) {
                col.removeAttribute("role");
                col.removeAttribute("aria-modal");
                col.removeAttribute("aria-label");
              }
              removeBar();
            }
          } catch {
            /* ignore */
          }
        };
        const closeOverlay = () => {
          previewOverlay = false;
          setOverlay(false);
          toggleDock();
          restoreFocus();
        };
        const sync = () => {
          const panel = getPanel();
          if (!isOpen(panel)) {
            if (previewOverlay && Date.now() - previewAt < 1500) return;
            if (previewOverlay || html.dataset.auroraPreview === "on") {
              previewOverlay = false;
              setOverlay(false);
              restoreFocus();
            }
            return;
          }
          const preview = previewActive(panel);
          const previewAnywhere = !!panel.querySelector('[data-plugin*="sidebar-documentpreview"]');
          if (preview || previewAnywhere) {
            setOverlay(true);
            updateBar(panel);
            pruneTabs(panel);
            return;
          }
          const wasOverlay = html.dataset.auroraPreview === "on";
          if (previewOverlay) {
            if (Date.now() - previewAt < 1500) return;
            previewOverlay = false;
          }
          setOverlay(false);
          toggleDock();
          if (wasOverlay) restoreFocus();
        };
        const schedule = () => {
          if (timer !== null) return;
          timer = setTimeout(() => {
            timer = null;
            sync();
          }, 40);
        };
        const onFileClick = (event) => {
          const link = isFileLink(event.target);
          if (!link) return;
          previewOverlay = true;
          previewAt = Date.now();
          previewReturnFocus = link;
          schedule();
        };
        const onBackdrop = (event) => {
          if (html.dataset.auroraPreview !== "on") return;
          const target = event.target;
          if (!target || typeof target.closest !== "function") return;
          if (target.closest("[data-rightbar-col], [data-aurora-preview-bar]")) return;
          if (isFileLink(target)) return;
          if (target.closest("[data-aurora-palette], .aurora-palette-layer, .aurora-cmd")) return;
          if (paletteStore.state.open) return;
          event.preventDefault();
          event.stopPropagation();
          closeOverlay();
        };
        const onKey = (event) => {
          if (html.dataset.auroraPreview !== "on" || paletteStore.state.open) return;
          if (event.key === "Escape") {
            event.preventDefault();
            event.stopPropagation();
            closeOverlay();
            return;
          }
          if (event.key !== "Tab") return;
          const col = document.querySelector("[data-rightbar-col]");
          if (!col) return;
          const nodes = Array.from(
            col.querySelectorAll('a[href], button:not([disabled]), [role="tab"], [tabindex]:not([tabindex="-1"]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), summary')
          ).filter((el) => el.getClientRects().length > 0);
          const barButton = bar ? bar.querySelector("button") : null;
          if (barButton) nodes.push(barButton);
          if (!nodes.length) {
            event.preventDefault();
            return;
          }
          const first = nodes[0];
          const last = nodes[nodes.length - 1];
          const active = document.activeElement;
          const inside = col.contains(active) || (bar && bar.contains(active));
          if (event.shiftKey) {
            if (active === first || !inside) {
              event.preventDefault();
              last.focus();
            }
          } else if (active === last || !inside) {
            event.preventDefault();
            first.focus();
          }
        };
        document.addEventListener("click", onFileClick, true);
        document.addEventListener("click", onBackdrop, false);
        document.addEventListener("keydown", onKey, true);
        const observer = typeof MutationObserver === "function" ? new MutationObserver(schedule) : null;
        if (observer) {
          observer.observe(document.body, {
            childList: true,
            subtree: true,
            attributes: true,
            attributeFilter: ["data-sidebar-right-open", "data-rightbar-collapsed", "aria-selected"],
          });
        }
        const initial = setTimeout(sync, 350);
        const interval = setInterval(sync, 1500);
        return () => {
          if (observer) observer.disconnect();
          document.removeEventListener("click", onFileClick, true);
          document.removeEventListener("click", onBackdrop, false);
          document.removeEventListener("keydown", onKey, true);
          clearTimeout(initial);
          clearInterval(interval);
          if (timer !== null) clearTimeout(timer);
          removeBar();
          setOverlay(false);
        };
      }, "aurora: right dock guard");

      /* 3. Keyboard: Ctrl/Cmd+K opens the palette; the dock shortcut is suppressed. */
      ctx.effect(() => {
        if (typeof window === "undefined" || typeof window.addEventListener !== "function") return undefined;
        const onKeyDown = (event) => {
          if (event.isComposing) return;
          const mod = event.ctrlKey || event.metaKey;
          if (mod && !event.altKey && !event.shiftKey && event.code === "KeyK") {
            event.preventDefault();
            event.stopPropagation();
            togglePalette();
            return;
          }
          if (paletteStore.state.open && event.key === "Escape") {
            event.preventDefault();
            event.stopPropagation();
            closePalette();
            return;
          }
          if (rightbarRemoved && mod && event.code === "KeyB" && (event.altKey || event.shiftKey)) {
            event.preventDefault();
            event.stopPropagation();
          }
        };
        window.addEventListener("keydown", onKeyDown, true);
        return () => window.removeEventListener("keydown", onKeyDown, true);
      }, "aurora: keyboard");

      /* 4. View tabs behave like a segmented control: arrows move between views. */
      ctx.effect(() => {
        if (typeof document === "undefined" || typeof document.addEventListener !== "function") return undefined;
        const onKeyDown = (event) => {
          if (event.isComposing || event.altKey || event.ctrlKey || event.metaKey) return;
          const target = event.target;
          if (!target || typeof target.closest !== "function") return;
          const tab = target.closest('[role="tab"]');
          const list = tab ? tab.closest(".an3WzG_viewTabs") : null;
          if (!tab || !list) return;
          const tabs = Array.from(list.querySelectorAll('[role="tab"]'));
          const index = tabs.indexOf(tab);
          const next = nextTabIndex(event.key, index, tabs.length);
          if (next < 0 || next === index) return;
          event.preventDefault();
          event.stopPropagation();
          const nextTab = tabs[next];
          if (!nextTab) return;
          try {
            nextTab.focus({ preventScroll: true });
            nextTab.click();
          } catch {
            /* ignore */
          }
        };
        document.addEventListener("keydown", onKeyDown, true);
        return () => document.removeEventListener("keydown", onKeyDown, true);
      }, "aurora: view tabs keyboard");

      /* 5. Shortcut catalog entry (best effort, for discoverability). */
      ctx.effect(() => {
        /* The shortcuts service is not required: the capture listener works alone. */
        const shortcuts = service(ctx, "shortcuts");
        if (!shortcuts || typeof shortcuts.register !== "function") return undefined;
        try {
          return shortcuts.register({
            id: "aurora.commands",
            label: () => t("shortcutLabel"),
            aliases: ["command palette", "palette", "команды", "поиск"],
            defaults: {
              "desktop:macos": { code: "KeyK", modifiers: ["primary"] },
              "desktop:windows": { code: "KeyK", modifiers: ["primary"] },
              "desktop:linux": { code: "KeyK", modifiers: ["primary"] },
              "web:macos": { code: "KeyK", modifiers: ["primary"] },
              "web:windows": { code: "KeyK", modifiers: ["primary"] },
            },
            regions: ["page", "editable", "terminal"],
            modals: [],
            resolve: () => ({ status: "handled", run: () => openPalette() }),
          });
        } catch (error) {
          console.warn("[dsh-aurora-shell] shortcut catalog entry skipped:", error);
          return undefined;
        }
      }, "aurora: shortcut catalog");

      /* 5. Slots: palette + two triggers. */
      const PaletteView = (props) => h(Palette, Object.assign({ ctx }, props));
      const HeaderCommands = (props) => h(CommandsButton, Object.assign({ variant: "header" }, props));
      const HeroCommands = (props) => h(CommandsButton, Object.assign({ variant: "hero" }, props));

      ctx.effect(
        () =>
          ctx.slots.inject("shell.overlay", () =>
            ctx.slots.register({ name: "shell.overlay", id: "dsh-aurora-palette", order: 900, locale: NS }, PaletteView),
          ),
        "aurora: palette overlay",
      );
      ctx.effect(
        () =>
          ctx.slots.inject("conversation.session.header.utilities", () =>
            ctx.slots.register(
              { name: "conversation.session.header.utilities", id: "dsh-aurora-commands", order: 20, locale: NS },
              HeaderCommands,
            ),
          ),
        "aurora: header commands",
      );
      ctx.effect(
        () =>
          ctx.slots.inject("conversation.hero.options", () =>
            ctx.slots.register(
              { name: "conversation.hero.options", id: "dsh-aurora-commands", order: 10, locale: NS },
              HeroCommands,
            ),
          ),
        "aurora: hero commands",
      );

      try {
        window.__DSH_AURORA_UI__ = {
          version: "1.0.0",
          disabled: false,
          open: openPalette,
          close: closePalette,
          toggle: togglePalette,
          isOpen: () => paletteStore.state.open,
          searchSessions: async (query) => {
            const sessionsService = service(ctx, "sessions");
            if (!sessionsService || typeof sessionsService.search !== "function") return { error: "sessions service unavailable" };
            try {
              const controller = typeof AbortController === "function" ? new AbortController() : null;
              return await sessionsService.search(String(query), controller ? controller.signal : undefined);
            } catch (error) {
              return { error: String((error && error.message) || error) };
            }
          },
          rightbarRemoved,
          sessionPanelRemoved,
          storage: STORAGE,
        };
      } catch {
        /* hardened page */
      }
    }

    exports.apply = apply;
    exports.inject = ["slots", "locale"];
    exports.__test = { DICTS, STORAGE, GLYPHS, makeCommands, shortcutText, nextTabIndex, makeT };
    return module.exports;
  },
});
