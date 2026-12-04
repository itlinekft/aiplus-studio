# Extension points — your own code beside the core

Custom code enters at fixed points only. Each point has a home in the tree, one entry in the manifest
`src/tenant/extensions.ts`, and a gate that checks the two agree. The full, generated list with examples is
[docs/extension-points.md](../extension-points.md) (`npm run tenant:extensions -- --doc` writes it; `npm run
check:extensions` fails when it is stale).

| Point | Home | Manifest key |
|---|---|---|
| Block type | a renderer under `src/tenant/`, name `tenant-…` | `blockTypes` |
| Template | a renderer under `src/tenant/`, key `tenant-…` | `templates` |
| Page | `src/app/[locale]/(tenant)/<path>/page.tsx` or `src/app/(tenant)/<path>/page.tsx` | `pages` |
| Endpoint | `src/app/api/tenant/<path>/route.ts` | `endpoints` |
| Gate | `scripts/tenant-gates/<name>.mjs` | `gates` |
| Editor skill | `plugin-tenant/skills/<name>/SKILL.md` | `skills` |
| Support file | any home above | `helpers` |
| Outside services, extra hosts | `src/tenant/integraciok.ts`, `src/tenant/hosztok.ts` | `integrations`, `hosts` |

## How to add a block type

1. Write the renderer under `src/tenant/` (usually `src/tenant/layout/components/blocks/`) and add it to the tenant's
   `BLOCK_COMPONENTS` table.
2. Declare it in `src/tenant/extensions.ts` under `blockTypes`: `type` (`tenant-<word>`), `label`, the `templates` it
   is allowed on, the `renderer` path.
3. Run `npm run tenant:extensions -- --doc` and `npm run check`. The Studio then offers the type on those templates.

## The tenant API

Tenant code imports the core only through `src/lib/tenant-api` (`index.ts` for the site, `gate.ts` for gates,
`components/` for shared components). Its names are recorded in `src/lib/tenant-api/surface.json` with a version; a
release that removes or narrows a name raises the major version. `npm run check:mag` warns on every other core import.

Everything in these homes is the tenant's (`merge=ours`): an update never overwrites it ([update.md](update.md)).
