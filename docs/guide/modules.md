# Modules — the features and their settings

The Studio is a set of features. Each one declares its surface in `src/lib/studio/feature-surface.ts`: its MCP tools,
its screens, its content documents, its settings (environment variables) and the features it depends on.
[docs/feature-surface.md](../feature-surface.md) is generated from that declaration, and `npm run check:feature-surface`
fails when a tool, a screen or a setting is in no feature, or the page is stale.

## Settings

A setting is an environment variable, listed with its feature. `npm run check:env` holds the list against the code;
`.env.example` names each one. A secret is named by where it comes from, never written into the repository.

## Feature functions

Search Console, visitor numbers, measurement and the social posts are features with their own tools; their functions
are in [functions.md](functions.md#modules). The social post's sending happens on the person's machine, through the
editor plugin's own gate, never from the site.

## Adding a feature

A new tool goes into the feature's registration file under `src/lib/studio/mcp-register/`, its row into
`tool-katalogus.ts` and the catalogues, its feature declaration into `feature-surface.ts`, and its guide row into
`src/lib/studio/guide/functions.ts`. `npm run check` fails until all four agree. In a site's own tree, new behaviour
goes through the extension points instead ([extension-points.md](extension-points.md)).
