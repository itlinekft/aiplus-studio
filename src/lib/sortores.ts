/**
 * A KÉNYSZERÍTETT SORTÖRÉS (`studio-preview-editing` D3) — egy helyen, JSX nélkül.
 *
 * A renderelő (`Mezo.tsx` `torve`) és a Studio (Shift+Enter, a mező-fa `↵` jele) ugyanezt a
 * karaktert és ugyanezt a darabolást használja; két külön definíció csendben elcsúszhatna.
 *
 * ⚠ Miért U+2028 és nem `\n`: a `\n` a prózában bekezdést is jelenthet; a U+2028 egyértelműen
 * „itt törj", és a referencia (a referencia-implementáció `hasabos-hero`) is ezt használja.
 * ⚠ ESCAPE-PEL írva: a nyers karakter a forrásban láthatatlan.
 */
export const SORTORES = '\u2028';

/**
 * MINDEN, AMI SORT\u00d6R\u00c9S (2026-10-01): a kanonikus U+2028 mellett a U+2029, az LF, a CRLF \u00e9s a
 * mag\u00e1nyos CR is. A t\u00e1rba a Studio U+2028-at \u00edr, de az MCP-n, beilleszt\u00e9sb\u0151l vagy k\u00e9zi
 * szerkeszt\u00e9sb\u0151l j\u00f6het `\n`/`\r\n` is \u2014 a renderel\u0151 ezeket ugyan\u00edgy t\u00f6ri, nem sz\u00f3k\u00f6zk\u00e9nt mutatja.
 * M\u00e9rve 2026-10-01: a t\u00e1r sz\u00f6vegeiben 0 LF \u00e9s 0 CR van, teh\u00e1t a b\u0151v\u00edt\u00e9s megl\u00e9v\u0151 lapot nem mozd\u00edt.
 */
const TORES = /\r\n|[\r\n\u2028\u2029]/;
const TORES_MIND = new RegExp(TORES.source, 'g');

/** Van-e a sz\u00f6vegben b\u00e1rmilyen sort\u00f6r\u00e9s. */
export function vanTores(text: string): boolean {
  return TORES.test(text);
}

/** Minden t\u00f6r\u00e9s-alak a kanonikus U+2028-ra \u2014 a t\u00e1rba ez ker\u00fcl. */
export function kanonikus(text: string): string {
  return text.replace(TORES_MIND, SORTORES);
}

/** A mező-fában ezzel jelöljük a törést — a nyers U+2028 ott sem látszana. */
export const SORTORES_JEL = '↵';

/** A szöveg a törések mentén. Törés nélkül egyetlen darab; az üres darab megmarad (pozíció). */
export function sorokra(text: string): string[] {
  return text.split(TORES_MIND);
}

/** Gépnek (JSON-LD, meta) a törés szóköz. */
export function toresNelkul(text: string): string {
  return text.replace(TORES_MIND, ' ');
}

/**
 * A MEZŐ-FA MEGJELENÍTÉSE (`studio-preview-editing` 2.4). A nyers U+2028 a mezőben
 * láthatatlan volna, ezért `↵` jelöli; többsoros mezőben utána valódi sorvég is áll.
 *
 * ⚠ A visszafelé irány a `↵`-t ÉS a `\n`-t is törésnek olvassa. Mérve 2026-09-25: a tár
 * 12 lapján 0 szöveg tartalmaz `\n`-t vagy `↵`-t, tehát a leképezés veszteségmentes. A
 * szövegmezőben az Enter így ugyanazt jelenti, mint az előnézetben a Shift+Enter.
 */
export function mezobeJelolve(ertek: string, tobbsoros: boolean): string {
  return sorokra(ertek).join(tobbsoros ? `${SORTORES_JEL}\n` : SORTORES_JEL);
}

export function mezobolErtek(megjelenitett: string): string {
  return kanonikus(megjelenitett.replace(/↵(\r\n|[\r\n])?/g, SORTORES));
}
