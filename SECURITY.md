# Security

AI+ Studio has two parts: the site with its Studio, which runs in your own Vercel project, and a setup walk that runs
once on your computer to put it there. This page says what each part does and what it does not protect against.

## What AI+ Studio does

### In your Vercel project (the site and the Studio)

- **Content and settings** live in your own private content repository on GitHub. The Studio reads and writes them
  through the GitHub API (`api.github.com`) with the content tokens you put in the project's environment
  (`src/lib/content-store/`). A change pushed to that repository reaches the site through a signed webhook
  (`src/app/api/cms/revalidate/route.ts`).
- **Images** go to the project's Vercel Blob store (`src/lib/content-store/store-blob.ts`). A Blob address is public:
  anyone who has an image's address can open it.
- **Mail** (sign-in links, invitations, the contact form) goes through Resend (`api.resend.com`), and only when a
  Resend key is set (`src/lib/studio/mail.ts`).
- **Search engines** are told about a published page through IndexNow (`api.indexnow.org`, `src/lib/indexnow.ts`).
- **Claude** connects to the Studio's MCP endpoint (`/api/studio/mcp/`) through OAuth. The Studio sends a code only to
  a redirect address registered in `STUDIO_OAUTH_CLIENTS`, compared character by character
  (`src/lib/studio/oauth-clients.ts`); the setup walk registers claude.ai's. What Claude does there, it does with the
  rights of the editor who signed in.
- Secrets (the session secret, the OAuth signing secret, the webhook secret, the content tokens) are read from the
  project's environment only. They are never written into the content repository or a page.

### On your computer (the setup walk, `scripts/setup/`)

- It writes the folder `.studio-setup/` in your clone, readable by you only: the walk's state, a lock, one backup of
  `.claude/settings.local.json`, and the pinned Vercel CLI (`scripts/setup/state.mjs`, `deny-merge.mjs`). Git ignores
  the folder.
- It adds deny rules to `.claude/settings.local.json`, so Claude cannot easily run the commands or read the files
  that hold your GitHub or Vercel sign-in (`scripts/setup/claude-deny.json`).
- It talks to `api.github.com` and `api.vercel.com` with your own `gh` and `vercel` sign-ins. It downloads from the
  npm registry (`npm ci` and the pinned Vercel CLI) and Playwright's Chromium, and only after you say yes.
- It runs `git`, `gh`, `npm`, `node` and the pinned Vercel CLI, each with its arguments as a list and never through
  a shell; it never runs a `.cmd` or `.bat` file (`scripts/setup/spawn.mjs`). It opens the invitation link in your
  default browser and never shows it to Claude.
- It keeps no secret on your disk. You paste the content tokens into Vercel's own form, and the generated secrets go
  to Vercel and GitHub without being saved. It listens on no port.

## What it does not protect against

- Anyone who can log in as you on your computer can read what you can read, your `gh` and `vercel` sign-ins included.
- Anyone with write access to your content repository or your Vercel project can change the site.
- An image's address is public once you share it or publish the page.
- What Claude reads to answer a question goes to Claude as part of the conversation. A token pasted into a chat is
  exposed: revoke it on GitHub and make a new one.

## Verifying a release

Every release tag is signed with an SSH key. To check one, save these lines as `allowed_signers`:

```
80978432+tatargabor@users.noreply.github.com ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIBMxnR1w7qAgyc7h4rNPboe9RLQXirJ5ys87Ij1QHlGW
6756566+Szluka@users.noreply.github.com ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAILiuq4i1zZLJ25sQsQZv/yvk0COos/UOqObg7Gfpkb6Z
```

Then run `git -c gpg.ssh.allowedSignersFile=allowed_signers tag -v v<version>`.

<!-- aiplus:security-reporting v1 -->
## Reporting

Report a security problem privately to ITLine Kft., never in a public issue: security@itline.hu.
We acknowledge a report within 5 working days and fix or disclose it within 90 days. Supported versions: the latest
minor version only.
