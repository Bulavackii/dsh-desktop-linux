# dsh-agent-extensions

Claude Code-like project extensions for DSH, all opt-in and project-local.

## Settings → Агенты

Экран показывает все `.dsh/agents/*.md`: описание, enforced permission, tools и модель. Ниже — активные **worktrees** и **фоновые запуски** с кнопкой «Остановить».

![Агенты проекта](screenshots/agents-1440.png)

<img src="screenshots/agents-390.png" alt="Агенты на 390px" width="390">

## Auto-bootstrap

On its first start the plugin creates:

- `~/.dsh/mcp.json` (empty, valid) and `~/.dsh/mcp.README.md`;
- for each project session: `.dsh/agents/`, `.dsh/commands/`, `.dsh/rules/`, `.dsh/hooks.json`, `.dsh/verify.json`, `.dsh/mcp.json`, `.dsh/PROJECT.md`, `.dsh/README.md`, `.dsh/.gitignore`, `.dsh/.kit-scaffold.json`.

Scaffolding is idempotent and never overwrites existing files. It **does not** create `hooks.trusted` or `mcp.trusted`: running project hooks/servers stays an explicit decision.

## Hooks — `.dsh/hooks.json`

```json
{
  "hooks": {
    "PreToolUse": [{ "matcher": "write|edit", "command": "node .dsh/hooks/pre-tool.mjs", "timeoutMs": 30000 }],
    "PostToolUse": [{ "matcher": "write|edit", "command": "npm run lint -- --fix" }],
    "Stop": [{ "command": "node .dsh/hooks/stop.mjs" }],
    "FileChanged": [{ "matcher": "\\.(html|css|tsx)$", "command": "npm run check:css" }],
    "SessionStart": [{ "command": "node .dsh/hooks/session.mjs" }]
  }
}
```

Hooks do not run until you trust them:

```text
/hooks trust
/hooks off
```

- `PreToolUse` exit **2** blocks the tool call; other non-zero codes are reported but do not block.
- `Stop` exit **2** steers the agent with the hook output instead of closing the turn.
- `FileChanged` runs before a write/edit and can block with exit 2.
- The hook receives JSON on stdin: event, tool/file, arguments, project and session id.
- Commands run with the project cwd, `DSH_PROJECT_DIR`, `DSH_SESSION_ID`, a timeout (max 120 s) and bounded output.

## Custom agents — `.dsh/agents/<name>.md`

```md
---
name: reviewer
description: Ревью диффа, тестов и рисков
model: deepseek-flash
tools: read, grep, bash
---

Ты ревьюер. Проверяй дифф, тесты, права и секреты. Верни только findings.
```

Use:

```text
project_agent action=list
project_agent action=run name=reviewer task="Проверь текущий дифф"
```

The child runs in its own context through the DSH `subagents` service and returns only its final text.

Background and isolated runs:

```text
project_agent action=run name=reviewer task="..." background=true
project_agent action=status
project_agent action=cancel id=<run-id>

project_agent action=run name=reviewer task="..." worktree=auto
project_worktree action=list
project_worktree action=create slug=feature-x base=HEAD
project_worktree action=remove slug=feature-x
```

A background run returns immediately with a durable id and writes a small record
to `.dsh/agents/runs.json` (status, worktree/branch, short result preview; no
transcript). The child keeps running after the parent turn. `cancel` interrupts
the live child and marks the record canceled.

Worktrees live in `.dsh/worktrees/<slug>` on branch `dsh/<slug>`. The path is
added to `.git/info/exclude`, not to the tracked `.gitignore`, so the main
worktree stays clean. `remove` refuses a dirty worktree unless `force=true`;
the branch is kept for review.

`tools`, `permission` and `model` are enforced, not just documentation:

- `tools: read, grep` — the child receives a deny for any other tool;
- `permission: read-only` — write/edit/apply_patch and mutating shell commands are denied;
- `permission: workspace-write` — writes are allowed, subject to the parent's guardrails;
- `model` — passed as the child's model option.

Enforcement is a global `tools/pre-execute` gate keyed by the reserved child
session id, so the child cannot escape it by calling another tool name.

## Model/effort routing

Frontmatter `model:` и `effort:` задают маршрут. Без них: coordinator/reviewer/researcher/verifier/security/performance → `deepseek-v4-pro/high`, tester → `deepseek-flash/low`; critical-задачи повышают effort, `project_agent run` принимает `model`/`effort` override.

## Commands

Built in:

| Command | What it does |
|---|---|
| `/init` | creates `.dsh/PROJECT.md` and `.dsh/rules/project.md` |
| `/doctor` | hooks, agents, commands, trust and checkpoints |
| `/verify` | runs `.dsh/verify.json` commands or `npm test` |
| `/hooks status\|trust\|off` | manage hook trust |
| `/checkpoint [label]` | safe git checkpoint |
| `/rewind [id]` | list or restore checkpoints |
| `/project list\|<name> [args]` | project commands from `.dsh/commands/*.md` |

Project commands are intentionally behind `/project`: DSH command names are process-wide, so a direct `/deploy` alias would bind to whichever workspace was first. `.dsh/commands/deploy.md` becomes `/project deploy`.

## Checkpoints

`/checkpoint` creates an unreachable tree under `refs/dsh-agent-extensions/<id>` using a **temporary git index**. Your staged changes and HEAD are not touched. `/rewind <id>` restores tracked files from that tree with `git restore --source=... --worktree`, so files created after the checkpoint are not deleted.

Auto-checkpoint runs before the first write in a session, at most once per 10 minutes, and skips `.dsh`, `node_modules`, `dist`, `build` and `coverage`.

## Limits

- Hooks are arbitrary process execution: trust only repositories you control.
- Subagent model/tool restrictions depend on the DSH provider; `tools` is not enforced here.
- MCP manager is not included: the current profile has no MCP service/package to attach it to. Add it when an MCP host plugin is installed.

