# Update — the next release without losing your work

The core arrives as signed release tags (`vX.Y.Z`) of the public repository, which the setup named the clone's
`upstream` remote.

## With Claude

Open the site's folder in Claude Code and ask "is there a new version?" or "update the Studio". The `studio-update`
skill (`.claude/skills/studio-update/`) runs `scripts/setup/update.mjs`: it finds the newer release, reads its
CHANGELOG with the person, merges only a tag whose signature checks out, sorts the conflicts (the release's version of
core files, the person's of tenant files), runs `npm install` and `npm run check`, then pushes to the Studio branch (`dev`,
where the Studio runs on its own vercel.app address) after the person's yes, and to the live site after another yes.
Cowork cannot run it.

## By hand

    git config merge.ours.driver true
    git fetch upstream --tags
    git tag -v vX.Y.Z            # the signing key's line is in SECURITY.md
    git merge vX.Y.Z
    npm install
    npm run check

## What keeps your work

- Tenant files are `merge=ours` in `.gitattributes` (the projection of `ownership.json`'s `tenant` list): the merge
  keeps your version even when the release changed the file too. The update names each such file with the command
  that shows the release's change.
- Your own Claude instructions in the root `CLAUDE.md` are yours: no release ships that file. `AGENTS.md` and
  `.claude/CLAUDE.md` (which loads it) are the core's and are rewritten.
- A core file you changed stops the update: `npm run check:core-edits` names it, and `npm run check:upstream` shows what
  differs from the release you are on. Move the change into an extension point ([extension-points.md](extension-points.md)).
- A release that renames public names ships a migration (`npm run tenant:migrate-names`); its CHANGELOG says so.
