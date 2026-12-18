/**
 * A SZERKESZTŐ SZINKRON ÁLLAPOTA — az ajtó és a mentés EGYETLEN forrása.
 *
 * `studio-ui` 2.3, 2.4, 2.6 · D1, D2.
 *
 * ══════════════════════════════════════════════════════════════════════════
 * ⚠⚠ MIÉRT SZINKRON — ÉLES ADATVESZTÉSBŐL TANULT ALAK
 * ══════════════════════════════════════════════════════════════════════════
 * Mérve a referencián, 2026-09-09, éles üzemben: az agent az ajtón EGY JS-tickben
 * adta ki a `mezoIr`-eket és az `await ment()`-et. A `mezoIr` a React-állapotot
 * írta, a `ment()` viszont az UTOLSÓ RENDER lapját küldte — a render pedig a tick
 * végéig nem futott le. A tárba a BEÍRÁS ELŐTTI lap ment, `{ok:true}`-val:
 * **85 mező veszett el némán**, és a siker-jelzés HAMIS volt.
 *
 * ⚠ A SIKER-JELZÉS SZERZŐDÉS: `ok: true` azt jelenti, hogy a tárban a beírt
 * tartalom áll. Egy `ok: true`, ami ezt nem jelenti, ROSSZABB, mint egy hiba — a
 * hibát a hívó kezeli, a hamis sikert elhiszi.
 *
 * ══════════════════════════════════════════════════════════════════════════
 * ⚠ AHOL ITT ELTÉRÜNK A REFERENCIÁTÓL — és miért a KÖVETKEZTETÉS ugyanaz
 * ══════════════════════════════════════════════════════════════════════════
 * A referencia a javítást a React-KOMPONENSBE tette: a state marad a forrás, és
 * mellette fut egy `useRef` árnyék, amit minden írónak frissítenie KELL
 * (`allitOldal`). A következtetés helyes — a mentés szinkron másolatból megy —,
 * de az alakja fegyelmi: az első író, aki `setOldal`-t hív az `allitOldal` helyett,
 * visszahozza a 85-mezős hibát, és NÉMÁN.
 *
 * Itt megfordítjuk. Ez a modul — keret-független, React-mentes — a lap-állapot
 * EGYETLEN forrása; a React csak feliratkozik rá (`feliratkoz` + `allapot`, azaz
 * `useSyncExternalStore`). Nincs olyan út, amin állapotot lehetne írni a szinkron
 * másolat megkerülésével, mert nincs másik másolat.
 *
 * Ennek MÉRHETŐ haszna is van, nem csak elvi: a 2.4 követelménye („N írás + mentés
 * EGY tickben → a TÁRBÓL visszaolvasva mind az N megvan") így sima `node:test`
 * selftest, ami a `check:authz` kapuban minden futáson lemegy. A referenciában
 * ugyanez Playwright-spec, ami a kapuban nem fut.
 */
import type { PageDocument, BlockInstance } from '../blocks/block-model.ts';
import type { SubjectOrigin } from './types.ts';
import type { AjtoAllapot, AjtoBlokk, AjtoKezelo, AjtoMezo, AjtoTomb, AjtoValasz, PropUt, SeoMezo } from './ajto.ts';
import { AJTO_VERZIO, FEJ_SZOVEG_MEZOK, SEO_SZOVEG_MEZOK, utSzoveg } from './ajto.ts';
import { isTartalomKep, type TartalomKep } from '../blocks/kep.ts';
import { blockShownAs, headerShownAs } from '../blocks/shown-as.ts';
import { kepSlotok, type KepMintak } from './lap-kep.ts';
import { feloldKeszletbol, type KartyaKeszlet } from '../sarokkartya/resolve.ts';
import { FOGLALT_KULCSOK } from '../sarokkartya/kartya.ts';
import type { AjtoSarokkartya } from './ajto.ts';

// ⚠ A SEO-szótár az AJTÓ SZERZŐDÉSÉÉ (`ajto.ts`), mert a `sugo()` és a generált
// szerződés-lap onnan sorolja. Itt csak újra-exportáljuk, hogy a tár hívói ne
// kényszerüljenek két modult importálni.
export { SEO_SZOVEG_MEZOK } from './ajto.ts';
export type { SeoMezo } from './ajto.ts';
import {
  LINK_MEZOK,
  NEM_SZERKESZTHETO_MEZOK,
  csereljUt,
  klonozKartyaElemet,
  valaszthatoErtekek,
  objektum,
  olvassUt,
  rogzitettUton,
  tombFajta,
  uritSzovegeket,
} from './mezo-fa.ts';
import { KEY_FIELD, freeKey, isValidKey, keySource } from '../blocks/item-key.ts';
import { linkFormaHiba } from '../link/link-form.ts';
import { locales } from '../../tenant/nyelvek.ts';
import { mapLegacyTenantName } from '../blocks/tenant-names.ts';
import { KAPCSOLAT_TIPUSOK, urlapHibak, urlapMezoi, type Urlap } from '../urlap/mezok.ts';

/**
 * A tiltólista a `mezo-fa.ts`-ben él (a fa, a tár és a nyelvi igazítás közös szabálya);
 * innen visszaexportálva, mert a meglévő hívók és a selftest innen importálják.
 */
export { NEM_SZERKESZTHETO_MEZOK };

/** Catalogue lookup injected by the pane; without it the Hungarian literal is the fallback. */
export type DoorTr = (key: string, vars?: Record<string, string | number>) => string;

export type SzerkesztoTarConfig = {
  /** A megnyitott lap. Ez a kiindulás; a `mentetlen` ehhez képest mér. */
  lap: PageDocument;
  /**
   * Blokktípus → minta-propok. Amiből nincs, azt nem lehet felvenni.
   *
   * ⚠ A referencia ugyanezt teszi, de érdemes kimondani, hogy NÁLUNK is áll az
   * indok, nem csak a következtetés: a `BlockPropsByType` FORDÍTÁSI idejű típus-map,
   * futásidőben nincs belőle prop-séma. Tehát nincs miből propokat szintetizálni —
   * minta nélkül az ajtó mező-neveket találna ki.
   */
  mintaPropsok: Readonly<Record<string, Record<string, unknown>>>;
  /**
   * `live-block-types` D6: the types whose sample in `mintaPropsok` is the type's OWN declared sample for this page's
   * language. `blokkFelvesz` inserts those as written (a structured clone), not emptied. Missing: none is declared.
   */
  deklaraltTipusok?: readonly string[];
  /**
   * A mentés. A tár a HÍVÁS pillanatának lapját és az eredetet adja át.
   *
   * ⚠ Az eredet nem paraméter a hívó felől — l. `jelolGepEredet`.
   */
  ment: (lap: PageDocument, eredet: SubjectOrigin) => Promise<AjtoValasz<{ uzenet?: string }>>;
  /**
   * A SZERKEZETI ZÁR indoka — ha van, a blokk- és kártya-szintű szerkezeti műveletek
   * `szerkezet_zarolva` kóddal utasítanak el (`studio-editor-fields` D6). A nem-alapnyelvű
   * lap kapja; a szöveg és a szöveg-lista szerkeszthető marad.
   */
  szerkezetZar?: string;
  /** design-import-complete 4.1: the tenant's image-slot patterns (`berloKepMintak`), from the server as data. */
  kepMintak?: KepMintak;
  /** Új blokk-id képzése. Alapértelmezés: `blokk-<n>`, ütközés nélkül. */
  ujBlokkId?: (meglevok: readonly string[]) => string;
  /**
   * A lap NYELVÉN ismert sarokkártyák és az oldal-alapértelmezés (`sarokkartya` 4.2). Hiányzik = a Studio nem adta
   * át: az `allapot()` nem sorol `sarokkartya`-t, és a `sarokkartyaBeallit` `nem_tamogatott`.
   */
  sarokkartyak?: KartyaKeszlet;
  /** `studio-i18n-en`: catalogue lookup injected by the pane; without it the Hungarian literal stays. */
  tr?: DoorTr;
};

/**
 * ⚠ A SZERVER-OLDALI MŰVELETEK NEM A TÁRÉ. A `lapKlonoz` és a négy destruktív művelet a
 * TÁRBAN lévő dokumentumokra hat, nem a megnyitott lap helyi állapotára — a tár tehát nem
 * implementálja őket (l. `ajto-kezelo.ts`). Az `Omit` ezt SZERKEZETILEG mondja ki: ha egy új
 * szerver-művelet kimarad innen, a fordító követeli a tártól, és ott nincs mit írni bele.
 */
export type SzerkesztoTar = Omit<
  AjtoKezelo,
  | 'lapKlonoz'
  | 'lapArchival'
  | 'lathatova'
  | 'kozzetetel'
  | 'visszavonas'
  | 'kozzetetelEsElesites'
  | 'menuKivetel'
  | 'menuKivetelVissza'
  | 'lapVisszaallit'
  | 'archivum'
  // A menü nem a megnyitott lapé — szerver-oldali, kétfázisú művelet (`site-structure-and-menu` D7).
  | 'menuSzerkeszt'
  // A lap-készlet (`page-read-create`) szerver-oldali — a tár nem implementálja.
  | 'lapSzerkezet'
  | 'lapLetrehoz'
  | 'nyelviValtozat'
  | 'sablonLetrehoz'
  // A köteges életciklus szerver-oldali; a `mezoMutat` a KOMPONENS DOM-ját nézi — egyik sem a tár dolga.
  | 'koteges'
  | 'mezoMutat'
  // A kép MÉRÉSE szerver-oldali; a tár a mért képet a `kepIr`-rel kapja (`studio-images` D8).
  | 'kepBeallit'
  // 1.20.0: the re-read comes from the server and rebuilds the store — the component's job, not the store's.
  | 'reloadDraft'
> & {
  /**
   * Egy MÉRT kép beírása egy FELISMERT kép-slotba (`kepSlotok`). Nem mér és nem ellenőriz tárat —
   * az a hívó (a kezelő) dolga a szerveren át; itt a slot és az alak őre áll.
   */
  kepIr: (blokkId: string, ut: PropUt, kep: TartalomKep) => AjtoValasz;
  /** `useSyncExternalStore` feliratkozás. A visszaadott függvény leiratkozik. */
  feliratkoz: (fn: () => void) => () => void;
  /** A lap MOST — szinkron másolat, a render ütemezésétől függetlenül. */
  lapMost: () => PageDocument;
  /**
   * Az ajtó ténye: innentől a munkamenet gép-eredetű.
   *
   * ⚠ Nincs párja. Nincs `jelolEmberEredet`, és az eredet nem paramétere semmilyen
   * műveletnek — a hívó SZERKEZETILEG nem tudja emberire írni (2.6). Ragadós:
   * ha egy gép egyszer hozzányúlt, a belőle született mentés `machine` marad akkor is,
   * ha a gombot végül ember nyomta meg.
   */
  jelolGepEredet: () => void;
  /**
   * A HELYI DRAFT visszatöltése — a szerkesztő saját, mentetlen munkája ezen a gépen.
   *
   * ⚠ SZÁNDÉKOSAN NINCS AZ AJTÓN. Ez egyetlen lépésben cserél TELJES dokumentumot, ami
   * megkerülné a nevesített műveleteket és a hozzájuk tartozó ellenőrzéseket. A felület
   * hívja, a szerkesztő kimondott gesztusára; egy agent nem tud vele dokumentumot
   * betölteni. Az `AjtoKezelo` ezért nem tartalmazza.
   *
   * ⚠ NEM jelöl gép-eredetet: a draft a szerkesztő saját munkája, akkor is, ha közben
   * gép is írt bele — az eredetet a tár már hordozza, és a visszatöltés nem gesztus.
   */
  visszatoltDraftot: (dokumentum: PageDocument) => AjtoValasz;
  /**
   * A lap SEO-mezője (`studio-menu-structure` D5). Az üres szöveg TÖRLI a mezőt — a renderelő
   * ilyenkor a lap címére/ledjére esik vissza, ami jobb egy üres `<title>`-nél.
   *
   * ⚠ SZÁNDÉKOSAN NINCS AZ AJTÓN (mint a `visszatoltDraftot`): az ajtó-szerződés (1.1.0)
   * így nem változik. A SEO-fül hívja; egy agent a SEO-t ma nem írja.
   */
  seoIr: (mezo: SeoMezo, ertek: string | boolean) => AjtoValasz;
  /**
   * A contact block's whole form (`studio-form-panel` D1): `null` removes it. Contact types only; the value must pass
   * the closed schema (`urlapHibak`); fields without a stable key get one (D2); adding or removing the form and
   * changing the field sequence is structural, so the translated-page lock applies (D3).
   *
   * ⚠ NOT ON THE DOOR, on purpose (like `seoIr`): the door contract (1.18.0) does not change. The Studio's form panel
   * calls it; an agent sets no form today.
   */
  urlapBeallit: (blokkId: string, urlap: Urlap | null) => AjtoValasz;
};


const hiba = (
  kod:
    | 'ismeretlen_blokk'
    | 'ismeretlen_mezo'
    | 'nem_szerkesztheto_mezo'
    | 'nem_engedett_blokktipus'
    | 'rossz_argumentum'
    | 'nem_tamogatott'
    | 'szerkezet_zarolva'
    | 'ismeretlen_kartya'
    | 'link_ervenytelen',
  uzenet: string,
): { ok: false; hiba: typeof kod; uzenet: string } => ({ ok: false, hiba: kod, uzenet });

/** Alapértelmezett id-képzés: az első szabad `blokk-<n>`. */
function alapUjBlokkId(meglevok: readonly string[]): string {
  const foglalt = new Set(meglevok);
  for (let n = 1; ; n += 1) {
    const jelolt = `blokk-${n}`;
    if (!foglalt.has(jelolt)) return jelolt;
  }
}

/**
 * A blokk props-fájának SZERKESZTHETŐ string-levelei, lapos listában.
 *
 * ⚠ Exportálva (`page-read-create` D2): a `get_page_layout` / `lapSzerkezet` EZZEL gyűjt, nem egy
 * másolattal — a visszaadott út így pontosan az, amit a `mezoIr` elfogad.
 */
export function mezoketGyujt(props: Record<string, unknown>, tipus: string): AjtoMezo[] {
  const ki: AjtoMezo[] = [];
  const bejar = (ertek: unknown, ut: PropUt, kulcs: string | null): void => {
    if (typeof ertek === 'string') {
      // ⚠ A választható mező (D3) tiltólistás kulcs, de a megengedett értékeivel együtt látszik.
      const ertekek = kulcs === null ? null : valaszthatoErtekek(tipus, kulcs);
      if (ertekek !== null) {
        ki.push({ ut: utSzoveg(ut), ertek, ertekek });
        return;
      }
      if (kulcs !== null && NEM_SZERKESZTHETO_MEZOK.has(kulcs)) return;
      ki.push({ ut: utSzoveg(ut), ertek });
      return;
    }
    if (Array.isArray(ertek)) {
      ertek.forEach((e, i) => bejar(e, [...ut, i], kulcs));
      return;
    }
    if (ertek !== null && typeof ertek === 'object') {
      for (const [k, v] of Object.entries(ertek as Record<string, unknown>)) {
        bejar(v, [...ut, k], k);
      }
    }
  };
  bejar(props, [], null);
  return ki;
}

/**
 * A blokk szerkeszthető tömbjei (1.1.0). Beágyazott tömböket is (kártyán belüli kártya-lista).
 *
 * ⚠ A tiltólistás kulcs alatti tömb (`glyph`) NEM szerkeszthető tömb — a sorai ikon-kulcsok.
 */
function tomboketGyujt(
  props: Record<string, unknown>,
  zar: boolean,
  uresBovitheto: (ut: PropUt) => boolean,
): AjtoTomb[] {
  const ki: AjtoTomb[] = [];
  const bejar = (ertek: unknown, ut: PropUt, kulcs: string | null): void => {
    if (Array.isArray(ertek)) {
      const fajta = tombFajta(ertek);
      if (fajta !== null && !rogzitettUton(ut) && !(kulcs !== null && NEM_SZERKESZTHETO_MEZOK.has(kulcs))) {
        ki.push({
          ut: utSzoveg(ut),
          fajta,
          darab: ertek.length,
          // ⚠ Az üres tömbre UGYANAZ a szabály, mint az `elemFelvesz`-ben — az állapot nem hazudhat.
          felveheto: ertek.length === 0 ? uresBovitheto(ut) : fajta === 'lista' || !zar,
        });
      }
      ertek.forEach((e, i) => bejar(e, [...ut, i], kulcs));
      return;
    }
    if (objektum(ertek)) {
      for (const [k, v] of Object.entries(ertek)) bejar(v, [...ut, k], k);
    }
  };
  bejar(props, [], null);
  return ki;
}

/**
 * A kártya-sablon: az ELSŐ elem üresített klónja, a tömbön belül szabad `key`-jel.
 *
 * ⚠ Az `id` (esetek) a tiltólistán áll, tehát az ürítés MEGTARTANÁ — duplikált azonosító
 * volna. Ezért a klónban az `id` az új kulcs értékét kapja (D4).
 */
function kartyaSablon(elemek: readonly unknown[]): Record<string, unknown> {
  return klonozKartyaElemet(elemek);
}

/**
 * A szerkesztő állapot-tára. Ez a modul TERMÉKKÓD, nem teszt-segéd: a React-oldal
 * (3. csoport) ezt fogja `useSyncExternalStore`-ral olvasni.
 */
/** A választható értékek: a készlet kulcsai és a két foglalt érték. */
function sarokkartyaValaszthato(k: KartyaKeszlet): string[] {
  return [...k.kartyak.map((x) => x.kulcs), ...FOGLALT_KULCSOK];
}

/** A lap sarokkártyája az ajtó alakjában — a választás és a feloldás (`sarokkartya` 4.2). */
export function sarokkartyaAllapot(lap: PageDocument, k: KartyaKeszlet): AjtoSarokkartya {
  const mezo = lap.sarokkartya;
  const f = feloldKeszletbol(mezo, lap.path, k);
  return {
    valasztas: mezo === undefined ? 'default' : mezo === null ? 'none' : mezo,
    forras: f.forras,
    kulcs: f.kulcs,
    megjelenik: f.ok === undefined,
    ...(f.ok ? { ok: f.ok } : {}),
    valaszthato: sarokkartyaValaszthato(k),
  };
}

export function letrehozSzerkesztoTar(config: SzerkesztoTarConfig): SzerkesztoTar {
  /** A `mentetlen` alapja: a legutóbb SIKERESEN mentett (vagy a betöltött) lap. */
  let kezdeti = JSON.stringify(config.lap);
  const ujId = config.ujBlokkId ?? alapUjBlokkId;
  const msg = (key: string, hu: string, vars?: Record<string, string | number>): string =>
    config.tr?.(`studio.doorState.${key}`, vars) ?? hu;

  let lap: PageDocument = config.lap;
  let eredet: SubjectOrigin = 'human';
  let pillanat: AjtoAllapot | null = null;
  const figyelok = new Set<() => void>();

  /**
   * MINDEN írás ezen megy át. Egyetlen hely, ahol a lap megváltozik — és
   * pontosan ezért nincs olyan út, ami a szinkron másolatot megkerüli.
   */
  function irj(uj: PageDocument): void {
    lap = uj;
    pillanat = null; // a pillanatkép érvénytelen
    for (const f of figyelok) f();
  }

  function blokkIndex(blokkId: string): number {
    return lap.blocks.findIndex((b) => b.id === blokkId);
  }

  function felvehetoTipusok(): string[] {
    return lap.allow.filter((t) => config.mintaPropsok[t] !== undefined);
  }

  /** Szöveg-listát mond-e a blokktípus mintája ezen az úton (az indexek 0-ra vetítve). */
  function mintaSzovegLista(tipus: string, ut: PropUt): boolean {
    const minta = config.mintaPropsok[tipus];
    if (minta === undefined) return false;
    const m = olvassUt(minta, ut.map((sz) => (typeof sz === 'number' ? 0 : sz)));
    return Array.isArray(m) && m.length > 0 && tombFajta(m) === 'lista';
  }

  /** A szerkezeti zár elutasítása — `null`, ha nincs zár. */
  function zarva(): ReturnType<typeof hiba> | null {
    if (config.szerkezetZar === undefined) return null;
    return hiba('szerkezet_zarolva', config.szerkezetZar);
  }

  /**
   * A tömb feloldása egy elem-művelethez. Nevesített hiba, ha a blokk, az út vagy a tömb
   * alakja rossz — a hívó sosem kap néma semmittevést.
   */
  function tombFeloldas(
    blokkId: string,
    ut: PropUt,
  ):
    | { ok: true; i: number; tomb: unknown[]; fajta: 'lista' | 'kartyak' }
    | ReturnType<typeof hiba> {
    const i = blokkIndex(blokkId);
    if (i < 0) return hiba('ismeretlen_blokk', msg('noBlock', `Nincs "${blokkId}" azonosítójú blokk a lapon.`, { id: blokkId }));
    if (!Array.isArray(ut) || ut.length === 0) {
      return hiba('rossz_argumentum', msg('emptyArrayPath', 'Az út üres — a tömb útját az `allapot()` `tombok` listája adja.'));
    }
    if (rogzitettUton(ut)) {
      return hiba(
        'nem_tamogatott',
        msg(
          'fixedStructure',
          `A "${utSzoveg(ut)}" rögzített szerkezetű ág alatt áll (ábra: a nyilak a csomópontok közé esnek) — ` +
            'elem nem vehető fel, nem törölhető és nem mozgatható; a szövegei szerkeszthetők.',
          { ut: utSzoveg(ut) },
        ),
      );
    }
    const tomb = olvassUt(lap.blocks[i].props, ut);
    if (!Array.isArray(tomb)) {
      return hiba('ismeretlen_mezo', msg('pathNotArray', `A "${utSzoveg(ut)}" út nem tömbre oldódik fel a "${blokkId}" blokkban.`, { ut: utSzoveg(ut), id: blokkId }));
    }
    const utolso = ut[ut.length - 1];
    const fajta = tombFajta(tomb);
    if (fajta === null || (typeof utolso === 'string' && NEM_SZERKESZTHETO_MEZOK.has(utolso))) {
      return hiba('nem_szerkesztheto_mezo', msg('arrayNotEditable', `A "${utSzoveg(ut)}" tömb nem szerkeszthető (vegyes vagy technikai elemek).`, { ut: utSzoveg(ut) }));
    }
    return { ok: true, i, tomb, fajta };
  }

  function tombIr(i: number, ut: PropUt, uj: unknown[]): void {
    const blokkok = [...lap.blocks];
    blokkok[i] = {
      ...blokkok[i],
      props: csereljUt(blokkok[i].props, ut, () => uj) as Record<string, unknown>,
    };
    irj({ ...lap, blocks: blokkok });
  }

  function allapot(): AjtoAllapot {
    /*
     * ⚠ A pillanatkép GYORSÍTÓTÁRAZOTT, és ez nem teljesítmény-kérdés. A
     * `useSyncExternalStore` végtelen ciklusba fut, ha a `getSnapshot` minden
     * híváskor ÚJ objektumot ad vissza változatlan állapotra. A cache-t kizárólag
     * az `irj` és a `jelolGepEredet` érvényteleníti.
     */
    if (pillanat !== null) return pillanat;
    const slotok = kepSlotok(lap, config.kepMintak);
    const blokkok: AjtoBlokk[] = lap.blocks.map((b) => ({
      id: b.id,
      tipus: b.type,
      ...(b.name === undefined ? {} : { nev: b.name }),
      mezok: mezoketGyujt(b.props, b.type).map((m) => {
        const shownAs = blockShownAs(b.type, m.ut);
        return shownAs ? { ...m, shownAs } : m;
      }),
      tombok: tomboketGyujt(b.props, config.szerkezetZar !== undefined, (ut) => mintaSzovegLista(b.type, ut)),
      kepek: slotok
        .filter((s) => s.blokkId === b.id)
        .map((s) => ({ ut: s.mezoUt, van: s.van, ...(s.mai ? { url: s.mai.url, alt: s.mai.alt } : {}) })),
    }));
    const fejlec = (lap.header ?? {}) as Record<string, unknown>;
    pillanat = {
      verzio: AJTO_VERZIO,
      lap: lap.path,
      mentetlen: JSON.stringify(lap) !== kezdeti,
      eredet,
      fej: FEJ_SZOVEG_MEZOK.flatMap((mezo) => {
        if (typeof fejlec[mezo] !== 'string') return [];
        const shownAs = headerShownAs(fejlec, mezo);
        return [{ mezo, ertek: fejlec[mezo] as string, ...(shownAs ? { shownAs } : {}) }];
      }),
      blokkok,
      felvehetoTipusok: felvehetoTipusok(),
      ...(config.sarokkartyak ? { sarokkartya: sarokkartyaAllapot(lap, config.sarokkartyak) } : {}),
    };
    return pillanat;
  }

  return {
    lap: config.lap.path,
    allapot,
    lapMost: () => lap,
    feliratkoz(fn) {
      figyelok.add(fn);
      return () => {
        figyelok.delete(fn);
      };
    },
    jelolGepEredet() {
      if (eredet === 'machine') return;
      eredet = 'machine';
      pillanat = null;
      for (const f of figyelok) f();
    },

    seoIr(mezo, ertek) {
      const szoveges = (SEO_SZOVEG_MEZOK as readonly string[]).includes(mezo);
      if (!szoveges && mezo !== 'noindex') return hiba('ismeretlen_mezo', msg('noSeoField', `Nincs ilyen SEO-mező: "${mezo}".`, { mezo }));
      if (szoveges ? typeof ertek !== 'string' : typeof ertek !== 'boolean') {
        const fajta = szoveges ? 'szöveg' : 'logikai érték';
        return hiba('rossz_argumentum', msg('seoTypeError', `A(z) "${mezo}" ${fajta}.`, { mezo, fajta }));
      }
      const seo: Record<string, unknown> = { ...(lap.seo ?? {}) };
      // Az üres szöveg és a hamis noindex a mező HIÁNYA — nem tárolunk üres értéket.
      if (ertek === '' || ertek === false) delete seo[mezo];
      else seo[mezo] = ertek;
      irj({ ...lap, seo: seo as PageDocument['seo'] });
      return { ok: true };
    },

    /*
     * ⚠ CSAK MEGLÉVŐ MEZŐT ÍR, ÉS ÜRESET NEM FOGAD — nem óvatosságból. A fejléc mezői a hero
     * ALAKJÁT döntik el (`eyebrow` → link, `branchName` → címke + `mt-4`, `keywordTitle` → a
     * nagy sor `p`-re vált, `SolutionPage.tsx`): egy mező felvétele vagy törlése szerkezeti
     * változás, nem szöveg-írás. Az üres `title` a lap `<h1>`-ét tüntetné el.
     */
    fejIr(mezo, ertek) {
      if (!(FEJ_SZOVEG_MEZOK as readonly string[]).includes(mezo)) {
        return hiba('ismeretlen_mezo', msg('noHeaderField', `Nincs ilyen fejléc-mező: "${mezo}".`, { mezo }));
      }
      if (typeof ertek !== 'string') return hiba('rossz_argumentum', msg('headerIsText', `A(z) "${mezo}" szöveg.`, { mezo }));
      const fejlec = (lap.header ?? {}) as Record<string, unknown>;
      if (typeof fejlec[mezo] !== 'string') {
        const van = FEJ_SZOVEG_MEZOK.filter((m) => typeof fejlec[m] === 'string');
        return hiba(
          'ismeretlen_mezo',
          msg(
            'headerMissing',
            `A lap fejlécében nincs "${mezo}" mező — az ajtó nem hoz létre hiányzó mezőt. ` +
              `A lap fejléc-mezői: ${van.join(', ') || '—'}.`,
            { mezo, van: van.join(', ') || '—' },
          ),
        );
      }
      if (ertek.trim() === '') {
        return hiba('rossz_argumentum', msg('headerCantBeEmpty', `A(z) "${mezo}" nem lehet üres — a hero alakja az ajtón nem változhat.`, { mezo }));
      }
      irj({ ...lap, header: { ...fejlec, [mezo]: ertek } });
      return { ok: true };
    },

    visszatoltDraftot(dokumentum) {
      if (dokumentum === null || typeof dokumentum !== 'object' || !Array.isArray(dokumentum.blocks)) {
        return hiba('rossz_argumentum', 'A draft nem lap-dokumentum.');
      }
      // ⚠ A draft NEM tehet másik lapot erre a lapra. A kulcs stimmelhet (kézzel átírva,
      // régi alak), a dokumentum azonossága dönt.
      if (dokumentum.path !== lap.path) {
        return hiba(
          'rossz_argumentum',
          msg('draftWrongPage', `A draft másik lapé: "${dokumentum.path}", a megnyitott lap "${lap.path}".`, { path: dokumentum.path, lap: lap.path }),
        );
      }
      irj(dokumentum);
      return { ok: true };
    },

    mezoIr(blokkId, ut, ertek) {
      const i = blokkIndex(blokkId);
      if (i < 0) {
        return hiba(
          'ismeretlen_blokk',
          msg('noBlockList', `Nincs "${blokkId}" azonosítójú blokk a lapon. A lap blokkjai: ${lap.blocks.map((b) => b.id).join(', ')}.`, { id: blokkId, idk: lap.blocks.map((b) => b.id).join(', ') }),
        );
      }
      if (ut.length === 0) {
        return hiba('rossz_argumentum', msg('emptyFieldPath', 'Az út üres — a blokk propjainak GYÖKERE nem szöveg-mező.'));
      }
      if (typeof ertek !== 'string') {
        return hiba('rossz_argumentum', msg('valueNotString', 'Az érték csak szöveg lehet.'));
      }
      const utolso = ut[ut.length - 1];
      const ertekek = typeof utolso === 'string' ? valaszthatoErtekek(lap.blocks[i].type, utolso) : null;
      if (ertekek !== null && !ertekek.includes(ertek)) {
        return hiba(
          'rossz_argumentum',
          msg('enumValue', `A "${utSzoveg(ut)}" választható mező: csak ${ertekek.map((e) => `"${e}"`).join(' | ')} lehet, ez: "${ertek}".`, { ut: utSzoveg(ut), ertekek: ertekek.map((e) => `"${e}"`).join(' | '), ertek }),
        );
      }
      // `link-target-edit` D1: a link field is written like a text, after its form check (the save checks the target).
      if (typeof utolso === 'string' && LINK_MEZOK.has(utolso)) {
        const forma = linkFormaHiba(ertek, locales);
        if (forma !== null) {
          const miert = config.tr?.(`studio.save.link.${forma}`) ?? 'a link alakja nem megfelelő.';
          return hiba('link_ervenytelen', msg('linkForm', `A "${utSzoveg(ut)}" link nem írható be: ${miert}`, { ut: utSzoveg(ut), miert }));
        }
      }
      if (ertekek === null && typeof utolso === 'string' && NEM_SZERKESZTHETO_MEZOK.has(utolso)) {
        return hiba(
          'nem_szerkesztheto_mezo',
          msg('notProse', `A "${utSzoveg(ut)}" mező nem próza (azonosító, útvonal, ikon-kulcs, zárt értékkészlet vagy layout-token), ezért az ajtón át nem írható.`, { ut: utSzoveg(ut) }),
        );
      }
      const meglevo = olvassUt(lap.blocks[i].props, ut);
      if (meglevo === undefined) {
        return hiba(
          'ismeretlen_mezo',
          msg('pathNotFound', `A "${utSzoveg(ut)}" út nem oldódik fel a "${blokkId}" blokk propjain. Az ajtó nem hoz létre hiányzó mezőt.`, { ut: utSzoveg(ut), id: blokkId }),
        );
      }
      if (typeof meglevo !== 'string') {
        const tipus = Array.isArray(meglevo) ? 'tömb' : typeof meglevo;
        return hiba(
          'nem_szerkesztheto_mezo',
          msg('fieldNotText', `A "${utSzoveg(ut)}" mező nem szöveg (${tipus}), ezért az ajtón át nem írható.`, { ut: utSzoveg(ut), tipus }),
        );
      }

      const blokkok = [...lap.blocks];
      blokkok[i] = {
        ...blokkok[i],
        props: csereljUt(blokkok[i].props, ut, () => ertek) as Record<string, unknown>,
      };
      irj({ ...lap, blocks: blokkok });
      return { ok: true };
    },

    /*
     * ⚠ NYELVENKÉNTI, nem szerkezeti: a választás a lap SAJÁT dokumentumáé, tehát a nem-alapnyelvű lapon sincs
     * zár (`sarokkartya` D7). Ismeretlen kulcsra NINCS írás — a hiba a választhatókat sorolja.
     */
    sarokkartyaBeallit(kartya) {
      const keszlet = config.sarokkartyak;
      if (keszlet === undefined) return hiba('nem_tamogatott', msg('noCardSet', 'Ebben a nézetben a sarokkártya-készlet nem ismert.'));
      const valaszthato = sarokkartyaValaszthato(keszlet);
      if (!valaszthato.includes(kartya)) {
        return hiba('ismeretlen_kartya', msg('noCard', `Nincs "${kartya}" sarokkártya ezen a nyelven. Választható: ${valaszthato.join(', ')}.`, { kartya, van: valaszthato.join(', ') }));
      }
      if (kartya === 'default') {
        const { sarokkartya: _torolt, ...tobbi } = lap;
        irj(tobbi as PageDocument);
      } else {
        irj({ ...lap, sarokkartya: kartya === 'none' ? null : kartya });
      }
      return { ok: true, sarokkartya: sarokkartyaAllapot(lap, keszlet) };
    },

    kepIr(blokkId, ut, kep) {
      const i = blokkIndex(blokkId);
      if (i < 0) return hiba('ismeretlen_blokk', msg('noBlock', `Nincs "${blokkId}" azonosítójú blokk a lapon.`, { id: blokkId }));
      const slotok = kepSlotok(lap, config.kepMintak).filter((s) => s.blokkId === blokkId);
      if (!slotok.some((s) => s.mezoUt === utSzoveg(ut))) {
        return hiba(
          'ismeretlen_mezo',
          msg('notImageSlot', `A "${utSzoveg(ut)}" nem kép-slot a "${blokkId}" blokkon. `, { ut: utSzoveg(ut), id: blokkId }) +
            (slotok.length > 0 ? msg('imageSlots', `Kép-slotjai: ${slotok.map((s) => s.mezoUt).join(', ')}.`, { list: slotok.map((s) => s.mezoUt).join(', ') }) : msg('noImageSlots', 'Ennek a blokknak nincs kép-slotja.')),
        );
      }
      if (!isTartalomKep(kep)) return hiba('rossz_argumentum', msg('invalidImage', 'A kép alakja érvénytelen (saját cím, mért méret, nem üres alt).'));
      const blokkok = [...lap.blocks];
      blokkok[i] = { ...blokkok[i], props: csereljUt(blokkok[i].props, ut, () => kep) as Record<string, unknown> };
      irj({ ...lap, blocks: blokkok });
      return { ok: true };
    },

    blokkMozgat(blokkId, irany) {
      const z = zarva();
      if (z) return z;
      const i = blokkIndex(blokkId);
      if (i < 0) return hiba('ismeretlen_blokk', msg('noBlock', `Nincs "${blokkId}" azonosítójú blokk a lapon.`, { id: blokkId }));
      const cel = irany === 'fel' ? i - 1 : i + 1;
      if (cel < 0 || cel >= lap.blocks.length) {
        const hol = irany === 'fel' ? 'elején' : 'végén';
        return hiba(
          'nem_tamogatott',
          msg('blockAtPosition', `A "${blokkId}" blokk már a lap ${hol} van.`, { id: blokkId, hol }),
        );
      }
      const blokkok = [...lap.blocks];
      [blokkok[i], blokkok[cel]] = [blokkok[cel], blokkok[i]];
      irj({ ...lap, blocks: blokkok });
      return { ok: true };
    },

    blokkFelvesz(tipus) {
      const z = zarva();
      if (z) return z;
      if (typeof tipus !== 'string' || tipus === '') {
        return hiba('rossz_argumentum', msg('blockTypeNotEmpty', 'A blokktípus nem üres szöveg kell legyen.'));
      }
      // A write input is mapped before validation (`english-public-names` D4): an older skill text may say `berlo-…`.
      tipus = mapLegacyTenantName(tipus);
      if (!lap.allow.includes(tipus)) {
        return hiba(
          'nem_engedett_blokktipus',
          msg('blockNotAllowed', `A "${tipus}" nincs a lap engedélylistáján. Felvehető: ${felvehetoTipusok().join(', ') || '— (egy sem)'}.`, { tipus, felveheto: felvehetoTipusok().join(', ') || '— (egy sem)' }),
        );
      }
      /*
       * ⚠ Az engedélylista ÉS a minta megléte KÉT külön feltétel. A referencia
       * 1.4.0-ja pont ezt mérte: engedélyezett, de példány nélküli típus felvétele
       * a szerveren bukott el, a felület viszont már felajánlotta.
       */
      const minta = config.mintaPropsok[tipus];
      if (minta === undefined) {
        return hiba(
          'nem_engedett_blokktipus',
          msg('noPattern', `A "${tipus}" engedélyezett a lapon, de nincs hozzá minta, amiből a propjai kijönnének. Az ajtó nem talál ki mező-neveket.`, { tipus }),
        );
      }
      const blokkId = ujId(lap.blocks.map((b) => b.id));
      /*
       * `block-type-sample` D4: the new block is the sample EMPTIED by the one emptying rule (`uritSzovegeket`, as a new
       * card and a new page from a template): another page's texts, captions and pictures never arrive with it. Keys,
       * links and closed values stay. It returns fresh objects, so the stored sample is not aliased; the sample itself
       * stays raw, because `mintaSzovegLista` reads the shape of its arrays.
       */
      // `live-block-types` D6: a declared sample is the type's own starter text, so it arrives as written.
      const sajatMinta = config.deklaraltTipusok?.includes(tipus) === true;
      const uj: BlockInstance = {
        id: blokkId,
        type: tipus,
        props: sajatMinta ? (structuredClone(minta) as Record<string, unknown>) : (uritSzovegeket(minta) as Record<string, unknown>),
      };
      irj({ ...lap, blocks: [...lap.blocks, uj] });
      return { ok: true, blokkId };
    },

    blokkTorol(blokkId) {
      const z = zarva();
      if (z) return z;
      const i = blokkIndex(blokkId);
      if (i < 0) return hiba('ismeretlen_blokk', msg('noBlock', `Nincs "${blokkId}" azonosítójú blokk a lapon.`, { id: blokkId }));
      irj({ ...lap, blocks: lap.blocks.filter((_, n) => n !== i) });
      return { ok: true };
    },

    elemFelvesz(blokkId, ut) {
      const t = tombFeloldas(blokkId, ut);
      if (!t.ok) return t;
      if (t.tomb.length === 0) {
        /*
         * ⚠ AZ ÜRES TÖMB KÉTÉRTELMŰ: `tombFajta([])` = `lista`, de lehet kártya-lista is.
         * Az alakot a blokktípus MINTÁJA dönti el, ugyanazon az úton (az indexek 0-ra
         * vetítve). Enélkül egy kiürített bekezdés-lista többé nem lett volna bővíthető —
         * felfedezve az AC-ellenőrzéskor, 2026-09-25. Minta nélkül nem találunk ki alakot.
         */
        if (!mintaSzovegLista(lap.blocks[t.i].type, ut)) {
          return hiba(
            'nem_tamogatott',
            msg('emptyArrayNoHint', `A "${utSzoveg(ut)}" tömb üres, és a blokktípus mintája nem mondja meg, hogy szöveg-sorok kellenek bele — az ajtó nem talál ki mező-neveket.`, { ut: utSzoveg(ut) }),
          );
        }
        const uj = [''];
        tombIr(t.i, ut, uj);
        return { ok: true, index: 0, darab: 1 };
      }
      if (t.fajta === 'kartyak') {
        const z = zarva();
        if (z) return z;
        const uj = [...t.tomb, kartyaSablon(t.tomb)];
        tombIr(t.i, ut, uj);
        return { ok: true, index: uj.length - 1, darab: uj.length };
      }
      const uj = [...t.tomb, ''];
      tombIr(t.i, ut, uj);
      return { ok: true, index: uj.length - 1, darab: uj.length };
    },

    elemTorol(blokkId, ut, index) {
      const t = tombFeloldas(blokkId, ut);
      if (!t.ok) return t;
      if (t.fajta === 'kartyak') {
        const z = zarva();
        if (z) return z;
      }
      if (!Number.isInteger(index) || index < 0 || index >= t.tomb.length) {
        return hiba('rossz_argumentum', msg('indexOutOfRange', `A "${utSzoveg(ut)}" tömbnek ${t.tomb.length} eleme van; a(z) ${index}. nem létezik.`, { ut: utSzoveg(ut), n: t.tomb.length, index }));
      }
      if (t.fajta === 'kartyak' && t.tomb.length === 1) {
        // ⚠ Az utolsó kártya törlése üres tömböt hagyna, amiből többé nem klónozható kártya,
        // és ami `lista` alakúnak látszana — a következő „+ elem" SZÖVEGET fűzne bele.
        return hiba('nem_tamogatott', msg('lastCardNotDeletable', `A "${utSzoveg(ut)}" utolsó kártyája nem törölhető — üres listából új kártya nem klónozható.`, { ut: utSzoveg(ut) }));
      }
      const uj = t.tomb.filter((_, n) => n !== index);
      tombIr(t.i, ut, uj);
      return { ok: true, darab: uj.length };
    },

    elemMozgat(blokkId, ut, index, irany) {
      const t = tombFeloldas(blokkId, ut);
      if (!t.ok) return t;
      if (t.fajta === 'kartyak') {
        const z = zarva();
        if (z) return z;
      }
      if (!Number.isInteger(index) || index < 0 || index >= t.tomb.length) {
        return hiba('rossz_argumentum', msg('indexOutOfRange', `A "${utSzoveg(ut)}" tömbnek ${t.tomb.length} eleme van; a(z) ${index}. nem létezik.`, { ut: utSzoveg(ut), n: t.tomb.length, index }));
      }
      const cel = irany === 'fel' ? index - 1 : index + 1;
      if (cel < 0 || cel >= t.tomb.length) {
        const hol = irany === 'fel' ? 'elején' : 'végén';
        return hiba('nem_tamogatott', msg('itemAtPosition', `A(z) ${index}. elem már a "${utSzoveg(ut)}" ${hol} van.`, { index, ut: utSzoveg(ut), hol }));
      }
      const uj = [...t.tomb];
      [uj[index], uj[cel]] = [uj[cel], uj[index]];
      tombIr(t.i, ut, uj);
      return { ok: true, index: cel };
    },

    /**
     * ⚠ A MENTÉS A SZINKRON `lap`-ot küldi, nem a render-kori képet. Ez az egész
     * modul létoka — l. a fejlécet.
     */
    urlapBeallit(blokkId, urlap) {
      const i = blokkIndex(blokkId);
      if (i < 0) {
        return hiba('ismeretlen_blokk', msg('noBlockList', `Nincs "${blokkId}" azonosítójú blokk a lapon. A lap blokkjai: ${lap.blocks.map((b) => b.id).join(', ')}.`, { id: blokkId, idk: lap.blocks.map((b) => b.id).join(', ') }));
      }
      const blokk = lap.blocks[i];
      if (!KAPCSOLAT_TIPUSOK.includes(blokk.type)) {
        const tipusok = KAPCSOLAT_TIPUSOK.join(' és a ');
        return hiba('nem_tamogatott', msg('notContactBlock', `A(z) "${blokkId}" blokk (${blokk.type}) nem kapcsolat-blokk; űrlapot csak a ${KAPCSOLAT_TIPUSOK.join(' és a ')} visel.`, { id: blokkId, tipus: blokk.type, tipusok }));
      }
      const props = blokk.props as Record<string, unknown>;
      const regi = props.urlap as Urlap | undefined;
      // D3: the form's presence and its kind sequence are structure; labels, options and links are not
      // a form with no field list renders the default fields, so it is compared as those
      const sorrend = (u: Urlap | null | undefined) => (u ? urlapMezoi(u).map((m) => m.fajta).join(',') : null);
      if (sorrend(regi) !== sorrend(urlap)) {
        const z = zarva();
        if (z) return z;
      }
      let uj: Urlap | null = null;
      if (urlap !== null) {
        const hibak = urlapHibak(urlap);
        if (hibak.length) return hiba('rossz_argumentum', hibak.join(' '));
        // D2: keep every existing key; a new field gets one from its label, else its kind
        const mezok = urlap.mezok;
        if (mezok) {
          const foglalt = new Set(mezok.map((m) => m.key).filter(isValidKey));
          uj = {
            ...urlap,
            mezok: mezok.map((m) => {
              if (isValidKey(m.key)) return m;
              const f = keySource(m as Record<string, unknown>, ['cimke', 'fajta']);
              const key = freeKey(f.ok ? f.slug : m.fajta, foglalt);
              foglalt.add(key);
              return { ...m, key };
            }),
          };
        } else uj = urlap;
      }
      const ujProps = { ...props };
      if (uj === null) delete ujProps.urlap;
      else ujProps.urlap = uj;
      const blokkok = [...lap.blocks];
      blokkok[i] = { ...blokk, props: ujProps };
      irj({ ...lap, blocks: blokkok });
      return { ok: true };
    },

    async ment() {
      const kuldott = lap;
      const v = await config.ment(kuldott, eredet);
      /*
       * ⚠ SIKER UTÁN AZ ALAP A KÜLDÖTT PILLANATKÉP. Mérve (tulajdonosi jegy + éjszakai E2E,
       * 2026-09-27): a `ment()` feloldása után az `allapot().mentetlen` még `true` volt, és csak
       * a Studio ~2 mp-es újratöltése után lett `false` — egy agent, aki a mentés után ellenőriz,
       * mentetlen munkát látott. A KÜLDÖTT lapra állunk, nem a mostanira: ami a mentés ALATT
       * íródott, az joggal mentetlen marad.
       */
      if (v.ok) {
        kezdeti = JSON.stringify(kuldott);
        pillanat = null;
        for (const f of figyelok) f();
      }
      return v;
    },
  };
}
