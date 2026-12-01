# MEASURED

What the tested-status block of the [README](../README.md) rests on. Each entry gives the date, the machine, the
versions, what was run and the result. A surface with no entry here is "not tested yet". Every run used test accounts
and invented site data.

## 2026-11-20: the Vercel CLI

- **Machine:** a Linux workstation and a Windows 11 test machine.
- **Version:** `vercel@66.6.0` from the npm registry, installed with `npm install --ignore-scripts` into the
  walk's own folder (`.studio-setup/vercel-cli/`).
- **Ran:** `--version`, `login` (device code in the browser), `whoami`, `api` (the project's environment rows and
  deployments), `logout`. Result: all of them work without the package's install scripts. This is the version
  `scripts/setup/vercel-cli.json` pins.

## 2026-11-20: Cowork and the Code tab, Windows 11

- **Machine:** a Windows 11 test machine, a standard user; Claude Desktop from the Microsoft Store; model Opus 5.5.
- **Folder:** a core extract of the release candidate, with the deny rules merged into `.claude/settings.local.json`
  and the Vercel CLI 66.6.0 installed with `--ignore-scripts`. No account was signed in.
- **Cowork:** the skill in `.claude/skills/` loads. The shell is an Ubuntu 22.04 virtual machine that shares only the
  added folder; node 22 and git 2.34 are there, `gh` is not. api.github.com and the npm registry answer,
  api.vercel.com does not (curl exit 56). No browser opener, no headless Chromium, and the deny rules were not
  applied. Result: Cowork cannot run the walk.
- **Code tab** (permission mode Auto): commands run through the PowerShell tool, so a deny rule written only as
  `Bash(…)` does not match them; `npx vercel --version` ran, and `gh auth token` and a read of the gh hosts file were
  stopped by Auto mode's own check. Result: every deny rule has a `PowerShell(…)` form too
  (`scripts/setup/claude-deny.json`).

## 2026-11-21/22: the full walk, Windows 11, Code tab

- **Machine:** a Windows 11 test machine; Claude Desktop's Code tab, permission mode Manual, model Opus 5.5; a fresh
  clone of the core at v0.11.0. A test GitHub account and a test Vercel account on the Hobby plan; the browser steps in
  Microsoft Edge.
- **Ran:** the whole walk, `prereq` to `golive`, as the person would: every sign-in, token and approval by hand, the
  first Studio sign-in through the invitation, the connector added in Claude, then the company details, the pages, the
  menu and the go-live in the Studio.
- **Result:** every step's check passed, `golive` included, and the closing `resume` said every step was in place.
  Wall time from the first prompt to `golive`: 2 h 37 min, of which about 45 min went to four defects and two
  Claude Desktop restarts.
- **The four defects**, each fixed during the walk on 2026-11-22 and carried by this release: a Windows checkout's line
  ends and paths stopped the `site` check; a Hungarian-only site did not build; `seed` ran after `env`, whose
  rebuild needs the content; and on Windows the invitation link did not open in the browser.
- **The plugin:** the editor plugin was not in the public marketplace, so the walk skipped it; the connector alone
  carried the editing to go-live.
- **Not measured here:** macOS, Linux and Claude Code in a terminal; Node.js, git and gh installed by Claude (the
  machine had them); this release walked again end to end.

## 2026-11-30: disk

- **Machine:** a Linux workstation. **Ran:** `du -sh` on a dry-run extract of this release after `npm ci`, and on
  Playwright's cache. Result: `node_modules` 622 MB; Chromium revision 1255, the one this release's Playwright pins,
  414 MB plus its headless shell 282 MB (`playwright install chromium` downloads both).

## 2026-11-30: the editor plugin's marketplace

- **Ran:** a read of the public marketplace `itlinekft/aiplus-plugins` (`.claude-plugin/marketplace.json`). Result:
  it lists four other plugins and no `aiplus-studio`. The walk's `connect` step reads the same list each time.
