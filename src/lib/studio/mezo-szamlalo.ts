/**
 * A STUDIO-MEZŐ SZÁMLÁLÓJA — `hosted-tenants` 3.3 (D6).
 *
 * Egy szöveg-mező mellé a keret (`maxKarakter`, `sortores`, `maxSor`) szerinti rövid jelzés: ugyanaz
 * a mérő, amit az MCP `guidelineWarnings`-a használ (`ellenoriz`), tehát a felület és az agent
 * ugyanazt a számot látja. Tiszta függvény; a megjelenítés a `lap-szerkeszto.tsx`-é (lebegő
 * jelvény, sor-eltolás nélkül).
 *
 * ⚠ Jelzés, nem tiltás: a mező a kereten túl is írható és menthető.
 */
import { ellenoriz, karakterSzam, toresSzam, type IranymutatasValasz } from '../tartalmi-iranymutatas.ts';

export type SzamlaloAllapot = {
  /** A jelvény szövege: `42/60`, törés-szabálynál ` · ↵` / `2/2 sor`. */
  szoveg: string;
  /** Sért-e bármely szabályt (a jelvény ekkor figyelmeztető színű). */
  tullepve: boolean;
  /** A `title`: mit mér, és mi romlik el, ha sérül. */
  cim: string;
};

/** A keret nélküli mező (`null`), vagy olyan keret, amiben nincs mérhető szabály: nincs számláló. */
export type SzamlaloTr = (key: string, vars?: Record<string, string | number>) => string;

/**
 * `tr` (`studio-i18n-en`): the caller's catalogue lookup of `studio.fieldCounter.<key>` (the pane's UI language). This
 * module is bundled into the client, so it never imports the copy resolver; without `tr` the Hungarian words below.
 */
export function szamlaloAllapot(ertek: string, keret: IranymutatasValasz | null | undefined, tr?: SzamlaloTr): SzamlaloAllapot | null {
  if (!keret) return null;
  const m = (key: string, hu: string, vars?: Record<string, string | number>) => tr?.(key, vars) ?? hu;
  const { maxKarakter, sortores, maxSor } = keret;
  if (maxKarakter === undefined && sortores !== 'tilos' && maxSor === undefined) return null;

  const karakter = karakterSzam(ertek);
  const toresek = toresSzam(ertek);
  const leletek = ellenoriz(ertek, { ...keret, forras: '' });
  const reszek: string[] = [];
  if (maxKarakter !== undefined) reszek.push(`${karakter}/${maxKarakter}`);
  if (sortores === 'tilos' && toresek > 0) reszek.push('↵');
  if (maxSor !== undefined && toresek > 0) reszek.push(m('rowsOf', `${toresek + 1}/${maxSor} sor`, { n: toresek + 1, max: maxSor }));
  if (reszek.length === 0) reszek.push(sortores === 'tilos' ? m('oneLine', 'egy sor') : m('rowsOf', `${toresek + 1}/${maxSor} sor`, { n: toresek + 1, max: maxSor! }));

  const cimek = [
    maxKarakter !== undefined ? m('maxChars', `legfeljebb ${maxKarakter} karakter (most ${karakter})`, { max: maxKarakter, n: karakter }) : null,
    sortores === 'tilos' ? m('noLineBreak', 'sortörés nélkül') : null,
    maxSor !== undefined ? m('maxRows', `legfeljebb ${maxSor} sor`, { max: maxSor }) : null,
  ].filter((x): x is string => x !== null);
  const cim =
    m('frame', `Keret: ${cimek.join(', ')}.`, { limits: cimek.join(', ') }) +
    (leletek.length > 0 && keret.utkozes ? m('ifExceeded', ` Ha túllépi: ${keret.utkozes}.`, { rule: keret.utkozes }) : '') +
    m('notABan', ' Figyelmeztetés, nem tiltás.');

  return { szoveg: reszek.join(' · '), tullepve: leletek.length > 0, cim };
}
