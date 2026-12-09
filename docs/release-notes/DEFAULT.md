# DSH Desktop for Linux — release notes

This build packages the official DeepSeek Harness desktop application for Ubuntu and Debian.

## What is included

- The official Electron shell and the complete DSH agent, bundled: Node.js 24.22.3, pnpm 11, Python,
  the LibreOffice document engine, ripgrep and the speech engine are inside the package. No system
  Node.js, Docker or pnpm is required, and the first launch downloads nothing.
- Full agent mode: sessions, subagents, teams, workflows, goals, schedules, MCP servers, skills and
  the Plugin Manager.
- In-app signed updates for the `.deb` channel: **Check for Updates…** in the application menu
  verifies an Ed25519-signed manifest and the package SHA-256 before asking PolicyKit to install it.
- Built-in right-sidebar Browser, Files, Document Preview and Terminal tabs.
- **Code Editor…** in the application menu: a separate editor window with a file tree, tabs,
  syntax highlighting, search, save and unsaved-changes protection. It edits only a folder you pick
  through the native dialog.
- Plugin installation and updates through the existing DSH Plugin Manager, including offline
  `.tgz` installs.

## Install

```sh
sudo apt install ./deepseek-harness-<release>-linux-amd64.deb
```

The package depends only on standard desktop libraries; `apt` resolves them. An optional signed APT
repository can be enabled with `dsh-desktop-setup-apt` (see the project documentation).

## Notes

- This is an independent community build of the MIT-licensed DeepSeek Harness sources. It is not an
  official DeepSeek release.
- The update channel is signed with the project's release key; the matching public key is shipped in
  the package and in `keys/linux-update-public.mjs`. The repository is public, so updates need no token.
- Account sign-in opens the official DeepSeek sign-in page in your default browser, so Google or
  other web sign-in methods work exactly as in the browser. Top-up opens the official Platform page.
