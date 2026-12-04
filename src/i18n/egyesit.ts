/**
 * A KATALÓGUS EGYESÍTÉSE — `studio-packaging` 3.2 (design D3).
 *
 * A katalógus két fájl: `messages/mag/<nyelv>.json` (a mag nem márkás kulcsai, mag-tulajdonú) és
 * `messages/tenant/<nyelv>.json` (a bérlő névterei és a márka-szövegek, bérlő-tulajdonú, merge=ours).
 * Betöltéskor egyesülnek; ütközésnél a BÉRLŐ kulcsa nyer — így egy bérlő a mag szövegét is
 * felülírhatja anélkül, hogy a mag-fájlhoz nyúlna (a mag-érintetlenség szabálya, D6).
 *
 * ⚠ A node-os párja: `scripts/katalogus.mjs` — ugyanez a szabály, a scripteknek.
 */
type Fa = { [kulcs: string]: unknown };
const objektum = (x: unknown): x is Fa => typeof x === 'object' && x !== null && !Array.isArray(x);

export function egyesit<M extends Fa, B extends Fa>(mag: M, berlo: B): M & B {
  const ki: Fa = { ...mag };
  for (const [k, v] of Object.entries(berlo)) {
    ki[k] = objektum(v) && objektum(ki[k]) ? egyesit(ki[k] as Fa, v) : v;
  }
  return ki as M & B;
}
