/**
 * AZ AJTÓ-FELÉ NÉZŐ KEZELŐ — `studio-ui` 3.1, 3.2 · és a 2.6 BEKÖTÉSE.
 *
 * ══════════════════════════════════════════════════════════════════════════
 * ⚠ AZ EREDET AZ AJTÓ TÉNYE — ÉS ITT LESZ AZZÁ
 * ══════════════════════════════════════════════════════════════════════════
 * A tár (`ajto-allapot.ts`) tud gép-eredetet jelölni, de nem tudja, KI hívja: a
 * felület input-mezője és a `window.itStudio.mezoIr` ugyanazt a metódust hívná.
 *
 * A megkülönböztetés SZERKEZETI, és ez a modul az: a `window`-ra telepített ajtó
 * KIZÁRÓLAG ezen a kezelőn át éri el a tárat, és ez a kezelő minden ÍRÓ műveletnél
 * jelöl. A felület a tárat KÖZVETLENÜL hívja, jelölés nélkül.
 *
 *     window.itStudio.mezoIr →  ajtoKezelo  →  jelolGepEredet() + tar.mezoIr()
 *     a felület input-mezője →  tar.mezoIr()                    (jelölés nélkül)
 *
 * ⚠ Ezért NEM paraméter az eredet. Ha a kezelő átvenné a hívótól, egy agent
 * „human"-t küldhetne, és a napló hazudna — pontosan az a hibaosztály, amit a
 * `studio-editor-identity` eredet-származtatása kizár a szerver-oldalon.
 *
 * ⚠ AZ OLVASÁS NEM JELÖL. Az `allapot()` lekérdezése nem nyúl a laphoz, tehát nem
 * teszi gép-eredetűvé a mentést. Aki csak megnézi a lapot az ajtón át, nem írta.
 */
import { AJTO_VERZIO, utSzoveg, type AjtoKepValasz, type AjtoArchivaltLap, type AjtoCikk, type AjtoKezelo, type AjtoMenuValasz, type AjtoValasz, type DestruktivFajta, type DestruktivValasz, type AjtoIdozites } from './ajto.ts';
import type { SzerkesztoTar } from './ajto-allapot.ts';

export type AjtoKezeloConfig = {
  tar: SzerkesztoTar;
  /**
   * A mentés. KÜLÖN a tár `ment`-jétől, mert a felület gombja és az ajtó ugyanazt a
   * mentést indítja — a különbség csak az eredet, amit a tár már hordoz.
   */
  ment: () => Promise<AjtoValasz<{ uzenet?: string; draft?: boolean }>>;
  /**
   * A megnyitott lap klónja új útra (`studio-page-create`). NEM jelöl gép-eredetet: nem a
   * megnyitott lap szerkesztése, hanem szerver-oldali, auditált művelet a belépett alannyal.
   */
  lapKlonoz: (ut: string) => Promise<AjtoValasz<{ uzenet?: string; lap?: string }>>;
  /**
   * A NÉGY DESTRUKTÍV MŰVELET, EGY bekötési ponton (`studio-destructive-ops` 5.1).
   *
   * ⚠ Nem négy külön config-mező: négy bekötésből az első feledéskor pontosan egy művelet
   * marad némán kötetlen, és az `undefined` metódus a `haromSzabaly` alatt „a művelet váratlan
   * hibával állt meg"-ként jön vissza — ami elrejti, hogy BEKÖTÉS hiányzik.
   *
   * ⚠ NEM jelöl gép-eredetet: nem a megnyitott lap szerkesztése, hanem szerver-oldali,
   * auditált művelet a belépett alannyal — ugyanaz az érv, mint a `lapKlonoz`-nál. Az eredetet
   * a szerver a belépési pontból származtatja, és a napló a terv-azonosítót is viszi (4.5).
   */
  /** `opciok.idopont`: 1.22.0 (`scheduled-publish`), the go-live time; only `lathatova` takes it, the server checks it. */
  destruktiv: (fajta: DestruktivFajta, tervAzonosito?: string, ut?: string, opciok?: AjtoIdozites) => Promise<DestruktivValasz>;
  /** Az archívum legára (`studio-door-1-7` 2.1) — csak olvas. */
  archivum: () => Promise<AjtoValasz<{ lapok: AjtoArchivaltLap[] }>>;
  /**
   * A MENÜ-írás (`site-structure-and-menu` 3.3) — NEM jelöl gép-eredetet, ugyanazért, mint a `destruktiv`:
   * szerver-oldali, auditált, kétfázisú művelet; a napló a terv-azonosítót viszi.
   */
  menu: (muveletek: unknown, tervAzonosito?: string) => Promise<AjtoMenuValasz>;
  /**
   * A LAP-KÉSZLET négy közös magja (`page-read-create`, 1.12.0) — EGY bekötési ponton, ugyanazért, amiért a
   * `destruktiv`: négy külön mezőből az első feledéskor pontosan egy marad némán kötetlen. Gép-eredetet NEM
   * jelöl: szerver-oldali, auditált művelet a belépett alannyal, nem a megnyitott lap szerkesztése.
   */
  lapok: AjtoLapok;
  /** A köteges életciklus (`batch-lifecycle-mezomutat`, 1.13.0) — szerver-oldali, kétfázisú; gép-eredetet nem jelöl. */
  koteges: AjtoKezelo['koteges'];
  /**
   * A mező megmutatása — a KOMPONENS adja, mert a DOM-ot (előnézet-keret, mező-fa) csak ő látja. ⚠ Gép-eredetet
   * NEM jelöl: nem ír, és egy jelölés a következő EMBERI mentést a gépnek tulajdonítaná.
   */
  mezoMutat: AjtoKezelo['mezoMutat'];
  /**
   * 1.14.0 — a kép MÉRÉSE a szerveren (`kepMeresAjtonAction`): a név létezik-e, és mekkora. A kliens a
   * képet nem méri — a böngésző által mondott méret a hívó szava volna, nem a bájtoké.
   */
  kepMeres: (assetUrl: string) => Promise<AjtoValasz<{ szelesseg: number; magassag: number }>>;
  /**
   * 1.20.0 — the re-read from the server (`door-reload-after-conflict`): the COMPONENT does it, because it rebuilds
   * the store. ⚠ No machine-origin mark: it writes nothing, and a mark would credit the next human save to the agent.
   */
  reloadDraft: AjtoKezelo['reloadDraft'];
  /**
   * `studio-i18n-en`: the component's catalogue lookup (`studio.editor.*`, the pane's UI language). This file is bundled
   * into the client, so it never imports the copy resolver; without `tr` the door's sentences are the Hungarian ones below.
   */
  tr?: DoorTr;
};

export type DoorTr = (key: string, vars?: Record<string, string | number>) => string;

/** A négy lap-készlet művelet — a kezelő EZEKET adja tovább, változatlanul. */
export type AjtoLapok = Pick<AjtoKezelo, 'lapSzerkezet' | 'lapLetrehoz' | 'nyelviValtozat' | 'sablonLetrehoz'>;

const lapokBol = (l: AjtoLapok): AjtoLapok => ({
  lapSzerkezet: (ut, nyelv) => l.lapSzerkezet(ut, nyelv),
  lapLetrehoz: (forras, ujUt, opciok) => l.lapLetrehoz(forras, ujUt, opciok),
  nyelviValtozat: (utak, nyelvek, tervAzonosito) => l.nyelviValtozat(utak, nyelvek, tervAzonosito),
  sablonLetrehoz: (forras, ujUt, sablon, opciok) => l.sablonLetrehoz(forras, ujUt, sablon, opciok),
});

/** `door-reload-after-conflict` D4: the refusal while unsaved work exists. */
export const UJRAOLVAS_MENTETLEN =
  'A szerkesztőben mentetlen módosítás van, és az újraolvasás eldobná. Ha eldobható, hívd így: reloadDraft({ discard: true }), aztán végezd el újra a módosítást.';

/**
 * A tárból ajtó-felé néző kezelőt csinál: minden ÍRÓ művelet előtt gép-eredetet jelöl.
 */
export function ajtoKezelo({ tar, ment, lapKlonoz, destruktiv, archivum, menu, lapok, koteges, mezoMutat, kepMeres, reloadDraft, tr }: AjtoKezeloConfig): AjtoKezelo {
  const msg = (key: string, hu: string, vars?: Record<string, string | number>) => tr?.(`studio.editor.${key}`, vars) ?? hu;
  /** Egy ÍRÓ művelet burkolója. A jelölés a hívás TÉNYE, nem a paramétere. */
  const iro =
    <A extends unknown[], R>(fn: (...a: A) => R) =>
    (...a: A): R => {
      tar.jelolGepEredet();
      return fn(...a);
    };

  return {
    lap: tar.lap,
    // ⚠ Olvasás — NEM jelöl.
    allapot: () => tar.allapot(),
    mezoIr: iro((blokkId, ut, ertek) => tar.mezoIr(blokkId, ut, ertek)),
    // ⚠ Lap-szintű, nem blokk — de ugyanúgy ÍRÁS, tehát ugyanúgy gép-eredetet jelöl.
    seoIr: iro((mezo, ertek) => tar.seoIr(mezo, ertek)),
    fejIr: iro((mezo, ertek) => tar.fejIr(mezo, ertek)),
    sarokkartyaBeallit: iro((kartya) => tar.sarokkartyaBeallit(kartya)),
    blokkMozgat: iro((blokkId, irany) => tar.blokkMozgat(blokkId, irany)),
    blokkFelvesz: iro((tipus) => tar.blokkFelvesz(tipus)),
    blokkTorol: iro((blokkId) => tar.blokkTorol(blokkId)),
    elemFelvesz: iro((blokkId, ut) => tar.elemFelvesz(blokkId, ut)),
    elemTorol: iro((blokkId, ut, index) => tar.elemTorol(blokkId, ut, index)),
    elemMozgat: iro((blokkId, ut, index, irany) => tar.elemMozgat(blokkId, ut, index, irany)),
    /**
     * ⚠ A mentés JELÖL, akkor is, ha előtte semmit nem írtak az ajtón. Aki az ajtón át
     * ment, az gépként mentett — a lapon állhat emberi munka, de a mentés gesztusa a gépé,
     * és a napló a gesztust rögzíti.
     */
    ment: iro(() => ment()),
    // D4: with unsaved work only on `discard: true` — checked HERE, once, for every caller of the component's re-read
    reloadDraft: async (o) =>
      tar.allapot().mentetlen && o?.discard !== true ? { ok: false, hiba: 'rossz_argumentum', uzenet: msg('reloadUnsaved', UJRAOLVAS_MENTETLEN) } : reloadDraft(o),
    lapKlonoz: (ut) => lapKlonoz(ut),
    lapArchival: (tervAzonosito) => destruktiv('archivalas', tervAzonosito),
    lathatova: (tervAzonosito, opciok) => destruktiv('lathatova', tervAzonosito, undefined, opciok),
    kozzetetel: (tervAzonosito) => destruktiv('kozzetetel', tervAzonosito),
    visszavonas: (tervAzonosito) => destruktiv('visszavonas', tervAzonosito),
    kozzetetelEsElesites: (tervAzonosito) => destruktiv('kozzetetel-elesites', tervAzonosito),
    menuKivetel: (tervAzonosito) => destruktiv('menu-kivetel', tervAzonosito),
    menuKivetelVissza: (tervAzonosito) => destruktiv('menu-kivetel-vissza', tervAzonosito),
    // ⚠ Az út a HÍVÓÉ, nem a megnyitott lapé (D1) — az ajtó már ellenőrizte, hogy nem üres.
    lapVisszaallit: (ut, tervAzonosito) => destruktiv('visszaallitas', tervAzonosito, ut),
    archivum: () => archivum(),
    menuSzerkeszt: (muveletek, tervAzonosito) => menu(muveletek, tervAzonosito),
    ...lapokBol(lapok),
    koteges: (fajta, utak, tervAzonosito) => koteges(fajta, utak, tervAzonosito),
    mezoMutat: (blokkId, ut, hol) => mezoMutat(blokkId, ut, hol),
    // ⚠ ÍRÁS: gép-eredetet jelöl. A slotot ELŐBB nézzük (a tár pillanatképéből), és csak utána a
    // szervert — rossz slotra fölösleges hálózati kör, és a hibaüzenet a slot-listát adja.
    kepBeallit: iro(async (blokkId, ut, assetUrl, alt): Promise<AjtoKepValasz> => {
      const blokk = tar.allapot().blokkok.find((b) => b.id === blokkId);
      if (blokk === undefined) return { ok: false, hiba: 'ismeretlen_blokk', uzenet: msg('noSuchBlock', `Nincs "${blokkId}" azonosítójú blokk a lapon.`, { id: blokkId }) };
      const kepek = blokk.kepek ?? [];
      const slot = kepek.find((k) => k.ut === utSzoveg(ut));
      if (slot === undefined) {
        return {
          ok: false,
          hiba: 'ismeretlen_mezo',
          uzenet:
            msg('notImageSlot', `A "${utSzoveg(ut)}" nem kép-slot a "${blokkId}" blokkon. `, { ut: utSzoveg(ut), id: blokkId }) +
            (kepek.length > 0
              ? msg('imageSlots', `Kép-slotjai: ${kepek.map((k) => k.ut).join(', ')}.`, { list: kepek.map((k) => k.ut).join(', ') })
              : msg('noImageSlots', 'Ennek a blokknak nincs kép-slotja.')),
        };
      }
      const m = await kepMeres(assetUrl);
      if (!m.ok) return m;
      const v = tar.kepIr(blokkId, ut, { url: assetUrl, szelesseg: m.szelesseg, magassag: m.magassag, alt: alt.trim(), forras: 'feltoltes' });
      return v.ok ? { ok: true, szelesseg: m.szelesseg, magassag: m.magassag, csere: slot?.van ?? false } : v;
    }),
  };
}

/**
 * A CIKK-NÉZET KEZELŐJE — `article-lifecycle` D5 (ajtó 1.8.0).
 *
 * Ugyanaz az ajtó, ugyanazok a metódusok; a kétfázisú műveletek a MEGNYITOTT cikkre hatnak
 * (`articles/<szlug>` úttal — a szerver `celBol`-ja ebből tudja, hogy cikk). A szöveg-írók
 * NEVESÍTETT `nem_tamogatott`-at adnak, és megnevezik a helyes utat: egy néma siker azt hitetné el
 * az agenttel, hogy írt, egy általános hiba pedig azt, hogy a cikk nem szerkeszthető.
 *
 * ⚠ Gép-eredetet NEM jelöl: a cikk-nézeten nincs kliens-oldali szerkesztő-állapot, amit a mentés
 * vinne — minden írás szerver-oldali, auditált művelet, az eredetet a szerver származtatja.
 */
export function cikkAjtoKezelo({
  cikk,
  destruktiv,
  archivum,
  menu,
  lapok,
  koteges,
  tr,
}: {
  cikk: AjtoCikk;
  destruktiv: AjtoKezeloConfig['destruktiv'];
  archivum: AjtoKezeloConfig['archivum'];
  menu: AjtoKezeloConfig['menu'];
  lapok: AjtoKezeloConfig['lapok'];
  koteges: AjtoKezeloConfig['koteges'];
  tr?: DoorTr;
}): AjtoKezelo {
  const ut = `articles/${cikk.szlug}`;
  const nemTamogatott = {
    ok: false as const,
    hiba: 'nem_tamogatott' as const,
    uzenet:
      tr?.('studio.editor.articleNotSupported') ??
      'A megnyitott tartalom CIKK: a törzsét, címét és összefoglalóját a `cikk_blokk_ir` MCP-tool írja ' +
        '(a draftba). Az ajtón a cikkre csak az életciklus-műveletek hatnak: kozzetetel, lathatova, ' +
        'visszavonas, kozzetetelEsElesites, lapArchival — mind kétfázisú.',
  };
  const nt = () => nemTamogatott;
  return {
    lap: ut,
    allapot: () => ({
      verzio: AJTO_VERZIO,
      lap: ut,
      mentetlen: false,
      eredet: 'human',
      fej: [],
      blokkok: [],
      felvehetoTipusok: [],
      tipus: 'cikk',
      cikk,
    }),
    mezoIr: nt,
    seoIr: nt,
    fejIr: nt,
    sarokkartyaBeallit: nt,
    blokkMozgat: nt,
    blokkFelvesz: nt,
    blokkTorol: nt,
    elemFelvesz: nt,
    elemTorol: nt,
    elemMozgat: nt,
    ment: async () => nemTamogatott,
    reloadDraft: async () => nemTamogatott,
    kepBeallit: async () => nemTamogatott,
    lapKlonoz: async () => nemTamogatott,
    lapArchival: (tervAzonosito) => destruktiv('archivalas', tervAzonosito, ut),
    lathatova: (tervAzonosito, opciok) => destruktiv('lathatova', tervAzonosito, ut, opciok),
    kozzetetel: (tervAzonosito) => destruktiv('kozzetetel', tervAzonosito, ut),
    visszavonas: (tervAzonosito) => destruktiv('visszavonas', tervAzonosito, ut),
    kozzetetelEsElesites: (tervAzonosito) => destruktiv('kozzetetel-elesites', tervAzonosito, ut),
    // A cikk-nézetről is a szerver mondja ki nevesítve, hogy a kivétel lapra szól (`CIKK_TERV_EPITO`).
    menuKivetel: (tervAzonosito) => destruktiv('menu-kivetel', tervAzonosito, ut),
    menuKivetelVissza: (tervAzonosito) => destruktiv('menu-kivetel-vissza', tervAzonosito, ut),
    // ⚠ Az út a HÍVÓÉ — lap vagy cikk, a szerver dönti el (`celBol`).
    lapVisszaallit: (hivoUt, tervAzonosito) => destruktiv('visszaallitas', tervAzonosito, hivoUt),
    archivum: () => archivum(),
    menuSzerkeszt: (muveletek, tervAzonosito) => menu(muveletek, tervAzonosito),
    ...lapokBol(lapok),
    // A köteg LAPOKRA szól — a cikk-nézetről is hívható (nem a megnyitott tartalomra hat).
    koteges: (fajta, utak, tervAzonosito) => koteges(fajta, utak, tervAzonosito),
    // A cikk-nézeten nincs mező-fa és nincs blokk-horgonyos előnézet.
    mezoMutat: async () => nemTamogatott,
  };
}
