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

## 2026-12-01: the full walk on v0.13.30, Windows 11, Code tab

- **Machine:** a Windows 11 test machine; Claude Desktop's Code tab, permission mode Manual, model Opus 5.5; a fresh
  folder and a clone of the core at v0.13.30 (before the public release, from a private copy of the repository with
  the test account as a collaborator). A test GitHub account and a test Vercel account on the Hobby plan.
- **Runtimes:** Node.js, git and gh were removed first. Claude offered the winget lines and ran them only after the
  yes: git first (the clone needs it), then Node.js LTS and gh, then asked for a full restart of Claude Desktop.
  The Windows user was an administrator, and the administrator prompt was not answered on the screen, so each install
  was finished elevated outside Claude; after the restart `prereq` passed. Claude's own winget run to its end, by a
  standard user who answers the prompt, is not measured.
- **Ran:** the whole walk, `prereq` to `golive`, as the person would, with every sign-in, token and approval by hand.
  `vercel-login.mjs` signed in with a device code, and signed out at the end.
- **Result:** every step's check passed, `golive` included, and the closing `resume` said all 12 steps were in
  place. Wall time from the first prompt to `golive`: 2 h 09 min.
- **Found in this walk:** Vercel's forms changed (the environment variable's „Sensitive” box is now a
  type choice; the Blob store's token switch is off by default), so two steps' click paths are out of date; the
  connector writes no page text, so without the editor plugin the person rewrites the sample fields in the Studio by
  hand; and the sample `/mcp` page can be neither archived nor hidden.
- **The plugin:** `connect` named the plugin's state in one line; it was not in the public marketplace.

## 2026-12-04: the editor plugin is listed

- **Ran:** the `connect` step's own plugin read, from a clone of v0.14.8, on a Linux workstation. Result:
  `itlinekft/aiplus-plugins` lists `aiplus-studio` 1.0.9. The older entries that say otherwise describe their own day.

## 2026-12-07: the full walk on v0.14.17, Windows 11, Code tab and Cowork

- **Machine:** a Windows 11 test machine; Claude Desktop (Code tab for setup, Cowork for editing); a fresh clone of
  public v0.14.17. Test GitHub and Vercel Hobby accounts (personal, non-commercial site, Hungarian only, no own domain).
- **Ran:** `prereq` through `golive` (including the two GitHub Apps in the `app` step), one break-and-resume test
  (killing the session mid-`seed` and continuing via `resume`), then in Cowork one article, one generated image placed
  in it, publishing from the Studio side pane, and one social post draft approved.
- **Result:** `prereq` to `golive`, break-and-resume, and the Cowork article, image and social steps passed.
- **Not measured here:** a fresh-account plugin install in Cowork (the test seat already had the plugin), a contact-form
  mail send (no test Resend key set up in that run), a business site on Vercel Pro, an own domain, macOS and Linux.

## 2026-12-07/08: the VPS route on v0.14.18 and v0.14.19

- **Machine:** a Windows 11 test machine driving a rented Linux VPS (Hetzner cx23: 2 vCPU, 4 GB RAM, Ubuntu 24.04) over
  SSH, walking [deploy/vps/README.md](../deploy/vps/README.md) from a fresh public clone.
- **Ran:** on v0.14.18: `install.sh`, GitHub deploy key, the two fine-grained content tokens, certbot TLS, first admin,
  connector, legal pages, site go-live, one article written in Claude and published from the side pane, update, rollback
  and reinstall. Three kit defects found in that walk (Windows CRLF line endings, first deploy on an empty content repo,
  reinstall dropping TLS) were fixed and re-walked on v0.14.19: kit arrived LF, `install.sh` passed on the first try,
  first `deploy.sh main` seeded the empty content repo and reached `LIVE`, second `install.sh` kept TLS intact,
  and the sample company name was replaced before the first push.
- **Not measured here:** an office server behind a router (on-prem), the GitHub App step on a VPS (still uses
  fine-grained tokens), a contact-form mail send on a VPS, and a real token expiry warning.
