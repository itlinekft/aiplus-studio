/**
 * A BLOCK'S ANCHOR TARGET — `design-import-complete` 3.1, design D4. A menu or frame link `/<path>#<block id>` scrolls
 * here. Block components do not render their block id as an HTML id (the contact section's id is a fixed `kapcsolat`),
 * so the page renderers put this empty marker before each block. `scroll-mt-28` keeps the section clear of the fixed
 * header and the announcement bar.
 */
export default function BlokkHorgony({ id }: { id: string }) {
  return <span id={id} aria-hidden="true" className="block scroll-mt-28" data-blokk-horgony />;
}
