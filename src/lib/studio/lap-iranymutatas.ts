/**
 * A MEZŐ-KERETEK A LAP-TOOLOK VÁLASZÁN — `hosted-tenants` 3.3 (design D6, a referencia mintája).
 *
 * Minden lapot olvasó vagy író Studio MCP-tool válaszára két mező kerül:
 *   - `guideline` — a válaszban szereplő blokkok mező-keretei, a lap sablonjára feloldva:
 *     `{ <blokk-típus>: { <mező-minta>: { maxKarakter, sortores, maxSor, stilus, utkozes } } }`.
 *     A mező-minta a blokk propjain belüli út, listaelemre `*` (`items/*\/q`).
 *   - `guidelineWarnings` — CSAK íráson és terven: a keretet sértő mezők
 *     (`{ field: "<blockId>/<út>", rule, measured, limit, risk?, locale? }`).
 *
 * ⚠ FIGYELMEZTETÉS, NEM ELUTASÍTÁS: a keret túllépése miatt egyetlen író sem utasít el (a
 * referencia mintája, és a mag mérőjének fejléce). A tool az írást elvégzi, és megmondja, mi lóg ki.
 *
 * ⚠ A TÁBLA PARAMÉTER: a tiszta függvények semleges táblán mérhetők (`lap-iranymutatas.test.ts`); a
 * bérlő táblájára kötött változat a `berlo*` függvény (a `tartalmi-iranymutatas-berlo.ts`-en át).
 */
import type { ContentStore } from '../content-store/contract.ts';
import { documentKey, draftDocumentKey } from '../blocks/document-key.ts';
import {
  figyelmeztetes,
  lapLeletei,
  sablonIranymutatasai,
  type IranymutatasFigyelmeztetes,
  type IranymutatasLap,
  type IranymutatasTabla,
  type IranymutatasValasz,
} from '../tartalmi-iranymutatas.ts';
import { berloIranymutatasTabla } from '../tartalmi-iranymutatas-berlo.ts';

/** Blokk-típus → mező-minta → keret. */
export type Guideline = Record<string, Record<string, IranymutatasValasz>>;

/** Egy keret-figyelmeztetés; több nyelvű írásnál a `locale` mondja meg, melyik dokumentumé. */
export type GuidelineWarning = IranymutatasFigyelmeztetes & { locale?: string };

export type GuidelineResz = {
  guideline: Guideline;
  guidelineWarnings?: GuidelineWarning[];
  guidelineNote: string;
};

/** Egy lap egy nyelven — amennyit a keret-válasz olvas. */
export type NyelviLap = { locale: string; lap: IranymutatasLap };

const MEGJEGYZES =
  'A `guideline` a mezők kerete (blokk-típus → mező-minta, listaelem `*`); a `guidelineWarnings` a keretet ' +
  'sértő mezők. Figyelmeztetés, nem elutasítás: az írás megtörtént. A `stilus` kulcs és a hangnem a ' +
  '`szabalyok` toolban.';

/**
 * A lapon szereplő blokk-típusok keretei, a lap sablonjára feloldva. A keret nélküli típus kimarad;
 * egy blokk-típus csak akkor kerül bele, ha a lapon van.
 */
export function lapGuideline(tabla: IranymutatasTabla, lap: IranymutatasLap): Guideline {
  const teljes = sablonIranymutatasai(tabla, lap.template);
  const ki: Guideline = {};
  for (const b of lap.blocks ?? []) {
    const keret = teljes[b.type];
    if (keret) ki[b.type] = keret;
  }
  return ki;
}

/**
 * Egy lap keret-figyelmeztetései (minden keretes szöveg-mező a dokumentumban), opcionálisan egy
 * mező-út előtagra szűkítve (`<blockId>/<út>`).
 */
export function lapFigyelmeztetesei(
  tabla: IranymutatasTabla,
  lap: IranymutatasLap,
  szukites?: (field: string) => boolean,
): IranymutatasFigyelmeztetes[] {
  const ki: IranymutatasFigyelmeztetes[] = [];
  for (const l of lapLeletei(tabla, lap).leletek) {
    const field = `${l.blokkId}/${l.mezo}`;
    if (szukites && !szukites(field)) continue;
    ki.push(figyelmeztetes(field, l));
  }
  return ki;
}

/**
 * A válasz keret-része egy vagy több nyelvű lapra. A `guideline` a nyelvek blokk-típusainak
 * uniója (a szerkezet nyelvenként azonos, de egy félkész változat eltérhet); a figyelmeztetés
 * nyelvenként, `locale`-lal — csak ha `figyelmeztet` igaz (író tool vagy terv).
 */
export function guidelineResz(
  tabla: IranymutatasTabla,
  lapok: readonly NyelviLap[],
  opts: { figyelmeztet: boolean; szukites?: (field: string) => boolean },
): GuidelineResz {
  const guideline: Guideline = {};
  for (const { lap } of lapok) Object.assign(guideline, lapGuideline(tabla, lap));
  if (!opts.figyelmeztet) return { guideline, guidelineNote: MEGJEGYZES };
  const guidelineWarnings: GuidelineWarning[] = [];
  for (const { locale, lap } of lapok) {
    for (const f of lapFigyelmeztetesei(tabla, lap, opts.szukites)) guidelineWarnings.push({ ...f, locale });
  }
  return { guideline, guidelineWarnings, guidelineNote: MEGJEGYZES };
}

const dec = new TextDecoder();

/** Draft-first olvasás: amit a szerkesztő és az agent lát. Hibás vagy hiányzó dokumentum: `null`. */
export async function olvasNyelviLapot(store: ContentStore, ut: string, locale: string): Promise<NyelviLap | null> {
  const nyers = (await store.read(draftDocumentKey(ut, locale))) ?? (await store.read(documentKey(ut, locale)));
  if (nyers === null) return null;
  try {
    return { locale, lap: JSON.parse(dec.decode(nyers.bytes)) as IranymutatasLap };
  } catch (err) {
    console.warn(`[lap-iranymutatas] WARNING: ${ut} (${locale}) nem olvasható a keret-válaszhoz: ${String(err)}`);
    return null;
  }
}

/**
 * A BÉRLŐ táblájára kötött keret-rész a tárból olvasott lapokra (`[út, nyelv]` párok). Egy nem
 * olvasható dokumentum kimarad (a tool válasza ettől még a saját eredményét adja).
 */
export async function berloGuidelineResz(
  store: ContentStore,
  lapok: readonly (readonly [ut: string, locale: string])[],
  opts: { figyelmeztet: boolean; szukites?: (field: string) => boolean },
): Promise<GuidelineResz> {
  const olvasott: NyelviLap[] = [];
  for (const [ut, locale] of lapok) {
    const l = await olvasNyelviLapot(store, ut, locale);
    if (l) olvasott.push(l);
  }
  return guidelineResz(berloIranymutatasTabla(), olvasott, opts);
}

/**
 * Egy kép-slot (`<blockId>.<út>`, a `set_block_image` `field`-je) mező-szűrője: a slot alatti
 * mezők (`<blockId>/<út>/alt`, …) maradnak, a lap többi mezője nem tartozik az íráshoz.
 */
export function kepSlotSzukites(slot: string): (field: string) => boolean {
  const pont = slot.indexOf('.');
  const elotag = pont < 0 ? slot : `${slot.slice(0, pont)}/${slot.slice(pont + 1)}`;
  return (field) => field === elotag || field.startsWith(`${elotag}/`);
}

/** Az olvasó tool keret-része a bérlő tábláján, egy már beolvasott lap-szerkezetre (sablon + blokkok). */
export function berloOlvasoGuideline(sablon: string, blocks: readonly { id: string; type: string }[]): GuidelineResz {
  return guidelineResz(berloIranymutatasTabla(), [{ locale: '', lap: { template: sablon, blocks } }], { figyelmeztet: false });
}

/**
 * A nyelvi változat tool mérendő lapjai: a TERVEN a forrás-nyelvi dokumentum (annak szövege
 * másolódik át), alkalmazás után a létrejött változat. Út+nyelv szerint egyszer.
 */
export function valtozatMertLapjai(
  fazis: 'terv' | 'alkalmazva',
  sorok: readonly { ut: string; nyelv: string; forrasNyelv: string }[],
): [string, string][] {
  const ki = new Map<string, [string, string]>();
  for (const s of sorok) {
    const l = fazis === 'terv' ? s.forrasNyelv : s.nyelv;
    ki.set(`${s.ut}|${l}`, [s.ut, l]);
  }
  return [...ki.values()];
}
