# Design — design jobs, the brand kit and the theme

## Design jobs

The person draws a new look in Claude Design and their Claude brings it in: `create_design_upload` and
`analyze_design` read it, `start_design_job` starts the job, `get_design_job` follows it, `get_design_pack` and
`submit_design_pack` hand over the output files. The result lands on the **preview**; only the person's button in
the Studio's appearance section takes it to the live site, and they can discard it there.

## The brand kit

`get_brand_kit`, `create_brand_upload` and `set_brand_kit` (with `ellenorzes: true` it only checks) carry the logo,
colours and fonts. The kit reaches the preview within a few minutes; the person takes it live with the brand section's
button.

## The theme in code

The tenant's look is tenant code: `src/tenant/brand.css`, `src/tenant/fonts.ts`, `src/tenant/layout/**`. What a theme
may rely on from the core is described in [docs/theme-api.md](../theme-api.md). Your own block types and templates are
extension points ([extension-points.md](extension-points.md)).

[functions.md](functions.md#design) lists the design functions with their tools.
