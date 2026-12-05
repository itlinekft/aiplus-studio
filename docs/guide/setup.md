# Setup — a new site on your own accounts

The site runs on the person's own GitHub and hosting accounts. Two private repositories make one site: the **code
repository** (a clone of this one) and the **content repository** (the pages, articles and images the Studio edits).

## The walk

Open the clone's folder in Claude Code (a terminal, or the Code tab of Claude Desktop) and ask "Set up my site". The
`studio-setup` skill (`.claude/skills/studio-setup/`) runs `scripts/setup/check-step.mjs` one step at a time and checks
each step before the next:

| Step | What happens |
|---|---|
| `prereq` | the plan question (a business site needs a commercial hosting plan, see [hosting.md](hosting.md)), the tools |
| `signin` | the person signs in to GitHub with `gh` |
| `repos` | the two private repositories; the public repository becomes the `upstream` remote |
| `author` | one empty commit by the person, so the first deployment is theirs |
| `vercel` | the person signs in to Vercel and imports the code repository |
| `site` | the company's name, contact and tax number render the tenant layer (`npm run tenant:init`, `npm run tenant:brand`) |
| `app` | the person's own two GitHub Apps, made from manifests and installed on the content repository only: a read App for the site, a write App for the Studio; the person clicks Create and Install on GitHub's pages, which Claude opens; no token is made by hand |
| `seed` | the first content goes into the content repository |
| `env` | the remaining settings, a redeploy of both branches, a health check |
| `admin` | the person's own Studio account, set in their browser |
| `connect` | the Studio as a custom connector in Claude (Customize › Connectors) |
| `golive` | company details, area, description, then the person's go-live button |

`node scripts/setup/check-step.mjs resume --lang en` says where the walk stands. A stopped step names a key; look it up
in [TROUBLESHOOTING.md](../../TROUBLESHOOTING.md). Cowork and Chat cannot run the walk: they have no `gh`, no hosting
API and no browser to open.

## What stays the person's

Every sign-in and approval, the GitHub Apps' four confirmations included. The walk writes no secret to disk and never
prints one: each App's private key goes from GitHub's answer straight to Vercel as a Sensitive row. A token pasted into
the chat is not used, it is revoked and made again. An App's key does not expire. A site set up earlier with two
content tokens keeps them: they are valid for a year, `check-step.mjs` warns 14 days before, `check-step.mjs
renew-token` replaces them, and the `app` step moves the site to Apps.

## Without the walk (developers)

    npm install
    npm run tenant:init -- --leiro <berlo.json> --cel . --felulir
    npm run tenant:brand -- --leiro <berlo.json> --cel .
    git config merge.ours.driver true
    npm run studio:dev      # a development Studio with a throwaway store, seeded from content/

`git config merge.ours.driver true` makes the `merge=ours` lines of `.gitattributes` work, so an update keeps your
tenant files ([update.md](update.md)).

## The Studio functions in this topic

[functions.md](functions.md#setup) lists them with their tools: company details, the site's go-live, the editors, and
the guide itself (`studio_get_guide`).
