/**
 * A SAROKKÁRTYÁK OLVASÁSA A TÁR-SZERZŐDÉSEN — `sarokkartya` 1.2.
 *
 * A függvények a TÁRAT paraméterként kapják: így a unit-teszt egy eldobható file-store-ral mér, és a
 * kapu (`check:sarokkartya`) ugyanezt a kódot futtatja a tükrön. A szerver-oldali, tár-feloldó burok a
 * `server.ts`-ben.
 *
 * ⚠ A HIÁNYZÓ OLDAL-BEÁLLÍTÁS NEM DOB (design D3) — ellentétben a navval (`nav-read.ts`): a kártya
 * nélküli oldal teljes értékű. Hiányzó fájl = `alap: null`, egy WARNING-gal, hogy a hiány látsszon.
 */
import type { ContentStore } from '../content-store/contract.ts';

import {
  BEALLITAS_KULCS,
  KARTYAK_PREFIX,
  kartyaKulcs,
  validateBeallitas,
  validateSarokkartya,
  type Sarokkartya,
  type SarokkartyaBeallitas,
} from './kartya.ts';

const TAG = '[sarokkartya]';

async function readJson(store: ContentStore, key: string): Promise<unknown | null> {
  const found = await store.read(key);
  if (found === null) return null;
  try {
    return JSON.parse(new TextDecoder().decode(found.bytes));
  } catch (err) {
    throw new Error(`${TAG} nem értelmezhető JSON — ${key}: ${(err as Error).message}`);
  }
}

/** Egy kártya egy nyelven; `null`, ha nincs ilyen dokumentum. Érvénytelen dokumentumra DOB. */
export async function readKartya(store: ContentStore, kulcs: string, nyelv: string): Promise<Sarokkartya | null> {
  const key = kartyaKulcs(kulcs, nyelv);
  const raw = await readJson(store, key);
  return raw === null ? null : validateSarokkartya(raw, kulcs, key);
}

/** A tárban lévő kártya-kulcsok, NYELVTŐL függetlenül, rendezve (a fájlnevekből). */
export async function listKartyaKulcsok(store: ContentStore): Promise<string[]> {
  const kulcsok = new Set<string>();
  for (const key of await store.list(KARTYAK_PREFIX)) {
    const m = /^sarokkartyak\/([^/]+)\.[a-z]{2}\.json$/.exec(key);
    if (m) kulcsok.add(m[1]);
  }
  return [...kulcsok].sort();
}

/** Az adott nyelv MINDEN kártyája (a hiányzó nyelvű kártya kimarad — azt a kapu fogja). */
export async function listKartyak(store: ContentStore, nyelv: string): Promise<Sarokkartya[]> {
  const out: Sarokkartya[] = [];
  for (const kulcs of await listKartyaKulcsok(store)) {
    const k = await readKartya(store, kulcs, nyelv);
    if (k !== null) out.push(k);
  }
  return out;
}

/** Az oldal-alapértelmezés. Hiányzó fájl → `{ alap: null }` + WARNING. */
export async function readBeallitas(store: ContentStore): Promise<SarokkartyaBeallitas> {
  const raw = await readJson(store, BEALLITAS_KULCS);
  if (raw === null) {
    console.warn(`${TAG} WARNING nincs ${BEALLITAS_KULCS} a tárban — az oldal-alapértelmezés: nincs kártya.`);
    return { alap: null };
  }
  return validateBeallitas(raw, BEALLITAS_KULCS);
}
