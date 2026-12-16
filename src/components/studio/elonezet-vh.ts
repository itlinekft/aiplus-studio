/**
 * A VIEWPORT-MAGASSÁG RÖGZÍTÉSE AZ ELŐNÉZETBEN.
 *
 * ══════════════════════════════════════════════════════════════════════════
 * ⚠⚠ MÉRVE ÉLŐN 2026-09-29 (a dev-példányon, `?lap=landing&mod=agent`)
 * ══════════════════════════════════════════════════════════════════════════
 * Az előnézet kerete a lap `scrollHeight`-jére nyúlik (`elonezet.tsx`), a kereten belül
 * viszont a `vh` a KERET magassága. A hős `min-h-[78vh]`-je így a 45 265 px-es keretben
 * 39 833 px magas lett: a lap tartalma megvolt, de egy képernyőnyi hős helyett negyven-
 * ezer pixel üres háttér állt előtte. És a kör önmagát táplálja: a magasabb hős magasabb
 * dokumentum, a `ResizeObserver` magasabb keretet mér, attól nagyobb a `vh`.
 *
 * A javítás nem a hősben van, mert nem a hős a hibás: bármely blokk, ami `vh`-t használ
 * (a `motion.css` is), ugyanígy szétnyílna. Ezért a KERET dokumentumának stíluslapjaiban
 * minden viewport-magasság egységet egy RÖGZÍTETT virtuális asztali viewportra írunk át.
 *
 * ⚠ HELYBEN írunk át (`setProperty` ugyanazon a szabályon), nem felülíró stíluslappal: egy
 * utólag hozzáfűzött szabály a kaszkádban MÁSHOL állna — a Tailwind `@layer`-ében a töréspont-
 * változatok UTÁN, tehát a `min-h-[78vh]` felülírása legyőzné az `md:min-h-0`-t. Helyben a
 * szabály a helyén marad, csak az értéke nem függ többé a keret magasságától.
 *
 * ⚠ A nyilvános lapot NEM érinti: minden dokumentumnak saját CSSOM-ja van, ez csak a keretbe
 * töltött példányt írja.
 *
 * ⚠ Amit NEM fog: a JavaScriptből olvasott `window.innerHeight` (pl. `LineUp.tsx`) — az a
 * keretben továbbra is a keret magassága.
 */

/** A virtuális asztali viewport magassága — 1280 × 800, a 16:10-es asztali képernyő. */
export const ELONEZET_VIEWPORT_MAGASSAG = 800;

/** A keret gyökerén beállított változó; az átírt értékek ERRE hivatkoznak. */
export const VH_VALTOZO = '--studio-vh';

/**
 * A magasság-függő viewport-egységek: `vh` és a három változata, a `vb` (vízszintes írásban
 * a blokk-irány a függőleges), és a `vmax` (a keretben a magasság a nagyobb, tehát az is
 * szétnyílik). A `vmin` nem kell: ott a szélesség a kisebb, és az a keretben helyes.
 */
const EGYSEG = /(-?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)(dvh|svh|lvh|vh|vb|vmax)\b/gi;

/** Egy CSS-érték átírása. `null`, ha nincs benne viewport-magasság — akkor a hívó nem ír. */
export function vhAtir(ertek: string): string | null {
  EGYSEG.lastIndex = 0;
  if (!EGYSEG.test(ertek)) return null;
  EGYSEG.lastIndex = 0;
  return ertek.replace(EGYSEG, (_m, szam: string, egyseg: string) =>
    egyseg.toLowerCase() === 'vmax'
      ? `max(${szam}vw, calc(${szam} * var(${VH_VALTOZO})))`
      : `calc(${szam} * var(${VH_VALTOZO}))`,
  );
}

/** A CSSOM annyi része, amennyit az átírás használ — a teszt DOM nélkül is meghajtja. */
export type DeklaracioLike = {
  readonly length: number;
  item(i: number): string;
  getPropertyValue(p: string): string;
  getPropertyPriority(p: string): string;
  setProperty(p: string, v: string, prioritas?: string): void;
};
export type SzabalyLike = { readonly style?: DeklaracioLike; readonly cssRules?: ArrayLike<SzabalyLike> };
export type StilusLapLike = { readonly cssRules: ArrayLike<SzabalyLike> };

/** Egy deklaráció-blokk átírása helyben. Az átírt tulajdonságok számát adja. */
function deklaracioAtir(d: DeklaracioLike): number {
  // ⚠ Előbb gyűjt, aztán ír: a `setProperty` átrendezheti a blokk tulajdonság-listáját.
  const iras: [string, string, string][] = [];
  for (let i = 0; i < d.length; i++) {
    const p = d.item(i);
    const uj = vhAtir(d.getPropertyValue(p));
    if (uj !== null) iras.push([p, uj, d.getPropertyPriority(p)]);
  }
  for (const [p, v, prio] of iras) d.setProperty(p, v, prio);
  return iras.length;
}

/** A szabályfa bejárása — `@media`, `@supports`, `@layer`, beágyazott szabályok is. */
function szabalyokAtir(szabalyok: ArrayLike<SzabalyLike>): number {
  let n = 0;
  for (let i = 0; i < szabalyok.length; i++) {
    const r = szabalyok[i];
    if (r.style) n += deklaracioAtir(r.style);
    if (r.cssRules) n += szabalyokAtir(r.cssRules);
  }
  return n;
}

/**
 * A stíluslapok átírása. A nem olvasható (más eredetű) lapot kihagyja és megszámolja — a
 * hívó naplózza, mert egy ilyen lap `vh`-ja továbbra is szétnyílhat.
 */
export function stilusLapokAtir(lapok: ArrayLike<StilusLapLike>): { atirt: number; olvashatatlan: number } {
  let atirt = 0;
  let olvashatatlan = 0;
  for (let i = 0; i < lapok.length; i++) {
    let szabalyok: ArrayLike<SzabalyLike>;
    try {
      szabalyok = lapok[i].cssRules;
    } catch {
      olvashatatlan++;
      continue;
    }
    atirt += szabalyokAtir(szabalyok);
  }
  return { atirt, olvashatatlan };
}

/**
 * A keret dokumentumának rögzítése: a változó a gyökérre, a stíluslapok és az inline
 * `style`-ok átírva. Többször hívható — az átírt értékben már nincs `vh`, tehát nem ír újra.
 */
export function rogzitVh(doc: Document, magassag = ELONEZET_VIEWPORT_MAGASSAG): { atirt: number; olvashatatlan: number } {
  // Set `--studio-vh` via a `<style>` tag instead of mutating `<html>` inline style (`BH-16`),
  // so React hydration inside the preview iframe never sees an unexpected `style` attribute on `<html>`.
  if (doc.head) {
    let tag = doc.head.querySelector<HTMLStyleElement>('style[data-studio-vh]');
    if (!tag) {
      tag = doc.createElement('style');
      tag.setAttribute('data-studio-vh', '');
      doc.head.append(tag);
    }
    tag.textContent = `:root { ${VH_VALTOZO}: ${magassag / 100}px; }`;
  } else {
    doc.documentElement.style.setProperty(VH_VALTOZO, `${magassag / 100}px`);
  }
  const eredmeny = stilusLapokAtir(doc.styleSheets as unknown as ArrayLike<StilusLapLike>);
  let inline = 0;
  for (const el of doc.querySelectorAll<HTMLElement>('[style]')) inline += deklaracioAtir(el.style);
  if (eredmeny.olvashatatlan > 0) {
    console.warn(`[studio-elonezet] ${eredmeny.olvashatatlan} stíluslap nem olvasható — a vh-ja nincs rögzítve`);
  }
  return { atirt: eredmeny.atirt + inline, olvashatatlan: eredmeny.olvashatatlan };
}
