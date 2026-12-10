# dsh-guardrails

Host guardrails for DSH: a small, inspectable policy layer plus a bounded
read-only security scan.

The plugin is local-only (Node built-ins, no network, no LLM) and has three
parts:

1. the model-facing `guardrails` tool — `status`, `check`, `policy`;
2. a `tools/pre-execute` hook — denies or asks before dangerous shell
   commands, and denies writes/edits to protected paths requested through
   file-mutating tools;
3. `fs/write-intent`, `fs/edit-intent`, `fs/delete-intent` hooks — refuse
   filesystem mutations that target protected paths.

The package is a child plugin of the desktop kit (`export const inject =
["tools"]`): the kit entry mounts it via `ctx.plugin()` next to the other
bundled plugins. The kit passes no services to it beyond `tools`; the
`fs/*` hooks are event-only, which is why no `fs` injection is declared
(the shipped `dsh-fs-observation-policy` also injects nothing).

## Permissions UI

Настройки → **Права** — read-only срез эффективных разрешений:

- текущий preset DSH (`current(session)`), sandbox и approval;
- каталог всех пресетов с пометкой текущего;
- жёсткие правила kit и защищённые пути;
- явное предупреждение: смена режима — только штатным picker DSH, страница ничего не переключает и не хранит approvals.

![Права](screenshots/permissions-1440.png)

![Права на 390px](screenshots/permissions-390.png)

## Tool `guardrails`

Read-only. The canonical value is lossless JSON; the rendered text is a
bounded human summary.

| Action | What it returns |
|---|---|
| `status` | Effective command rules (id, severity, description, default/policy source), protected paths, registered/missing hooks, `DSH_GUARDRAILS` kill-switch state, policy file state (loaded / invalid / defaults), limits, bypass list. |
| `check` | Bounded worktree scan: secrets, `.env` files, protected paths present in the tree, oversized files, dangerous commands in shell scripts, and `git diff --check`. Optional `root` (default: Session cwd), `maxFiles`, `maxFileSizeBytes`, `maxFindings` overrides (clamped). |
| `policy` | The effective JSON policy (defaults merged with the user file), plus the policy path, load error and warnings. |

Example calls:

```json
{ "action": "status" }
{ "action": "check", "root": "C:\\work\\project", "maxFiles": 400 }
{ "action": "policy" }
```

`check` never executes a scanned file: the only subprocess is `git` with fixed
read-only arguments (`rev-parse`, `diff --check`). It is bounded by
`maxFiles` (default 800), `maxFileSizeBytes` (default 256 KiB),
`maxTotalBytes` (default 8 MiB), `maxDepth` (default 12), `maxFindings`
(default 200) and a git subprocess timeout (default 5 s). Symlinks are not
followed; binaries, oversized and skipped directories are counted in `stats`.

The scan is cooperative with cancellation: an aborted tool call returns a
partial report marked `aborted: true`.

## What is blocked

Default command rules (`deny` blocks the call, `ask` routes through the DSH
approval seam and degrades to a denial when no approval channel exists):

| Rule | Severity | Matches |
|---|---|---|
| `rm-rf-root` | deny | `rm -rf /`, `rm -rf /*`, `sudo rm -fr ~`, `$HOME`, drive roots — but not `rm -rf ./build` |
| `pwsh-remove-root` | deny | `Remove-Item -Recurse -Force C:\`, `rd /s /q C:\`, `del /f /s /q C:\*` |
| `drop-database` | deny | `DROP DATABASE`, `DROP SCHEMA` |
| `disk-format` | deny | `mkfs*`, `wipefs`, `diskpart`, `dd … of=/dev/…`, `format C:`, `Format-Volume`, `Clear-Disk`, `Initialize-Disk` |
| `shell-overwrite-credentials` | deny | shell redirect/overwrite/truncation/removal of `.credentials*`, `id_rsa`, `id_ed25519`, `id_ecdsa`, `.pem`, `.p12`, `.pfx`, `.ssh/` |
| `shell-copy-credentials` | ask | shell copy/move of the same credential paths (`cp cert.pem /etc/ssl/`) |
| `git-push-force` | ask | `git push --force`, `git push -f`; `--force-with-lease` stays allowed |
| `git-reset-hard` | ask | `git reset --hard` |
| `truncate-table` | ask | `TRUNCATE TABLE …` / `TRUNCATE …` |
| `shell-write-dotenv` | ask | shell write/removal of `.env` (redirect, `Set-Content`, `rm`, `cp`, `tee`, …); `.env.example`/`.sample`/`.template`/`.dist` are allowed |
| `sed-inplace-protected` | ask | `sed -i` / `perl -pi` over `.env`, credentials or key files |

Rules are applied to the `command` argument of `bash`, `pwsh`, `powershell`,
`shell`, `sh`, `zsh`, `cmd` and `terminal` tools. The decision shape is the
event's own `PreToolDecision`: `{ kind: "deny", reason, info }` or
`{ kind: "ask", reason, displayReason: { en, ru } }`. Every other call
delegates with `next()` and is untouched.

Default protected paths (denied for `write`, `edit`, `apply_patch` arguments
and enforced authoritatively by the `fs/*-intent` hooks):

| Entry | Match |
|---|---|
| `git-metadata` | any path segment equal to `.git` (but not `.gitignore`, `.github`) |
| `ssh-directory` | any path segment equal to `.ssh` |
| `env-file` | basename `.env` or `.env.*`, except `.env.example`, `.env.sample`, `.env.template`, `.env.dist` |
| `dsh-credentials` | `…/.dsh/.credentials.yaml` |
| `private-key-name` | `id_rsa`, `id_dsa`, `id_ecdsa`, `id_ed25519` |
| `private-key-ext` | `.pem`, `.key`, `.p12`, `.pfx`, `.jks` |

Reads are never blocked.

## Permission presets

DSH already owns the picker (`Read Only`, `Workspace Write`, `Full access`,
`Auto review`) and the approval card. Guardrails does **not** add a second
picker; it reads the effective `permissionPresets` mode and enforces hard
limits through the same `tools/pre-execute` hook:

| Mode | Files | Mutating shell | Outside workspace |
|---|---|---|---|
| `read-only` | deny write/edit/apply_patch/delete/move | deny | deny |
| `workspace-write` | allow inside cwd | allow | ask |
| `danger-full-access` | allow | allow | allow |

The kit's own policy rules still apply in every mode: `rm -rf /`, prod
database destruction, protected paths and secrets are denied even in Full
access. `ask` decisions use the shipped approval UI (`Allow once` / `Always
allow` / `Reject`).

## Policy file

Path: `<DSH_HOME>/guardrails.json` (default `~/.dsh/guardrails.json`; the
`DSH_HOME` environment variable is honoured). The file is read with an
mtime/size cache and is never loaded unbounded. Invalid JSON or an invalid
entry never takes the plugin down: the problem is reported by `status` /
`policy` and safe defaults stay in force.

Merge rules: objects merge recursively; `rules` and `protectedPaths` merge by
`id` (so one entry can be adjusted or disabled without restating the policy);
all other arrays replace the default value.

Example — disable the force-push ask, tighten `truncate`, add a path:

```json
{
  "version": 1,
  "enabled": true,
  "askBehavior": "ask",
  "limits": { "maxFiles": 400, "gitTimeoutMs": 3000 },
  "hooks": { "toolsPreExecute": true, "fsIntents": true },
  "rules": [
    { "id": "git-push-force", "enabled": false },
    { "id": "truncate-table", "severity": "deny" },
    { "id": "team-danger", "severity": "deny", "pattern": "deploy\\s+--production", "description": "custom rule" }
  ],
  "protectedPaths": [
    { "id": "team-secrets", "match": "segment", "pattern": "^\\.secrets$", "description": "team secret dir" }
  ]
}
```

`askBehavior: "deny"` turns every `ask` rule into a hard denial (useful on
unattended machines). `enabled: false` disables the hooks and `check` while
keeping the tool available for inspection.

## Bypass (kill switch)

- `DSH_GUARDRAILS=off` — process environment; read on every hook and every
  `check`, so no restart of the plugin is needed. `0`, `false` and `disabled`
  are accepted as well.
- `guardrails.json` → `enabled: false`, or
  `hooks: { toolsPreExecute: false }` / `hooks: { fsIntents: false }`.
- one rule or protected-path entry: `{ "id": "…", "enabled": false }`.

The tool itself is always readable, so `status` shows exactly what is active.

## Event contracts (verified against the live DSH Event inspect API)

```text
tools/pre-execute (waterfall)
  'tools/pre-execute'(this: Scoped<ToolsService>, exec: ToolExecution,
                      next: () => Promise<PreToolDecision>): Promise<PreToolDecision>
  PreToolDecision = { kind: 'allow' }
                  | { kind: 'deny'; reason: string; info?: ToolErrorInfo }
                  | { kind: 'cancel' }
                  | { kind: 'ask'; reason?: string; displayReason?: { en; [locale]: string } }

fs/write-intent (waterfall, single slot)
  'fs/write-intent'(target: FsTarget, actor: object | undefined,
                    next: () => FsWriteIntent | undefined | Promise<FsWriteIntent | undefined>)
                    : Promise<FsWriteIntent | undefined>
  FsTarget = { targetKey: FsTargetKey; displayPath: string }

fs/edit-intent / fs/delete-intent (waterfall, single slot)
  (target, actor, next) => Promise<{ version: FsVersion } | undefined>
```

Used exactly:

- `tools/pre-execute` returns only `allow` (via `next()`), `deny` or `ask`
  decisions. `next()` is always preferred for the allow path so later policy
  listeners still run.
- `fs/write-intent` / `fs/edit-intent` / `fs/delete-intent` return `next()`
  for paths that are not protected. **Ambiguity:** the `fs/*-intent`
  contracts have no `deny` decision — their return value is a guard or
  `undefined`, and the "first returned guard wins" slot has no refusal
  variant. The shipped `dsh-fs-observation-policy` refuses by throwing a
  coded `FsError` from the listener, and `dsh-tool-fs` dispatches the
  waterfall so that a throw aborts the mutation. This plugin follows the
  same mechanism with a plain `Error` (`.name =
  "GuardrailsProtectedPathError"`, `.code = "GUARDRAILS_PROTECTED_PATH"`,
  `.ruleId`) only when a path matches the policy and **delegates with
  `next()` otherwise** — the documented conservative-allow fallback. If a
  future DSH contract gains a real deny shape it should replace this throw.
- `tools/pre-execute` also performs a belt-and-braces check of `write` /
  `edit` / `apply_patch` path arguments, because a first-wins `fs` policy
  mounted before this plugin could own an intent slot (e.g. the shipped
  observation policy). The `fs` hook remains the authoritative check for
  resolved paths.

## Security properties

- Secret values never leave `lib/secrets.js` raw: findings carry a masked
  placeholder (`AKIA…[redacted 20 chars]`), a line/column and a rule id.
  `redactText()` is applied to command previews and git output. Tool results
  and debug logs contain no raw token values.
- Hook logs contain only the event/tool name and the rule id — never command
  text, target paths or secret values.
- Scanned files are never executed; the scanner performs no network I/O and
  no writes. `git diff --check` is invoked with fixed arguments and a timeout.
- All matches are bounded by policy limits; the scanner skips symlinks and
  binary content.

## Limitations

- These are heuristics, not a security boundary. Obfuscated commands
  (base64, variable indirection, `python -c`, alternative shells), tools that
  are not in the shell-name list, and PTC/`run_code` compositions can evade
  the pre-execute rules. The plugin is a guardrail for a cooperative model,
  not a sandbox — use the process sandbox/kernel isolation for untrusted code.
- `fs/*-intent` is a single-slot waterfall: another first-wins policy mounted
  before this plugin can own the slot. The pre-execute path check is the
  fallback for `write`/`edit`/`apply_patch`; a path protection that must be
  absolute belongs in a provider-level fence.
- `ask` rules degrade to a denial when the DSH approval channel is missing or
  the call has no agent.
- The command rules intentionally accept some false positives (`TRUNCATE` in
  prose, `echo`/`copy` mentioning key files in scripts). Adjust or disable a
  rule in `guardrails.json` when a project needs an exception. `.env.example`,
  `.env.sample`, `.env.template` and `.env.dist` stay writable by default.
- `check` reports a protected path per file found in the tree, not per
  directory; an empty `.ssh/` directory is not reported.
- Windows path matching is case-insensitive; POSIX matching uses the same
  case-insensitive regexes (conservative over-matching, not under-matching).
- Scan limits are caps, not coverage guarantees: skipped/oversized/binary
  counts are reported, and a truncated result is marked.

## Tests

```powershell
cd plugins/dsh-guardrails
node tools/guardrails-tests.mjs
```

The suite has no kit dependency. It covers the pure policy functions (kill
switch, defaults, merge, clamping, protected paths, command verdicts),
secret detection/redaction, the bounded scan (including `git diff --check`
when `git` is available) and the exact event decision shapes with a fake
Cordis context. Expected result: `guardrails tests: OK (39 tests)`.

## Files

```text
dsh-guardrails/
├── package.json          # package manifest + dsh bundle patch
├── cordis.patch.yml      # Host row inserted by the kit
├── index.js              # inject, guardrails tool, apply()
├── lib/
│   ├── hooks.js          # tools/pre-execute + fs/*-intent listeners
│   ├── policy.js         # defaults, JSON merge, matching, kill switch
│   ├── scan.js           # bounded worktree scan + git diff --check
│   └── secrets.js        # secret regexes, findings, redaction
├── tools/
│   └── guardrails-tests.mjs
└── README.md
```
