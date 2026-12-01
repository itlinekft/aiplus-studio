/**
 * THE SUPPORTED FONT FAMILIES OF A BRAND KIT — `marka-keszlet` D2.
 *
 * A closed list, not "any Google font": every family here is measured (`betuk.test.ts`) to be in `next/font`'s data
 * with the `latin-ext` subset, so ő and ű come from the family itself, never a fallback. A family outside the list is
 * refused with the list in the answer. `mono` marks the monospace families a kit may name as its `mono`.
 *
 * ⚠ PURE, no imports: the Studio, the MCP route and the tests read the same list.
 */

export type BetuFajta = 'sans' | 'serif' | 'mono' | 'display';

export type TamogatottBetu = { readonly nev: string; readonly fajta: BetuFajta };

const b = (nev: string, fajta: BetuFajta): TamogatottBetu => ({ nev, fajta });

export const TAMOGATOTT_BETUK: readonly TamogatottBetu[] = [
  // sans
  b('Inter', 'sans'),
  b('Source Sans 3', 'sans'),
  b('Roboto', 'sans'),
  b('Open Sans', 'sans'),
  b('Lato', 'sans'),
  b('Montserrat', 'sans'),
  b('Poppins', 'sans'),
  b('Nunito Sans', 'sans'),
  b('Work Sans', 'sans'),
  b('IBM Plex Sans', 'sans'),
  b('Hanken Grotesk', 'sans'),
  b('DM Sans', 'sans'),
  b('Manrope', 'sans'),
  b('Rubik', 'sans'),
  b('Raleway', 'sans'),
  b('Fira Sans', 'sans'),
  b('Noto Sans', 'sans'),
  b('Figtree', 'sans'),
  b('Plus Jakarta Sans', 'sans'),
  b('Space Grotesk', 'sans'),
  b('Archivo', 'sans'),
  b('Karla', 'sans'),
  b('Mulish', 'sans'),
  b('Libre Franklin', 'sans'),
  b('Red Hat Text', 'sans'),
  b('Schibsted Grotesk', 'sans'),
  b('Instrument Sans', 'sans'),
  // serif
  b('Merriweather', 'serif'),
  b('Lora', 'serif'),
  b('Source Serif 4', 'serif'),
  b('Newsreader', 'serif'),
  b('Fraunces', 'serif'),
  b('EB Garamond', 'serif'),
  b('Libre Baskerville', 'serif'),
  b('Noto Serif', 'serif'),
  b('Roboto Slab', 'serif'),
  b('Crimson Pro', 'serif'),
  b('Literata', 'serif'),
  // display
  b('Playfair Display', 'display'),
  b('DM Serif Display', 'display'),
  b('Bricolage Grotesque', 'display'),
  b('Red Hat Display', 'display'),
  // mono
  b('JetBrains Mono', 'mono'),
  b('IBM Plex Mono', 'mono'),
  b('Source Code Pro', 'mono'),
  b('Fira Code', 'mono'),
  b('Roboto Mono', 'mono'),
  b('Space Mono', 'mono'),
  b('DM Mono', 'mono'),
];

const INDEX = new Map(TAMOGATOTT_BETUK.map((x) => [x.nev.toLowerCase(), x]));

/** The supported family by name (case-insensitive), with its canonical spelling; `null` outside the list. */
export function tamogatottBetu(nev: string): TamogatottBetu | null {
  return INDEX.get(nev.trim().toLowerCase()) ?? null;
}

export const betuNevek = (fajta?: BetuFajta): string[] => TAMOGATOTT_BETUK.filter((x) => !fajta || x.fajta === fajta).map((x) => x.nev);
