# Design — design jobs, the brand kit and the theme

## Design jobs

The person draws a new look in Claude Design and their Claude brings it in: `create_design_upload` and
`analyze_design` read it, `start_design_job` starts the job, `get_design_job` follows it, `get_design_pack` and
`submit_design_pack` hand over the output files. The result lands on the **preview**; only the person's button in
the Studio's appearance section takes it to the live site, and they can discard it there.

## On a self-installed site: the recipe in Claude Code

A self-installed Studio has no design service behind it, so `analyze_design` and `start_design_job` answer that the
look is built in Claude Code (`sajatVonal.designServiceOwn`). There the person opens the site's folder and types
„Építsd be az új dizájnt”; the `studio-design` skill walks the run with the scripts under `scripts/design/`:

| step | script | what it guards |
|---|---|---|
| start, resume, snapshot, live commit, undo | `run.mjs` | a new run refuses in the source repository, on uncommitted changes, on `dev` ≠ `main` (Vercel) and on failing checks; the run record survives a closed session |
| the design comes in | `source.mjs` | a reference that does not render by itself changes nothing |
| ready blocks | `install-kit.mjs` | merges kit types into the tenant layer, never removes one |
| content | `drafts.mjs` | drafts, hidden new pages and proposals only; never the published menu, `ceg.json` or a published page |
| local preview | `preview.mjs` | an allowlisted content copy, built without any env file, on loopback |
| comparison | `compare.mjs` | findings fail it, the person judges each page; pixels never decide |
| every push | `push.mjs` | only a commit with a recorded pass, or the verified undo commit; never forced |

Code changes stay in `src/tenant/**` and `public/tema/**`. Publishing stays the person's button in the Studio, and
the Studio refuses a new block type until the pushed commit is confirmed live (`design/elo.json`). An undo takes back
the look and the run's content and keeps every block type, so no page becomes unreadable. The route has no design
gates: the comparison and the person's judgement are its guard. It has not been run end to end yet.

## The brand kit

`get_brand_kit`, `create_brand_upload` and `set_brand_kit` (with `ellenorzes: true` it only checks) carry the logo,
colours and fonts. The kit reaches the preview within a few minutes; the person takes it live with the brand section's
button.

## The theme in code

The tenant's look is tenant code: `src/tenant/brand.css`, `src/tenant/fonts.ts`, `src/tenant/layout/**`. What a theme
may rely on from the core is described in [docs/theme-api.md](../theme-api.md). Your own block types and templates are
extension points ([extension-points.md](extension-points.md)).

[functions.md](functions.md#design) lists the design functions with their tools.
