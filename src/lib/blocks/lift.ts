import { szukit, type Localized, type BranchFigure } from '@/lib/blocks/types';
import type { FaqEntry, ProofBlock, SolutionDefinition } from '@/lib/blocks/types';
import type { Flat } from './solution-blocks.ts';

// LIFT — a LAPOS dokumentum-érték EMELÉSE a bilingvis primitív alakjára.
//
// ─────────────────────────────────────────────────────────────────────────────
// MIÉRT LÉTEZIK EZ A FÁJL
// ─────────────────────────────────────────────────────────────────────────────
// Két szerződés áll szemben, és MINDKETTŐ érvényes:
//
//   A dokumentum EGYNYELVŰ — nyelvenként külön fájl, sima `string` értékek
//   (tulajdonosi döntés 2026-09-23, a referencia-tár konvenciója).
//
//   A négy meglévő primitív BILINGVIS — `Definition`, `Faq`, `Proof`,
//   `BranchFigure` `Localized`-ot vár és `[locale]`-lel indexel.
//
// A 2.1 taszk kimondja: a primitíveket „NE írd újra, csomagold". Átírni őket
// egyébként sem lokális változás volna: mindegyiknek van a megoldás-családon
// KÍVÜLI hívási helye is, tehát az API-jukat elmozdítva azokat is átírnánk —
// jóval a change hatókörén túl.
//
// Ezért a lapos értéket RENDERELÉSKOR emeljük: `"A helyzet"` → `{hu: "A
// helyzet", en: "A helyzet"}`. A primitív a saját `locale`-jával indexel, és
// AZT az egy stringet kapja, ami a fájlban áll.
//
// ⚠ MIÉRT MINDKÉT KULCSRA UGYANAZ, és miért nem csak az aktuálisra. Ha csak az
// aktuális nyelvet töltenénk ki (`{hu: v}` egy HU lapon), a primitív egy `en`
// renderelésnél `undefined`-ot kapna, és a React NÉMÁN semmit nem írna ki — üres
// bekezdés, nulla hibajelzés. Mindkét kulcs kitöltve a hiba lehetetlen: bármelyik
// nyelvvel indexel, stringet kap.
//
// ⚠ AMI EBBŐL KÖVETKEZIK, ÉS AMIT NEM HALLGATUNK EL: a felemelt objektum
// „kétnyelvűnek" LÁTSZIK, pedig egy nyelv van benne kétszer. Ez a renderelés
// belső, pillanatnyi alakja — soha nem kerül fájlba, és nem is szabad neki. Aki
// ezt szerializálja, duplikált tartalmat ír ki. A dokumentum forrása a lapos fájl.

/** Egy lapos stringet emel `Localized`-dá. L. a fájl fejlécét, miért mindkét kulcs. */
const one = (value: string): Localized => szukit({ hu: value, en: value });

/** Elhagyható mező emelése — `undefined` marad `undefined`. */
const maybe = (value: string | undefined): Localized | undefined =>
  value === undefined ? undefined : one(value);

/** `definition` — `{ serviceName, text }`. */
export function liftDefinition(flat: Flat<SolutionDefinition>): SolutionDefinition {
  return { serviceName: one(flat.serviceName), text: one(flat.text) };
}

/** `faq` — kérdés/válasz párok. */
export function liftFaq(flat: readonly Flat<FaqEntry>[]): FaqEntry[] {
  return flat.map((e) => ({ q: one(e.q), a: one(e.a) }));
}

/**
 * `proof` — a `value` NYELVFÜGGETLEN (szám), ezért nem emelendő: a `ProofFigure`
 * eleve `value: string`-et deklarál, nem `Localized`-ot.
 */
export function liftProof(flat: Flat<ProofBlock>): ProofBlock {
  return {
    heading: one(flat.heading),
    figures: flat.figures.map((f) => ({ value: f.value, label: one(f.label) })),
    basis: one(flat.basis),
    note: maybe(flat.note),
  };
}

/**
 * `figure` — beágyazott: sorok → csomópontok + kapcsolatok. A `glyph` és a
 * `struck`/`strong`/`none`/`manual`/`by` nem szöveg, tehát változatlanul megy át.
 */
export function liftFigure(flat: Flat<BranchFigure>): BranchFigure {
  return {
    alt: one(flat.alt),
    caption: maybe(flat.caption),
    rows: flat.rows.map((row) => ({
      name: one(row.name),
      nodes: row.nodes.map((n) => ({
        // ⚠ A `Flat<>` a tömböket `readonly`-vá teszi, a `BranchFigureNode` viszont
        // mutálhatót deklarál — ezért MÁSOLAT, nem csak átadás. A `typeof`-os ág a
        // szűkítéshez kell: az `Array.isArray` egy `readonly` tömbön nem szűkít.
        glyph: typeof n.glyph === 'string' ? n.glyph : [...(n.glyph as readonly string[])],
        label: one(n.label),
        struck: n.struck,
        strong: n.strong,
      })),
      links: row.links.map((l) => ({
        none: l.none,
        manual: l.manual,
        by: l.by,
        label: maybe(l.label),
      })),
    })),
  };
}
