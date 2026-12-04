# Content — pages, blocks, articles and the store

## Where content lives

The site reads its content from a store: in production the **content repository** on GitHub
(`STUDIO_CONTENT_BACKEND=git`), in this tree `content/` (the seed: `content/pages/`, `content/articles/`,
`content/nav.<lang>.json`). Every Studio save is a commit in the content repository; the public site picks it up, at once where the content
repository's webhook calls `/api/cms/revalidate/`. The code repository does not change when the person edits text.

## Pages and blocks

A page is a JSON document per language (`content/pages/<slug>.<lang>.json`): a `template`, SEO fields and a list of
blocks. Each block has a type from the core's block model; `npm run check:blocks` validates every page against it.
A block type or a template the core lacks is your own code: see [extension-points.md](extension-points.md). Content
first, code only when needed: if the person keeps asking for the same code change, a block or a field is missing.

**Image slots.** A page block takes an image only where a slot is declared: by the core for the prose sections
(`solution-prose`, `content-section`, `explainer-section`, `src/lib/studio/lap-kep.ts`), or by the theme in
`src/tenant/tema.ts` `kepMintak`, for its own `tenant-` types and for a core type its layout draws an image on. The base
theme (`preset/`, which every self-installed site runs) declares the front page's contact section (`landing-contact`
`kep`); a site rendered before that keeps its own copied `tema.ts` and `Contact.tsx`, so it gets the slot only when it
adds both. An empty slot on a core type draws nothing, so it raises no empty-slot warning. `set_block_image` and the
Studio pane fill exactly these.

## Articles

Articles live in `content/articles/`; the person's Claude writes them through `cikk_letrehoz` and `cikk_blokk_ir`, and
`cikk_audit` checks them. An uploaded image goes into an article's draft through `add_article_image`, as an `<img>` line of
its own (the same alt rules as `set_block_image`; `cikk_blokk_ir` never turns text into an image). The site's rules lists (named clients, approved references, discouraged phrases) are read by
the article check and extended with `studio_add_rule_entry`.

## The Studio's two hands

- **MCP tools**, registered in `src/lib/studio/mcp-register/` (one file per feature); their names, descriptions and
  annotations come from `src/lib/studio/tool-katalogus.ts` and the catalogues. `npm run check:mcp-leltar` measures
  every registration against the catalogue.
- **The door**, the Studio pane's own operations for the person's Claude in the Cowork side pane
  (`src/lib/studio/ajto.ts`).

[functions.md](functions.md#content) maps each content function to its tools and door operations.
