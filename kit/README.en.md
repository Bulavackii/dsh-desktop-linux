# DSH Desktop Kit 2.45.1

[Русский](README.md) · **English**

**The DeepSeek Harness desktop kit: a full-width conversation, a `Ctrl+K` command palette, and file previews in one window with an explicit Close button — with evidence, not promises.**

25 plugins and 38 skills in one npm package: **Aurora Shell** (the right dock and the session panel are removed, a Ctrl+K command palette replaces the Start launchpad, the interface is redesigned, 2.44 turns the view switcher into a segmented control and brings chat file previews back, and 2.45 makes the preview a single window with an explicit Close button), a quality mission with phases and G0..G13 gates, browser QA with interactions/accessibility/performance, 14 project roles (ui-critic, a11y, cms-ops, release-ops, builder in a worktree), phase-aware skill routing with a token budget, a read-only swarm with a shared board, a research ledger with source checks, MCP with OAuth 2.1 / sampling / elicitation, a local marketplace, an IDE bridge, guardrails, project memory, checkpoints, `/kit doctor|plan|tune`, and a Russian-first UI.

![DSH Desktop Kit 2.45: Aurora Shell — the right panel is gone](https://cdn.jsdelivr.net/gh/Bulavackii/dsh-desktop-linux@kit-v2.45.1/kit/docs/images/hero-2.45.png)

**Read the release story:** [«The right panel that ate the screen»](docs/STORY-2.44.md) (Russian) — how the view tabs and chat file links were found and fixed; [how we write](docs/EDITORIAL.md) — the editorial standard and references.

> The Russian [README.md](README.md) is the canonical document. This page is a compact English map for npm and GitHub readers.

## What's new in 2.45.1

**The preview no longer hides under the Windows window controls.**

On Windows, DeepSeek Harness draws its caption and the minimise/maximise/close controls over the top 40–42 px of the window (`html[data-windows-titlebar]`, `--dsh-windows-titlebar-height`). The drawer and the Aurora bar used `top: 0`, so the native controls covered `Esc` and **Close** — the only ways out were the `Esc` key or a backdrop click. Now the drawer and the bar start below the caption (`--aurora-titlebar-top`), and fullscreen drops the offset: the Close button is visible and clickable. Verified with a simulated 42 px caption: drawer column `[619, 42, 821, 729]`, bar `[620, 42, 820, 48]`, button `[1330, 49, 100, 34]`; `elementFromPoint` at its centre returns the button itself; `Esc` and the backdrop still close.

- **Checks:** 311 Aurora Shell assertions, a 56-step `npm test`; report [docs/TEST-2.45.1.md](docs/TEST-2.45.1.md).

## What's new in 2.45.0

**File previews: one window, one Close button.**

- **One file instead of a tab pile.** In 2.44 the preview reused the dock, and the dock accumulates tabs: five clicks — five tabs with tiny close crosses; you could not close everything at once, and tabs came back after collapsing. Now exactly one file is open: every new click replaces the previous one, extra tabs are closed automatically, and DSH's dock tab strip is hidden inside the drawer.
- **Own header and a real button.** The top bar is Aurora: file icon, name, "File preview" meta, `Esc` hint and a **Close** button (34 px, with a cross, `aria-label="Close file preview"`). Below it stays the native path bar with reload, open-in-app and the file tree.
- **Close in one action:** the Close button, `Esc`, a backdrop click or the native tab cross. Focus returns to the link, the chat is full width again, no tabs remain.
- **Palette on top:** `Ctrl+K` opens above the drawer (`z-index: 15`, below DSH's overlay layer); after `Esc` the drawer is still there. On narrow screens (≤420 px) the meta label hides and the Close button stays; the floating skills pill stays out of the drawer.
- **Checks:** 307 Aurora Shell assertions, a 56-step `npm test`, a live run at 1440/768/390 in light and dark. Report: [docs/TEST-2.45.0.md](docs/TEST-2.45.0.md).

## What's new in 2.44.0

**Aurora, second pass: the view tabs are a real control, chat file links open again, plus an editorial upgrade.**

- **Segmented view switcher.** DSH ships underline tabs with negative hit margins (`margin: -10px -10px 0`), so the Aurora pill overlapped its own tabs by 18 px and the active thumb was white on near-white. Now: a 253×36 track, a white thumb with emerald text and extra weight, a matching 36×36 `⋯` button, and `←`/`→`/`Home`/`End` switching views. The row keeps its full width — DSH measures it and collapses views into `⋯` when it looks narrow. Measurements: [STORY-2.44.md](docs/STORY-2.44.md).
- **Chat file links open in a drawer.** Clicking a link such as `nvidia-overlay\game-foreground.png` opens DSH's native preview in a fixed drawer of `min(820px, 94vw)`, so the chat stays 1159 px wide at 1440 and 390 px on a phone. `Esc`, the backdrop, the tab close button or the native collapse button close it; focus returns to the link; the drawer exposes `role="dialog"`, `aria-modal` and a Tab trap. Zoom, "Open in Paint" and "File not found" are native.
- **Editorial:** a long-read [STORY-2.44.md](docs/STORY-2.44.md), the standard [EDITORIAL.md](docs/EDITORIAL.md) with references (NN/g, Apple HIG, Material 3, Carl Zimmer, The Open Notebook, FEMS, Quanta, Ilyakhov), and a rewritten README.
- **Checks:** 287 Aurora Shell assertions, a 56-step `npm test`, and a live run on DSH 0.3.0-rc.1 and rc.2 at 1440/1024×768/768×1024/844×390/390×844 in light and dark. Report: [docs/TEST-2.44.0.md](docs/TEST-2.44.0.md).

## What's new in 2.43.0

**Aurora Shell: no right panel, and a Command Palette instead of the Start launchpad.**

- **The right dock is gone.** Start, Files, Terminal, Browser, session log, Tools Hub and More tools
  are hidden, not merely collapsed: the expand button is removed, the column reserves no width and the
  open shortcut is suppressed. The floating Session panel (Environment / Subagents) is hidden too, so
  the conversation uses the full width. Restore any part with `localStorage["dsh-aurora:rightbar"] = "on"`
  or `"dsh-aurora:session-panel"`; disable the layer with `localStorage["dsh-aurora:off"] = "1"`.
- **Command Palette `Ctrl+K` / `⌘K`:** new session, workspace files, skills catalog, DSH tools, plugins,
  toggle the left sidebar, light/dark/system theme, settings; session search by title from the session
  catalog (`ctx.sessions.list`), plus content search through `ctx.sessions.search` when full-text is
  enabled. Full keyboard support, focus trap and restore, `role=dialog` / `combobox` / `listbox`, ru/en/zh.
- **Interface redesign (AURORA over the DSH theme tokens):** emerald accent in light and mint in dark,
  primary New Session button, workspace and selected-session rows, segmented Chat / Trajectory / Stats
  switcher, blurred header, user bubble, Markdown and code typography, elevated composer with a focus
  ring and accent send button, refreshed dialogs, collapsed-rail fixes, reduced motion, 44 px targets.
- **New plugin `dsh-aurora-shell`**, 241 checks in `tools/aurora-shell-tests.mjs`, live run on
  DSH 0.3.0-rc.1 and rc.2 at 1440/1024/768/844×390/390 in light and dark with zero horizontal scroll.
  Report: `docs/TEST-2.43.0.md`; compatibility: `docs/COMPATIBILITY.md`.

## What's new in 2.42.0

Cross-platform: Linux and macOS are supported now, 23 audit findings addressed.

- **browser_qa works on Linux again (P0).** The Chromium profile lives in `~/Snap/chromium/dsh-browser-qa`
  (override with `DSH_BROWSER_QA_TMP`): snap-confined Chromium cannot see `/tmp`, which made every
  browser_qa action fail with "did not expose a DevTools port". Chrome now runs in its own process
  group, so the exit guard no longer leaves dozens of processes behind.
- **Install, diagnose and uninstall on Linux/macOS:** `install.sh`, `doctor.sh`, `uninstall.sh` plus
  `tools/{install,doctor,kit-env,uninstall}.mjs`; the PowerShell drivers delegate to the Node driver
  when `tools/kit-env.ps1` is missing (npm installs always failed before).
- **`/kit doctor`** finds the `dsh` CLI and Chromium through POSIX paths (snap, deb, flatpak, macOS).
- **MCP catalog** builds `npx` presets per platform (`cmd.exe /d /s /c` on Windows only).
- **`quality_gate accept/release`** on Windows: `\` in paths is no longer an escape, `.cmd` shims run
  through ComSpec, shell metacharacters stay rejected.
- **PowerShell 5.1 + Cyrillic:** manifests are read as UTF-8, so `C:\Users\Иван\...` stays intact.
- **Skills:** the wow-design check step uses the cross-platform `browser_qa`; the seo scripts require
  `playwright-core` explicitly and find Chrome on Linux/macOS.
- Node.js requirement is **22+** (WebSocket/zstd). Tests: `npm run test:crossplatform`.

## What's new in 2.40.0

**Built from an analysis of 147 chats: less friction, more evidence.**

- **Roles heal themselves:** `/kit roles` lists stale `.dsh/agents/*.md`, `/kit roles --fix` adds missing tools (`skill`, `read_image`, `web_fetch`, `browser_qa`, `glob`…), preserves user edits and backs up every file. This addresses 108 allowlist errors from the history.
- **`browser_qa` cannot fail on lossless JSON:** `NaN`/`Infinity` are normalised; new `visual` (text visual brief for models without vision) and `rules` (project design rules) actions.
- **Search and digest across all chats:** new `dsh-session-insights` plugin with `session_insights` (`search`/`digest`/`list`), local-only, with token/path redaction.
- **Safe update:** `/kit update` and `tools/update.mjs` print a plan, detach a junction without recursive delete, back up the profile and roll back on failure.
- **Non-git checkpoints:** `checkpoint` snapshots plain folders and restore never deletes later files.
- **`/kit doctor` checks project roots** from `projects-memory/registry.json`.
- **`guardrails action=explain`** shows which rule fired; **`/mcp add <id> <command> …`** registers a local MCP server.
- 22 plugins, 38 skills. New tests: roles, lossless JSON, session insights, non-git checkpoints, update, project roots, explain, MCP add.

## What's new in 2.39.6

- **Dialog closes with `inert`, not `aria-hidden`:** the kit demo no longer leaves focusable children in a hidden block, so a static a11y audit does not report a false `serious`.
- **Sharper a11y audit:** `browser_qa` ignores `aria-hidden` blocks that are not rendered (`display:none`/`visibility:hidden`) and no longer prints FAIL for programmatic-only focus that is not keyboard-visible.

## What's new in 2.38.0

- **ComfyUI first for images:** the autopilot routes image requests to `visual-studio`; `content-writing`, `skills-router` and `visual-studio` know the local ComfyUI as the first route.
- **Old installs heal:** `skills-sync` recognises a kit copy from any released version (per-version baseline + provenance marker) and updates it with a backup; a real user edit stays untouched.
- **`build:baseline`:** `tools/build-baseline.mjs` records a released-version baseline so old copies are adopted instead of staying "user-owned" forever.
- **Release consistency gate:** `tools/check-release-consistency.mjs` runs inside `npm test` and compares versions across package/README/CHANGELOG/measured/manifest plus skill hashes before packing.
- **CRLF fix:** `hashSkillDir` hashes text with LF line endings and keeps binary bytes; `hashSkillDirRaw` still recognises copies installed before the fix. A Windows checkout with `core.autocrlf=true` no longer reports a fake manifest drift or a fake user edit.
- **2.38.0:** the manifest and baseline were rebuilt on EOL-independent hashes; 21 plugins, 38 skills.

## What's new in 2.37.0

- **`editorial-pipeline` skill:** brief → references and style map → fact table → draft → fact-check → legal/ethics → SEO → visual → delivery; modes for article, story, review, press release and government post.
- **`visual-studio` skill:** art direction, design route without AI, API generation, local ComfyUI, provenance, licensing and QA.
- **`tools/visual-studio.mjs`:** local cover/card generator (editorial/dark/quote/stat), HTML + PNG through Chrome, `visual.json` provenance; no network, no AI.
- **Fact and style gates:** `fact-ledger`, `style` and `gov-public` fix sources, voice type and taboos; "interesting" means structure, specifics and rhythm, not decoration.
- **Government/medical/reviews gate:** official sources, 118н/152-ФЗ/38-ФЗ, no invented reviews or personal data.
- **Visual ethics:** an AI image is never passed off as a documentary photo; provenance, license, cost and label live next to the file.
- **Tests:** `tools/editorial-tests.mjs` checks skills, manifest and cover generation; added to the 44-step runner.

## What's new in 2.34.1

- **Package description has no hardcoded version.** The DSH plugin card shows the real `version` (2.34.1) instead of a stale "2.31.0" in `description`; release consistency now rejects a semver string in the description.
- **New 2.34.1 hero** (`docs/images/hero-2.34.1.png`, 2400×1260, no overflow, no console errors) and synchronized H1/alt/docs.

## What's new in 2.34.0

- **Race-free writer locks:** O_EXCL acquire, 30s heartbeat, PID liveness and stale-lock takeover; two `project_agent` writers can no longer start in one root.
- **Reliable test runner:** `npm test` runs `node tools/run-tests.mjs`, so no PowerShell/`&&` wrapper hides the failing step.
- **Release waits for the registry:** `release.mjs --publish` polls the packument for up to 10 minutes and distinguishes visible / still-processing / staged instead of treating npm exit 0 as live.
- **Atomic checkpoints with secret scan:** snapshot goes to a temporary directory and is renamed; files with detected secrets are skipped; the last 20 snapshots are kept.
- **Critical-scenario coverage:** with `.dsh/quality/ui.json`, one passing `interact` is not enough; each listed scenario needs its own run.
- **Runtime survives restart:** `guardrails action=runtime` persists a bounded snapshot in `~/.dsh/agent-extensions/runtime.json`; command text is still not stored.
- **Role budget/isolation:** `max_turns` and `skills` are injected into the role prompt; `isolation: worktree` creates a worktree for a single run.
- **Manifest version gate:** release consistency now checks `skills/manifest.json` against `package.json`.

## What's new in 2.33.0

- **`guardrails action=runtime`** classifies a call (`read/write/external/destructive/credential`) and records ask/deny decisions (level, mode, rule, fingerprint); command text is never stored.
- **Instruction validator** checks `AGENTS.md`/`CLAUDE.md` for broken `@import`, stale skills, duplicate root files and size; warnings appear in `<instructions-warning>`, and `/instructions` prints the report.
- **`project_memory action=health`** reports git, `.dsh`, `PROJECT.md`, AGENTS/CLAUDE, scan warnings and scan age.
- **Writer locks** stop two `project_agent` writers from starting in the same root: lock under `~/.dsh/agent-extensions/locks`, 15-minute TTL, another owner cannot release it.
- **Project OS dashboard**: `/doctor` and `/project health` show agents, instructions, locks, quality mission, hooks and checkpoints.

## What's new in 2.32.0

- **All 14 roles can load skills.** Added `skill`, `read_image`, `web_fetch` and `list_agents` where they belong; `disallowed_tools` is enforced by the child policy.
- **The UI gate now requires behaviour, not just geometry.** Strict mode needs `audit matrix=full` + `a11y serious 0` + a passing `interact` scenario; a clean audit alone no longer closes the turn.
- **Checkpoints work without git.** A non-git folder gets a file snapshot; restore never deletes files created later. Git checkpoints still leave HEAD and the user index untouched.
- **`/quality start`** creates a quality mission on demand instead of only auto-starting on a web turn.
- **Intake-first-pass** for unfamiliar tasks (PDF/DOCX/photo/maps): triage, one question round, brief freeze, source↔output verification. Spec: [docs/analysis/INTAKE-PROTOCOL.md](docs/analysis/INTAKE-PROTOCOL.md).

## What it is

The kit is a bundle for [DeepSeek Harness](https://deepseek.com) (DSH) that installs as one package and mounts 21 child plugins. It adds workflow, not a model: gates, roles, evidence, diagnostics and safe defaults.

| Area | What you get |
|---|---|
| Quality mission | `quality_gate` state machine: phases, gates G0..G13, units of work, acceptance checks, evidence log |
| Browser QA | `browser_qa`: responsive audit, interaction scenarios, WCAG 2.2 AA checks, LCP/INP/CLS budgets, pixel diff, palette contrast, cross-page consistency |
| Agents and swarms | 14 project roles, read-only swarm with a shared board, writer worktrees, team presets |
| Skills | 35 compact skill cores (`SKILL.md`) plus on-demand references; a phase-aware router with a token budget |
| Research | `research_ledger`, research-first policy, citation and source-date checks |
| Safety | Guardrails for dangerous commands, `.env`, `.ssh`, keys; sandbox audit; MCP trust default `off` |
| Memory | Project dossiers in `~/.dsh/projects-memory`, GitHub memory bridge, USB export/import |
| Diagnostics | `/kit doctor`, `/kit plan`, `/kit tune` (since 2.31.0) |
| Release | `remote_ops` (typed ssh/scp with host state diff), release pipeline, i18n dictionary pipeline |

## Requirements

- Windows 11 (primary tested platform); DSH `0.2.x`, Node.js `>= 20`.
- No runtime dependencies and no telemetry.

## Install

From npm:

```powershell
dsh plugin --profile desktop add dsh-desktop-kit@2.45.1
```

From a local clone, with the interactive installer (Windows):

```powershell
git clone https://github.com/Bulavackii/dsh-desktop-kit.git "$env:USERPROFILE\dsh-desktop-kit"
.\install.ps1 -Plan          # print the environment and the plan, change nothing
.\install.ps1                # one question, then install
.\install.ps1 -Yes           # non-interactive (scripts and CI)
```

`01-INSTALL.cmd` is the double-click entry point: it shows the same plan and asks one question. It launches PowerShell with `-ExecutionPolicy Bypass`; in a manual shell use `powershell -ExecutionPolicy Bypass -File install.ps1`.

Package: [npm](https://www.npmjs.com/package/dsh-desktop-kit/v/2.43.0) · CDN mirror: [cdn.jsdelivr.net/npm/dsh-desktop-kit@2.45.1](https://cdn.jsdelivr.net/npm/dsh-desktop-kit@2.45.1/).

Restart the DSH window after installation (`Ctrl+R`).

## Commands

| Command | What it does |
|---|---|
| `/kit status` | Installed version, mounted plugins, skill sync state, conflicts |
| `/kit doctor` | Read-only environment and profile diagnostics (dsh/Node/git/gh, Chrome/Edge, disk, MCP trust, pinned packages); home paths are printed as `%DSH_HOME%` |
| `/kit plan` | What an install/update will change, step by step, including a blocked environment; writes nothing; `--json` for machines |
| `/kit tune` | Measurements: skill catalog cost, heaviest core, 30-day skill usage, MCP and disk; writes `~/.dsh/kit-tune.json`; `--apply` records the measurements in `kit.settings.json` after a backup |
| `/kit sync` / `/kit conflicts` / `/kit force` | Skill synchronisation without overwriting your edits; conflict list; forced update with a backup |

## Checks

```powershell
npm test                          # full suite, includes diagnostics/onboarding/consistency
npm run skills:check              # every skill core stays under the 6 000-token budget
npm run build:baseline            # rebuild the released-version baseline (git tags + published npm versions)
npm run measure                   # refresh docs/measured.json + docs/MEASURED.md
npm run measure -- --check        # the stored measurements match package.json
npm run check:release             # versions agree across READMEs, measured.json and CHANGELOG
npm run verify:release -- 2.45.1  # verify the published npm artifact (after publishing)
```

## Measured, not claimed

Every number in [docs/MEASURED.md](docs/MEASURED.md) is reproducible: the command, the machine, the date and the kit version are recorded, and the raw data lives in [docs/measured.json](docs/measured.json). `npm run check:release` blocks a release when the version drifts between `package.json`, `README.md`, `README.en.md`, `CHANGELOG.md` and `measured.json`.

## Compatibility and security

- DSH `0.3.0-rc.1` and `0.3.0-rc.2` are verified with Aurora Shell (2.43–2.45.1.1); DSH `0.2.1-rc.5`, `0.2.2-rc.1` were verified on Windows 11, and `0.2.2-rc.3` is supported since 2.23.27.
- npm versions are immutable; update by installing a newer version.
- The kit ships no telemetry and no external runtime dependencies. MCP servers start only with `trusted: true`; project-level servers additionally require `.dsh/mcp.trusted`.
- Sandbox: Job Objects limit processes, memory and time. Filesystem and network isolation are **not** claimed.

## Aurora Shell (2.45.1)

![Aurora Shell: new session screen](https://cdn.jsdelivr.net/gh/Bulavackii/dsh-desktop-linux@kit-v2.45.1/kit/plugins/dsh-aurora-shell/docs/images/home-1440.png)

![Aurora Shell: Ctrl+K command palette](https://cdn.jsdelivr.net/gh/Bulavackii/dsh-desktop-linux@kit-v2.45.1/kit/plugins/dsh-aurora-shell/docs/images/palette-1440.png)

| Light, 1440 | Dark, 1440 | Phone, 390 |
|---|---|---|
| ![](https://cdn.jsdelivr.net/gh/Bulavackii/dsh-desktop-linux@kit-v2.45.1/kit/plugins/dsh-aurora-shell/docs/images/home-1440.png) | ![](https://cdn.jsdelivr.net/gh/Bulavackii/dsh-desktop-linux@kit-v2.45.1/kit/plugins/dsh-aurora-shell/docs/images/palette-dark-1440.png) | ![](https://cdn.jsdelivr.net/gh/Bulavackii/dsh-desktop-linux@kit-v2.45.1/kit/plugins/dsh-aurora-shell/docs/images/palette-390.png) |

The right dock and the floating session panel are removed; the conversation takes the full width, and
`Ctrl+K` opens actions plus session search. Restore the dock with
`localStorage["dsh-aurora:rightbar"] = "on"`, the session panel with `"dsh-aurora:session-panel"`, or
disable the whole layer with `localStorage["dsh-aurora:off"] = "1"`.

The view switcher is one segmented pill: `←`/`→`/`Home`/`End` move between Chat, Trajectory and Stats,
and the `⋯` menu sits next to it in the same material. Chat file links open the native document preview
in a single window over the conversation — full width stays with the chat, the Aurora bar at the top shows
the file name and a large **Close** button, `Esc` and the backdrop also close it, and focus returns to the
link that opened it. Opening another file replaces the current one; no tab pile-up.

## Stories from the release

**Five tabs and one button.** In 2.44 the preview reused DSH's dock, and a dock keeps tabs: five clicks — five tabs, each with a microscopic cross; close one and the next appears, and tabs come back after collapsing. The project owner sent a screenshot with six tabs and the caption "you can't close them". 2.45 hides the tab strip, keeps exactly one file (extra tabs are closed automatically), and adds an Aurora bar with a large Close button — plus `Esc`, the backdrop and the native cross. Closing is now one action, not a hunt for crosses.

**Nine minutes of silence.** npm accepted `dsh-desktop-kit@2.43.0` in a minute (743 files, 18.2 MB); the version showed up in the registry after five minutes and the tarball after ten. Meanwhile the README hero image was 404, because it was served from the npm CDN. GitHub README images now use `cdn.jsdelivr.net/gh/...@kit-v2.45.1/...`, available as soon as the tag is pushed.

**The tag that arrived too early.** The `kit-release` workflow failed on its last step with `no matches found for kit/release/*`: its working directory is already `kit/`. The path was fixed, but the tag pointed at the commit before the fix — so the artifact was downloaded by hand, checksum-verified (`ae236947…59caf0`) and attached to the release; a rerun on `master` was green.

**DSH updated while we were fixing tabs.** Mid-flight the runtime moved from 0.3.0-rc.1 to 0.3.0-rc.2, and Aurora relies on DSH classes and `data-*` attributes. Re-verified: 13 bundle parts, `errors=[]`, right dock `none`, grid `280px 1160px 0px`, "BIOS" → two sessions, no overflow at 390. Selectors did not change.

## How we write

Our texts follow science and tech writing practice: a scene and an honest nut graf ([Carl Zimmer](https://carlzimmer.com/science-writing-guidelines-and-guidance/)), structure and limits ([The Open Notebook](https://www.theopennotebook.com/learning-module/reading-scientific-papers/), 23 Apr 2025), cause-and-effect storytelling ([FEMS Microbiology Letters](https://academic.oup.com/femsle/article/doi/10.1093/femsle/fnaf129/8327598), 9 Jan 2025), UI labels from [NN/g](https://www.nngroup.com/articles/tabs-used-right/) (1 Aug 2024), [Apple HIG](https://developer.apple.com/design/human-interface-guidelines/segmented-controls) (21 Jun 2023) and [Material 3](https://m3.material.io/components/segmented-buttons/accessibility) (May 2025), and informational style from Ilyakhov & Sarycheva. Full standard: [docs/EDITORIAL.md](docs/EDITORIAL.md).

## Documentation

- [README.md](README.md) — canonical Russian documentation (features, screenshots, FAQ)
- [docs/STORY-2.44.md](docs/STORY-2.44.md) — the release long-read (Russian)
- [docs/EDITORIAL.md](docs/EDITORIAL.md) — how we write: forms, references, checklist
- [docs/TEST-2.45.0.md](docs/TEST-2.45.0.md) — 2.45.0 verification report
- [docs/TEST-2.45.1.md](docs/TEST-2.45.1.md) — 2.45.1 verification report (preview below the Windows caption)
- [docs/TEST-2.44.0.md](docs/TEST-2.44.0.md) — 2.44.0 verification report
- [CHANGELOG.md](CHANGELOG.md)
- [docs/MEASURED.md](docs/MEASURED.md)
- [docs/AGENT-HARNESS.md](docs/AGENT-HARNESS.md)
- [docs/INTEGRATIONS.md](docs/INTEGRATIONS.md)
- [docs/UPGRADING.md](docs/UPGRADING.md)
- [docs/COMPATIBILITY.md](docs/COMPATIBILITY.md)
- [docs/ROADMAP-3.0.md](docs/ROADMAP-3.0.md)

## License

MIT. Built for DeepSeek Harness; no external runtime dependencies and no telemetry.

**2.45.1** · 25 plugins · 38 skills · 14 roles · 7 presets · 14 gates · Windows 11 · DSH 0.3.0-rc.2
