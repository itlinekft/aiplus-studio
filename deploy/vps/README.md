# The Studio on your own VPS — for the person's Claude

This folder runs the AI+ Studio on one Linux server instead of Vercel (`openspec/changes/studio-vps-mode`). You, the
person's Claude, carry the setup; the person does only the steps marked **person**. Speak to the person in their
language; the commands below are exact.

## What runs where

| piece | on the server |
|---|---|
| public site | `aiplus-studio@public` (systemd), `127.0.0.1:48162`, env `/etc/aiplus-studio/public.env` |
| Studio (editor, MCP) | `aiplus-studio@studio`, `127.0.0.1:48163`, env `/etc/aiplus-studio/studio.env` |
| both behind | Nginx: the public name → public, the Studio name → Studio; TLS from certbot |
| content | the person's **git content repo** on GitHub, as on Vercel (`STUDIO_CONTENT_BACKEND=git`) |
| images | `/srv/aiplus-studio/data/assets` (`STUDIO_ASSET_DIR`; Vercel Blob is not used) |
| code | `/srv/aiplus-studio/releases/<commit>/{public,studio}`; `current` and `previous` are symlinks |

Both roles are built from the same commit, each with its own env (as Vercel builds Production and the `dev`
preview separately). A deploy starts each new build beside the live one on `127.0.0.1:48164`, asks `/api/health`, and
only then switches. A failed build or probe leaves the live site untouched.

## Needs

Ubuntu 24.04 or Debian 12 (any systemd Linux works), 2 vCPU, **4 GiB RAM** (or 2 GiB + 2 GiB swap: `next build` peaks
there), 10 GiB disk, Node.js 24+, npm, git, curl, Nginx, sudo, openssl, certbot. Two DNS names (for example
`example.com` and `studio.example.com`).

Outbound **https** from the server to `claude.ai` and `identity.anthropic.com` (nothing else is new). The Studio fetches
Claude's client metadata document from the first and a trusted issuer's signing keys from the second; a firewall or
proxy that blocks them leaves the ordinary sign-in working and only turns off the one-click connection (see
„Auto-connect” below).

## Setup

1. **Person:** rent the VPS, point both DNS names at it, and give you SSH access (their key, a sudo-capable user).
2. You, over SSH: install what is missing. On Ubuntu/Debian: `sudo apt-get install -y git curl nginx sudo openssl
   certbot python3-certbot-nginx`, and Node.js 24 from https://nodejs.org/en/download. Check `node -v` ≥ 24.
3. You, on the person's computer, in their clone of the Studio: put their name on the site, make the two private repos
   on GitHub, then copy this folder to the server. The **person** signs in first, in their own terminal
   (`gh auth login -h github.com -p https --web`). Then:
   - `gh auth setup-git`, so `git push` uses that sign-in;
   - `git config --local merge.ours.driver true` (without it an update overwrites the person's own files);
   - **their name on the site**, before anything is pushed (the clone is the sample company „Példa Kft.”, which would
     otherwise stay in the titles, the footer and the legal pages). `npm ci`, then ask the person and write the answers
     into `berlo.json`: `id`, `displayName`, `legalName` (the operator named on the legal pages), `wordmark`,
     `nyelvtan` (the Hungarian forms of the name), `locales`, `org` (`contactEmail`; `phone` and `taxNumber`, or `null`
     where they have none: a missing line renders the sample's), `firstAdmin`, `domain`, `siteHost` (the public name),
     `studioHost` (the Studio name) and `github`. Delete `org.foundingYear` and `org.serviceArea` unless they give
     them. The `vercel` block must stay valid and is not used on a server. Then
     `node scripts/berlo/init.mjs --leiro berlo.json --cel . --felulir`, and for the icons and share images
     `node scripts/berlo/arculat.mjs --leiro berlo.json --cel .` (it draws them in Chromium:
     `npx playwright install chromium` first, after asking about the download). `npm run check:tenant` must pass. If git has no author yet,
     set `git config user.name` and `git config user.email` as the person wants them. Commit:
     `git add -- berlo.json docs messages/tenant public src/app src/tenant`, then
     `git commit -m "Render the site from its descriptor"`;
   - the **code repo**: `git remote rename origin upstream`, then
     `gh repo create <owner>/<code repo> --private --source=. --remote=origin --push` (`upstream` stays the source of
     updates);
   - the **content repo**: `gh repo create <owner>/<content repo> --private --add-readme`;
   - the kit, packed from the commit so it arrives with Linux line endings (run it in a Bash shell such as Git Bash;
     PowerShell damages the pipe):
     `git archive HEAD deploy/vps | ssh <server> 'mkdir -p studio-kit && tar -xf - -C studio-kit --strip-components=2'`.

   The server never clones the code repo by hand: it cannot read it before the deploy key of steps 4 and 5 exists,
   and from step 8 on `deploy.sh` fetches it with that key.
4. **Person** (the one root step; print it for them, do not run sudo on their behalf unless they say so):
   `sudo sh ~/studio-kit/install.sh --public-name example.com --studio-name studio.example.com`
   It prints a deploy key and what is left.
5. **Person:** add that key to the code repo as a read-only deploy key (GitHub › repo › Settings › Deploy keys).
6. You fill `/etc/aiplus-studio/deploy.env` (`CODE_REMOTE=git@github.com:<owner>/<repo>.git`) and set
   `STUDIO_CONTENT_REPO` in `/etc/aiplus-studio/public.env` and `/etc/aiplus-studio/studio.env` (using
   `sudo -u aiplus-studio`). Then the **person** creates the two fine-grained tokens on the content repo only
   (read-only for `public.env`, read-write for `studio.env`) and pastes each `STUDIO_CONTENT_GITHUB_TOKEN` directly
   into the corresponding file in their own SSH session (for example with `sudo -u aiplus-studio nano /etc/aiplus-studio/public.env`
   and `studio.env`). Claude never reads, asks for, receives or prints a token. (The Vercel walk now makes the person's
   own two GitHub Apps instead of tokens; the same App route for a server comes in a later release.)
7. **Person:** `sudo certbot --nginx -d example.com -d studio.example.com --redirect`.
8. You: `sudo -u aiplus-studio /srv/aiplus-studio/kit/deploy.sh main`, then `… deploy.sh status`: both roles must say
   health `200`, and `https://example.com/api/health/` must answer `{"ok":true}` (the site uses trailing slashes: without the slash it is a 308).
   On the first deploy an empty content repo (only the README commit of step 3) gets its first content before
   the build: the sample pages, the site state and the editing rule set (`szabalyok/`), so the editor plugin's first
   article does not stop on a missing rule set. It uses the read-write token of `studio.env`. A repo that already has
   content is left as it is, and an update never writes content.
   **Person**, in their own SSH session (the password is typed at its silent prompt, never into a chat):
   `sudo -u aiplus-studio sh -c 'cd /srv/aiplus-studio/current/studio && npm run studio:admin -- first-admin --env-file /etc/aiplus-studio/studio.env --email <e-mail> --name "<name>"'`.
9. You: add the content repo's webhook (GitHub › content repo › Settings › Webhooks): URL
   `https://example.com/api/cms/revalidate/`, content type JSON, push events, secret = `STUDIO_TAR_WEBHOOK_SECRET`
   from `public.env`. Without it a Studio save reaches the public site within about 10 s anyway, the webhook makes it
   immediate.
10. Connect the person's Claude to the Studio: the connector URL is `https://studio.example.com/api/studio/mcp`.
    The imprint of a server site carries one line to fill by hand, `[KITÖLTENDŐ: …]`, for the hosting provider. Ask the
    person who they rent the server from and fill it in before you hand them the legal pages to publish.

## The contact form's mail (optional)

Until these three are set in `/etc/aiplus-studio/public.env`, a contact form tells the visitor the message was not sent:

| setting | what it holds |
|---|---|
| `STUDIO_URLAP_RESEND_KEY` | a send-only API key of Resend (resend.com). A secret: the **person** pastes it into the file; never print it |
| `STUDIO_URLAP_CIMZETT` | the e-mail address the enquiries arrive at |
| `STUDIO_URLAP_FELADO` | the sender address, on a domain verified at Resend |

Both addresses are bare (`info@example.com`, no name, no angle brackets), or the setting counts as missing. The
visitor's message passes through Resend: name it in the site's privacy notice.

The **person** edits the file (`sudo -u aiplus-studio nano /etc/aiplus-studio/public.env`), then restarts the public
site: `sudo systemctl restart aiplus-studio@public`.

## Auto-connect (Team and Enterprise Claude)

On a Team or Enterprise Claude organisation the organisation's Owner can connect the Studio once, and its editors are
then connected on first use, without a sign-in page. It runs inside the Studio and its content repo, so it works on
this line exactly as on the hosted one; the person's Claude explains the steps to the Owner (the editor plugin's start
skill).

- **`STUDIO_PUBLIC_ORIGIN` must be set** in `studio.env`. `install.sh` sets it to `https://<studio name>` (step 4); do
  not blank it. The Studio compares an assertion's audience with that pinned address, never with a request header, and
  refuses auto-connect without it (the setup answers with the variable's name).
- **The trusted issuer** is set by the Owner from Claude (Configuration › Auto-connect › Set up › „Claude-issued”, then
  Connect, and a Studio admin approves). It is saved as `studio/auto-connect.json` in the content repo. Nothing is
  configured on the server.
- **The content repo must not trigger a site deploy.** Every token exchange records the assertion's use in
  `editors.json`, so a team starting its day is a handful of commits to the content repo, each as a push. The
  public site is not rebuilt for them: the content webhook of step 9 ignores `editors.json`, and the code repo
  (the one `deploy.sh` fetches) is a different repo. Do not point any CI, deploy hook or Vercel project at the
  **content** repo, or every sign-in would start a build.
- **Check:** `https://<studio name>/.well-known/oauth-authorization-server` lists
  `urn:ietf:params:oauth:grant-type:jwt-bearer` under `grant_types_supported`. If it does not, `STUDIO_PUBLIC_ORIGIN`
  is blank or the request did not arrive on that name.
- The container proof (`scripts/operator/vps-proof/`, step 8a) runs the grant against a stub issuer on this kit.

## Every update

The person's code repo merges a newer core tag (`git fetch upstream --tags`, `git merge <tag>`, their own changes
kept), pushes, and you run
`sudo -u aiplus-studio /srv/aiplus-studio/kit/deploy.sh main` (not the tag: it names the core without their changes). A wrong release goes back with
`deploy.sh rollback`. Only `current` and `previous` are kept. When the deploy prints `NOTE: … changed in this
release; re-run install.sh`, you copy the kit of that release to the server again (the last line of step 3) and the
**person** re-runs step 4. A re-run keeps every env file and leaves an Nginx site that has a certificate exactly as it
is, so https stays on and certbot is not needed again. (Newer Nginx rules of a release are then not taken over: for
that, remove `/etc/nginx/sites-available/aiplus-studio.conf`, re-run and run step 7 again; https is off in between.) A re-run restarts both live
roles once, so the site is down for a few seconds. Run one deploy at a time: two at once interleave `current` and
`previous`.

`SITE_ENV` belongs in the server's env files only. Never copy those files to a laptop: a local run that carries
`SITE_ENV=production` would send IndexNow pings for the real host.

## When it fails

| symptom | look at |
|---|---|
| `BUILD FAILED` | the build output above it; memory: raise swap or `BUILD_HEAP_MB` in `deploy.env` |
| `NEW BUILD NOT HEALTHY` | the probe log tail it prints; usually a missing or wrong value in the role's env file |
| `/api/health` 503 | `journalctl -u aiplus-studio@public -n 50`: the content store did not resolve (the env); with `"code":"content_token_rejected"` the content token lapsed: renew it |
| images missing | `STUDIO_ASSET_DIR` the same in both env files; the folder owned by `aiplus-studio` |
| auto-connect refused with `keys` in the log | outbound https to `identity.anthropic.com` (firewall, proxy) |
| auto-connect off in the metadata | `STUDIO_PUBLIC_ORIGIN` in `studio.env`; restart `aiplus-studio@studio` |

## Office server (on-prem, not measured yet)

On-prem uses this same server kit on your own Linux hardware instead of a rented VPS. The software, the commands, the
git content repository on GitHub and your own Claude are identical (GitHub and Claude remain cloud services, so "on-prem"
means the public site and Studio run on your own machine, not that no traffic leaves the office). What differs behind an
office or home router:

1. **Public HTTPS address (port 443):** the Studio must be reachable from the internet on port 443, because Claude
   connects to custom connectors from Anthropic's cloud (including from Claude Desktop and Cowork on the same network).
   A private-network or VPN-only server cannot connect.
2. **Public IP / dynamic DNS and port forwarding:** a fixed public IP or dynamic DNS, with the router forwarding ports
   80 and 443 to the Linux machine and both DNS names pointing at it.
3. **TLS (certbot):** step 7 (`certbot --nginx`) needs port 80 reachable from the internet for certificate issuance and
   renewal.
4. **Backups:** page and article text lives in your GitHub content repository, but uploaded images
   (`/srv/aiplus-studio/data/assets`) and server env files (`/etc/aiplus-studio/`) live only on that machine; back them
   up yourself (the kit has no backup step).
5. **Operations:** power, internet connectivity and OS security updates are yours to keep up.

This office-server case has **not been measured yet** behind a real office router.

## Measured

Proven in a local container (`scripts/operator/vps-proof/`) and on a rented VPS (Hetzner cx23: 2 vCPU, 4 GB, no swap,
Ubuntu 24.04):
- **2026-12-02/03** (`docs/research/2026-12-01-vps-mode.md` §7): prerequisites 37 s, install 2 s, first deploy about
  3 min, certbot 17 s, an update about 3 min, a broken build stopped in 99 s with the live site untouched, rollback 5 s;
  the person's „Élesítés” in the Cowork side pane reached the public site in about 10 s.
- **2026-12-07/08** (public v0.14.18 and v0.14.19, driven from Windows over SSH): full walk through this README to
  site go-live and one article published from the Cowork side pane (including GitHub deploy-key fetch, first-deploy
  content seeding on an empty content repo, TLS preserved on a second `install.sh`, and sample company replaced before
  the first push).

Not measured yet: an office server behind a router (on-prem), a contact-form mail send on a VPS, and the expiry warning
of a real fine-grained token. If the content token lapses, the public site keeps its last good render and `/api/health/`
answers 503 `{"ok":false,"code":"content_token_rejected"}` from the first refused read on (per process, cleared by the
next good read). Check that code when a push stops showing; renew the tokens before they expire.
