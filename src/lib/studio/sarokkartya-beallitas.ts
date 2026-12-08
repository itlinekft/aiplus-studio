/**
 * A LAP SAROKKÁRTYÁJÁNAK BEÁLLÍTÁSA — `sarokkartya` 4.1 (design D7). A KÖZÖS MAG: az MCP
 * (`set_page_corner_card`) és az ajtó (`sarokkartyaBeallit`) ugyanezt a szabályt követi.
 *
 *   `kartya: '<kulcs>'`  → a lap ezt a kártyát választja
 *   `kartya: 'none'`     → a lapon NINCS kártya (`sarokkartya: null`)
 *   `kartya: 'default'`  → a lap az oldal-alapértelmezést követi (a mező TÖRLŐDIK)
 *
 * A DRAFTBA ír (`mentLapot`), a publikált lap változatlan; a közzététel a meglévő kétfázisú úton.
 * NYELVENKÉNT, mint a `set_block_image`: a lap nyelvenként külön dokumentum, a másik nyelvre külön hívás.
 * Ismeretlen kulcs → `ismeretlen_kartya`, írás NÉLKÜL, a választható kulcsok listájával.
 *
 * ⚠ Az importok RELATÍVAK (a studio-modulokat Node-teszt tölti).
 */
import { routing, type Locale } from '../../i18n/routing.ts';
import type { PageDocument } from '../blocks/block-model.ts';
import type { ContentStore } from '../content-store/contract.ts';
import { isPublished } from '../blocks/block-model.ts';
import { documentKey } from '../blocks/document-key.ts';
import { FOGLALT_KULCSOK } from '../sarokkartya/kartya.ts';
import { listKartyaKulcsok, readBeallitas, readKartya } from '../sarokkartya/read.ts';
import { tarUtNyilvanosbol } from '../sarokkartya/resolve.ts';

import { mentLapot, olvasSzerkesztoi, type MentesFuggosegek } from './lap-mentes.ts';
import type { ApiHibaKod } from './error-codes.ts';
import { resolveCopy } from '../copy-resolver.ts';
import { parsePageDocument } from '../blocks/parse-page.ts';

export type SarokkartyaKeres = { path: string; kartya: string; locale?: string };

export type SarokkartyaEredmeny =
  | {
      ok: true;
      path: string;
      locale: Locale;
      /** Ami a draftba került: kulcs, `null` (nincs) vagy „alapértelmezés" (a mező hiánya). */
      valasztas: { kulcs: string } | { nincs: true } | { alapertelmezes: true };
      /** A lapon ténylegesen megjelenő kártya kulcsa a választás UTÁN (`null` = nem jelenik meg). */
      megjelenik: string | null;
      /** Ha a választott kártya mégsem jelenik meg — miért (rejtett cél, saját cél, nincs alap). */
      figyelmeztetes?: string;
      /** `golive-waits-for-draft`: a schedule waits, and it shows the published version, not this draft. */
      scheduleNotice?: string;
    }
  | { ok: false; error: ApiHibaKod; message: string; kartyak?: string[] };

const hiba = (error: ApiHibaKod, message: string, extra: { kartyak?: string[] } = {}): SarokkartyaEredmeny => ({
  ok: false,
  error,
  message,
  ...extra,
});

/**
 * Publikált-e a tár-út az adott nyelven — a KAPOTT tárból olvasva (nem a globális `contentStore()`-ból:
 * a mag a hívó tárján dolgozik, a teszt és az MCP ugyanazt a tárat látja).
 */
async function publikalt(store: ContentStore, tarUt: string, locale: string): Promise<boolean> {
  const found = await store.read(documentKey(tarUt, locale));
  if (found === null) return false;
  try {
    return isPublished(parsePageDocument(found.bytes));
  } catch {
    console.warn(`[sarokkartya] WARNING nem értelmezhető lap-dokumentum: ${documentKey(tarUt, locale)}`);
    return false;
  }
}

/** A választás alkalmazása egy lap-dokumentumra — tiszta függvény, az ajtó is ezt hívja. */
export function irSarokkartyat(lap: PageDocument, kartya: string): PageDocument {
  if (kartya === 'default') {
    const { sarokkartya: _torolt, ...tobbi } = lap;
    return tobbi as PageDocument;
  }
  return { ...lap, sarokkartya: kartya === 'none' ? null : kartya };
}

export async function sarokkartyaBeallit(f: MentesFuggosegek, k: SarokkartyaKeres): Promise<SarokkartyaEredmeny> {
  const t = (key: string, vars: Record<string, string | number> = {}) => resolveCopy(`mcp.cornerCard.${key}`, vars, f.lang);
  const locale = (k.locale ?? routing.defaultLocale) as Locale;
  if (!routing.locales.includes(locale)) return hiba('bad_request', t('unknownLocale', { locale: k.locale ?? '', known: routing.locales.join(', ') }));
  const path = k.path.trim().replace(/^\/+|\/+$/g, '');
  const kartya = k.kartya.trim();

  const kulcsok = await listKartyaKulcsok(f.store);
  const valaszthato = [...kulcsok, ...FOGLALT_KULCSOK];
  if (!(FOGLALT_KULCSOK as readonly string[]).includes(kartya)) {
    if (!kulcsok.includes(kartya) || (await readKartya(f.store, kartya, locale)) === null) {
      return hiba('ismeretlen_kartya', t('unknownCard', { kartya, locale, choices: valaszthato.join(', ') }), {
        kartyak: valaszthato,
      });
    }
  }

  const lap = await olvasSzerkesztoi(f.store, path, locale);
  if (lap === null) return hiba('no_such_page', t('noSuchPage', { path, locale }));
  const expectedVersion = await f.store.head();

  const uj = irSarokkartyat(lap, kartya);
  const v = await mentLapot(f, { lap: uj, locale, expectedVersion });
  if (!v.ok) return hiba(v.hiba === 'konfliktus' ? 'draft_conflict' : v.hiba, v.uzenet);

  // Mi jelenik meg TÉNYLEG — a választás után, a futásidejű szabályok szerint.
  const tenyleges = kartya === 'none' ? null : kartya === 'default' ? (await readBeallitas(f.store)).alap : kartya;
  let figyelmeztetes: string | undefined;
  if (kartya === 'default' && tenyleges === null) figyelmeztetes = t('noDefault');
  if (tenyleges !== null) {
    const k2 = await readKartya(f.store, tenyleges, locale);
    const cel = k2 === null ? null : tarUtNyilvanosbol(k2.cel);
    if (cel === path) figyelmeztetes = t('ownTarget');
    else if (cel !== null && !(await publikalt(f.store, cel, locale))) {
      figyelmeztetes = t('targetUnpublished', { cel: k2!.cel });
    }
  }

  return {
    ok: true,
    path,
    locale,
    valasztas: kartya === 'none' ? { nincs: true } : kartya === 'default' ? { alapertelmezes: true } : { kulcs: kartya },
    megjelenik: figyelmeztetes === undefined ? tenyleges : null,
    ...(figyelmeztetes ? { figyelmeztetes } : {}),
    ...(v.scheduleNotice === undefined ? {} : { scheduleNotice: v.scheduleNotice }),
  };
}

/** A kártyák listája egy nyelven — a `list_corner_cards` és az ajtó választója. */
export async function kartyaLista(f: Pick<MentesFuggosegek, 'store'>, locale: Locale) {
  const alap = (await readBeallitas(f.store)).alap;
  const out = [];
  for (const kulcs of await listKartyaKulcsok(f.store)) {
    const k = await readKartya(f.store, kulcs, locale);
    if (k === null) continue;
    const celPublikalt = await publikalt(f.store, tarUtNyilvanosbol(k.cel), locale);
    out.push({ kulcs, felirat: k.felirat, alcim: k.alcim, cel: k.cel, jel: k.jel, alapertelmezett: kulcs === alap, celPublikalt });
  }
  return { alap, kartyak: out };
}
