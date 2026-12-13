# DSH Desktop for Linux — release notes

This build packages the official DeepSeek Harness desktop application for Debian-based, RPM-based
and Arch-based Linux distributions: Ubuntu, Debian, Astra Linux (`.deb`), RED OS, ALT Linux, ROSA,
Fedora (`.rpm`), and Arch Linux, Manjaro, EndeavourOS (`.pkg.tar.zst`). The installer and the in-app
updater choose the package for the running OS.

## What is included

- The official Electron shell and the complete DSH agent, bundled: Node.js 24.22.3, pnpm 11, Python,
  the LibreOffice document engine, ripgrep and the speech engine are inside the package. No system
  Node.js, Docker or pnpm is required, and the first launch downloads nothing.
- Full agent mode: sessions, subagents, teams, workflows, goals, schedules, MCP servers, skills and
  the Plugin Manager.
- In-app signed updates for all package families: **Check for Updates…** in the application menu
  verifies an Ed25519-signed manifest, picks the `.deb`, `.rpm` or `.pkg.tar.zst` for this distribution and
  architecture, checks the package SHA-256 and asks PolicyKit to install it.
- Built-in right-sidebar Browser, Files, Document Preview and Terminal tabs.
- **Code Editor…** in the application menu: a separate editor window with a file tree, tabs,
  syntax highlighting, search, save and unsaved-changes protection. It edits only a folder you pick
  through the native dialog.
- Plugin installation and updates through the existing DSH Plugin Manager, including offline
  `.tgz` installs.

## Install

```sh
sudo apt install ./deepseek-harness-<release>-linux-amd64.deb
# or
sudo pacman -U ./deepseek-harness-<release>-linux-x86_64.pkg.tar.zst
```

The package depends only on standard desktop libraries; `apt`/`dnf`/`pacman` resolve them. An optional
signed APT repository can be enabled with `dsh-desktop-setup-apt` (see the project documentation).

## Notes

- This is an independent community build of the MIT-licensed DeepSeek Harness sources. It is not an
  official DeepSeek release.
- The update channel is signed with the project's release key; the matching public key is shipped in
  the package and in `keys/linux-update-public.mjs`. The repository is public, so updates need no token.
- Account sign-in opens the official DeepSeek sign-in page in your default browser, so Google or
  other web sign-in methods work exactly as in the browser. Top-up opens the official Platform page.

## Support matrix

Ubuntu 22.04/24.04 and Debian 12 are verified by the acceptance suite (22/22 each). Astra Linux SE
1.7/1.8, RED OS 7.3/8, ALT Linux 10/11 and ROSA 12+ are packaged and wired into the installer,
updater and repository channels; acceptance runs on those systems are still pending because they
need licensed VM images. See `docs/OS-MATRIX.md` for versions, glibc floor (2.28) and known limits
(the bundled speech engine needs glibc 2.32, so it is unavailable on Astra 1.7 / RED OS 7.3).
