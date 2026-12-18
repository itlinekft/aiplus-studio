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
| Redirect (a file, a pattern) | the manifest | `redirects` |
| Rewrite | the manifest | `rewrites` |
| npm package for your code | `tenant-deps/package.json` | (none: an npm workspace) |
| Field labels of your blocks | `messages/tenant/{hu,en}.json`, `studio.fieldLabel.<key>` | (none: the catalogue) |

## How to add a block type

1. Write the renderer under `src/tenant/` (usually `src/tenant/layout/components/blocks/`) and add it to the tenant's
   `BLOCK_COMPONENTS` table.
2. Declare it in `src/tenant/extensions.ts` under `blockTypes`: `type` (`tenant-<word>`), `label`, the `templates` it
   is allowed on, the `renderer` path, and `samples`: one filled instance (its props) per language, at least in the
   site's own language. The sample is the type's starter: the Studio offers the type from it before any page holds
   one, and inserts it as written, with real labels and rows to edit. Without `samples` the type is offered only once
   a page already holds an instance, so a brand new type cannot be started in the Studio.
   `check:extensions` fails, naming the type, when a sample is not a plain object or a one-block page with it does not
   pass the page check.
3. Run `npm run tenant:extensions -- --doc` and `npm run check`. The Studio then offers the type on those templates.
4. Put the code on the live branch (`main`) and wait until the deploy has finished, **before** a page that uses the
   type is published or made visible. The live site renders with its own build, and the Studio asks that build
   whether it has the type. A page whose type is missing there is refused with a sentence that says so; it is not
   published, because a live site that lacks the code would answer that page with an error. If a page with an unknown
   tenant block reaches the live store anyway, the live site leaves that block out and still shows the rest of the page,
   until the code is deployed. A site whose live build is older than this check cannot be asked: the first publish
   of a page with a tenant type is refused until the live site is updated.

## How to redirect an old address

First ask which kind it is:
- **A page's old address** (`/arak/` now lives at `/arlista/`): no code. The person's Claude writes it into the site
  frame's redirect list in the Studio (`set_site_frame_field`, `redirects.list`), and the person publishes the frame.
  A page that moved in the code's own site map gets `redirectTo` on its node in `src/tenant/site-map.ts`; add
  `redirectHuOnly: true` when the new page has no English version, so `/en/<old>/` goes to the Hungarian page.
- **A file, a pattern, or anything the frame refuses** (`/old/guide.zip`, `/old/:slug/`): the manifest.

1. Add a row to `redirects` in `src/tenant/extensions.ts`:
   `{ source: '/old/guide.zip', destination: '/new/guide.zip', permanent: true, why: 'the guide moved with its page' }`.
2. Write a page address with its trailing slash (`/old-page/`); a file keeps its name (`/x.zip`).
3. Run `npm run tenant:extensions -- --doc` and `npm run check`. `check:extensions` (BV10) names a row that cannot
   work: a path the core serves (`/studio`, `/mcp`, `/api` other than `/api/tenant`, the home page …), a source with a
   pattern in its first segment, a destination on another host written as `//…`, a missing slash, a loop, a chain, a source
   the site map already redirects, a destination the site map redirects again, a live code page of the site. A
   pattern source is not compared with the live pages: check that no page answers under it. The build stops on the same problems. A page of the
   Studio's content store is not known at build: open the old address first and make sure no page answers there.
4. Check it after the deploy: open the old address and see where it lands.

To remove it, delete the row and regenerate the page.

## How to answer an address with another page (rewrite)

For an address that should show another page of the site without a redirect (an archive's old `.html` addresses):
add a row to `rewrites`, for example
`{ source: '/newsletter/:issue.html', destination: '/hu/archivum/:issue', phase: 'beforeFiles', why: 'the old archive addresses' }`.
`phase: 'beforeFiles'` is needed when a static file in `public/` has the same address; the default answers after the
files and pages. A rewrite only ever points at a path of this site, never at another host.

A rewrite runs after the site's proxy has given a page address its locale (`/x/` → `/hu/x/`), so:
- the source must be an address the proxy leaves alone: a file (`.html`, `.zip` …), `/api/tenant/…`, a path under
  `/newsletter` or `/articles`, or a locale-independent tree listed in `src/tenant/hosztok.ts` `foHosztNyersElotagok`.
  For a page address, use a redirect instead;
- the destination carries its locale (`/hu/…`), unless it is such an address itself. A locale-independent tree lives
  outside the locale routes: write its address without a locale (`/hirlevel/:issue`). A pattern source with a group,
  such as `/a/:p(.*\.html)`, is judged as a page address; write `/a/:p.html` instead.

`check:extensions` (BV10) and the build refuse a row that breaks either rule. Then the same two commands as above, and
after the deploy open the old address: the new page must answer it, with the old address still in the browser.

## How to add an npm package for your own code

Never add it to the core's `package.json`: the next release that touches it would conflict. Instead:

1. Create `tenant-deps/package.json` (once):
   `{ "name": "tenant-deps", "private": true, "version": "0.0.0", "dependencies": { "lucide-react": "^0.468.0" } }`.
2. Run `npm install`. npm installs the package at the top of `node_modules`, so your code imports it by name.
3. Commit `tenant-deps/package.json` and `package-lock.json` together (a lock without the package makes `npm ci` fail).
4. Run `npm run check`. `check:extensions` (BV11) refuses `scripts` in that file, a package the core already has
   (import the core's copy), and a name or `private` other than the above.

To remove a package, delete its line, run `npm install`, and commit both files. An update keeps `tenant-deps/` as it
is (`merge=ours`).

## How to label your blocks' fields in the Studio

A props key of your own block (say `tierNote`) shows in the Studio's editor under its catalogue label. Add
`"studio": { "fieldLabel": { "tierNote": "Csomag megjegyzés" } }` to `messages/tenant/hu.json` and the English label to
`messages/tenant/en.json`. `check:lap-szerkezet` (H4) names every key of the content that has no label in both.

## Section surfaces in your own templates

A page renderer of yours plans its sections with `planSections` from `@/lib/tenant-api/shared`. Pass
`humanTypes: ['solution-faq', …]` to put those block types on the human surface (with a seam before and after),
in addition to the core's own.

## The tenant API

Tenant code imports the core only through `src/lib/tenant-api` (`index.ts` for the site, `gate.ts` for gates,
`components/` for shared components). Its names are recorded in `src/lib/tenant-api/surface.json` with a version; a
release that removes or narrows a name raises the major version. `npm run check:mag` warns on every other core import.

Everything in these homes is the tenant's (`merge=ours`): an update never overwrites it ([update.md](update.md)).
