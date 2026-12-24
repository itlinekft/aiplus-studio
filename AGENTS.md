# AGENTS.md — AI+ Studio core, for any coding agent

This repository is a website built on AI+ Studio: a Next.js site whose content lives in a git content repository, and
the Studio, the editor a person drives through their own Claude (an MCP connector and an editor plugin). This file is
part of the core and is rewritten by every release, like `.claude/CLAUDE.md`, which loads it into Claude Code. Put your
own instructions in a `CLAUDE.md` at the repository root: no release ships one, so an update never touches it.

## First-time setup (fresh clone)

If the person just cloned this repository to set up their own site, guide them straight to setup step 2: open a Claude
Code session (or Claude Desktop's Code tab) in this folder so the `studio-setup` skill loads, and type „Állítsd be az
oldalamat.” / "Set up my site." (or `node scripts/setup/check-step.mjs resume --lang hu` to check progress). Do not send
them to `START.md` unless they are developing the core.

## Commands

    npm install
    npm run check          # the core's gates; run before every commit and after every update
    npm run test:unit      # the unit tests
    npm run build          # the production build
    npm run studio:dev     # a development Studio with a throwaway content store, seeded from content/

Node 24 or newer, npm.

## Rules that never bend

1. **The core is not yours to edit.** `ownership.json` lists the core (`core`, `coreOther`) and the tenant layer
   (`tenant`). Your code goes into the extension points ([docs/extension-points.md](docs/extension-points.md)) and the
   tenant layer (`src/tenant/**`, `messages/tenant/**`, `content/**`, `public/**`). A changed core file stops the
   update and `check:mag` warns about it. Redirects, rewrites, npm packages and field labels have their own points too
   (never `next.config.ts` or the core's `package.json`). If the core needs a change, ask for it upstream.
2. **Draft and live are two different things.** A Studio save writes a draft. Only the person's publish, go-live or
   approve button (or their explicit yes to a two-phase tool call) changes the public site. A scheduled page becomes
   visible at its time, with its published text: the schedule never publishes a draft. Never describe a draft as live.
3. **The person's yes is the person's.** Sign-ins, tokens, publishing, deleting and anything sent out are done or
   approved by the person. Never ask for a password or a token in the chat, and never print one.
4. **Code is English.** Identifiers, comments, logs, tests and commit messages are English. The person-facing copy
   comes from the catalogues (`messages/mag/*.json` for the core, `messages/tenant/*.json` for your site); some older
   core names are Hungarian and are kept as they are.
5. **Measure before you claim.** A statement that something works, passes or is done rests on a command you ran
   (`npm run check`, a test, a build); say which. A claim you did not measure is "not measured".
6. **Public and never public.** The site's code repository may be public; secrets (tokens, keys, `.env*` with values)
   and a client's private content never go into it. The content repository holds the site's text and images.
7. **A site language is never switched on by hand.** Never add a language to `src/tenant/nyelvek.ts` or to the
   `locales` of `berlo.json`. The build renders every listed language and fails for one whose landing page and menu are
   not in the content store, so the Studio stays on its previous build and the person cannot see why. The content is
   prepared with `studio_prepare_site_language` in the Studio, then switched on with `npm run site:language` (the
   `studio-language` skill) in the site's folder. When the person asks for a language, follow that skill and edit no
   file by hand. If a build already failed this way, revert the commit that added the language.

## Topics

| Topic | Read |
|---|---|
| Set up a site, the accounts, the first run | [docs/guide/setup.md](docs/guide/setup.md) |
| Draft, publish, go live, schedule | [docs/guide/publish.md](docs/guide/publish.md) |
| Pages, blocks, articles, the content store | [docs/guide/content.md](docs/guide/content.md) |
| Design jobs, the brand kit, the theme | [docs/guide/design.md](docs/guide/design.md) |
| The features and their settings | [docs/guide/modules.md](docs/guide/modules.md) |
| Your own code: block types, templates, pages, endpoints, gates, skills, redirects, rewrites, npm packages, field labels | [docs/guide/extension-points.md](docs/guide/extension-points.md) |
| Updating to the next release | [docs/guide/update.md](docs/guide/update.md) |
| Hosting: Vercel or your own server | [docs/guide/hosting.md](docs/guide/hosting.md) |
| Every Studio function, its tools and where they are registered (generated) | [docs/guide/functions.md](docs/guide/functions.md) |

When something fails, look up the result line's key in [TROUBLESHOOTING.md](TROUBLESHOOTING.md).

## How the core itself changes

The core is developed upstream with OpenSpec: a proposal, a design, specs and tasks per change, reviewed before it is
coded. A change you want in the core goes there as a request; in this repository you extend, you do not patch.
