/**
 * A BÉRLŐ-AZONOSÍTÓBÓL KÉPZETT FUTÁSIDEJŰ NEVEK — `tenant-seams` 5.2 (design D3).
 *
 * Minden név, ami korábban a bérlő nevét literálként hordozta a magban, innen jön: a tár-cache címkéje és
 * kulcs-prefixe, a két MCP-szerver neve, a nyilvános tool-utótag, a `globalThis`-Symbolok
 * kulcsa és a jelszó-tiltólista cégnevei. A telepített bérlőre a képzés BÁJTRA a változás előtti neveket adja
 * (a teszt és a `check:azonossag` méri).
 *
 * ⚠ Tiszta függvény, a bérlő-rétegtől függetlenül — hogy a teszt egy másik azonosítóval
 * (`pelda`) is megmérhesse, és egyetlen bérlő se hivatkozhasson a másikéra.
 */
import type { Azonossag } from './tenant-szerzodes.ts';
// ⚠ Relatív, kiterjesztéses import: a nevek Node-ból futó modulokban (L2-cache, jelszó-
// szabály, belépési fék) is kellenek, és ott a `@/` nem oldódik fel. CSAK az azonosság: a
// jegyzék a böngészőbe is kerül.
import { azonossag } from '../tenant/identity.ts';

export type TenantNevek = {
  /** A tár-olvasások Next-cache címkéje (`revalidateTag`). */
  contentTag: string;
  /** Az L2-cache kulcs-prefixe — két deploy egy Redisen nem olvashatja egymásét. */
  cachePrefix: string;
  /** A hitelesített Studio MCP `serverInfo.name`-je. */
  studioMcpNev: string;
  /** A nyilvános MCP `serverInfo.name`-je. */
  publikusMcpNev: string;
  /** A nyilvános tool-nevek utótagja (`about_pelda`). */
  toolUtotag: string;
  /** A folyamat-szintű singletonok `Symbol.for` kulcsa. */
  symbolKulcs: (nev: string) => string;
  /** A jelszóban tiltott cégnevek, kisbetűvel. */
  cegnevTiltott: readonly string[];
};

export function tenantNevek(a: Pick<Azonossag, 'id' | 'displayName'>): TenantNevek {
  const id = a.id;
  return {
    contentTag: `${id}-tar`,
    cachePrefix: `${id}-tar:`,
    studioMcpNev: `${id}-studio`,
    publikusMcpNev: `${id}-public`,
    toolUtotag: `_${id}`,
    symbolKulcs: (nev) => `${id}.studio.${nev}`,
    cegnevTiltott: [...new Set([id, a.displayName.toLowerCase().replace(/\s+/g, '')])],
  };
}


/** A telepített bérlő nevei — a mag ezt olvassa. */
export const NEVEK: TenantNevek = tenantNevek(azonossag);

/** A mag szövegeibe illesztett név-alakok (a MCP-leírások, a szerver-leírások). */
export type TenantSzoveg = {
  /** `Példa` */
  nev: string;
  /** `a Példa` — mondat belsejében */
  azNev: string;
  /** `A Példa` — mondat elején */
  AzNev: string;
  /** `A Példáról` — mondat elején, ragozva */
  AzNevRol: string;
  /** `a Példán` — mondat belsejében, ragozva */
  azNevOn: string;
};

const nagy = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

export function tenantSzoveg(a: Pick<Azonossag, 'displayName' | 'nevelo' | 'nevRol' | 'nevOn'>): TenantSzoveg {
  return {
    nev: a.displayName,
    azNev: `${a.nevelo} ${a.displayName}`,
    AzNev: `${nagy(a.nevelo)} ${a.displayName}`,
    AzNevRol: `${nagy(a.nevelo)} ${a.nevRol}`,
    azNevOn: `${a.nevelo} ${a.nevOn}`,
  };
}

/** A telepített bérlő név-alakjai. */
export const SZOVEG: TenantSzoveg = tenantSzoveg(azonossag);

/** A lap-cím márka-utótagjának felismerője: a `titleSuffix` márka-szava, bármely elválasztóval. */
export function markaUtotagMinta(a: Pick<Azonossag, 'titleSuffix'>): RegExp {
  const marka = a.titleSuffix.replace(/^\s*[|–—-]\s*/, '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`\\s*[|–—-]\\s*${marka}\\s*$`);
}
