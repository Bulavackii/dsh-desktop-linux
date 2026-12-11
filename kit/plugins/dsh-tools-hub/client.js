/**
 * dsh-tools-hub — browser half.
 *
 * One "Инструменты" hub for the whole kit, presented where the user already
 * looks for tools: the right-sidebar Start panel.
 *
 *  • Preferred mode: registers a real right-sidebar tab type, so the hub gets
 *    a first-class card in Start (icon, title, description, pin/more menu) on
 *    every OS, exactly like Files/Terminal/Browser.
 *  • Fallback mode: when the private tab registry is absent (older or locked
 *    DSH builds), the same panel opens from the “Дополнительные инструменты”
 *    menu and from a composer toolbar button; nothing breaks, nothing is
 *    hidden behind a private API.
 *
 * Statuses come from one Host RPC (/api/dsh-tools-hub/status). Everything the
 * user sees is localized through the Client locale service, so the hub
 * follows the active interface language automatically (ru/en/zh are complete,
 * other DSH locales fall back to English).
 */
window.__ModuleLoader__.load({
  id: "dsh-tools-hub",
  factory: (require) => {
    var module = { exports: {} };
    var exports = module.exports;
    Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });
    const React = require("react");
    const h = React.createElement;
    const { useCallback, useEffect, useMemo, useRef, useState } = React;

    const NS = "dsh-tools-hub";
    const RPC_NS = "dsh-tools-hub";
    const TAB_ID = "dsh-tools-hub";
    const TAB_KIND = "dsh-tools-hub";
    const MODE_KEY = "dsh-tools-hub:mode";
    const CACHE_MS = 20_000;

    /* ------------------------------------------------------------------ */
    /* Dictionaries: ru/en/zh complete, other built-in DSH locales fall   */
    /* back to English until translated.                                   */
    /* ------------------------------------------------------------------ */

    const RU = {
      tabTitle: "Инструменты",
      guideMeta: "Инструментов: {n}",
      updatedAt: "Обновлено {time}",
      guideTitle: "Инструменты DSH",
      guideDesc: "Статусы kit, где что найти и чем открыть",
      menuOpen: "Инструменты DSH Kit",
      hubEyebrow: "DSH DESKTOP KIT",
      hubTitle: "Инструменты",
      hubSub: "Один экран для всех инструментов kit: что установлено, где это в DSH и какой командой открывается.",
      hubClose: "Закрыть",
      hubRefresh: "Обновить статусы",
      hubRetry: "Повторить",
      hubLoading: "Собираем статусы инструментов…",
      searchLabel: "Поиск по инструментам",
      searchPlaceholder: "Фильтр: MCP, память, права…",
      searchClear: "Очистить поиск",
      searchEmpty: "Ничего не найдено. Измените запрос.",
      searchCount: "Показано {n} из {total}",
      groupSetup: "Настройка агента",
      groupInsight: "Память и данные",
      groupChecks: "Проверки и профиль",
      statusReady: "Готово",
      statusWarn: "Внимание",
      statusEmpty: "Пусто",
      statusError: "Ошибка",
      statusUnknown: "Нет данных",
      actionCopy: "Скопировать команду",
      actionCopied: "Скопировано",
      actionCopyFailed: "Не удалось скопировать",
      actionOpen: "Открыть",
      actionCommandLabel: "Команда",
      actionMissing: "Недоступно в этой сборке",
      hintSettings: "Открыть: Настройки → {section}",
      hintCommand: "Вставьте команду в чат и отправьте.",
      hintHook: "Открывает живой инструмент поверх интерфейса.",
      hintSkills: "Агент подгружает навык сам, когда задача совпадает с его описанием.",
      hintSessions: "Список сессий и рабочих областей — в левой панели.",
      hintBrowser: "browser_qa запускает Chrome по требованию; если браузера нет — поставьте Chromium.",
      factsGlobal: "Глобально",
      factsProject: "Проект",
      factsConfigured: "Настроено",
      factsProjects: "Проекты",
      factsKit: "В kit",
      factsUser: "Пользователя",
      factsWorkspaces: "Рабочие области",
      factsSessions: "Сессии",
      factsPhase: "Фаза",
      factsEvidence: "Записей",
      factsFound: "Браузер",
      factsProfiles: "Профили",
      sectionMcp: "MCP",
      sectionGuardrails: "Права",
      sectionAgents: "Агенты",
      sectionIntegrations: "Интеграции",
      sectionMemory: "Память проектов",
      sectionProfile: "Профиль",
      toolMcpTitle: "MCP-серверы",
      toolMcpDesc: "Подключения MCP: каталог, токены, инструменты серверов.",
      toolGuardrailsTitle: "Права и защита",
      toolGuardrailsDesc: "Правила команд и путей, подтверждения и блокировки.",
      toolAgentsTitle: "Агенты",
      toolAgentsDesc: "Свои агенты, команды и хуки для задач.",
      toolIntegrationsTitle: "Интеграции",
      toolIntegrationsDesc: "Внешние системы: рабочие чаты, трекеры, заметки.",
      toolTokensTitle: "Токены",
      toolTokensDesc: "Расход контекста и стоимость сессии в реальном времени.",
      toolMemoryTitle: "Память проекта",
      toolMemoryDesc: "Локальное досье проекта: архитектура, инварианты, журнал.",
      toolSkillsTitle: "Навыки",
      toolSkillsDesc: "Навыки kit и ваши собственные: когда какой загружается.",
      toolSessionsTitle: "Сессии",
      toolSessionsDesc: "Рабочие области и история: где что лежит.",
      toolQualityTitle: "Качество",
      toolQualityDesc: "Миссии качества, фазы, гейты и доказательства.",
      toolBrowserTitle: "Проверки браузера",
      toolBrowserDesc: "Chrome для browser_qa: скриншоты, overflow, доступность.",
      toolProfileTitle: "Профиль",
      toolProfileDesc: "Перенос настроек и профилей между машинами.",
      footerNote: "Команды копируются в буфер, инструменты открываются в своих разделах DSH. Работает одинаково на Windows, macOS и Linux.",
      footerVersion: "Версия kit",
      platformWin: "Windows",
      platformMac: "macOS",
      platformLinux: "Linux",
      platformOther: "Система",
      live: "live",
    };

    const EN = {
      tabTitle: "Tools",
      guideMeta: "Tools: {n}",
      updatedAt: "Updated {time}",
      guideTitle: "DSH tools",
      guideDesc: "Kit status, where things live and how to open them",
      menuOpen: "DSH Kit tools",
      hubEyebrow: "DSH DESKTOP KIT",
      hubTitle: "Tools",
      hubSub: "One screen for every kit tool: what is installed, where it lives in DSH and which command opens it.",
      hubClose: "Close",
      hubRefresh: "Refresh statuses",
      hubRetry: "Retry",
      hubLoading: "Collecting tool statuses…",
      searchLabel: "Search tools",
      searchPlaceholder: "Filter: MCP, memory, permissions…",
      searchClear: "Clear search",
      searchEmpty: "Nothing found. Change the query.",
      searchCount: "Showing {n} of {total}",
      groupSetup: "Agent setup",
      groupInsight: "Memory and data",
      groupChecks: "Checks and profile",
      statusReady: "Ready",
      statusWarn: "Attention",
      statusEmpty: "Empty",
      statusError: "Error",
      statusUnknown: "No data",
      actionCopy: "Copy command",
      actionCopied: "Copied",
      actionCopyFailed: "Could not copy",
      actionOpen: "Open",
      actionCommandLabel: "Command",
      actionMissing: "Unavailable in this build",
      hintSettings: "Open: Settings → {section}",
      hintCommand: "Paste the command into the chat and send it.",
      hintHook: "Opens the live tool over the interface.",
      hintSkills: "The agent loads a skill itself when a task matches its description.",
      hintSessions: "Sessions and workspaces live in the left sidebar.",
      hintBrowser: "browser_qa launches Chrome on demand; install Chromium if it is missing.",
      factsGlobal: "Global",
      factsProject: "Project",
      factsConfigured: "Configured",
      factsProjects: "Projects",
      factsKit: "In kit",
      factsUser: "User",
      factsWorkspaces: "Workspaces",
      factsSessions: "Sessions",
      factsPhase: "Phase",
      factsEvidence: "Records",
      factsFound: "Browser",
      factsProfiles: "Profiles",
      sectionMcp: "MCP",
      sectionGuardrails: "Permissions",
      sectionAgents: "Agents",
      sectionIntegrations: "Integrations",
      sectionMemory: "Project memory",
      sectionProfile: "Profile",
      toolMcpTitle: "MCP servers",
      toolMcpDesc: "MCP connections: catalog, tokens, server tools.",
      toolGuardrailsTitle: "Permissions and safety",
      toolGuardrailsDesc: "Command and path rules, confirmations and blocks.",
      toolAgentsTitle: "Agents",
      toolAgentsDesc: "Custom agents, teams and hooks for tasks.",
      toolIntegrationsTitle: "Integrations",
      toolIntegrationsDesc: "External systems: team chats, trackers, notes.",
      toolTokensTitle: "Tokens",
      toolTokensDesc: "Context usage and session cost in real time.",
      toolMemoryTitle: "Project memory",
      toolMemoryDesc: "Local project dossier: architecture, invariants, journal.",
      toolSkillsTitle: "Skills",
      toolSkillsDesc: "Kit and custom skills: when each one loads.",
      toolSessionsTitle: "Sessions",
      toolSessionsDesc: "Workspaces and history: where everything lives.",
      toolQualityTitle: "Quality",
      toolQualityDesc: "Quality missions, phases, gates and evidence.",
      toolBrowserTitle: "Browser checks",
      toolBrowserDesc: "Chrome for browser_qa: screenshots, overflow, accessibility.",
      toolProfileTitle: "Profile",
      toolProfileDesc: "Move settings and profiles between machines.",
      footerNote: "Commands are copied to the clipboard, tools open in their own DSH surfaces. Identical on Windows, macOS and Linux.",
      footerVersion: "Kit version",
      platformWin: "Windows",
      platformMac: "macOS",
      platformLinux: "Linux",
      platformOther: "System",
      live: "live",
    };

    const ZH = {
      tabTitle: "工具",
      guideMeta: "工具：{n}",
      updatedAt: "更新于 {time}",
      guideTitle: "DSH 工具",
      guideDesc: "kit 状态、位置和打开方式",
      menuOpen: "DSH Kit 工具",
      hubEyebrow: "DSH DESKTOP KIT",
      hubTitle: "工具",
      hubSub: "一个界面查看全部 kit 工具：已安装什么、在 DSH 的哪里、用什么命令打开。",
      hubClose: "关闭",
      hubRefresh: "刷新状态",
      hubRetry: "重试",
      hubLoading: "正在收集工具状态…",
      searchLabel: "搜索工具",
      searchPlaceholder: "筛选：MCP、记忆、权限…",
      searchClear: "清除搜索",
      searchEmpty: "没有匹配项。请修改查询。",
      searchCount: "显示 {n} / {total}",
      groupSetup: "代理设置",
      groupInsight: "记忆与数据",
      groupChecks: "检查与配置",
      statusReady: "就绪",
      statusWarn: "注意",
      statusEmpty: "为空",
      statusError: "错误",
      statusUnknown: "无数据",
      actionCopy: "复制命令",
      actionCopied: "已复制",
      actionCopyFailed: "复制失败",
      actionOpen: "打开",
      actionCommandLabel: "命令",
      actionMissing: "此版本不可用",
      hintSettings: "打开：设置 → {section}",
      hintCommand: "把命令粘贴到聊天并发送。",
      hintHook: "在界面上打开实时工具。",
      hintSkills: "当任务匹配描述时，代理会自动加载对应技能。",
      hintSessions: "会话和工作区在左侧栏。",
      hintBrowser: "browser_qa 会按需启动 Chrome；如缺失请安装 Chromium。",
      factsGlobal: "全局",
      factsProject: "项目",
      factsConfigured: "已配置",
      factsProjects: "项目",
      factsKit: "kit 内置",
      factsUser: "用户",
      factsWorkspaces: "工作区",
      factsSessions: "会话",
      factsPhase: "阶段",
      factsEvidence: "记录",
      factsFound: "浏览器",
      factsProfiles: "配置档",
      sectionMcp: "MCP",
      sectionGuardrails: "权限",
      sectionAgents: "代理",
      sectionIntegrations: "集成",
      sectionMemory: "项目记忆",
      sectionProfile: "配置档",
      toolMcpTitle: "MCP 服务器",
      toolMcpDesc: "MCP 连接：目录、令牌、服务器工具。",
      toolGuardrailsTitle: "权限与保护",
      toolGuardrailsDesc: "命令与路径规则、确认与拦截。",
      toolAgentsTitle: "代理",
      toolAgentsDesc: "自定义代理、团队与任务钩子。",
      toolIntegrationsTitle: "集成",
      toolIntegrationsDesc: "外部系统：团队聊天、任务跟踪、笔记。",
      toolTokensTitle: "令牌",
      toolTokensDesc: "实时查看上下文消耗与会话成本。",
      toolMemoryTitle: "项目记忆",
      toolMemoryDesc: "本地项目档案：架构、约束、日志。",
      toolSkillsTitle: "技能",
      toolSkillsDesc: "kit 与自定义技能：何时加载哪一个。",
      toolSessionsTitle: "会话",
      toolSessionsDesc: "工作区与历史：内容所在的位置。",
      toolQualityTitle: "质量",
      toolQualityDesc: "质量任务、阶段、门禁与证据。",
      toolBrowserTitle: "浏览器检查",
      toolBrowserDesc: "browser_qa 使用的 Chrome：截图、溢出、无障碍。",
      toolProfileTitle: "配置档",
      toolProfileDesc: "在机器之间迁移设置与配置档。",
      footerNote: "命令会复制到剪贴板，工具在自己的 DSH 界面中打开。Windows、macOS 与 Linux 表现一致。",
      footerVersion: "kit 版本",
      platformWin: "Windows",
      platformMac: "macOS",
      platformLinux: "Linux",
      platformOther: "系统",
      live: "实时",
    };

    // Complete ru/en/zh dictionaries; other shipped DSH locales fall back to
    // English until translated, so the hub never shows a raw key.
    const DICTS = { ru: RU, en: EN, zh: ZH, ja: EN, es: EN, fr: EN, de: EN, pt: EN };

    /* ------------------------------------------------------------------ */
    /* Icons: 24×24 stroke glyphs from the kit's own set, no emoji.       */
    /* ------------------------------------------------------------------ */

    const ICON_PATHS = {
      hub: ["M4 5.5h6.5V12H4zM13.5 5.5H20V12h-6.5zM4 12.5h6.5V19H4zM13.5 12.5H20V19h-6.5z"],
      mcp: ["M9 2.5v5.5M15 2.5v5.5M6 8h12v2.5a6 6 0 0 1-6 6 6 6 0 0 1-6-6zM12 16.5v5"],
      shield: ["M12 3l7 3v6c0 4.2-2.9 7.3-7 9-4.1-1.7-7-4.8-7-9V6z", "m9 12 2 2 4-4"],
      users: ["M9 11a3.2 3.2 0 1 0 0-6.4A3.2 3.2 0 0 0 9 11Z", "M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6", "M16 5.2a3 3 0 0 1 0 5.6M17.5 14.4c2 .8 3.5 2.9 3.5 5.6"],
      link: ["M9 15l6-6", "M11 6.5 13.5 4a3.5 3.5 0 0 1 5 5L16 11.5", "M8 12.5 5.5 15a3.5 3.5 0 0 0 5 5L13 17.5"],
      gauge: ["M4 14a8 8 0 0 1 16 0", "M12 14l3.5-3.5", "M4 18h16"],
      book: ["M4 5.5A2.5 2.5 0 0 1 6.5 3H20v16H6.5A2.5 2.5 0 0 0 4 21.5z", "M8 7h8M8 11h6"],
      sparkle: ["M12 3l1.8 4.6L18 9.5l-4.2 1.9L12 16l-1.8-4.6L6 9.5l4.2-1.9z", "M18 15l.9 2.1L21 18l-2.1.9L18 21l-.9-2.1L15 18l2.1-.9z"],
      layers: ["M12 4 3 9l9 5 9-5z", "M3 13l9 5 9-5", "M3 17l9 5 9-5"],
      badge: ["M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z", "m8.5 12 2.5 2.5 4.5-4.5"],
      globe: ["M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z", "M3.5 12h17", "M12 3c2.5 2.4 3.8 5.4 3.8 9s-1.3 6.6-3.8 9c-2.5-2.4-3.8-5.4-3.8-9S9.5 5.4 12 3z"],
      card: ["M4.5 5h15A1.5 1.5 0 0 1 21 6.5v11A1.5 1.5 0 0 1 19.5 19h-15A1.5 1.5 0 0 1 3 17.5v-11A1.5 1.5 0 0 1 4.5 5z", "M8 10.5a2 2 0 1 0 0-4 2 2 0 0 0 0 4z", "M5 16c.4-1.8 1.6-2.8 3-2.8s2.6 1 3 2.8", "M14 9h4M14 12h4"],
      search: ["M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14z", "m16.5 16.5 3.5 3.5"],
      copy: ["M9 9a2 2 0 0 1 2-2h7a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-7a2 2 0 0 1-2-2z", "M5 15V5a2 2 0 0 1 2-2h8"],
      refresh: ["M20 12a8 8 0 1 1-2.6-5.9", "M20 4v4.5h-4.5"],
      close: ["M6 6l12 12M18 6 6 18"],
      chevron: ["m9 6 6 6-6 6"],
      check: ["m5 12 4.5 4.5L19 7"],
      warn: ["M12 4 3 20h18z", "M12 10v4M12 17.2v.1"],
      info: ["M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z", "M12 11v5M12 8v.1"],
    };

    function Glyph({ name, size = 18, className }) {
      const paths = ICON_PATHS[name] ?? ICON_PATHS.info;
      return h(
        "svg",
        {
          className: className,
          width: size,
          height: size,
          viewBox: "0 0 24 24",
          fill: "none",
          stroke: "currentColor",
          strokeWidth: 1.7,
          strokeLinecap: "round",
          strokeLinejoin: "round",
          "aria-hidden": "true",
          focusable: "false",
        },
        paths.map((d, index) => h("path", { key: index, d: d })),
      );
    }

    /* ------------------------------------------------------------------ */
    /* Catalog: one definition per tool, status key matches the Host RPC. */
    /* ------------------------------------------------------------------ */

    const TOOLS = [
      { id: "mcp", group: "setup", icon: "mcp", status: "mcp", action: { kind: "command", value: "/mcp status" }, facts: [["factsGlobal", "global"], ["factsProject", "project"]] },
      { id: "guardrails", group: "setup", icon: "shield", status: "guardrails", action: { kind: "settings", section: "sectionGuardrails" }, facts: [["factsGlobal", "global"], ["factsProject", "project"]] },
      { id: "agents", group: "setup", icon: "users", status: "agents", action: { kind: "settings", section: "sectionAgents" }, facts: [["factsGlobal", "global"], ["factsProject", "project"]] },
      { id: "integrations", group: "setup", icon: "link", status: "integrations", action: { kind: "settings", section: "sectionIntegrations" }, facts: [["factsConfigured", "configured"]] },
      { id: "tokens", group: "insight", icon: "gauge", badge: "live", status: "tokens", action: { kind: "hook", name: "__DSH_TOKEN_OPEN__" }, facts: [] },
      { id: "memory", group: "insight", icon: "book", status: "memory", action: { kind: "settings", section: "sectionMemory" }, facts: [["factsProjects", "projects"]] },
      { id: "skills", group: "insight", icon: "sparkle", status: "skills", action: { kind: "none", hint: "hintSkills" }, facts: [["factsKit", "kit"], ["factsUser", "user"]] },
      { id: "sessions", group: "insight", icon: "layers", status: "sessions", action: { kind: "none", hint: "hintSessions" }, facts: [["factsWorkspaces", "workspaces"], ["factsSessions", "sessions"]] },
      { id: "quality", group: "checks", icon: "badge", status: "quality", action: { kind: "command", value: "/quality status" }, facts: [["factsPhase", "phase"], ["factsEvidence", "evidence"]] },
      { id: "browser", group: "checks", icon: "globe", badge: "ok", status: "browser", action: { kind: "none", hint: "hintBrowser" }, facts: [["factsFound", "found"]] },
      { id: "profile", group: "checks", icon: "card", status: "profile", action: { kind: "settings", section: "sectionProfile" }, facts: [["factsProfiles", "profiles"]] },
    ];

    const GROUPS = [
      { id: "setup", label: "groupSetup" },
      { id: "insight", label: "groupInsight" },
      { id: "checks", label: "groupChecks" },
    ];

    /* ------------------------------------------------------------------ */
    /* Status fetching: one shared RPC, deduplicated, cached briefly.     */
    /* ------------------------------------------------------------------ */

    let cache = { at: 0, data: null };
    let inflight = null;

    function loadStatus(ctx, force) {
      if (!force && cache.data !== null && Date.now() - cache.at < CACHE_MS) {
        return Promise.resolve(cache.data);
      }
      if (inflight !== null) return inflight;
      let signal;
      try {
        signal = AbortSignal.timeout(15_000);
      } catch {
        signal = undefined;
      }
      inflight = ctx.connection.rpc
        .call("/api", `${RPC_NS}/status`, {}, signal)
        .then((result) => {
          if (!result || result.ok !== true) throw new Error(result?.error?.message || "RPC");
          cache = { at: Date.now(), data: result.value };
          return result.value;
        })
        .finally(() => {
          inflight = null;
        });
      return inflight;
    }

    function useHubStatus(ctx) {
      const [snap, setSnap] = useState(() => ({
        phase: cache.data !== null ? "ready" : "loading",
        data: cache.data,
        error: null,
      }));
      const reload = useCallback(
        (force) => {
          setSnap((previous) => ({ ...previous, phase: previous.data === null ? "loading" : "refreshing", error: null }));
          loadStatus(ctx, force === true).then(
            (data) => setSnap({ phase: "ready", data, error: null }),
            (error) => setSnap((previous) => ({ phase: "error", data: previous.data, error: String(error?.message ?? error) })),
          );
        },
        [ctx],
      );
      useEffect(() => {
        if (cache.data === null) reload(false);
        else if (Date.now() - cache.at > CACHE_MS) reload(false);
      }, [reload]);
      return { snap, reload };
    }

    function statusOf(snapshot, tool) {
      const row = snapshot?.tools?.[tool.status];
      if (row === undefined || row === null) return { state: "unknown", value: 0, facts: {} };
      return { state: row.state ?? "unknown", value: Number(row.value ?? 0), facts: row.facts ?? {} };
    }

    function statusBadge(t, tool, status) {
      const tone = ["ready", "warn", "empty", "error", "unknown"].includes(status.state) ? status.state : "unknown";
      const word = t(`status${tone.charAt(0).toUpperCase()}${tone.slice(1)}`);
      if (tone === "ready" && status.value > 0) return { tone, text: String(status.value), label: `${word}: ${status.value}` };
      if (tone === "ready") {
        const text = tool.badge === "ok" ? "OK" : tool.badge === "live" ? t("live") : word;
        return { tone, text, label: word };
      }
      return { tone, text: tone === "warn" ? "!" : word, label: word };
    }

    function platformLabel(t, platform) {
      if (platform === "win32") return t("platformWin");
      if (platform === "darwin") return t("platformMac");
      if (platform === "linux") return t("platformLinux");
      return t("platformOther");
    }

    async function copyToClipboard(text) {
      if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        return true;
      }
      if (typeof document !== "undefined") {
        const area = document.createElement("textarea");
        area.value = text;
        area.setAttribute("readonly", "");
        area.style.position = "fixed";
        area.style.opacity = "0";
        document.body.appendChild(area);
        area.select();
        const ok = document.execCommand("copy");
        area.remove();
        return ok;
      }
      return false;
    }

    /* ------------------------------------------------------------------ */
    /* Overlay store: the fallback panel and the composer button share it. */
    /* ------------------------------------------------------------------ */

    const overlayStore = {
      open: false,
      listeners: new Set(),
      set(next) {
        if (this.open === next) return;
        this.open = next;
        for (const listener of [...this.listeners]) listener(next);
      },
      subscribe(listener) {
        this.listeners.add(listener);
        return () => this.listeners.delete(listener);
      },
    };

    function useOverlayOpen() {
      const [open, setOpen] = useState(overlayStore.open);
      useEffect(() => overlayStore.subscribe(setOpen), []);
      return open;
    }

    /* ------------------------------------------------------------------ */
    /* Styles: theme tokens only, light/dark inherited from DSH.          */
    /* ------------------------------------------------------------------ */

    const CSS = `
      .kithub{--kithub-line:var(--dsw-alias-border-l1,rgba(20,40,36,.14));--kithub-line2:var(--dsw-alias-border-l2,rgba(20,40,36,.24));--kithub-layer:var(--dsw-alias-bg-layer-1,#fff);--kithub-layer2:var(--dsw-alias-bg-layer-2,#f3f6f4);--kithub-text:var(--dsw-alias-label-primary,#17231f);--kithub-muted:var(--dsw-alias-label-secondary,#61706b);--kithub-accent:var(--dsw-alias-brand-primary,#0f766e);--kithub-ok:var(--dsw-alias-state-success-primary,#15803d);--kithub-warn:var(--dsw-alias-state-warn-primary,#b45309);--kithub-err:var(--dsw-alias-state-error-primary,#b91c1c);--kithub-idle:var(--dsw-alias-state-idle-primary,#8a968f);display:flex;flex-direction:column;gap:16px;min-width:0;color:var(--kithub-text);font-size:13.5px;line-height:1.45}
      .kithub *{box-sizing:border-box}
      .kithub-header{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;flex-wrap:wrap}
      .kithub-eyebrow{margin:0 0 4px;font-size:10.5px;font-weight:750;letter-spacing:.14em;text-transform:uppercase;color:var(--kithub-accent)}
      .kithub-title{margin:0;font-size:clamp(19px,2vw,23px);line-height:1.18;font-weight:680;letter-spacing:-.02em}
      .kithub-sub{margin:5px 0 0;max-width:60ch;color:var(--kithub-muted);font-size:12.5px;line-height:1.45}
      .kithub-toolbar{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
      .kithub-chip{display:inline-flex;align-items:center;gap:5px;height:26px;padding:0 9px;border:1px solid var(--kithub-line);border-radius:999px;background:var(--kithub-layer2);color:var(--kithub-muted);font-size:11px;font-weight:650;white-space:nowrap}
      .kithub-chip b{color:var(--kithub-text);font-weight:700}
      .kithub-iconbtn{appearance:none;display:inline-flex;align-items:center;justify-content:center;width:32px;height:32px;border-radius:9px;border:1px solid transparent;background:transparent;color:var(--kithub-muted);cursor:pointer;transition:background .16s ease,color .16s ease,border-color .16s ease}
      .kithub-iconbtn:hover{background:var(--kithub-layer2);color:var(--kithub-text);border-color:var(--kithub-line)}
      .kithub-iconbtn:focus-visible{outline:2px solid var(--kithub-accent);outline-offset:2px}
      .kithub-iconbtn[disabled]{opacity:.45;cursor:not-allowed}
      .kithub-iconbtn.spin svg{animation:kithub-spin 1s linear infinite}
      @keyframes kithub-spin{to{transform:rotate(360deg)}}
      .kithub-search{position:relative;display:flex;align-items:center}
      .kithub-search>svg{position:absolute;left:10px;color:var(--kithub-muted);pointer-events:none}
      .kithub-search input{width:100%;height:38px;padding:0 64px 0 34px;border:1px solid var(--kithub-line);border-radius:10px;background:var(--kithub-layer2);color:var(--kithub-text);font:inherit;font-size:13px;transition:border-color .16s ease,background .16s ease}
      .kithub-search input::placeholder{color:var(--kithub-muted)}
      .kithub-search input:focus-visible{outline:2px solid var(--kithub-accent);outline-offset:1px;border-color:transparent;background:var(--kithub-layer)}
      .kithub-search-clear{position:absolute;right:8px;appearance:none;border:0;background:transparent;color:var(--kithub-muted);font:inherit;font-size:11px;font-weight:650;cursor:pointer;padding:4px 6px;border-radius:6px}
      .kithub-search-clear:hover{color:var(--kithub-text)}
      .kithub-group{display:flex;flex-direction:column;gap:8px}
      .kithub-grouptitle{margin:0;font-size:10.5px;font-weight:750;letter-spacing:.12em;text-transform:uppercase;color:var(--kithub-muted)}
      .kithub-list{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(auto-fill,minmax(248px,1fr));gap:8px}
      .kithub-tool{border:1px solid var(--kithub-line);border-radius:12px;background:linear-gradient(160deg,var(--kithub-layer),var(--kithub-layer2));min-width:0;transition:border-color .16s ease,box-shadow .16s ease,transform .16s ease}
      .kithub-tool:hover{border-color:var(--kithub-line2);box-shadow:0 1px 2px rgba(15,35,30,.05)}
      .kithub-tool.expanded{box-shadow:0 2px 10px rgba(15,35,30,.07)}
      .kithub-trigger{appearance:none;width:100%;display:flex;align-items:center;gap:10px;padding:11px 12px;border:0;border-radius:12px;background:transparent;color:inherit;text-align:left;cursor:pointer;font:inherit;min-height:64px}
      .kithub-trigger:focus-visible{outline:2px solid var(--kithub-accent);outline-offset:-1px;border-radius:11px}
      .kithub-toolicon{flex:none;display:inline-flex;align-items:center;justify-content:center;width:34px;height:34px;border-radius:10px;background:color-mix(in srgb,var(--kithub-accent) 10%,transparent);color:var(--kithub-accent);border:1px solid color-mix(in srgb,var(--kithub-accent) 18%,transparent)}
      .kithub-tooltext{display:flex;flex-direction:column;gap:2px;min-width:0;flex:1}
      .kithub-tooltitle{font-weight:650;font-size:13.5px;letter-spacing:-.01em;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
      .kithub-tooldesc{color:var(--kithub-muted);font-size:12px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
      .kithub-trailing{display:flex;align-items:center;gap:6px;flex:none}
      .kithub-badge{display:inline-flex;align-items:center;justify-content:center;min-width:22px;height:20px;padding:0 7px;border-radius:999px;font-size:10.5px;font-weight:750;border:1px solid var(--kithub-line);color:var(--kithub-muted);background:var(--kithub-layer)}
      .kithub-badge.ready{color:var(--kithub-ok);border-color:color-mix(in srgb,var(--kithub-ok) 30%,transparent);background:color-mix(in srgb,var(--kithub-ok) 8%,transparent)}
      .kithub-badge.warn{color:var(--kithub-warn);border-color:color-mix(in srgb,var(--kithub-warn) 30%,transparent);background:color-mix(in srgb,var(--kithub-warn) 8%,transparent)}
      .kithub-badge.error{color:var(--kithub-err);border-color:color-mix(in srgb,var(--kithub-err) 30%,transparent);background:color-mix(in srgb,var(--kithub-err) 8%,transparent)}
      .kithub-chevron{color:var(--kithub-muted);transition:transform .18s ease}
      .kithub-tool.expanded .kithub-chevron{transform:rotate(90deg)}
      .kithub-detail{padding:0 12px 12px;display:flex;flex-direction:column;gap:10px;border-top:1px solid var(--kithub-line);margin-top:-2px}
      .kithub-detail .kithub-facts{display:grid;grid-template-columns:repeat(auto-fit,minmax(108px,1fr));gap:6px;margin-top:10px}
      .kithub-fact{border:1px solid var(--kithub-line);border-radius:9px;background:var(--kithub-layer);padding:7px 9px;min-width:0}
      .kithub-fact span{display:block;font-size:10px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:var(--kithub-muted);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
      .kithub-fact b{display:block;margin-top:2px;font-size:15px;font-weight:700;font-variant-numeric:tabular-nums;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
      .kithub-hint{margin:0;color:var(--kithub-muted);font-size:12px}
      .kithub-desc-full{margin:0;padding-top:10px;color:var(--kithub-muted);font-size:12.5px;line-height:1.5}
      .kithub-actions{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-top:2px}
      .kithub-btn{appearance:none;display:inline-flex;align-items:center;gap:6px;min-height:34px;padding:0 11px;border-radius:9px;border:1px solid var(--kithub-line);background:var(--kithub-layer);color:var(--kithub-text);font:inherit;font-size:12.5px;font-weight:650;cursor:pointer;transition:border-color .16s ease,background .16s ease,transform .16s ease}
      .kithub-btn:hover{border-color:var(--kithub-line2);background:var(--kithub-layer2)}
      .kithub-btn:active{transform:translateY(1px)}
      .kithub-btn:focus-visible{outline:2px solid var(--kithub-accent);outline-offset:2px}
      .kithub-btn.primary{background:var(--kithub-accent);border-color:var(--kithub-accent);color:#fff}
      .kithub-btn.primary:hover{background:color-mix(in srgb,var(--kithub-accent) 88%,#000);border-color:color-mix(in srgb,var(--kithub-accent) 88%,#000)}
      .kithub-btn[disabled]{opacity:.5;cursor:not-allowed}
      .kithub-code{display:inline-flex;align-items:center;height:30px;padding:0 10px;border-radius:8px;border:1px dashed var(--kithub-line2);background:var(--kithub-layer2);color:var(--kithub-text);font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:12px}
      .kithub-foot{border-top:1px solid var(--kithub-line);padding-top:10px;display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;color:var(--kithub-muted);font-size:11px}
      .kithub-skeleton{display:grid;grid-template-columns:repeat(auto-fill,minmax(248px,1fr));gap:8px}
      .kithub-sk{height:64px;border-radius:12px;border:1px solid var(--kithub-line);background:linear-gradient(90deg,var(--kithub-layer2),var(--kithub-layer),var(--kithub-layer2));background-size:200% 100%;animation:kithub-shimmer 1.4s ease-in-out infinite}
      @keyframes kithub-shimmer{0%{background-position:120% 0}100%{background-position:-20% 0}}
      .kithub-error,.kithub-empty{border:1px solid var(--kithub-line);border-radius:12px;background:var(--kithub-layer2);padding:16px;display:flex;flex-direction:column;gap:8px;align-items:flex-start}
      .kithub-error{color:var(--kithub-err);border-color:color-mix(in srgb,var(--kithub-err) 26%,transparent);background:color-mix(in srgb,var(--kithub-err) 6%,transparent)}
      .kithub-error p,.kithub-empty p{margin:0;font-size:12.5px}
      .kithub-error code{font-size:11px;opacity:.85;font-family:ui-monospace,Menlo,Consolas,monospace}
      .kithub-count{margin:0;color:var(--kithub-muted);font-size:11.5px}
      .kithub-overlay{position:fixed;inset:0;z-index:80;display:flex;align-items:center;justify-content:center;padding:20px;background:color-mix(in srgb,#0b1512 46%,transparent);backdrop-filter:blur(3px)}
      .kithub-overlay .kithub-dialog{width:min(760px,100%);max-height:min(84vh,760px);overflow:auto;border-radius:18px;border:1px solid var(--kithub-line2);background:var(--kithub-bg,var(--dsw-alias-bg-overlay,#fff));color:var(--kithub-text);box-shadow:0 24px 70px rgba(6,20,16,.35);padding:20px;outline:none;--kithub-line:var(--dsw-alias-border-l1,rgba(20,40,36,.14));--kithub-layer:var(--dsw-alias-bg-layer-1,#fff);--kithub-layer2:var(--dsw-alias-bg-layer-2,#f3f6f4);--kithub-text:var(--dsw-alias-label-primary,#17231f);--kithub-muted:var(--dsw-alias-label-secondary,#61706b);--kithub-accent:var(--dsw-alias-brand-primary,#0f766e);--kithub-ok:var(--dsw-alias-state-success-primary,#15803d);--kithub-warn:var(--dsw-alias-state-warn-primary,#b45309);--kithub-err:var(--dsw-alias-state-error-primary,#b91c1c);--kithub-bg:var(--dsw-alias-bg-overlay,#fff)}
      .kithub-overlay .kithub-dialog .kithub{font-size:13.5px}
      .kithub-guide{appearance:none;width:100%;display:flex;align-items:center;gap:12px;padding:12px 14px;border:1px solid var(--kithub-line);border-radius:14px;background:linear-gradient(160deg,var(--dsw-alias-bg-layer-1,#fff),var(--dsw-alias-bg-layer-2,#f3f6f4));color:var(--dsw-alias-label-primary,#17231f);font:inherit;text-align:left;cursor:pointer;min-height:68px;transition:border-color .16s ease,box-shadow .16s ease,transform .16s ease}
      .kithub-guide:hover{border-color:var(--dsw-alias-border-l2,rgba(20,40,36,.24));box-shadow:0 2px 8px rgba(15,35,30,.07)}
      .kithub-guide:active{transform:translateY(1px)}
      .kithub-guide:focus-visible{outline:2px solid var(--dsw-alias-brand-primary,#0f766e);outline-offset:2px}
      .kithub-guide-icon{flex:none;display:inline-flex;align-items:center;justify-content:center;width:40px;height:40px;border-radius:12px;background:color-mix(in srgb,var(--dsw-alias-brand-primary,#0f766e) 10%,transparent);color:var(--dsw-alias-brand-primary,#0f766e);border:1px solid color-mix(in srgb,var(--dsw-alias-brand-primary,#0f766e) 18%,transparent)}
      .kithub-guide-text{display:flex;flex-direction:column;gap:2px;min-width:0;flex:1}
      .kithub-guide-title{font-weight:650;font-size:13.5px;letter-spacing:-.01em;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
      .kithub-guide-desc{color:var(--dsw-alias-label-secondary,#61706b);font-size:12px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
      .kithub-guide-meta{display:inline-flex;align-items:center;gap:6px;flex:none;color:var(--dsw-alias-label-secondary,#61706b);font-size:11px;font-weight:650}
      .kithub-dot{width:7px;height:7px;border-radius:50%;background:var(--kithub-idle);display:inline-block}
      .kithub-dot.ready{background:var(--dsw-alias-state-success-primary,#15803d)}
      .kithub-dot.warn{background:var(--dsw-alias-state-warn-primary,#b45309)}
      .kithub-dot.error{background:var(--dsw-alias-state-error-primary,#b91c1c)}
      .kithub-menurow{appearance:none;display:flex;align-items:center;gap:8px;width:100%;padding:8px 10px;border:0;border-radius:8px;background:transparent;color:inherit;font:inherit;font-size:12.5px;text-align:left;cursor:pointer}
      .kithub-menurow:hover{background:var(--dsw-alias-bg-layer-2,#f3f6f4)}
      .kithub-menurow:focus-visible{outline:2px solid var(--dsw-alias-brand-primary,#0f766e);outline-offset:-2px}
      .kithub-cbtn{appearance:none;display:inline-flex;align-items:center;justify-content:center;width:28px;height:28px;border:0;border-radius:8px;background:transparent;color:var(--dsw-alias-label-secondary,#61706b);cursor:pointer;transition:background .16s ease,color .16s ease}
      .kithub-cbtn:hover{background:var(--dsw-alias-bg-layer-2,#f3f6f4);color:var(--dsw-alias-label-primary,#17231f)}
      .kithub-cbtn:focus-visible{outline:2px solid var(--dsw-alias-brand-primary,#0f766e);outline-offset:2px}
      .kithub[data-narrow="1"] .kithub-list,.kithub[data-narrow="1"] .kithub-skeleton{grid-template-columns:1fr}
      .kithub[data-narrow="1"] .kithub-tooltitle,.kithub[data-narrow="1"] .kithub-tooldesc{white-space:normal}
      .kithub[data-narrow="1"] .kithub-sub{display:none}
      @media (max-width:520px){.kithub-trigger{min-height:56px;padding:10px}.kithub-overlay{padding:10px;align-items:flex-end}.kithub-overlay .kithub-dialog{max-height:88vh;border-radius:16px;padding:16px}.kithub-guide{min-height:60px;padding:10px}.kithub-search input{height:40px}}
      @media (prefers-reduced-motion:reduce){.kithub *{animation:none !important;transition:none !important}.kithub-chevron{transition:none}}
    `;

    /* ------------------------------------------------------------------ */
    /* Components                                                          */
    /* ------------------------------------------------------------------ */

    function ToolRow({ ctx, tool, t, snapshot, sessionId, expanded, onToggle, onCopy, copiedId }) {
      const status = statusOf(snapshot, tool);
      const badge = statusBadge(t, tool, status);
      const title = t(`tool${tool.id.charAt(0).toUpperCase()}${tool.id.slice(1)}Title`);
      const description = t(`tool${tool.id.charAt(0).toUpperCase()}${tool.id.slice(1)}Desc`);
      const detailId = `kithub-detail-${tool.id}`;
      const localizeKey = (key) => {
        const map = {
          factsGlobal: "factsGlobal",
          factsProject: "factsProject",
          factsConfigured: "factsConfigured",
          factsProjects: "factsProjects",
          factsKit: "factsKit",
          factsUser: "factsUser",
          factsWorkspaces: "factsWorkspaces",
          factsSessions: "factsSessions",
          factsPhase: "factsPhase",
          factsEvidence: "factsEvidence",
          factsFound: "factsFound",
          factsProfiles: "factsProfiles",
        };
        return t(map[key] ?? key);
      };

      const action = tool.action ?? { kind: "none" };
      let actionNode = null;
      if (action.kind === "command") {
        actionNode = h(
          "div",
          { className: "kithub-actions" },
          h("code", { className: "kithub-code" }, action.value),
          h(
            "button",
            { type: "button", className: "kithub-btn", onClick: () => onCopy(tool.id, action.value) },
            h(Glyph, { name: copiedId === tool.id ? "check" : "copy", size: 14 }),
            copiedId === tool.id ? t("actionCopied") : t("actionCopy"),
          ),
        );
      } else if (action.kind === "settings") {
        const path = t("hintSettings", { section: t(action.section) });
        actionNode = h(
          "div",
          { className: "kithub-actions" },
          h("span", { className: "kithub-hint" }, path),
          h(
            "button",
            { type: "button", className: "kithub-btn", onClick: () => onCopy(tool.id, path) },
            h(Glyph, { name: copiedId === tool.id ? "check" : "copy", size: 14 }),
            copiedId === tool.id ? t("actionCopied") : t("actionCopy"),
          ),
        );
      } else if (action.kind === "hook") {
        const available = typeof window !== "undefined" && typeof window[action.name] === "function";
        actionNode = h(
          "div",
          { className: "kithub-actions" },
          h(
            "button",
            {
              type: "button",
              className: "kithub-btn primary",
              disabled: !available,
              onClick: () => {
                if (!available) return;
                try {
                  window[action.name](sessionId);
                } catch {
                  /* the tool owns its own failure UI */
                }
              },
            },
            h(Glyph, { name: "hub", size: 14 }),
            available ? t("actionOpen") : t("actionMissing"),
          ),
        );
      } else if (action.hint !== undefined) {
        actionNode = h("p", { className: "kithub-hint" }, t(action.hint));
      }

      const hint =
        action.kind === "command" ? h("p", { className: "kithub-hint" }, t("hintCommand")) : action.kind === "hook" ? h("p", { className: "kithub-hint" }, t("hintHook")) : null;

      return h(
        "li",
        { className: `kithub-tool${expanded ? " expanded" : ""}`, "data-tool": tool.id, "data-status": status.state },
        h(
          "button",
          {
            type: "button",
            className: "kithub-trigger",
            "aria-expanded": expanded,
            "aria-controls": detailId,
            onClick: () => onToggle(tool.id),
          },
          h("span", { className: "kithub-toolicon", "aria-hidden": "true" }, h(Glyph, { name: tool.icon, size: 17 })),
          h(
            "span",
            { className: "kithub-tooltext" },
            h("span", { className: "kithub-tooltitle" }, title),
            h("span", { className: "kithub-tooldesc" }, description),
          ),
          h(
            "span",
            { className: "kithub-trailing" },
            h("span", { className: `kithub-badge ${badge.tone}`, title: badge.label, "aria-label": badge.label }, badge.text),
            h(Glyph, { name: "chevron", size: 15, className: "kithub-chevron" }),
          ),
        ),
        expanded
          ? h(
              "div",
              { className: "kithub-detail", id: detailId, role: "region", "aria-label": title },
              h("p", { className: "kithub-desc-full" }, description),
              tool.facts.length > 0
                ? h(
                    "div",
                    { className: "kithub-facts" },
                    tool.facts.map(([labelKey, dataKey], index) =>
                      h(
                        "div",
                        { className: "kithub-fact", key: `${tool.id}-${index}` },
                        h("span", null, localizeKey(labelKey)),
                        h("b", null, String(status.facts?.[dataKey] ?? "—")),
                      ),
                    ),
                  )
                : null,
              actionNode,
              hint,
            )
          : null,
      );
    }

    function HubPanel({ ctx, t, variant, onClose, sessionId }) {
      const { snap, reload } = useHubStatus(ctx);
      const [query, setQuery] = useState("");
      const [expanded, setExpanded] = useState(variant === "overlay" ? "mcp" : null);
      const [copiedId, setCopiedId] = useState(null);
      const [narrow, setNarrow] = useState(false);
      const rootRef = useRef(null);
      const copyTimer = useRef(null);

      useEffect(() => {
        const node = rootRef.current;
        if (node === null || typeof ResizeObserver === "undefined") return;
        const observer = new ResizeObserver((entries) => {
          const width = entries[0]?.contentRect?.width ?? 0;
          setNarrow(width > 0 && width < 420);
        });
        observer.observe(node);
        return () => observer.disconnect();
      }, []);

      useEffect(() => () => {
        if (copyTimer.current !== null) clearTimeout(copyTimer.current);
      }, []);

      const data = snap.data;
      const titleOf = (tool) => `${t(`tool${tool.id.charAt(0).toUpperCase()}${tool.id.slice(1)}Title`)} ${t(`tool${tool.id.charAt(0).toUpperCase()}${tool.id.slice(1)}Desc`)}`;
      const filtered = useMemo(() => {
        const needle = query.trim().toLocaleLowerCase();
        if (needle.length === 0) return TOOLS;
        return TOOLS.filter((tool) => titleOf(tool).toLocaleLowerCase().includes(needle) || tool.id.includes(needle));
      }, [query, t]);

      const grouped = useMemo(() => GROUPS.map((group) => ({ ...group, tools: filtered.filter((tool) => tool.group === group.id) })).filter((group) => group.tools.length > 0), [filtered]);
      const total = TOOLS.length;
      const shown = filtered.length;

      const onCopy = useCallback(async (toolId, text) => {
        try {
          const ok = await copyToClipboard(text);
          if (!ok) throw new Error("copy failed");
          setCopiedId(toolId);
          if (copyTimer.current !== null) clearTimeout(copyTimer.current);
          copyTimer.current = setTimeout(() => setCopiedId(null), 1800);
        } catch {
          setCopiedId(null);
        }
      }, []);

      const platform = platformLabel(t, data?.kit?.platform ?? "");
      const kitVersion = data?.kit?.version ?? "—";

      const header = h(
        "header",
        { className: "kithub-header" },
        h(
          "div",
          null,
          h("p", { className: "kithub-eyebrow" }, t("hubEyebrow")),
          h("h2", { className: "kithub-title" }, t("hubTitle")),
          h("p", { className: "kithub-sub" }, t("hubSub")),
        ),
        h(
          "div",
          { className: "kithub-toolbar" },
          h("span", { className: "kithub-chip" }, `${t("footerVersion")} `, h("b", null, kitVersion)),
          h("span", { className: "kithub-chip" }, platform),
          h(
            "button",
            {
              type: "button",
              className: `kithub-iconbtn${snap.phase === "refreshing" ? " spin" : ""}`,
              "aria-label": t("hubRefresh"),
              title: t("hubRefresh"),
              onClick: () => reload(true),
              disabled: snap.phase === "refreshing",
            },
            h(Glyph, { name: "refresh", size: 16 }),
          ),
          variant === "overlay" && onClose !== undefined
            ? h(
                "button",
                { type: "button", className: "kithub-iconbtn", "aria-label": t("hubClose"), title: t("hubClose"), onClick: onClose },
                h(Glyph, { name: "close", size: 16 }),
              )
            : null,
        ),
      );

      const search = h(
        "div",
        { className: "kithub-search" },
        h(Glyph, { name: "search", size: 15 }),
        h("input", {
          type: "search",
          value: query,
          "aria-label": t("searchLabel"),
          placeholder: t("searchPlaceholder"),
          autoComplete: "off",
          onChange: (event) => setQuery(event.target.value),
          onKeyDown: (event) => {
            if (event.key === "Escape" && query.length > 0) {
              event.stopPropagation();
              setQuery("");
            }
          },
        }),
        query.length > 0
          ? h("button", { type: "button", className: "kithub-search-clear", onClick: () => setQuery("") }, t("searchClear"))
          : null,
      );

      let body = null;
      if (snap.phase === "loading" && data === null) {
        body = h(
          "div",
          { className: "kithub-skeleton", "aria-hidden": "true" },
          [0, 1, 2, 3, 4, 5].map((index) => h("div", { className: "kithub-sk", key: index })),
        );
      } else if (snap.phase === "error" && data === null) {
        body = h(
          "div",
          { className: "kithub-error", role: "alert" },
          h(Glyph, { name: "warn", size: 18 }),
          h("p", null, t("hubLoading")),
          h("code", null, snap.error ?? ""),
          h("button", { type: "button", className: "kithub-btn primary", onClick: () => reload(true) }, t("hubRetry")),
        );
      } else if (grouped.length === 0) {
        body = h("div", { className: "kithub-empty" }, h(Glyph, { name: "search", size: 18 }), h("p", null, t("searchEmpty")));
      } else {
        body = h(
          "div",
          { className: "kithub-groups", style: { display: "flex", flexDirection: "column", gap: "14px" } },
          grouped.map((group) =>
            h(
              "section",
              { className: "kithub-group", key: group.id, "aria-labelledby": `kithub-g-${group.id}` },
              h("h3", { className: "kithub-grouptitle", id: `kithub-g-${group.id}` }, t(group.label)),
              h(
                "ul",
                { className: "kithub-list" },
                group.tools.map((tool) =>
                  h(ToolRow, {
                    key: tool.id,
                    ctx: ctx,
                    tool: tool,
                    t: t,
                    snapshot: data,
                    sessionId: sessionId,
                    expanded: expanded === tool.id,
                    onToggle: (id) => setExpanded((previous) => (previous === id ? null : id)),
                    onCopy: onCopy,
                    copiedId: copiedId,
                  }),
                ),
              ),
            ),
          ),
        );
      }

      return h(
        "div",
        { className: "kithub", ref: rootRef, "data-narrow": narrow ? "1" : "0", "data-tools-hub": variant },
        header,
        search,
        h(
          "p",
          { className: "kithub-count", role: "status", "aria-live": "polite" },
          data?.generatedAt
            ? `${t("searchCount", { n: shown, total })} · ${t("updatedAt", { time: new Date(data.generatedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) })}`
            : t("searchCount", { n: shown, total }),
        ),
        body,
        h(
          "footer",
          { className: "kithub-foot" },
          h("span", null, t("footerNote")),
          h("span", null, `v${kitVersion} · ${platform}`),
        ),
      );
    }

    function HubOverlay({ t }) {
      const open = useOverlayOpen();
      const dialogRef = useRef(null);
      const previousFocus = useRef(null);

      useEffect(() => {
        if (!open) return;
        previousFocus.current = typeof document !== "undefined" ? document.activeElement : null;
        const onKeyDown = (event) => {
          if (event.key === "Escape") {
            event.stopPropagation();
            overlayStore.set(false);
          }
        };
        document.addEventListener("keydown", onKeyDown, true);
        const focusTimer = setTimeout(() => {
          const first = dialogRef.current?.querySelector("input, button");
          if (first !== undefined && first !== null) first.focus();
          else dialogRef.current?.focus();
        }, 30);
        return () => {
          document.removeEventListener("keydown", onKeyDown, true);
          clearTimeout(focusTimer);
          if (previousFocus.current !== null && typeof previousFocus.current.focus === "function") previousFocus.current.focus();
        };
      }, [open]);

      if (!open) return null;
      return h(
        "div",
        {
          className: "kithub-overlay",
          onMouseDown: (event) => {
            if (event.target === event.currentTarget) overlayStore.set(false);
          },
        },
        h(
          "div",
          { className: "kithub-dialog", role: "dialog", "aria-modal": "true", "aria-label": t("hubTitle"), tabIndex: -1, ref: dialogRef },
          h(HubPanel, { ctx: overlayStore.ctx, t: t, variant: "overlay", onClose: () => overlayStore.set(false), sessionId: overlayStore.sessionId }),
        ),
      );
    }

    /* ------------------------------------------------------------------ */
    /* Registration                                                        */
    /* ------------------------------------------------------------------ */

    /**
     * Pure mode decision, kept separate so it can be tested without a live
     * client: a forced override wins, otherwise a working private registry
     * enables native Start cards and everything else falls back to the menu.
     */
    function chooseMode(forced, tabsAvailable) {
      return forced === "menu" || tabsAvailable !== true ? "menu" : "tabs";
    }

    function apply(ctx) {
      overlayStore.ctx = ctx;

      ctx.effect(() => {
        const style = document.createElement("style");
        style.id = "dsh-tools-hub";
        style.textContent = CSS;
        document.head.appendChild(style);
        return () => style.remove();
      }, "tools-hub: styles");

      ctx.effect(() => ctx.locale.register(NS, DICTS), "tools-hub: locale");

      let forced = null;
      try {
        forced = typeof localStorage !== "undefined" ? localStorage.getItem(MODE_KEY) : null;
      } catch {
        forced = null;
      }

      try {
        window.__DSH_TOOLS_HUB_UI__ = {
          mode: "pending",
          open: () => overlayStore.set(true),
          close: () => overlayStore.set(false),
          isOpen: () => overlayStore.open,
          snapshot: () => cache.data,
          reload: () => {
            cache = { at: 0, data: null };
            return loadStatus(ctx, true);
          },
          tabsAvailable: false,
        };
      } catch {
        /* hardened page */
      }

      // Overlay host: used by the fallback menu row and by the composer button.
      ctx.effect(() =>
        ctx.slots.inject("shell.overlay", () =>
          ctx.slots.register(
            {
              name: "shell.overlay",
              id: "dsh-tools-hub",
              order: 720,
              locale: NS,
            },
            HubOverlay,
          ),
        ),
        "tools-hub: overlay",
      );

      // Composer toolbar: a compact entry point that works in every DSH build.
      ctx.effect(() =>
        ctx.slots.inject("conversation.input.left", () =>
          ctx.slots.register(
            {
              name: "conversation.input.left",
              id: "dsh-tools-hub",
              order: 40,
              locale: NS,
            },
            function ComposerButton({ t, sessionId }) {
              const label = t("guideTitle");
              return h(
                "button",
                {
                  type: "button",
                  className: "kithub-cbtn",
                  "aria-label": label,
                  title: label,
                  "data-tools-hub-button": true,
                  onClick: () => {
                    overlayStore.sessionId = sessionId;
                    overlayStore.set(true);
                  },
                },
                h(Glyph, { name: "hub", size: 16 }),
              );
            },
          ),
        ),
        "tools-hub: composer button",
      );

      let settled = false;
      const settle = (mode, tabs) => {
        if (settled) return;
        settled = true;
        try {
          if (window.__DSH_TOOLS_HUB_UI__ !== undefined) {
            window.__DSH_TOOLS_HUB_UI__.mode = mode;
            window.__DSH_TOOLS_HUB_UI__.tabsAvailable = tabs !== undefined;
          }
        } catch {
          /* hardened page */
        }
        if (tabs === undefined) registerMenuMode();
        else registerTabsMode(tabs);
      };

      // The private registry is provided by another package. Dynamic client
      // halves may be applied before it exists, so wait for it briefly and
      // fall back to the menu integration when the build does not have it.
      // The right sidebar (and its private registry) is provided by another
      // package that may mount after this one. Wait for the sidebar service
      // itself, then decide once: native cards when the registry works,
      // otherwise the “more tools” menu row.
      const getService = (name) => {
        try {
          return typeof ctx.get === "function" ? ctx.get(name) : undefined;
        } catch {
          return undefined;
        }
      };
      const rightbarReady = () => getService("sidebarRight") !== undefined;
      const registry = () => getService("sidebarRightTabs");
      if (forced === null && typeof ctx.get !== "function") {
        // A context without service lookup cannot host a native card: use the
        // menu/overlay integration right away (also keeps the smoke test fast).
        settle("menu");
        return;
      }
      const tabs = chooseMode(forced, false) === "menu" ? undefined : registry();
      if (forced === "menu") {
        if (rightbarReady()) settle("menu");
        else {
          let tries = 0;
          const timer = setInterval(() => {
            tries += 1;
            if (rightbarReady()) {
              clearInterval(timer);
              settle("menu");
            } else if (tries >= 60) {
              clearInterval(timer);
              settle("menu");
            }
          }, 250);
          ctx.effect(() => () => clearInterval(timer), "tools-hub: wait for menu owner");
        }
      } else if (typeof tabs?.register === "function" && rightbarReady()) settle("tabs", tabs);
      else {
        let tries = 0;
        const timer = setInterval(() => {
          tries += 1;
          const found = registry();
          // Register only once the sidebar itself is mounted: the tab body and
          // the guide card are slots declared by that package.
          if (typeof found?.register === "function" && rightbarReady()) {
            clearInterval(timer);
            settle("tabs", found);
          } else if (tries >= 60) {
            clearInterval(timer);
            if (typeof found?.register === "function") settle("tabs", found);
            else settle("menu");
          }
        }, 250);
        ctx.effect(
          () => () => {
            clearInterval(timer);
          },
          "tools-hub: wait for rightbar",
        );
      }

      function registerTabsMode(tabs) {

          ctx.effect(() => {
            const dispose = tabs.register({
              id: TAB_ID,
              kind: TAB_KIND,
              multiple: false,
              priority: "extension",
              title: () => ctx.locale.bind(NS)("tabTitle"),
              guide: [
                {
                  id: "hub",
                  order: 40,
                  title: () => ctx.locale.bind(NS)("guideTitle"),
                  description: () => ctx.locale.bind(NS)("guideDesc"),
                  icon: function HubIcon(props) {
                    return h(Glyph, { name: "hub", size: props?.size ?? 24 });
                  },
                },
              ],
            });
            return () => {
              try {
                dispose();
              } catch {
                /* already disposed */
              }
            };
          }, "tools-hub: tab type");

          ctx.effect(() =>
            ctx.slots.inject("sidebar.right.pane.tab", () =>
              ctx.slots.register(
                { name: "sidebar.right.pane.tab", key: TAB_ID, locale: NS },
                function HubBody({ t, sessionId }) {
                  return h(HubPanel, { ctx: ctx, t: t, variant: "tab", sessionId: sessionId });
                },
              ),
            ),
            "tools-hub: tab body",
          );

          ctx.effect(() =>
            ctx.slots.inject("sidebar.right.pane.tab.title", () =>
              ctx.slots.register(
                { name: "sidebar.right.pane.tab.title", key: TAB_ID, locale: NS },
                function HubTitle({ t }) {
                  return h("span", null, t("tabTitle"));
                },
              ),
            ),
            "tools-hub: tab title",
          );

          // Custom Start card: same card geometry as the shipped entries, plus a
          // live status dot and the kit version so the zone answers "does it work?"
          ctx.effect(() =>
            ctx.slots.inject("sidebar.right.tab.guide.entry", () =>
              ctx.slots.register(
                { name: "sidebar.right.tab.guide.entry", key: TAB_ID, locale: NS },
                function GuideCard(props) {
                  const t = props.t;
                  const { snap } = useHubStatus(ctx);
                  const { tab } = props.useTabInfo();
                  const status = statusOf(snap.data, TOOLS[0]);
                  const tone = ["ready", "warn", "empty", "error", "unknown"].includes(status.state) ? status.state : "unknown";
                  return h(
                    "button",
                    {
                      type: "button",
                      className: "kithub-guide",
                      "data-tools-hub-guide": true,
                      "aria-label": `${t("guideTitle")} — ${t("guideDesc")}. ${t("guideMeta", { n: TOOLS.length })}`,
                      onClick: () => tab.actions.openTab(TAB_KIND, { replaceTab: true }),
                    },
                    h("span", { className: "kithub-guide-icon", "aria-hidden": "true" }, h(Glyph, { name: "hub", size: 22 })),
                    h(
                      "span",
                      { className: "kithub-guide-text" },
                      h("span", { className: "kithub-guide-title" }, t("guideTitle")),
                      h("span", { className: "kithub-guide-desc" }, t("guideDesc")),
                    ),
                    h(
                      "span",
                      { className: "kithub-guide-meta" },
                      h("span", { className: `kithub-dot ${tone}` }),
                      h("span", { "aria-hidden": "true" }, snap.phase === "loading" ? "…" : TOOLS.length),
                    ),
                  );
                },
              ),
            ),
            "tools-hub: guide card",
          );

      }

      function registerMenuMode() {
        // Fallback for builds where the private tab registry is unavailable.
        ctx.effect(() =>
          ctx.slots.inject("sidebar.right.tab.guide.actions", () =>
            ctx.slots.register(
              {
                name: "sidebar.right.tab.guide.actions",
                id: "dsh-tools-hub",
                order: 5,
                locale: NS,
              },
              function MenuRow({ t, onDismiss }) {
                return h(
                  "button",
                  {
                    type: "button",
                    className: "kithub-menurow",
                    onClick: () => {
                      if (typeof onDismiss === "function") onDismiss();
                      overlayStore.set(true);
                    },
                  },
                  h(Glyph, { name: "hub", size: 16 }),
                  h("span", null, t("menuOpen")),
                );
              },
            ),
          ),
          "tools-hub: fallback menu row",
        );
      }
    }

    exports.apply = apply;
    exports.inject = ["slots", "locale", "connection"];
    // Read-only test surface: catalog, dictionaries and the mode helper.
    exports.__test = { TOOLS, GROUPS, DICTS, chooseMode };
    return module.exports;
  },
});
