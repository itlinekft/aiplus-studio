'use client';

/**
 * A LAP-SZERKESZTŐ — `studio-ui` 3.1, 3.2.
 *
 * Ez a komponens köti össze a 2. csoport két modulját a felülettel:
 *
 *     ajto-allapot.ts  (szinkron tár)  ──┐
 *                                        ├──  ez a komponens  ──  window.itStudio
 *     ajto.ts          (a szerződés)   ──┘
 *
 * ══════════════════════════════════════════════════════════════════════════
 * ⚠ A TÁR A FORRÁS, A REACT A FELIRATKOZÓ
 * ══════════════════════════════════════════════════════════════════════════
 * Nincs `useState` a lap-állapotra. A `useSyncExternalStore` a tárat olvassa, és a tár
 * szinkron — ezért nem létezik olyan pillanat, amikor a mentés a render-kori képet
 * küldhetné. A referencia fordítva csinálta (state a forrás + `useRef` árnyék), és a
 * 85-mezős éles adatvesztést épp az árnyék elfelejtése okozta.
 *
 * ⚠ A `getSnapshot` STABIL objektumot ad változatlan állapotra — a tár erről
 * gondoskodik. Enélkül a `useSyncExternalStore` végtelen renderbe futna.
 *
 * ══════════════════════════════════════════════════════════════════════════
 * ⚠ A KÉT ÍRÓ ÚT SZÉTVÁLASZTVA — ez adja az eredetet
 * ══════════════════════════════════════════════════════════════════════════
 * A felület input-mezői a tárat KÖZVETLENÜL hívják (`tar.mezoIr`), jelölés nélkül.
 * Az ajtó az `ajtoKezelo`-n át hívja ugyanazt, ami minden író műveletnél gép-eredetet
 * jelöl. Ugyanaz az állapot, két út, megkülönböztethető eredet.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { useLocale, useTranslations } from 'next-intl';

import { FEJ_BLOKK, type PageDocument } from '@/lib/blocks/block-model';
import type { ContentVersion } from '@/lib/content-store/contract';
import type { Locale } from '@/i18n/routing';
import type { MintaPropok } from '@/lib/studio/minta-propok';
import type { KartyaKeszlet } from '@/lib/sarokkartya/resolve';
import { aktualisKezelo, regisztralAjto, telepitAjto, utSzoveg, type AjtoKezelo, type AjtoSzoveg } from '@/lib/studio/ajto';
import { RETIRED_STORE_REFUSAL } from '@/lib/studio/reload-anchor';
import {
  initialPane,
  onCommittedProp,
  onReread,
  onResolved,
  onSaveAnswer,
  storeSession,
  writesOpenPage,
  type PaneState,
  type Snapshot,
  type StoreSession,
} from '@/lib/studio/pane-snapshot';
import { headWatch, weighFollow } from '@/lib/studio/pane-head-watch';
import { letrehozSzerkesztoTar, type SzerkesztoTar } from '@/lib/studio/ajto-allapot';
import { ajtoKezelo } from '@/lib/studio/ajto-kezelo';
import {
  irjDraftot,
  olvasDraftot,
  tarolasElerheto,
  torolDraftot,
  torolDraftotHaMentett,
} from '@/lib/studio/draft';
import type { MentesValasz } from '@/lib/studio/lap-mentes';
import type { LapAllapot } from '@/lib/studio/lap-allapot';
import {
  archivumAction,
  destruktivAjtonAction,
  menuSzerkesztAjtonAction,
  elvetDraftAction,
  kozzeteszDraftAction,
  lathatovaAction,
  mentLapAction,
  klonozAjtonAction,
  lapUjraolvasAction,
  pageHistoryAction,
  pageVersionDiffAction,
  restorePageVersionAction,
  tarFejAction,
  valtozasokAction,
  visszavonAction,
} from '@/app/[locale]/(studio)/studio/actions';
import { restoreAnswerToSaveAnswer, restoreBlocked as isRestoreBlocked } from '@/lib/studio/page-history-view';
import { AJTO_KEP_MERES, AJTO_KOTEGES, AJTO_LAPOK } from './ajto-lapok';
import { KepSlotFeltolto } from './kep-slot-feltolto';
import { UrlapPanel } from './urlap-panel';
import { KAPCSOLAT_TIPUSOK, type Urlap } from '@/lib/urlap/mezok';
import { ELONEZET_KERET_ATTR, elonezetMutat, kivar, szerkesztoHorgony, szerkesztoMutat } from './mezo-mutat';
import { elonezetHatar, hatarUzenetek } from '@/lib/studio/elonezet-hatar';
import { routing } from '@/i18n/routing';
import { mezoFa, type MezoCsomopont } from '@/lib/studio/mezo-fa';
import { blokkCimke, type CimkeKereso, mezoCimke, szovegMezoFajta, tipusCimke } from '@/lib/studio/mezo-cimkek';
import type { FejMezo, PropUt } from '@/lib/studio/ajto';
import MuveletSav, { AUTO_MENTES_HIBA } from './muvelet-sav';
import BongeszoLink from './bongeszo-link';
import { BackIcon } from './muvelet-ikonok';
import LapSeoSzerkeszto from './lap-seo-szerkeszto';
import SarokkartyaValaszto from './sarokkartya-valaszto';
import { LAP_TABOK, TAB_AKTIV_ESEMENY, TAB_VALTAS_ESEMENY, type StudioTab } from '@/lib/studio/studio-tab';
import Elonezet, { ELONEZET_FRISSITES } from './elonezet';
import { SZERKEZET_MENTES_KESLELTETES, keslelteto, vazlatErtesito } from '@/lib/studio/vazlat-ertesito';
import { mezobeJelolve, mezobolErtek } from '@/lib/sortores';
import { mintaBol, type IranymutatasValasz } from '@/lib/tartalmi-iranymutatas';
import { szamlaloAllapot } from '@/lib/studio/mezo-szamlalo';
import { uiDateTime } from '@/lib/studio/ui-format';

/** Blokk-típus → mező-minta → keret, a lap sablonjára feloldva (`hosted-tenants` 3.3). */
export type MezoKeretek = Readonly<Record<string, Readonly<Record<string, IranymutatasValasz>>>>;
type BlokkKeretek = Readonly<Record<string, IranymutatasValasz>> | undefined;

/**
 * A mentés, amíg a 4. csoport be nem köti.
 *
 * ⚠ NEVESÍTETT elutasítás, nem hamis siker és nem néma semmittevés. Egy `{ok:true}`,
 * ami nem ment, pontosan az a hibaosztály, ami ellen az egész 2.4 megépült.
 */
const MENTES_MEG_NINCS = async (): Promise<MentesValasz> => ({
  ok: false,
  hiba: 'nem_tamogatott',
  uzenet: 'studio.editor.saveNotWired',
});

export type LapSzerkesztoProps = {
  lap: PageDocument;
  /** The open page's title as the server names it (the landing page by its own name); `null` when it has none. */
  pageName: string | null;
  /** The page's address on the site, shown beside the title. */
  pageAddress: string;
  locale: Locale;
  /** A tár-fej, amiből a szerkesztő dolgozik. Ez a mentés CAS-horgonya. */
  expectedVersion: ContentVersion;
  mintaPropok: MintaPropok;
  /** `live-block-types` D6: the types whose sample in `mintaPropok` is their own declared sample (inserted unemptied). */
  deklaraltTipusok?: readonly string[];
  /** A bérlő-saját blokktípusok címkéi (`hosted-tenants` 5.4a); a mag-típusoké a `mezo-cimkek`-ben. */
  berloTipusCimkek?: Readonly<Record<string, string>>;
  /** design-import-complete 4.1: the tenant's image-slot patterns, so its own block types' slots are editable. */
  kepMintak?: Readonly<Record<string, readonly string[]>>;
  /** A lap nyelvén ismert sarokkártyák (`sarokkartya` 4.2). Hiányzik = a választó és az ajtó-metódus nem él. */
  sarokkartyak?: KartyaKeszlet;
  /** Az előnézet URL-je — a Studio draft-előnézete (`page-draft-layer` 4.2), NEM a nyilvános út. */
  elonezetUrl: string;
  /** A vázlat-út (`…/studio/elonezet-vazlat/`) — a szerkezeti változás ezen jut a keretbe. */
  vazlatUrl?: string;
  /** A NYILVÁNOS lap — a „Teljes nézet" ezt nyitja a böngészőben. */
  nyilvanosUrl?: string;
  /** A publikált dokumentum állapota (`page-draft-layer` 3.2). */
  lapAllapot?: LapAllapot;
  /** `scheduled-publish`: the go-live time (UTC) when the page is `utemezett`. */
  utemezettIdo?: string | null;
  /** Claude's planned time (UTC), for the schedule dialog. */
  idopontAjanlat?: string | null;
  /** Mely nyelveken van mentett, nem közzétett draft. */
  draftNyelvek?: readonly string[];
  /** Honnan jött a `lap`: a draftból vagy a publikáltból (`resolvePage`). */
  forras?: 'draft' | 'published';
  /** Agent-nézet: csak az előnézet (`studio-preview-editing`). */
  panel: boolean;
  /**
   * A mező-keretek a lap sablonjára feloldva (`hosted-tenants` 3.3) — a szöveg-mezők számlálója
   * ebből mér. Hiányzik = nincs számláló.
   */
  mezoKeretek?: MezoKeretek;
  /** Teljes módban a kezdő lap-nézet — a `?tab=`-ből (`studio-menu-structure` D2). */
  kezdoNezet?: StudioTab;
  /**
   * A három művelet. Alapértelmezésben a szerver-akciók.
   *
   * ⚠ Azért INJEKTÁLHATÓK, mert a tár `ment` hookja ugyanezt hívja, és a kettőnek
   * egyeznie kell — egy külön úton mentő ajtó pont az eredet-jelölést kerülné meg.
   */
  ment?: (lap: PageDocument) => Promise<MentesValasz>;
  kozzetesz?: () => Promise<MentesValasz>;
  visszavon?: () => Promise<MentesValasz>;
  /** Pre-resolved door strings for the AI-surface language (D9). */
  ajtoSzoveg?: AjtoSzoveg;
  /** Whether the signed-in editor holds `content.publish` (the action bar holds the publish-class buttons without it). */
  publikalhat?: boolean;
};

/** The catalogue lookup for field and block-type labels (`studio.fieldLabel.*`, `studio.blockType.*`). */
function cimkeKeresoA(t: ReturnType<typeof useTranslations>): CimkeKereso {
  // The key is built at run time, so it is outside the typed key union; `has` guards it.
  const szoveg = t as unknown as { (k: string, v?: Readonly<Record<string, string>>): string; has(k: string): boolean };
  return (fajta, kulcs, vars) => {
    const k = `studio.${fajta === 'field' ? 'fieldLabel' : 'blockType'}.${kulcs}`;
    return szoveg.has(k) ? szoveg(k, vars) : undefined;
  };
}

export default function LapSzerkeszto({
  lap,
  pageName,
  pageAddress,
  locale,
  expectedVersion,
  mintaPropok,
  deklaraltTipusok,
  berloTipusCimkek,
  kepMintak,
  sarokkartyak,
  elonezetUrl,
  vazlatUrl,
  nyilvanosUrl = elonezetUrl,
  lapAllapot = 'el',
  utemezettIdo = null,
  idopontAjanlat = null,
  draftNyelvek = [],
  forras = 'published',
  panel,
  mezoKeretek,
  kezdoNezet = 'elonezet',
  ment,
  kozzetesz,
  visszavon,
  ajtoSzoveg,
  publikalhat = true,
}: LapSzerkesztoProps) {
  const t = useTranslations();
  const cimkek = cimkeKeresoA(t);
  /** The Studio UI language (the nested provider's locale), not the page's content `locale` (6.7). */
  const uiLang = useLocale();
  /*
   * One snapshot, one owner (`pane-snapshot.ts`): the store's document and its CAS anchor come from the same snapshot
   * (a committed prop or a re-read answer), and only that store's own save moves its anchor. `buildFrom` is the snapshot
   * the next store is built from, and a new `buildCount` builds it; the decisions on committed props run in the layout
   * effect below, so render stays pure and a render React throws away decides nothing.
   */
  const paneState = useRef<PaneState>(initialPane(expectedVersion.oid));
  const buildFrom = useRef<Snapshot<PageDocument>>({ doc: lap, anchor: expectedVersion });
  /** The prop oid when the store was last built from a re-read: until a newer prop lands, the re-read is the saved page. */
  const rereadAtProp = useRef<string | null>(null);
  const [buildCount, setBuildCount] = useState(0);
  const lastProp = useRef<Snapshot<PageDocument>>({ doc: lap, anchor: expectedVersion });
  // another page: its prop is the snapshot (the layout effect adopts it)
  const snapshot = buildFrom.current.doc.path === lap.path ? buildFrom.current : { doc: lap, anchor: expectedVersion };
  const alapLap = rereadAtProp.current === expectedVersion.oid && snapshot === buildFrom.current ? snapshot.doc : lap;
  const rebuild = (from: Snapshot<PageDocument>, fromReread: boolean) => {
    buildFrom.current = from;
    rereadAtProp.current = fromReread ? paneState.current.lastPropOid : null;
    setBuildCount((n) => n + 1);
  };
  /*
   * `page-version-history` proof 5.2 (the Cowork run of 2026-11-28): an in-place re-read after a write from outside the pane (an MCP
   * restore) showed the draft but left „Publikálás…” disabled, because the draft languages come only from the server
   * render. The re-read's own answer (`forras`) is the measured truth for this locale until a new server render lands.
   */
  const draftNyelvekKulcs = draftNyelvek.join(',');
  const [ujraolvasottDraft, setUjraolvasottDraft] = useState<{ kulcs: string; nyelvek: readonly string[] } | null>(null);
  /**
   * Whether a local draft is stored for this page and language. State, not a `localStorage` read in render: it is
   * measured in the mount effect, set by the draft write and cleared where the draft is cleared (the restore guard reads it).
   */
  const [storedDraft, setStoredDraft] = useState(false);
  const hatasosDraftNyelvek =
    ujraolvasottDraft !== null && ujraolvasottDraft.kulcs === draftNyelvekKulcs ? ujraolvasottDraft.nyelvek : draftNyelvek;
  /** The door may hold an older `ujraolvas` closure: it reads the current server-rendered languages from here. */
  const draftNyelvekMost = useRef({ kulcs: draftNyelvekKulcs, nyelvek: draftNyelvek });
  draftNyelvekMost.current = { kulcs: draftNyelvekKulcs, nyelvek: draftNyelvek };
  /**
   * ⚠ SIKERES írás után az előnézet újratölt — mentés, közzététel ÉS visszavonás után is,
   * mert mindhárom azt változtatja, amit a keret mutat. A bukott írás NEM jelez: az
   * újratöltés azt sugallná, hogy történt valami.
   */
  const jelez = (v: MentesValasz): MentesValasz => {
    // the anchor is not set here: only the store's own save moves its anchor (`storeSession`)
    if (v.ok && typeof window !== 'undefined') window.dispatchEvent(new Event(ELONEZET_FRISSITES));
    return v;
  };

  /*
   * A publish, discard, withdraw, visibility change or door revert of the open page moved the server's head past the
   * store's anchor. The store is retired at once (a stale autosave of it is refused, never sent), the page is re-read,
   * and the new store is built from that answer: document and anchor from one snapshot. No unsaved-work check: the
   * person just chose the action. A router-refresh prop with the same oid that lands after is the store's anchor already.
   *
   * The re-run of `page-version-history` 5.2 (2026-11-28): after publishing a restored draft the bar stayed „mentett, nem
   * publikált” until a reload. `draftResolved` drops the re-read's draft languages, so the server render's are used.
   */
  const resolveOpenPage = async (v: MentesValasz, draftResolved = true, offerLocalDraft = true): Promise<MentesValasz> => {
    if (!v.ok) return v;
    if (draftResolved) setUjraolvasottDraft(null);
    paneState.current = onResolved(paneState.current);
    committed.current?.session.retire();
    const r = await lapUjraolvasAction(lap.path, locale).catch(() => null);
    const out = onReread(paneState.current, r?.ok ? { doc: r.lap, anchor: r.verzio } : null, lastProp.current);
    paneState.current = out.state;
    if (out.build) rebuild(out.build, r?.ok === true);
    // what was typed during the round trip went into the retired store and its local draft: offer it back (a discard
    // is the person's choice to drop the work, so it offers nothing)
    if (out.build && r?.ok && offerLocalDraft && typeof window !== 'undefined') {
      const draft = olvasDraftot(window.localStorage, lap.path, locale);
      if (draft !== null && JSON.stringify(draft.dokumentum) !== JSON.stringify(r.lap)) setDraftAjanlat(draft);
    }
    return jelez(v);
  };
  /** The anchor the open page's next write is checked against: the committed store's own. */
  const currentAnchor = (): ContentVersion => committed.current?.session.anchor() ?? expectedVersion;

  /*
   * A tár EGYSZER jön létre. `useMemo` a lap útvonalára kötve: ha a szerkesztő másik
   * lapra vált, ÚJ tár kell — különben a régi lap mentetlen állapota átszivárogna.
   */
  /**
   * ⚠ A SZERKEZETI ZÁR a nem-alapnyelvű lapon (`studio-editor-fields` D6). A szerkezet
   * nyelvenként azonos, és a `hu` mentése igazítja a többit — itt a szöveg a munka.
   */
  const zarIndok =
    locale === routing.defaultLocale
      ? undefined
      : t('studio.editor.structureLocked', { nyelv: locale, alap: routing.defaultLocale });

  const built = useMemo(
    () =>
      /*
       * ⚠ A BURKOLÓ ITT ÜL, a tár körül — nem az ajtó körül. KÉT író út van (az ajtó és a
       * felület gombjai), és mindkettő EZEKET a metódusokat hívja. Az ajtót burkolva a
       * gombok kimaradnának, és a szerkezeti változás a felületről indítva nem látszana.
       */
      ((): { tar: SzerkesztoTar; session: StoreSession<PageDocument, MentesValasz> } => {
        /*
         * StrictMode may run this factory twice with the same key, and a render React throws away runs it too: it
         * builds and sends nothing. Retiring the replaced store happens in the layout effect, on the committed one.
         */
        const session = storeSession<PageDocument, MentesValasz>({
          anchor: snapshot.anchor,
          send: (doc, anchor) => (ment ? ment(doc) : mentLapAction(doc, locale, anchor)),
          onOwnSave: (oid) => {
            paneState.current = onSaveAnswer(paneState.current, oid);
          },
        });
        const alap = letrehozSzerkesztoTar({
          lap: snapshot.doc,
          mintaPropsok: mintaPropok,
          ...(deklaraltTipusok ? { deklaraltTipusok } : {}),
          szerkezetZar: zarIndok,
          ...(kepMintak ? { kepMintak } : {}),
          ...(sarokkartyak ? { sarokkartyak } : {}),
          // the store's answers in the editor's UI language (`studio-i18n-en` 5.1); the store never imports the resolver
          tr: (key, vars) => (t as unknown as (k: string, v?: Record<string, string | number>) => string)(key, vars),
          ment: async (aktualis) => {
            const v = await session.save(aktualis);
            // a retired store's answer never clears the local draft (the new store owns it)
            if (v === RETIRED_STORE_REFUSAL || ('stale' in v && v.stale)) {
              // a stale answer that still landed on the server: the local draft equal to what it sent is saved, and a
              // leftover would block the re-read and the pane's follower with no unsaved work in sight
              if ('stale' in v && v.ok && torolDraftotHaMentett(typeof window === 'undefined' ? null : window.localStorage, aktualis, locale)) setStoredDraft(false);
              return { ok: false, hiba: 'konfliktus', uzenet: t('studio.editor.retiredSave') };
            }
            // ⚠ A vázlat-út (szerkezeti művelet, sarokkártya) IS itt ment: a helyi draftot ilyenkor is el kell
            // dobni, különben a frissítés után „mentetlen munkaként" jönne vissza, ami már a szerveren van.
            if (v.ok && torolDraftotHaMentett(typeof window === 'undefined' ? null : window.localStorage, aktualis, locale)) setStoredDraft(false);
            return jelez(v);
          },
        });
        /*
         * ⚠⚠ SZERKEZETI MŰVELET → DRAFT-MENTÉS → a keret újratölt. Tulajdonosi döntés
         * 2026-09-26, a design D3/c mérése után: a mentetlen dokumentum KÉZI renderelése
         * nem lehetséges (kliens-komponensek a fában), tehát a keret marad a mai
         * draft-előnézeten — IGAZI Next-lap, IGAZI RSC-renderelő —, és a szerkezeti
         * művelet DRAFTOT ír, amit az a lap felold.
         *
         * ⚠ Ez a D2 kimondott megfordítása: írunk a tárba szerkezeti műveletenként. Az ára
         * vállalt, és a FÉK a `SZERKEZET_MENTES_KESLELTETES`: egy sorozat EGY írást ad.
         * A `pages-draft/` úton írunk, tehát a publikált lap története érintetlen, és a
         * közzététel továbbra is emberi gomb.
         *
         * ⚠ A MEZŐ-írás NEM ment — arra ott az élő réteg, és egy újratöltés gépelés közben
         * elvinné a fókuszt. A hat szerkezeti művelet nevét a burkoló rögzíti.
         */
        const tar = vazlatErtesito(
          alap,
          () => {
            /*
             * ⚠⚠ A VÁLASZT NEM DOBJUK EL. Az első változat `() => void alap.ment()` volt, és
             * az egy NÉMA hibautat nyitott: bukó mentésnél a keret nem tölt újra (a `jelez`
             * csak sikerre tölt), hibajel pedig nem volt — a szerkesztő azt hitte volna, hogy
             * a szerkezeti változása megvan, holott nincs elmentve.
             *
             * ⚠ MÉRT aktualitás (2026-09-26, párhuzamos szál): az `l4-content` sablonok
             * `allow`-ja `content-difference`-szel bővült, és a validátor `allow == template
             * allow`-t kér — egy RÉGI kóddal betöltött dokumentum mentése tehát ELUTASÍTÁSRA
             * kerülhet. Épp az a hibafajta, aminek némán a legnagyobb a kára.
             */
            void alap.ment().then((v) => {
              if (!v.ok && !session.retired() && typeof window !== 'undefined') {
                window.dispatchEvent(new CustomEvent(AUTO_MENTES_HIBA, { detail: { valasz: v } }));
              }
            });
          },
          keslelteto(SZERKEZET_MENTES_KESLELTETES),
        );
        return { tar, session };
      })(),
    /*
     * A new store only from a whole snapshot (`buildCount`) or another page (`page-draft-layer`: after a discard the old
     * store would show the draft's content). NOT by remounting (`key`): that would drop the action bar's state too.
     */
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [lap.path, buildCount],
  );
  const tar = built.tar;

  /*
   * The committed store and the committed props, weighed once per commit. The replaced store is retired here, never in
   * the factory (StrictMode, thrown-away renders). Then the prop: a changed, foreign prop rebuilds a store with no
   * unsaved work (`onCommittedProp`); its own echo, its own anchor and a store with unsaved work stay.
   */
  const committed = useRef<typeof built | null>(null);
  useLayoutEffect(() => {
    if (committed.current !== built) {
      committed.current?.session.retire();
      committed.current = built;
      if (buildFrom.current !== snapshot) {
        // another page: its own snapshot and a fresh memory
        buildFrom.current = snapshot;
        paneState.current = initialPane(expectedVersion.oid);
      }
    }
    lastProp.current = { doc: lap, anchor: expectedVersion };
    const r = onCommittedProp(paneState.current, lastProp.current, {
      anchor: built.session.anchor(),
      unsaved: built.tar.allapot().mentetlen,
    });
    paneState.current = r.state;
    if (r.build) {
      rebuild(r.build, false);
      // the frame shows the server's page too: without this it kept the old one while the editor showed the new
      window.dispatchEvent(new Event(ELONEZET_FRISSITES));
    }
  });

  const allapot = useSyncExternalStore(tar.feliratkoz, tar.allapot, tar.allapot);
  /** A megerősítésre váró blokk-törlés — két lépés, visszavonható (D10). */
  const [torlendo, setTorlendo] = useState<string | null>(null);
  /** A teljes mód aktív lap-nézete — a fül-sor eseményéből (D2). Agent-nézetben nincs hatása. */
  const [nezet, setNezet] = useState<StudioTab>(kezdoNezet);
  useEffect(() => {
    const fogad = (e: Event) => {
      const id = (e as CustomEvent<{ id?: StudioTab }>).detail?.id;
      if (id !== undefined && LAP_TABOK.includes(id)) setNezet(id);
    };
    window.addEventListener(TAB_AKTIV_ESEMENY, fogad);
    return () => window.removeEventListener(TAB_AKTIV_ESEMENY, fogad);
  }, []);

  /*
   * ⚠ A TÁROLÓ CSAK KLIENSEN létezik. Az SSR-render alatt `null`, és a `tarolasElerheto`
   * ilyenkor `false`-t ad — de ez a render soha nem látszik a szerkesztőnek `false`-ként,
   * mert az effekt a hidratálás után azonnal a valódi értékre állítja. A kezdeti `true`
   * volna a hazug alak: azt állítaná, hogy a munka megőrizhető, mielőtt megmértük volna.
   */
  const [tarolasMukodik, setTarolasMukodik] = useState(false);
  const [draftAjanlat, setDraftAjanlat] = useState<{ dokumentum: PageDocument; mentve: string } | null>(null);

  /*
   * A HELYI DRAFT felajánlása — mountoláskor, egyszer.
   *
   * ⚠ `studio-i18n-en` D1: the effect keys on the page's CONTENT, not the object's identity. The language switch
   * calls `router.refresh()`, which hands this component a new `lap` object with the same content; keyed on `lap`,
   * the effect would rerun, find the live edits' local draft different from the server's page and offer the
   * "restore" banner over the editor's own unsaved work.
   */
  const lapTartalom = useMemo(() => JSON.stringify(lap), [lap]);
  useEffect(() => {
    const tarolo = typeof window === 'undefined' ? null : window.localStorage;
    setTarolasMukodik(tarolasElerheto(tarolo));
    const draft = olvasDraftot(tarolo, lap.path, locale);
    setStoredDraft(draft !== null);
    // ⚠ Csak akkor ajánljuk fel, ha TÉNYLEG más. Egy azonos draft felajánlása
    // megtanítaná a szerkesztőt elkattintani a kérdés mellett.
    if (draft !== null && JSON.stringify(draft.dokumentum) !== lapTartalom) {
      setDraftAjanlat(draft);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lapTartalom, locale]);

  /* Minden változás után eltesszük a draftot. */
  useEffect(
    () =>
      tar.feliratkoz(() => {
        const tarolo = typeof window === 'undefined' ? null : window.localStorage;
        if (tar.allapot().mentetlen && irjDraftot(tarolo, tar.lapMost(), locale)) setStoredDraft(true);
      }),
    [tar, locale],
  );

  /*
   * ⚠ A HATÁR MÉRVE, nem felirat. A `lap` a MENTETT dokumentum (a szerverről jött), a
   * `tar.lapMost()` az aktuális. A felület a kettő eltéréséből mondja ki, mit NEM lát az
   * előnézetben — egy állandó felirat előbb-utóbb hazudna.
   */
  const hatar = elonezetHatar(alapLap, tar.lapMost());

  /**
   * `door-reload-after-conflict`: the open page and the save anchor re-read from the server, the store rebuilt from it
   * (D2). Writes nothing to the store; the local draft is cleared, or it would come back as unsaved work.
   */
  /*
   * The unsaved-work refusal (D4) runs in `ajtoKezelo` before the call; it runs here AGAIN after the network round trip
   * (an edit typed meanwhile), and here alone sees the local-storage draft and its pending offer (review findings 2,
   * 3). The pane's button passes `discard: true` after the person's confirm.
   */
  /*
   * `guard` (the chat follower only): checked after the round trip too; when it turns false (the follower's watch
   * stopped, or a publish / discard re-read started meanwhile) the answer is dropped and nothing is touched.
   */
  const ujraolvas = async (
    o?: Parameters<AjtoKezelo['reloadDraft']>[0],
    guard?: () => boolean,
  ): ReturnType<AjtoKezelo['reloadDraft']> => {
    const tarolo = typeof window === 'undefined' ? null : window.localStorage;
    const eldob = o?.discard === true;
    const mentetlenMunka = () => tar.allapot().mentetlen || draftAjanlat !== null || olvasDraftot(tarolo, lap.path, locale) !== null;
    if (!eldob && mentetlenMunka()) return { ok: false, hiba: 'rossz_argumentum', uzenet: t('studio.editor.reloadUnsaved') };
    const v = await lapUjraolvasAction(lap.path, locale);
    if (!v.ok) return v;
    if (guard !== undefined && !guard()) {
      return { ok: false, hiba: 'mentes_sikertelen', uzenet: t('studio.editor.reloadNotRefreshed') };
    }
    if (!eldob && mentetlenMunka()) return { ok: false, hiba: 'rossz_argumentum', uzenet: t('studio.editor.reloadUnsaved') };
    // retire the old store at once: its pending autosave is refused, never sent (it would conflict at worst)
    committed.current?.session.retire();
    torolDraftot(tarolo, lap.path, locale);
    setStoredDraft(false);
    setDraftAjanlat(null);
    setTorlendo(null);
    const elotte = aktualisKezelo();
    const out = onReread(paneState.current, { doc: v.lap, anchor: v.verzio }, lastProp.current);
    paneState.current = out.state;
    if (out.build) rebuild(out.build, true);
    // the door answers once the rebuilt store has registered, so the caller's next call reaches the new document;
    // rAF never fires in a hidden pane, so the wait is also capped by a timer, and the outcome is checked (finding 7)
    await Promise.race([kivar(() => aktualisKezelo() !== elotte, 60), new Promise((r) => setTimeout(r, 2000))]);
    if (aktualisKezelo() === elotte) {
      return { ok: false, hiba: 'mentes_sikertelen', uzenet: t('studio.editor.reloadNotRefreshed') };
    }
    window.dispatchEvent(new Event(ELONEZET_FRISSITES));
    const szerver = draftNyelvekMost.current;
    setUjraolvasottDraft({
      kulcs: szerver.kulcs,
      nyelvek:
        v.forras === 'draft'
          ? (szerver.nyelvek.includes(locale) ? szerver.nyelvek : [...szerver.nyelvek, locale])
          : szerver.nyelvek.filter((n) => n !== locale),
    });
    return {
      ok: true,
      forras: v.forras,
      uzenet: v.forras === 'draft' ? t('studio.editor.reloadedDraft') : t('studio.editor.reloadedPublished'),
    };
  };

  /*
   * The pane follows a write from the chat (`paneFollows`, rule 2 of `reload-anchor.ts`): a draft, a restore of the
   * live page. The head watch (`pane-head-watch.ts`) reads only the content head while the pane is visible, and on a
   * head this store has not weighed it re-reads the page; the editor reloads only with no unsaved work and a page that
   * really differs, and the reload refreshes the preview. Focus, blur and turning visible restart it at its fastest
   * pace. Measured in Cowork (`pane-restore-refresh`): in Cowork the person reads the pane without clicking into it, so a
   * focus-only follower never ran after a chat restore. Nothing runs while the pane is hidden.
   */
  const kovetoUjraolvas = useRef(ujraolvas);
  useEffect(() => {
    kovetoUjraolvas.current = ujraolvas;
  });
  const anchorNow = useRef(currentAnchor);
  const offerPending = useRef(draftAjanlat !== null);
  useEffect(() => {
    anchorNow.current = currentAnchor;
    offerPending.current = draftAjanlat !== null;
  });
  useEffect(() => {
    // the same unsaved-work test as `ujraolvas`: the editor, the local draft and its pending offer
    const mentetlen = () =>
      tar.allapot().mentetlen || offerPending.current || olvasDraftot(window.localStorage, lap.path, locale) !== null;
    const kovet = (alive: () => boolean): Promise<boolean> =>
      weighFollow({
        // also false once a newer store is committed but this effect has not been torn down yet (review r3 nit 1)
        alive: () => alive() && committed.current?.tar === tar,
        resolving: () => paneState.current.resolving,
        unsaved: mentetlen,
        reread: async () => {
          const v = await lapUjraolvasAction(lap.path, locale);
          return v.ok ? { ok: true, oid: v.verzio.oid, page: v.lap } : { ok: false };
        },
        paneAnchor: () => anchorNow.current().oid,
        panePage: () => tar.lapMost(),
        // `ujraolvas` checks `still` and the unsaved work again after its own round trip, and then changes nothing
        reload: async (still) => {
          const r = await kovetoUjraolvas.current(undefined, still);
          // the follow sends the refresh event itself, so the preview shows the draft without the button
          if (r.ok) window.dispatchEvent(new Event(ELONEZET_FRISSITES));
          return r.ok;
        },
      });
    const figyelo = headWatch({
      readHead: async () => {
        const v = await tarFejAction();
        return v.ok ? v.verzio.oid : null;
      },
      paneAnchor: () => anchorNow.current().oid,
      follow: kovet,
      visible: () => document.visibilityState !== 'hidden',
    });
    const ujra = () => figyelo.kick();
    window.addEventListener('focus', ujra);
    window.addEventListener('blur', ujra);
    document.addEventListener('visibilitychange', ujra);
    return () => {
      figyelo.stop();
      window.removeEventListener('focus', ujra);
      window.removeEventListener('blur', ujra);
      document.removeEventListener('visibilitychange', ujra);
    };
  }, [tar, lap.path, locale]);

  /*
   * The Save button goes through the store (round 2 of the lost update): its answer is the store's own, so it moves the
   * store's anchor and joins the same queue as the autosave and the door's `ment()`. The store clears the local draft.
   */
  const mentes = (): Promise<MentesValasz> => tar.ment() as Promise<MentesValasz>;


  /*
   * ⚠ A REGISZTRÁCIÓ ÉS A TELEPÍTÉS EGY EFFEKTBEN, és mindkettő takarít. A sorrend
   * számít: előbb a kezelő, aztán az ajtó — egy pillanatra sem állhat a `window`-on
   * olyan ajtó, aminek nincs kit kérdeznie.
   */
  useEffect(() => {
    const leKezelo = regisztralAjto(
      ajtoKezelo({
        tar,
        ment: () => tar.ment(),
        // A klón a PUBLIKÁLT forrásból készül (`lifecycle.ts`): a megnyitott lap mentetlen
        // módosítása nem kerül bele — az ajtó súgója ezt a hívóra bízza (előbb `ment()`).
        lapKlonoz: async (ut) => {
          const v = await klonozAjtonAction(lap.path, ut);
          return v.ok ? { ...v, lap: ut.replace(/^\/+|\/+$/g, '') } : v;
        },
        // ⚠ A LAP a MENTETT dokumentum útja, nem a szerkesztő állapotából jön: a destruktív
        // művelet a TÁRBAN lévő lapra hat, és az útja nem szerkeszthető az ajtón.
        // ⚠ AZ ALKALMAZOTT művelet után a keret újratölt — mint az emberi gomboké a `jelez`-en át.
        // Nélküle a sáv „publikált"-at mondott, a keret még a draftot (mérve 2026-09-27 éjjel).
        // ⚠ A VISSZAÁLLÍTÁS az ajtó által adott ÚTRA hat (`studio-door-1-7` D1) — archivált lapot
        // nem lehet megnyitni, tehát ott a megnyitott lap útja értelmetlen volna.
        destruktiv: async (fajta, tervAzonosito, ut, opciok) => {
          const v = await destruktivAjtonAction(fajta, ut ?? lap.path, tervAzonosito, opciok);
          if (v.ok && v.fazis === 'alkalmazva') {
            // an applied write to the OPEN page (a revert, a publish …) moved its head: rebuild from a re-read
            // with unsaved work in the pane the store stays: its next save conflicts and offers the re-read, nothing is dropped
            const openPage = writesOpenPage(fajta, ut ?? lap.path, lap.path);
            if (openPage && committed.current?.tar.allapot().mentetlen !== true) await resolveOpenPage({ ok: true });
            else if (openPage) jelez({ ok: true });
            else window.dispatchEvent(new Event(ELONEZET_FRISSITES));
          }
          return v;
        },
        archivum: () => archivumAction(),
        // ⚠ A menü a keret része: az alkalmazott menü-írás után az előnézet újratölt (a fejléc változott).
        menu: async (muveletek, tervAzonosito) => {
          const v = await menuSzerkesztAjtonAction(muveletek, tervAzonosito);
          if (v.ok && v.fazis === 'alkalmazva' && v.verzio !== null) window.dispatchEvent(new Event(ELONEZET_FRISSITES));
          return v;
        },
        lapok: AJTO_LAPOK,
        kepMeres: AJTO_KEP_MERES,
        // ⚠ A köteg a megnyitott lapot is érintheti — az alkalmazott köteg után a keret újratölt.
        koteges: async (fajta, utak, tervAzonosito) => {
          const v = await AJTO_KOTEGES(fajta, utak, tervAzonosito);
          if (v.ok && v.fazis === 'alkalmazva') window.dispatchEvent(new Event(ELONEZET_FRISSITES));
          return v;
        },
        // D6: CSAK olvas és görget. Agent-nézetben a mező-fa MINDIG rejtett → `szerkeszto: false`,
        // fül-váltás nélkül; teljes nézetben a fül-sor bejövő eseményt kap. A „mindkettő" a teljes
        // nézetben a mező-fát választja (a két fül kizárja egymást) — az előnézet ott mérten `false`.
        reloadDraft: (o) => ujraolvas(o),
        tr: (key, vars) => (t as unknown as (k: string, v?: Record<string, string | number>) => string)(key, vars),
        mezoMutat: async (blokkId, ut, hol) => {
          const most = tar.lapMost();
          if (blokkId !== FEJ_BLOKK && !most.blocks.some((b) => b.id === blokkId)) {
            const idk = [FEJ_BLOKK, ...most.blocks.map((b) => b.id)].join(', ');
            return { ok: false, hiba: 'ismeretlen_blokk', uzenet: t('studio.editor.unknownBlock', { id: blokkId, idk }) };
          }
          const utSz = utSzoveg(ut);
          const kellSzerkeszto = hol !== 'elonezet';
          const kellElonezet = hol !== 'szerkeszto';
          if (!panel) {
            const cel: StudioTab = kellSzerkeszto ? 'lapok' : 'elonezet';
            window.dispatchEvent(new CustomEvent(TAB_VALTAS_ESEMENY, { detail: { id: cel } }));
            await kivar(() => {
              const el = document.querySelector(kellSzerkeszto ? szerkesztoHorgony(blokkId, utSz) : `iframe[${ELONEZET_KERET_ATTR}]`);
              return el !== null && el.closest('[hidden]') === null;
            });
          }
          const keret = document.querySelector<HTMLIFrameElement>(`iframe[${ELONEZET_KERET_ATTR}]`);
          return {
            ok: true,
            szerkeszto: kellSzerkeszto ? (panel ? false : szerkesztoMutat(document, blokkId, utSz)) : null,
            elonezet: kellElonezet ? elonezetMutat(keret, blokkId, utSz) : null,
          };
        },
      }),
    );
    const leAjto = telepitAjto(window, ajtoSzoveg);
    return () => {
      leAjto();
      leKezelo();
    };
  }, [tar]);

  /*
   * `studio-ui-gaps` D2: the page history's restore reloads the page (the open-page path), so it is held while the editor
   * has work a reload would drop. The same condition as `mentetlenMunka()` in `ujraolvas` (the reload guard), as a value:
   * unsaved store state, a pending local draft offer, or a stored local draft (`storedDraft`, component state).
   */
  const restoreBlocked = isRestoreBlocked({ unsaved: allapot.mentetlen, offerPending: draftAjanlat !== null, storedDraft });

  return (
    <section aria-label={t('studio.editor.ariaLabel')} className="text-sm">
      {panel ? (
        <AgentFelsoSav
          lap={allapot.lap}
          pageName={pageName}
          pageAddress={pageAddress}
          locale={locale}
          mentetlen={allapot.mentetlen}
          gep={allapot.eredet === 'machine'}
          blokkSzam={allapot.blokkok.length}
          elonezetUrl={nyilvanosUrl}
          seoNyitva={nezet === 'seo'}
          valtNezet={(n) => {
            setNezet(n);
            // the address keeps the view, so a reload (or Claude's link) lands on the same one, still `mod=agent`
            const u = new URL(window.location.href);
            if (n === 'seo') u.searchParams.set('tab', 'seo');
            else u.searchParams.delete('tab');
            // `null` state: with Next's own state its patched replaceState skips the router sync, see `dropPlanParam`.
            window.history.replaceState(null, '', u.toString());
          }}
        />
      ) : null}
      {/*
        ⚠ TELJES MÓDBAN A FÜL DÖNT (`studio-menu-structure` D2): Előnézet ⇄ Aktuális Tartalom ⇄ SEO
        ugyanennek a példánynak három nézete — két példány két mentetlen állapot volna egy lapra.
      */}
      <div>
      {/*
        ⚠ AGENT-NÉZET = ELŐNÉZET (`studio-preview-editing` D4, szabály 2026-09-25:
        mindig csak az előnézet látszik, a szerkesztő nem). A mező-fa `hidden`, nem
        feltételes: az ajtó ebből a komponensből regisztrál, és a tár itt él.
      */}
      <div hidden={panel || nezet !== 'lapok'} className="max-w-3xl">
      <header className="flex flex-wrap items-baseline gap-x-3 gap-y-1 border-b border-neutral-800 pb-3">
        {pageName === null ? (
          <h2 className="studio-heading font-mono">{pageAddress}</h2>
        ) : (
          <>
            <h2 className="studio-heading" data-studio-content>{pageName}</h2>
            <span className="font-mono text-xs text-neutral-500">{pageAddress}</span>
          </>
        )}
        <span className="studio-label">
          {t('studio.editor.blockCountDoor', { blokkSzam: allapot.blokkok.length })}
        </span>
        {allapot.mentetlen ? (
          <span className="studio-jelveny" data-jelveny="figyelem">
            {t('studio.editor.unsavedBadge')}
          </span>
        ) : null}
        {allapot.eredet === 'machine' ? (
          /* ⚠ A szerkesztő LÁTJA, hogy gép nyúlt a laphoz — a napló ezt fogja vinni. */
          <span className="studio-jelveny">
            {t('studio.editor.machineTouched')}
          </span>
        ) : null}
      </header>

      {zarIndok === undefined ? null : (
        <p className="studio-empty mt-4">{zarIndok}</p>
      )}

      {/* A FEJLÉC (hero) — dokumentum-szintű, nem blokk: a `fejIr` írja. A lap FŐCÍME itt van. */}
      {allapot.fej.length === 0 ? null : (
        <section aria-label={t('studio.editor.headerSection')} data-szerkeszto-fej="" className="mt-4 space-y-2 border-l-2 border-neutral-700 pl-3">
          <p className="studio-heading">{t('studio.editor.headerSection')}</p>
          {allapot.fej.map(({ mezo, ertek }) => (
            <label key={mezo} className="block" htmlFor={`fej:${mezo}`}>
              <span className="studio-label">{t(FEJ_CIMKE[mezo])}</span>
              <input
                id={`fej:${mezo}`}
                data-szerkeszto-fej-mezo={mezo}
                className={mezoOsztaly}
                value={mezobeJelolve(ertek, false)}
                onChange={(e) => tar.fejIr(mezo, mezobolErtek(e.target.value))}
              />
            </label>
          ))}
        </section>
      )}

      {allapot.sarokkartya === undefined || sarokkartyak === undefined ? null : (
        <SarokkartyaValaszto
          allapot={allapot.sarokkartya}
          keszlet={sarokkartyak}
          valaszt={(kartya) => tar.sarokkartyaBeallit(kartya)}
          mezoOsztaly={mezoOsztaly}
        />
      )}

      <ol className="mt-4 space-y-5">
        {allapot.blokkok.map((blokk, i) => (
          <li key={blokk.id} data-szerkeszto-blokk={blokk.id} className="border-l-2 border-neutral-800 pl-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="flex gap-1">
                <IkonGomb
                  cimke={t('studio.editor.moveBlockEarlier', { cimke: blokkCimke(blokk, berloTipusCimkek, cimkek) })}
                  disabled={i === 0 || zarIndok !== undefined}
                  title={zarIndok}
                  onClick={() => tar.blokkMozgat(blokk.id, 'fel')}
                >
                  ↑
                </IkonGomb>
                <IkonGomb
                  cimke={t('studio.editor.moveBlockLater', { cimke: blokkCimke(blokk, berloTipusCimkek, cimkek) })}
                  disabled={i === allapot.blokkok.length - 1 || zarIndok !== undefined}
                  title={zarIndok}
                  onClick={() => tar.blokkMozgat(blokk.id, 'le')}
                >
                  ↓
                </IkonGomb>
              </span>
              <span className="studio-heading">{blokkCimke(blokk, berloTipusCimkek, cimkek)}</span>
              <span className="ml-auto flex items-center gap-2">
                {torlendo === blokk.id ? (
                  <>
                    <span className="text-xs text-red-300">{t('studio.editor.deleteConfirmQuestion')}</span>
                    <button
                      type="button"
                      className="studio-button" data-variant="danger"
                      onClick={() => {
                        tar.blokkTorol(blokk.id);
                        setTorlendo(null);
                      }}
                    >
                      {t('studio.editor.deleteConfirmYes')}
                    </button>
                    {/* ⚠ A visszavonás SEMLEGES: pirosan épp az ellenkezőjét ígérné. */}
                    <IkonGomb cimke={t('studio.editor.deleteCancel')} onClick={() => setTorlendo(null)}>
                      ×
                    </IkonGomb>
                  </>
                ) : (
                  <IkonGomb
                    cimke={t('studio.editor.deleteBlock', { cimke: blokkCimke(blokk, berloTipusCimkek, cimkek) })}
                    rombolo
                    disabled={zarIndok !== undefined}
                    title={zarIndok}
                    onClick={() => setTorlendo(blokk.id)}
                  >
                    ×
                  </IkonGomb>
                )}
              </span>
            </div>
            {/* A nyers típus és id MÁSODLAGOSAN — az ajtót hívó agent és a fejlesztő ezt használja. */}
            <p className="mt-0.5 font-mono text-xs text-neutral-500">
              {blokk.tipus} · {blokk.id}
            </p>

            <div className="mt-2 space-y-2">
              <MezoFaNezet
                csomopontok={mezoFa(tar.lapMost().blocks[i]?.props ?? {}, tar.lapMost().blocks[i]?.type)}
                blokkId={blokk.id}
                tar={tar}
                zar={zarIndok}
                keretek={mezoKeretek?.[tar.lapMost().blocks[i]?.type ?? '']}
              />
              {/* `studio-images` D10 — a blokk kép-slotjai, emberi feltöltéssel. */}
              {(blokk.kepek ?? []).map((k) => (
                <KepSlotFeltolto key={k.ut} blokkId={blokk.id} kep={k} tar={tar} kepMeres={AJTO_KEP_MERES} />
              ))}
              {/* `studio-form-panel` D5 — the contact block's form, beside its fields. */}
              {KAPCSOLAT_TIPUSOK.includes(blokk.tipus) ? (
                <UrlapPanel
                  blokkId={blokk.id}
                  urlap={(tar.lapMost().blocks[i]?.props as { urlap?: Urlap } | undefined)?.urlap}
                  tar={tar}
                  zar={zarIndok}
                />
              ) : null}
              {blokk.mezok.length === 0 && blokk.tombok.length === 0 && (blokk.kepek ?? []).length === 0 && !KAPCSOLAT_TIPUSOK.includes(blokk.tipus) ? (
                <p className="studio-label">{t('studio.editor.noEditableText')}</p>
              ) : null}
            </div>
          </li>
        ))}
      </ol>

      <div className="mt-6 border-t border-neutral-800 pt-3">
        <h3 className="studio-heading">{t('studio.editor.addBlockHeading')}</h3>
        {zarIndok !== undefined ? (
          <p className="studio-label mt-1">{zarIndok}</p>
        ) : allapot.felvehetoTipusok.length === 0 ? (
          /* ⚠ Kimondjuk, MIÉRT üres — nem hagyjuk üres listaként. */
          <p className="studio-label mt-1">{t('studio.editor.noAddableTypes')}</p>
        ) : (
          <div className="mt-1 flex flex-wrap gap-1.5">
            {allapot.felvehetoTipusok.map((tipus) => (
              <button
                key={tipus}
                type="button"
                title={tipus}
                className="studio-button"
                onClick={() => tar.blokkFelvesz(tipus)}
              >
                + {tipusCimke(tipus, berloTipusCimkek, cimkek)}
              </button>
            ))}
          </div>
        )}
      </div>
      </div>

      {/* studio-screen-polish 1.8: the offer sits OUTSIDE the hidden field tree, so the agent view (preview only)
          shows it too; one offer per screen, above the preview. */}
      {/*
        ⚠ A HELYI DRAFT FELAJÁNLVA, nem automatikusan betöltve. Az automatikus betöltés
        azt jelentené, hogy a szerkesztő a szerveren álló laphoz megy vissza, és egy régi,
        félbehagyott helyi munkát kap — anélkül, hogy tudná, miért más, mint amit várt.
      */}
      {/*
        ⚠ LEBEG, nem sor: a felajánlás a hidratálás UTÁN derül ki (localStorage), és egy beszúrt sor a mező-fát
        ~76 px-szel lejjebb tolná, a szerkesztő keze alól. A műveletsáv fölött áll, a tartalmat nem mozdítja.
        In the agent view (the narrow side pane) it is a row above the preview instead: floating there it covered the
        action bar's Save button (measured, UI-LANG-006 at 420 px), and the preview has no field under the hand.
      */}
      {draftAjanlat === null ? null : (
        <div
          role="status"
          data-helyi-draft-ajanlat=""
          className={
            panel
              ? 'mb-3 rounded-lg border border-amber-500/60 bg-neutral-950 p-3 text-xs text-amber-100'
              : 'fixed bottom-24 right-4 z-40 max-w-sm rounded-lg border border-amber-500/60 bg-neutral-950 p-3 text-xs text-amber-100 shadow-lg shadow-black/50'
          }
        >
          <p>
            {t('studio.editor.draftOffer', {
              mentve: draftAjanlat.mentve === '' ? '' : ` (${uiDateTime(draftAjanlat.mentve, uiLang, {})})`,
            })}
          </p>
          <div className="mt-2 flex gap-2">
            <button
              type="button"
              className="studio-button" data-variant="primary"
              onClick={() => {
                tar.visszatoltDraftot(draftAjanlat.dokumentum);
                setDraftAjanlat(null);
              }}
            >
              {t('studio.editor.draftRestoreButton')}
            </button>
            <button
              type="button"
              className="studio-button" data-variant="quiet"
              onClick={() => {
                torolDraftot(window.localStorage, lap.path, locale);
                setStoredDraft(false);
                setDraftAjanlat(null);
              }}
            >
              {t('studio.editor.draftDiscardButton')}
            </button>
          </div>
        </div>
      )}

      {/* `studio-ai-guide` 9.1: the agent view has two views of the page, the preview and its SEO fields; the pane
          stays in the agent view (`agent-view-person-steps`), so the SEO fields never need the full Studio there. */}
      <div hidden={panel ? nezet === 'seo' : nezet !== 'elonezet'}>
        <Elonezet url={elonezetUrl} uzenetek={hatarUzenetek(hatar, (kod, count) => (t as unknown as (k: string, v: { count: number }) => string)(`studio.preview.limit.${kod}`, { count: count ?? 0 }))} agent={panel} tar={tar} mentett={lap} />
      </div>
      <div hidden={nezet !== 'seo'} data-lap-seo={panel ? 'agent' : 'teljes'}>
        <LapSeoSzerkeszto tar={tar} tartalekCim={typeof lap.header?.title === 'string' ? lap.header.title : undefined} />
      </div>
      </div>

      {/* ⚠ 4.1 — a sáv a PANELEN KÍVÜL, a képernyő aljához tapadva. */}
      <MuveletSav
        nezet={panel ? 'agent' : 'szerkeszto'}
        mentesVan
        publikalhat={publikalhat}
        lap={allapot.lap}
        mentetlen={allapot.mentetlen}
        mentetlenUzenet={t(tarolasMukodik ? 'studio.editor.unsavedLocal' : 'studio.editor.unsavedNoStorage')}
        tarolasMukodik={tarolasMukodik}
        lapAllapot={lapAllapot}
        draftNyelvek={hatasosDraftNyelvek}
        ment={mentes}
        valtozasok={() => valtozasokAction(lap.path)}
        kozzetesz={async (override) => resolveOpenPage(await (kozzetesz ? kozzetesz() : kozzeteszDraftAction(lap.path, currentAnchor(), override)))}
        elvet={async () => resolveOpenPage(await elvetDraftAction(lap.path, currentAnchor()), true, false)}
        lathatova={async (idopont) => resolveOpenPage(await lathatovaAction(lap.path, locale, idopont), false)}
        utemezettIdo={utemezettIdo}
        idopontAjanlat={idopontAjanlat}
        visszavon={async () => resolveOpenPage(await (visszavon ?? (() => visszavonAction(lap.path, locale)))())}
        /* ⚠ UGYANAZ a server action, amit az ajtó is hív — egy végrehajtó, két felület (6.3). */
        archival={(tervAzonosito) => destruktivAjtonAction('archivalas', lap.path, tervAzonosito)}
        ujraolvas={async () => {
          const v = await ujraolvas({ discard: true });
          return v.ok ? { ok: true, uzenet: t('studio.editor.redoAfterReload', { uzenet: v.uzenet }) } : v;
        }}
        locale={locale}
        restoreBlocked={restoreBlocked}
        history={{
          list: (page) => pageHistoryAction(lap.path, locale, page),
          diff: (oid, kind) => pageVersionDiffAction(lap.path, locale, oid, kind),
          /* a restore lands in the DRAFT and moves the head like a discard: the editor re-reads and rebuilds, and offers no local draft back */
          restore: async (oid, kind) =>
            resolveOpenPage(restoreAnswerToSaveAnswer(await restorePageVersionAction(lap.path, locale, oid, kind)), true, false),
        }}
      />
    </section>
  );
}

/** Ikon-gomb. ⚠ A piros JELENTÉS: csak a törlést INDÍTÓ gomb viseli. */
function IkonGomb({
  cimke,
  rombolo = false,
  disabled,
  title,
  onClick,
  children,
}: {
  cimke: string;
  rombolo?: boolean;
  disabled?: boolean;
  title?: string;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={cimke}
      title={title ?? cimke}
      disabled={disabled}
      onClick={onClick}
      className="studio-button font-mono"
      data-variant={rombolo ? 'danger' : undefined}
    >
      {children}
    </button>
  );
}

/** A fejléc-mezők felirata. ⚠ A `title` a lap FŐCÍME — a szerkesztő ezt keresi, ha a H1-et írná át. */
const FEJ_CIMKE = {
  title: 'studio.editor.fejTitle',
  keywordTitle: 'studio.editor.fejKeywordTitle',
  eyebrow: 'studio.editor.fejEyebrow',
  branchName: 'studio.editor.fejBranchName',
  lede: 'studio.editor.fejLede',
  subheading: 'studio.editor.fejSubheading',
  callout: 'studio.editor.fejCallout',
  calloutNote: 'studio.editor.fejCalloutNote',
  backToIndex: 'studio.editor.fejBackToIndex',
  inboundLinkText: 'studio.editor.fejInboundLinkText',
  cta: 'studio.editor.fejCta',
} as const satisfies Record<FejMezo, string>;

const mezoOsztaly = 'studio-field mt-0.5 w-full';

/**
 * A MEZŐ-FA rekurzív nézete (`studio-editor-fields` 6.2, 6.3). Minden írás a TÁR
 * műveletein megy, jelölés nélkül — a felület útja.
 */
function MezoFaNezet({
  csomopontok,
  blokkId,
  tar,
  zar,
  keretek,
}: {
  csomopontok: MezoCsomopont[];
  blokkId: string;
  tar: SzerkesztoTar;
  zar: string | undefined;
  keretek?: BlokkKeretek;
}) {
  return (
    <>
      {csomopontok.map((n) => (
        <Mezo key={utSzoveg(n.ut)} n={n} blokkId={blokkId} tar={tar} zar={zar} keretek={keretek} />
      ))}
    </>
  );
}

/**
 * A mező keret-számlálója (`hosted-tenants` 3.3) — LEBEGŐ jelvény a mező felső szegélyén, jobbra.
 * ⚠ Abszolút pozíció, `pointer-events-none`: nem nyit új sort és nem tol el gombot (a projekt
 * szabálya: üzenet lebeg vagy jelvény lesz). Túllépésnél a hibajel színe (`#FBBF24`), nem piros.
 */
function MezoSzamlalo({ ertek, keret }: { ertek: string; keret: IranymutatasValasz | undefined }) {
  const t = useTranslations();
  const a = szamlaloAllapot(ertek, keret, (key, vars) => (t as unknown as (k: string, v?: Record<string, string | number>) => string)(`studio.fieldCounter.${key}`, vars));
  if (a === null) return null;
  return (
    <span
      data-mezo-szamlalo={a.tullepve ? 'tullepve' : 'rendben'}
      title={a.cim}
      className={`pointer-events-none absolute right-1.5 top-0 -translate-y-1/2 rounded bg-neutral-900 px-1 font-mono text-xs leading-none ${
        a.tullepve ? 'text-amber-300' : 'text-neutral-500'
      }`}
    >
      {a.szoveg}
    </span>
  );
}

const keretUtra = (keretek: BlokkKeretek, ut: PropUt): IranymutatasValasz | undefined => keretek?.[mintaBol(utSzoveg(ut))];

function Mezo({
  n,
  blokkId,
  tar,
  zar,
  keretek,
}: {
  n: MezoCsomopont;
  blokkId: string;
  tar: SzerkesztoTar;
  zar: string | undefined;
  keretek?: BlokkKeretek;
}) {
  const t = useTranslations();
  const felirat = mezoCimke(n.mezo, cimkeKeresoA(t));
  const id = `${blokkId}:${utSzoveg(n.ut)}`;

  if (n.fajta === 'szoveg') {
    // ⚠ A tiltólistás mező (ikon, kulcs, útvonal) nem jelenik meg beviteli mezőként;
    // a `key` és az `id` a szerkesztőnek zaj — rejtve marad, az állapotban ott van.
    if (!n.szerkesztheto) {
      if (n.mezo === 'key' || n.mezo === 'id') return null;
      return (
        <p className="studio-label">
          {felirat}: <span className="break-all font-mono">{n.ertek}</span>
        </p>
      );
    }
    // ⚠ VÁLASZTHATÓ mező (`studio-door-1-7` D3): lista, nem szabad szöveg — ugyanaz a regiszter,
    // mint az ajtóé, tehát a felület és az agent ugyanazt engedi.
    if (n.ertekek !== undefined) {
      return (
        <label className="block" htmlFor={id}>
          <span className="studio-label">{felirat}</span>
          <select
            id={id}
            data-szerkeszto-mezo={utSzoveg(n.ut)}
            className={mezoOsztaly}
            value={n.ertek}
            onChange={(e) => tar.mezoIr(blokkId, n.ut, e.target.value)}
          >
            {n.ertekek.map((e) => (
              <option key={e} value={e}>
                {e}
              </option>
            ))}
          </select>
        </label>
      );
    }
    const fajta = szovegMezoFajta(n.mezo, n.ertek);
    return (
      <label className="block" htmlFor={id}>
        <span className="studio-label">{felirat}</span>
        <span className="relative block">
          {fajta === 'textarea' ? (
            <textarea
              id={id}
              data-szerkeszto-mezo={utSzoveg(n.ut)}
              className={`${mezoOsztaly} resize-y`}
              rows={Math.min(8, Math.max(2, Math.ceil(n.ertek.length / 60)))}
              value={mezobeJelolve(n.ertek, true)}
              onChange={(e) => tar.mezoIr(blokkId, n.ut, mezobolErtek(e.target.value))}
            />
          ) : (
            <input
              id={id}
              data-szerkeszto-mezo={utSzoveg(n.ut)}
              className={mezoOsztaly}
              value={mezobeJelolve(n.ertek, false)}
              onChange={(e) => tar.mezoIr(blokkId, n.ut, mezobolErtek(e.target.value))}
            />
          )}
          <MezoSzamlalo ertek={n.ertek} keret={keretUtra(keretek, n.ut)} />
        </span>
      </label>
    );
  }

  if (n.fajta === 'technikai') {
    return (
      <p className="studio-label">
        {felirat}: <span className="break-all font-mono">{n.ertek}</span> <em>{t('studio.editor.notEditable')}</em>
      </p>
    );
  }

  if (n.fajta === 'csoport') {
    return (
      <fieldset className="min-w-0 space-y-2 border-l border-neutral-800 pl-3">
        <legend className="studio-label">{felirat}</legend>
        <MezoFaNezet csomopontok={n.gyerekek} blokkId={blokkId} tar={tar} zar={zar} keretek={keretek} />
      </fieldset>
    );
  }

  if (n.fajta === 'lista') {
    const prozaSor = szovegMezoFajta(n.mezo, '') === 'textarea';
    return (
      <fieldset className="min-w-0 space-y-1">
        <legend className="studio-label">{felirat}</legend>
        {n.elemek.map((elem, i) => (
          <div key={utSzoveg(elem.ut)} className="flex items-start gap-1">
            <div className="relative w-full min-w-0">
              {prozaSor || elem.ertek.includes('\n') ? (
                <textarea
                  aria-label={t('studio.editor.rowNth', { felirat, szam: i + 1 })}
                  data-szerkeszto-mezo={utSzoveg(elem.ut)}
                  className={`${mezoOsztaly} resize-y`}
                  rows={Math.min(8, Math.max(2, Math.ceil(elem.ertek.length / 60)))}
                  value={mezobeJelolve(elem.ertek, true)}
                  onChange={(e) => tar.mezoIr(blokkId, elem.ut, mezobolErtek(e.target.value))}
                />
              ) : (
                <input
                  aria-label={t('studio.editor.rowNth', { felirat, szam: i + 1 })}
                  data-szerkeszto-mezo={utSzoveg(elem.ut)}
                  className={mezoOsztaly}
                  value={mezobeJelolve(elem.ertek, false)}
                  onChange={(e) => tar.mezoIr(blokkId, elem.ut, mezobolErtek(e.target.value))}
                />
              )}
              <MezoSzamlalo ertek={elem.ertek} keret={keretUtra(keretek, elem.ut)} />
            </div>
            {n.rogzitett ? null : (
              <ElemGombok ut={n.ut} i={i} darab={n.elemek.length} felirat={felirat} fajta="row" blokkId={blokkId} tar={tar} zar={undefined} />
            )}
          </div>
        ))}
        {n.rogzitett ? null : <button
          type="button"
          aria-label={t('studio.editor.addRowTo', { felirat })}
          className="studio-button" data-variant="quiet"
          onClick={() => tar.elemFelvesz(blokkId, n.ut)}
        >
          {t('studio.editor.addRowShort')}
        </button>}
      </fieldset>
    );
  }

  // kártyák
  // `min-w-0` on every fieldset of the tree: a fieldset is otherwise as wide as its longest unbreakable word, and an
  // uploaded image's address pushed the side pane to scroll sideways (SSP-1).
  return (
    <fieldset className="min-w-0 space-y-2">
      <legend className="studio-label">{felirat}</legend>
      {n.elemek.map((kartya, i) => (
        <div key={kartya.kulcs ?? utSzoveg(kartya.ut)} className="studio-box">
          <div className="mb-1 flex items-center gap-1">
            <span className="studio-label font-mono">{i + 1}.</span>
            {n.rogzitett ? null : (
              <ElemGombok ut={n.ut} i={i} darab={n.elemek.length} felirat={felirat} fajta="card" blokkId={blokkId} tar={tar} zar={zar} />
            )}
          </div>
          <div className="space-y-2">
            <MezoFaNezet csomopontok={kartya.gyerekek} blokkId={blokkId} tar={tar} zar={zar} keretek={keretek} />
          </div>
        </div>
      ))}
      {n.rogzitett ? (
        /* ⚠ Kimondva, miért nincs gomb — egy hiányzó gomb hibának látszana. */
        <p className="studio-label">{t('studio.editor.fixedStructureNote')}</p>
      ) : <button
        type="button"
        aria-label={t('studio.editor.addCardTo', { felirat })}
        disabled={zar !== undefined}
        title={zar}
        className="studio-button" data-variant="quiet"
        onClick={() => tar.elemFelvesz(blokkId, n.ut)}
      >
        {t('studio.editor.addCardShort')}
      </button>}
    </fieldset>
  );
}

/** Egy tömb-elem ↑ ↓ × gombjai. A kártyáé zárható, a soré nem (D6). */
function ElemGombok({
  ut,
  i,
  darab,
  felirat,
  fajta,
  blokkId,
  tar,
  zar,
}: {
  ut: PropUt;
  i: number;
  darab: number;
  felirat: string;
  fajta: 'row' | 'card';
  blokkId: string;
  tar: SzerkesztoTar;
  zar: string | undefined;
}) {
  const zarva = zar !== undefined;
  const t = useTranslations();
  const fajtaCimke = fajta === 'row' ? t('studio.editor.kindSor') : t('studio.editor.kindKartya');
  return (
    <span className="ml-auto flex shrink-0 gap-1">
      <IkonGomb cimke={t('studio.editor.itemMoveUp', { felirat, szam: i + 1, fajta: fajtaCimke })} disabled={i === 0 || zarva} title={zar} onClick={() => tar.elemMozgat(blokkId, ut, i, 'fel')}>
        ↑
      </IkonGomb>
      <IkonGomb cimke={t('studio.editor.itemMoveDown', { felirat, szam: i + 1, fajta: fajtaCimke })} disabled={i === darab - 1 || zarva} title={zar} onClick={() => tar.elemMozgat(blokkId, ut, i, 'le')}>
        ↓
      </IkonGomb>
      <IkonGomb
        cimke={t('studio.editor.itemDelete', { felirat, szam: i + 1, fajta: fajtaCimke })}
        rombolo
        // ⚠ Az utolsó kártya nem törölhető — a tár is elutasítaná (üres listából nincs klón).
        disabled={zarva || (fajta === 'card' && darab === 1)}
        title={zar ?? (fajta === 'card' && darab === 1 ? t('studio.editor.lastCardNotDeletable') : undefined)}
        onClick={() => tar.elemTorol(blokkId, ut, i)}
      >
        ×
      </IkonGomb>
    </span>
  );
}

/**
 * AZ AGENT-NÉZET FELSŐ SÁVJA — sticky, egy sor, lenyitható (`studio-preview-editing` 3.2).
 * Referencia: a referencia-implementáció `agent-felso-panel.tsx` — „alapból 1-2 sor csak".
 *
 * ⚠ ITT NINCS MENTÉS: a mentés és a közzététel az alsó, rögzített `MuveletSav`-é („fent
 * tájékozódás, lent életciklus" — a referencia 2026-09-15-i döntése, a „kétszer van a mentés
 * gomb" lelet után).
 */
function AgentFelsoSav({
  lap,
  pageName,
  pageAddress,
  locale,
  mentetlen,
  gep,
  blokkSzam,
  elonezetUrl,
  seoNyitva,
  valtNezet,
}: {
  lap: string;
  pageName: string | null;
  pageAddress: string;
  locale: Locale;
  mentetlen: boolean;
  gep: boolean;
  blokkSzam: number;
  /** A nyilvános lap — a „Teljes nézet" ezt nyitja a böngészőben. */
  elonezetUrl: string;
  /** `studio-ai-guide` 9.1: the SEO fields are shown instead of the preview. */
  seoNyitva: boolean;
  valtNezet: (n: 'elonezet' | 'seo') => void;
}) {
  const [nyitva, setNyitva] = useState(false);
  const t = useTranslations();
  const cel = (nyelv: string, mod: string) =>
    `${nyelv === routing.defaultLocale ? '' : `/${nyelv}`}/studio/?lap=${encodeURIComponent(lap)}&mod=${mod}`;
  // Every control of the bar is a `studio-button`: the same 40 px floor and focus ring as the other buttons (D4b).
  // They are quiet except the back control, which is framed so it reads as a button.
  const link = 'studio-button';
  return (
    <div className="sticky top-0 z-30 -mx-4 mb-2 border-b border-neutral-800 bg-neutral-950/95 px-4 py-1.5 text-xs backdrop-blur">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <a
          className={link}
          href={`${locale === routing.defaultLocale ? '' : `/${locale}`}/studio/?mod=agent`}
          aria-label={t('studio.chrome.backToStudioLabel')}
          title={t('studio.chrome.backToStudioLabel')}
        >
          <BackIcon />
          {t('studio.chrome.backToStudio')}
        </a>
        {pageName === null ? null : (
          <span className="font-semibold text-neutral-100" data-studio-content>{pageName}</span>
        )}
        <span className="font-mono text-neutral-500">{pageAddress}</span>
        <span className="flex gap-1">
          {routing.locales.map((l) =>
            l === locale ? (
              <span key={l} className="studio-jelveny">
                {l}
              </span>
            ) : (
              <a key={l} className={link} data-variant="quiet" href={cel(l, 'agent')}>
                {l}
              </a>
            ),
          )}
        </span>
        {mentetlen ? (
          <span className="studio-jelveny" data-jelveny="figyelem">{t('studio.editor.unsavedBadge')}</span>
        ) : null}
        {gep ? <span className="studio-jelveny">{t('studio.editor.machineTouched')}</span> : null}
        <span className="ml-auto flex items-center gap-3">
          <button
            type="button"
            className={link}
            data-variant="quiet"
            onClick={() => window.dispatchEvent(new Event(ELONEZET_FRISSITES))}
          >
            {t('studio.editor.refreshPreview')}
          </button>
          {/* `studio-ai-guide` 9.1: the SEO fields in the pane itself, without leaving the agent view */}
          <button
            type="button"
            className="studio-button"
            aria-pressed={seoNyitva}
            data-agent-seo-valto={seoNyitva ? 'elonezet' : 'seo'}
            onClick={() => valtNezet(seoNyitva ? 'elonezet' : 'seo')}
          >
            {seoNyitva ? t('studio.tabs.elonezet') : t('studio.tabs.seo')}
          </button>
          {/* ⚠ Tulajdonosi döntés 2026-09-25: a Teljes nézet a LAPOT nyitja a böngészőben (menüvel,
              ahogy a látogató látja), NEM a Studio teljes módját — Coworkön belül csak agent-nézet. */}
          <BongeszoLink className={link} variant="quiet" href={elonezetUrl}>
            {t('studio.editor.fullView')}
          </BongeszoLink>
          <button
            type="button"
            aria-expanded={nyitva}
            aria-label={nyitva ? t('studio.editor.topBarCollapse') : t('studio.editor.topBarExpand')}
            className="studio-button"
            data-variant="quiet"
            onClick={() => setNyitva((n) => !n)}
          >
            {nyitva ? '▴' : '▾'}
          </button>
        </span>
      </div>
      <div hidden={!nyitva} className="mt-1.5 space-y-0.5 text-neutral-500">
        <p>
          {t('studio.editor.agentSummary', { blokkSzam })}
        </p>
        <p>
          {t('studio.editor.agentStructureNote')}{' '}
          <BongeszoLink className={link} variant="quiet" href={cel(locale, 'teljes')}>
            {t('studio.editor.studioInBrowser')}
          </BongeszoLink>
        </p>
      </div>
    </div>
  );
}
