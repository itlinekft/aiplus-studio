'use client';

/**
 * A RÖGZÍTETT MŰVELET-SÁV — `studio-ui` 4.1, 4.2 · D7 · `page-draft-layer` 3.1–3.4, D5.
 *
 * KÉT TENGELY, KÉT GOMB-CSOPORT:
 *   DOKUMENTUM-VÁLTOZAT  Mentés (→ draft) · Publikálás… (draft → publikált) · Elvetés… (draft törlése)
 *   LAP-ÁLLAPOT          Élesítés · Elrejtés…
 *
 * ⚠ A FELIRATOK 2026-09-26 óta (tulajdonosi döntés): a korábbi „Közzététel” / „Láthatóvá tétel” /
 * „Visszavonás” félrevezető volt — a „közzétenni” a hétköznapi nyelvben épp a láthatóvá tételt
 * jelenti, a „Visszavonás” pedig Undo-nak olvasódik. A kód belső nevei (`kozzetesz`, `lathatova`,
 * `visszavon`) NEM változtak.
 *
 * A sáv a PANELEN KÍVÜL áll és a képernyő aljához tapad: panel-nézetben a mező-fa hosszan
 * görgethető, és egy a panel tetején ülő sáv pont akkor nem volna elérhető, amikor a szerkesztő a
 * lap végén dolgozik.
 *
 * ══════════════════════════════════════════════════════════════════════════
 * ⚠ AMI MEGERŐSÍTÉST KÉR, ÉS AMI NEM
 * ══════════════════════════════════════════════════════════════════════════
 * A Mentés és a Láthatóvá tétel NEM kér: visszafordíthatók, és a Mentés a látogatót el sem éri.
 * Egy mindenre rákérdező felület megtanítja a szerkesztőt átkattintani a kérdéseken.
 *
 *   • KÖZZÉTÉTEL — nem kérdés, hanem a VÁLTOZÁSLISTA: a gomb a listát nyitja, és a lista nélkül
 *     (betöltési hiba) a közzététel tiltva, a hiba név szerint.
 *   • ELVETÉS — munkát semmisít meg: megerősítés, ami kimondja, mi vész el.
 *   • VISSZAVONÁS — a lap eltűnik a nyilvános oldalról: megerősítés, ami kimondja, mi áll vissza.
 *
 * ⚠ A megerősítés a LAPON van, nem `window.confirm()`-ban: a natív dialógus nem tud mondatot
 * formálni arról, mi vész el, a beágyazott böngészők pedig a blokkoló dialógust nem mindig mutatják.
 */
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState, useTransition, type ButtonHTMLAttributes, type ReactNode } from 'react';

import type { MentesValasz, OverridableGate, ValtozasValasz } from '@/lib/studio/lap-mentes';
import type { AjtoTerv, DestruktivValasz } from '@/lib/studio/ajto';
import type { PageVersionKind } from '@/lib/studio/page-history';
import type { PageHistoryAnswer, PageVersionDiffAnswer } from '@/lib/studio/page-history-view';
import { routing } from '@/i18n/routing';
import PageHistoryDialog from './page-history-dialog';
import MegerositesKerdes from './megerosites-kerdes';
import TorlesParbeszed, { tervValaszbol } from './torles-parbeszed';

/**
 * A SZERKEZETI AUTO-MENTÉS BUKÁSÁNAK jelzése — `studio-preview-structure`.
 *
 * ⚠ Esemény, és nem prop: a bukás a `lap-szerkeszto.tsx` tár-burkolójában születik, a
 * megjelenítés viszont ITT lakik (`valasz`). Egy prop-lánc a tár `useMemo`-jába vezetne
 * vissza, és a burkolót a render-ciklushoz kötné.
 */
export const AUTO_MENTES_HIBA = 'studio:auto-mentes-hiba';
import { Porgo } from './toltes-jelzo';
import { MENU_JAVASLAT_KOD } from '@/lib/studio/elerhetoseg-szoveg';
import { TAB_KULCS, menuHelyUrl, postArchiveUrl } from '@/lib/studio/studio-tab';
import {
  ArchivalasIkon,
  BeallitasIkon,
  ElesitesIkon,
  ElrejtesIkon,
  ElvetesIkon,
  FigyelmeztetesIkon,
  HistoryIcon,
  MentesIkon,
  PublikalasIkon,
} from './muvelet-ikonok';
import {
  ALAP_GOMB_MEGJELENES,
  GOMB_MEGJELENESEK,
  irGombMegjelenes,
  olvasGombMegjelenes,
  type GombMegjelenes,
  type StudioNezet,
} from '@/lib/studio/gomb-megjelenes';
import { diffSorHely, ertekSzoveg, kiemeles, type DiffSor } from '@/lib/studio/lap-diff';
import { elsodlegesMuvelet } from '@/lib/studio/elsodleges-muvelet';
import { budapestWallToIso, dialogStartWall, formatScheduleTimeNeutral } from '@/lib/pages/schedule-time-format';
import {
  valtozatAllapot,
  type LapAllapot,
} from '@/lib/studio/lap-allapot';

export type MuveletSavProps = {
  lap: string;
  mentetlen: boolean;
  /** A mentetlen munka határáról szóló mondat (4.5). */
  mentetlenUzenet: string;
  /** Működik-e a helyi tárolás — ha nem, a mentetlen-jel erősebb (az újratöltés is elveszti). */
  tarolasMukodik?: boolean;
  /** A PUBLIKÁLT dokumentum állapota. */
  lapAllapot: LapAllapot;
  /** Mely nyelveken van mentett, nem közzétett draft. */
  draftNyelvek: readonly string[];
  ment: () => Promise<MentesValasz>;
  valtozasok: () => Promise<ValtozasValasz>;
  /** `publish-override`: `override` names the refusals the person chose to override (only from the changes list, below). */
  kozzetesz: (override?: readonly OverridableGate[]) => Promise<MentesValasz>;
  elvet: () => Promise<MentesValasz>;
  /** `scheduled-publish`: with `idopont` (an ISO time with its offset) the go-live happens at that time. */
  lathatova: (idopont?: string) => Promise<MentesValasz>;
  /** `scheduled-publish`: the go-live time (UTC) of an `utemezett` item, shown beside its state. */
  utemezettIdo?: string | null;
  /** the UTC time Claude planned (`?idopont=` on the Studio link), already checked; the dialog starts with it. */
  idopontAjanlat?: string | null;
  visszavon: () => Promise<MentesValasz>;
  /**
   * A LAP ARCHIVÁLÁSA — KÉTFÁZISÚ (`studio-destructive-ops` 6.2, 6.3).
   *
   * ⚠ UGYANAZ a végrehajtó, mint az ajtóé (`destruktivAjtonAction`): azonosító NÉLKÜL tervet ad
   * és NEM ír, azonosítóval alkalmaz. A gomb tehát nem egy második, „felületi" utat használ a
   * szerver-oldali mellett — két út az első elfelejtett kapujánál csúszik szét, és itt épp a
   * destruktív műveletnél csúszna.
   */
  archival: (tervAzonosito?: string) => Promise<DestruktivValasz>;
  /**
   * `door-reload-after-conflict`: after a `konfliktus` answer the notice offers the re-read from the server; it drops
   * the unsaved edit (the confirm says so). Absent: no button.
   */
  ujraolvas?: () => Promise<MentesValasz>;
  /** Melyik nézetben áll a sáv — a gomb-megjelenés nézetenként külön beállítás. */
  nezet?: StudioNezet;
  /**
   * `studio-agent-view-light` D5: whether this view offers saving (a page does; an article's body is written by
   * `cikk_blokk_ir`, so its view does not). The agent arrangement hides Mentés where it is not offered.
   */
  mentesVan?: boolean;
  /**
   * Whether the signed-in editor holds `content.publish`. Without it the publish-class buttons (publish, go-live,
   * schedule, discard, hide, archive) are shown disabled with the sentence that names who can do it; the server check
   * stays the decision. Absent: true (the caller did not say, so nothing is held back here).
   */
  publikalhat?: boolean;
  /** The language of the page the bar belongs to (the history lists that language's versions). Absent: the default one. */
  locale?: string;
  /**
   * `studio-ui-gaps` D2: the editor holds unsaved work (unsaved edits, a pending local draft offer or a stored local
   * draft), so a restore, which reloads the page, would drop it: the history's restore button is held.
   */
  restoreBlocked?: boolean;
  /**
   * `studio-ui-gaps` D4: the page's earlier versions, the three actions bound by the editor (`restore` is already
   * wrapped in the editor's open-page path). Absent: no „Korábbi változatok…” entry (the article view has none).
   */
  history?: {
    list: (page: number) => Promise<PageHistoryAnswer>;
    diff: (oid: string, kind: PageVersionKind) => Promise<PageVersionDiffAnswer>;
    restore: (oid: string, kind: PageVersionKind) => Promise<MentesValasz>;
  };
};

/** A böngésző tárolója, ha elérhető — a puszta hozzáférés is dobhat (privát ablak). */
function helyiTarolo(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

type Nyitott = null | 'kozzetetel' | 'elvetes' | 'visszavonas' | 'torles' | 'idozites' | 'valtozatok';

/** Which action is running — a code, never text; the label is resolved at render time. */
type Muvelet = 'save' | 'publish' | 'goLive' | 'schedule' | 'discard' | 'hide' | 'archive' | 'reload' | 'restore';

const MUVELET_KULCS = {
  save: 'studio.actionBar.save',
  publish: 'studio.actionBar.publishing',
  goLive: 'studio.actionBar.goLive',
  schedule: 'studio.actionBar.scheduling',
  discard: 'studio.actionBar.discarding',
  hide: 'studio.actionBar.hiding',
  archive: 'studio.actionBar.archiving',
  reload: 'studio.actionBar.reloading',
  restore: 'studio.pageHistory.restoring',
} as const satisfies Record<Muvelet, string>;

/** The page state / version state / button look codes -> the catalogue key of their label. */
const LAP_ALLAPOT_KULCS = {
  el: 'studio.actionBar.pageStateLive',
  'nem-el': 'studio.actionBar.pageStateNotLive',
  utemezett: 'studio.actionBar.pageStateScheduled',
  'nincs-publikalt': 'studio.actionBar.pageStateNoPublished',
} as const satisfies Record<LapAllapot, string>;
const VALTOZAT_KULCS = {
  mentetlen: 'studio.actionBar.versionUnsaved',
  'mentett-nem-kozzetett': 'studio.actionBar.versionSavedNotPublished',
  kozzetett: 'studio.actionBar.versionPublished',
} as const satisfies Record<ReturnType<typeof valtozatAllapot>, string>;
/**
 * „publikált” beside „nem él” read as a contradiction (a new hidden article: Claude said hidden, the bar said published).
 * The saved version of a page or article that is not live is named for what the person sees: saved, hidden.
 */
function versionLabelKey(
  valtozat: ReturnType<typeof valtozatAllapot>,
  lapAllapot: LapAllapot,
): (typeof VALTOZAT_KULCS)[keyof typeof VALTOZAT_KULCS] | 'studio.actionBar.versionSavedHidden' {
  return valtozat === 'kozzetett' && lapAllapot === 'nem-el' ? 'studio.actionBar.versionSavedHidden' : VALTOZAT_KULCS[valtozat];
}
const GOMB_MEGJELENES_KULCS = {
  'ikon-szoveg': 'studio.actionBar.lookIconText',
  ikon: 'studio.actionBar.lookIcon',
  szoveg: 'studio.actionBar.lookText',
} as const satisfies Record<GombMegjelenes, string>;

/*
 * A VÁLTOZÁSLISTA SORA, `git diff` módjára (tulajdonosi kérés, 2026-09-25): ami KIKERÜL, az
 * márkapiros (`accent`) `−` sor, ami BEKERÜL, az zöld (`success`) `+` sor, és a sor belsejében a
 * ténylegesen változott szavak erősebb háttérrel. ⚠ A szín nem az egyetlen jel: a `−`/`+` jel és
 * az áthúzás a színtévesztőnek is megmondja, melyik a régi (a piros–zöld a férfiak ~8%-ának egy).
 */
const TOROLT = 'border-l-2 border-accent bg-accent/10 text-accent';
const BEKERULT = 'border-l-2 border-success bg-success/10 text-success';

function Sor({ jel, osztaly, children }: { jel: '−' | '+' | '↕'; osztaly: string; children: React.ReactNode }) {
  return (
    <div className={`flex gap-2 whitespace-pre-wrap break-words px-2 py-0.5 font-mono text-xs ${osztaly}`}>
      <span aria-hidden className="select-none font-bold">
        {jel}
      </span>
      <span>{children}</span>
    </div>
  );
}

function DiffSorNezet({ sor }: { sor: DiffSor }) {
  const t = useTranslations();
  const rov = (v: unknown) => {
    const szoveg = ertekSzoveg(v);
    return szoveg.length > 160 ? `${szoveg.slice(0, 157)}…` : szoveg;
  };
  let torzs: React.ReactNode;
  switch (sor.fajta) {
    case 'mezo': {
      const k = kiemeles(sor.regi, sor.uj);
      torzs = (
        <>
          <Sor jel="−" osztaly={TOROLT}>
            <span className="opacity-70">{k.elotag}</span>
            <del className="rounded-sm bg-accent/35 px-0.5 text-neutral-50">{k.regi || '∅'}</del>
            <span className="opacity-70">{k.utotag}</span>
          </Sor>
          <Sor jel="+" osztaly={BEKERULT}>
            <span className="opacity-70">{k.elotag}</span>
            <ins className="rounded-sm bg-success/35 px-0.5 text-neutral-50 no-underline">{k.uj || '∅'}</ins>
            <span className="opacity-70">{k.utotag}</span>
          </Sor>
        </>
      );
      break;
    }
    case 'blokk-torolt':
      torzs = <Sor jel="−" osztaly={TOROLT}>{t('studio.actionBar.diffDeletedBlock', { value: rov(sor.regi) })}</Sor>;
      break;
    case 'elem-torolt':
      torzs = <Sor jel="−" osztaly={TOROLT}>{t('studio.actionBar.diffDeletedItem', { value: rov(sor.regi) })}</Sor>;
      break;
    case 'blokk-uj':
      torzs = <Sor jel="+" osztaly={BEKERULT}>{t('studio.actionBar.diffNewBlock', { value: rov(sor.uj) })}</Sor>;
      break;
    case 'elem-uj':
      torzs = <Sor jel="+" osztaly={BEKERULT}>{t('studio.actionBar.diffNewItem', { value: rov(sor.uj) })}</Sor>;
      break;
    case 'uj-lap':
      torzs = <Sor jel="+" osztaly={BEKERULT}>{t('studio.actionBar.diffNewPage')}</Sor>;
      break;
    case 'sorrend':
      torzs = (
        <Sor jel="↕" osztaly="border-l-2 border-neutral-500 bg-neutral-800 text-neutral-200">
          {t('studio.actionBar.diffReordered', { from: ertekSzoveg(sor.regi), to: ertekSzoveg(sor.uj) })}
        </Sor>
      );
      break;
  }
  return (
    <li data-diff-fajta={sor.fajta}>
      <p className="mb-0.5 text-xs text-neutral-500">{diffSorHely(sor, (key, vars) => (t as unknown as (k: string, v?: Record<string, string | number>) => string)(key, vars))}</p>
      {torzs}
    </li>
  );
}

// The look is the shared `studio-button` role class (`agent-tema.css`); the variants set the colour only.
const GOMB = 'studio-button';

/** A sáv fölé lebegő panel alapja: TÖMÖR háttér (a lap fölött olvasható), árnyék, kattintható. */
const LEBEGO = 'pointer-events-auto border bg-neutral-950 p-3 text-xs shadow-lg shadow-black/60';

/**
 * Egy sáv-gomb, a választott megjelenéssel (ikon és szöveg · csak ikon · csak szöveg).
 *
 * ⚠ A hozzáférhető NÉV mindhárom módban a felirat: csak-ikon módban az `aria-label` viszi,
 * és a `title` mutatja rámutatásra (ha a hívó nem adott saját magyarázatot). Az e2e erre a
 * névre keres (`'Közzététel…'`), tehát a mód nem változtathatja meg.
 */
function SavGomb({
  szoveg,
  ikon,
  megjelenes,
  porog,
  title,
  jel,
  className,
  ...gomb
}: {
  szoveg: string;
  ikon: ReactNode;
  megjelenes: GombMegjelenes;
  porog: boolean;
  /** Abszolút pozicionált jelzés a gomb sarkán (pl. mentetlen munka) — a méretét nem változtatja. */
  jel?: ReactNode;
} & Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children' | 'type'>) {
  const csakIkon = megjelenes === 'ikon';
  return (
    <button
      type="button"
      {...gomb}
      className={`relative ${className ?? ''}`}
      title={title ?? (csakIkon ? szoveg : undefined)}
      aria-label={csakIkon ? szoveg : undefined}
    >
      <span className="inline-flex items-center gap-1.5">
        {porog ? <Porgo /> : megjelenes === 'szoveg' ? null : ikon}
        {csakIkon ? null : szoveg}
      </span>
      {jel}
    </button>
  );
}

export default function MuveletSav({
  lap,
  mentetlen,
  mentetlenUzenet,
  tarolasMukodik = true,
  lapAllapot,
  draftNyelvek,
  ment,
  valtozasok,
  kozzetesz: kozzeteszRaw,
  elvet,
  lathatova,
  utemezettIdo = null,
  idopontAjanlat = null,
  visszavon,
  archival,
  ujraolvas,
  nezet = 'szerkeszto',
  mentesVan = true,
  publikalhat = true,
  locale,
  restoreBlocked = false,
  history,
}: MuveletSavProps) {
  const t = useTranslations();
  /** No `content.publish`: the publish-class buttons are held, and their title names who can do it. */
  const jogNelkul = !publikalhat;
  const jogCim = jogNelkul ? t('studio.actionBar.needsPublishRight') : undefined;
  /** `door-reload-after-conflict`: the confirm step of „Újratöltés a szerverről” is open. */
  const [ujraKerdes, setUjraKerdes] = useState(false);
  const [fut, indit] = useTransition();
  const [valasz, setValasz] = useState<MentesValasz | null>(null);
  const [nyitott, setNyitott] = useState<Nyitott>(null);
  const [lista, setLista] = useState<ValtozasValasz | null>(null);
  /** Az archiválás TERV-fázisa: a szerver figyelmeztetése és hatóköre — vagy a terv-kérés hibája. */
  const [torlesTerv, setTorlesTerv] = useState<AjtoTerv | null>(null);
  const [torlesHiba, setTorlesHiba] = useState<string | null>(null);
  /** Melyik művelet fut — a gombja pörög, és a sáv kimondja (tulajdonosi kérés, 2026-09-25). */
  const [mi, setMi] = useState<Muvelet | null>(null);
  /*
   * `publish-override`: a placeholder or privacy-link refusal may be overridden by the PERSON. The changes
   * list offers it only after the same refusal came back a second time, behind an acknowledgement checkbox, and never
   * in the agent view. The publish still starts only from the changes list (the one Publish button).
   */
  const [refusals, setRefusals] = useState<Partial<Record<OverridableGate, number>>>({});
  const [overridden, setOverridden] = useState<OverridableGate[]>([]);
  const [offerGate, setOfferGate] = useState<OverridableGate | null>(null);
  const [ack, setAck] = useState(false);
  const overriding = ack && offerGate !== null && nezet !== 'agent';
  const kozzetesz = async (): Promise<MentesValasz> => {
    const override = overriding ? [...overridden.filter((g) => g !== offerGate), offerGate] : overridden;
    if (overriding) setOverridden(override);
    const v = await kozzeteszRaw(override);
    setAck(false);
    if (v.ok) {
      setRefusals({});
      setOverridden([]);
      setOfferGate(null);
    } else if ('overridable' in v) {
      const gate = v.overridable;
      const n = (refusals[gate] ?? 0) + 1;
      setRefusals((c) => ({ ...c, [gate]: n }));
      setOfferGate(n >= 2 ? gate : null);
    }
    return v;
  };

  /*
   * ⚠⚠ A SZERKEZETI AUTO-MENTÉS BUKÁSA IDE JÖN KI — `studio-preview-structure`.
   *
   * A szerkezeti művelet fékezve magától ment (`lap-szerkeszto.tsx`). Az a hívás NEM a
   * `futtat`-on megy, tehát a bukása enélkül SEMMIT nem mutatna: a keret nem tölt újra (a
   * `jelez` csak sikerre tölt), hibajel sincs — a szerkesztő azt hinné, hogy a művinden
   * rendben van, holott a munkája NINCS elmentve. Ez pontosan az a néma degradáció, amit a
   * `set-code-quality.md` tilt, és amiért ez az egész change megépült, csak visszafelé.
   *
   * ⚠ Csak a BUKÁST jelezzük. A siker látszik magától (a keret újratölt), és egy „Kész."
   * minden blokk-mozgatás után zaj volna.
   */
  useEffect(() => {
    const fogad = (e: Event) => {
      const v = (e as CustomEvent<{ valasz?: MentesValasz }>).detail?.valasz;
      if (v !== undefined && !v.ok) setValasz(v);
    };
    window.addEventListener(AUTO_MENTES_HIBA, fogad);
    return () => window.removeEventListener(AUTO_MENTES_HIBA, fogad);
  }, []);

  /*
   * ⚠ A SIKER-ÜZENET 8 mp után magától eltűnik (a sáv fölött lebeg, nem kell eltakarítani);
   * a HIBA marad, amíg a szerkesztő be nem zárja — egy eltűnő hibaüzenet a néma bukás rokona.
   */
  useEffect(() => {
    if (valasz === null || !valasz.ok) return;
    const t = window.setTimeout(() => setValasz(null), 8000);
    return () => window.clearTimeout(t);
  }, [valasz]);

  const futtat = (fn: () => Promise<MentesValasz>, felirat: Muvelet) => {
    setNyitott(null);
    setMi(felirat);
    indit(async () => {
      setValasz(await fn());
      setMi(null);
    });
  };
  /**
   * ÉLESÍTÉS — `publish-menu-placement` D5: ha a lapnak nincs helye a menüben, a szerver `menu_hely_kell`-t
   * ad. A TELJES nézetben a Studio a Menü panelre vált, A LAPRA CÉLOZVA — ott választ helyet (vagy
   * kampány-kivételt), és onnan élesít. ⚠ Az AGENT-nézetben (Cowork) NEM: ott Menü fül nincs (mérve
   * 2026-10-04, e2e: a célzó URL egy fül nélküli panelre vitt), és a hely kérdése az agenté — az
   * `AskUserQuestion`-nel kérdez (D6). Itt a buborék mondja ki a nevesített hibát.
   */
  /** `scheduled-publish`: the „Időzítve…” field, a Budapest wall time (`datetime-local`). */
  const [idoMezo, setIdoMezo] = useState('');
  const idozitesNyit = () => {
    setIdoMezo(dialogStartWall(utemezettIdo, idopontAjanlat));
    setNyitott('idozites');
  };
  const idozit = async (): Promise<MentesValasz> => {
    const idopont = budapestWallToIso(idoMezo);
    if (idopont === null) return { ok: false, hiba: 'rossz_argumentum', uzenet: t('studio.schedule.rossz_argumentum') };
    // The same menu gate as the plain go-live (`elesit`, below): an unplaced page switches to the Menu panel.
    const v = await lathatova(idopont);
    if (!v.ok && v.hiba === 'menu_hely_kell' && nezet !== 'agent') {
      window.location.assign(menuHelyUrl(window.location.href, lap));
    }
    return v;
  };
  const elesit = async (): Promise<MentesValasz> => {
    const v = await lathatova();
    if (!v.ok && v.hiba === 'menu_hely_kell' && nezet !== 'agent') {
      window.location.assign(menuHelyUrl(window.location.href, lap));
    }
    return v;
  };
  const felirat = (nev: Muvelet, szoveg: string) =>
    fut && mi === nev ? (
      <span className="inline-flex items-center gap-1.5">
        <Porgo /> {szoveg}
      </span>
    ) : (
      szoveg
    );

  /*
   * A GOMB-MEGJELENÉS (fogaskerék). ⚠ Az első render az ALAPPAL fut, a tárolt választás
   * effektben jön: a szerveren nincs `localStorage`, és egy eltérő első render hidratálási hiba.
   */
  const [megjelenes, setMegjelenes] = useState<GombMegjelenes>(ALAP_GOMB_MEGJELENES);
  const [beallitasNyitva, setBeallitasNyitva] = useState(false);
  /** A mentetlen-munka magyarázata lebeg-e (rámutatás, fókusz vagy kattintás). */
  const [sugo, setSugo] = useState(false);
  const beallitasRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    setMegjelenes(olvasGombMegjelenes(helyiTarolo(), nezet));
  }, [nezet]);
  useEffect(() => {
    if (!beallitasNyitva) return;
    const kattint = (e: MouseEvent) => {
      if (!beallitasRef.current?.contains(e.target as Node)) setBeallitasNyitva(false);
    };
    const billentyu = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setBeallitasNyitva(false);
    };
    document.addEventListener('mousedown', kattint);
    document.addEventListener('keydown', billentyu);
    return () => {
      document.removeEventListener('mousedown', kattint);
      document.removeEventListener('keydown', billentyu);
    };
  }, [beallitasNyitva]);
  /*
   * `studio-agent-view-light` D5 — „Továbbiak”: the agent view's popover for the rare and destructive steps. It closes
   * on Escape, an outside click, and when one of its buttons opens a confirmation.
   */
  const [tovabbiNyitva, setTovabbiNyitva] = useState(false);
  const tovabbiRef = useRef<HTMLDivElement>(null);
  const tovabbiGombRef = useRef<HTMLButtonElement>(null);
  const tovabbiListaRef = useRef<HTMLDivElement>(null);
  /** SM-7: the opening click came from the keyboard (Enter or Space give a click with `detail === 0`). */
  const tovabbiByKeyboard = useRef(false);
  /** The list's enabled buttons, in order (the focus targets of the open, and of the arrow keys). */
  const tovabbiGombok = (): HTMLElement[] =>
    Array.from(
      tovabbiListaRef.current?.querySelectorAll<HTMLElement>('button:not([disabled]):not([aria-disabled="true"])') ?? [],
    );
  useEffect(() => {
    if (!tovabbiNyitva || !tovabbiByKeyboard.current) return;
    tovabbiByKeyboard.current = false;
    tovabbiGombok()[0]?.focus();
  }, [tovabbiNyitva]);
  useEffect(() => {
    if (!tovabbiNyitva) return;
    const kattint = (e: MouseEvent) => {
      if (!tovabbiRef.current?.contains(e.target as Node)) setTovabbiNyitva(false);
    };
    const billentyu = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      // Focus inside the list would fall to the body when the list hides: it goes back to the trigger.
      if (tovabbiRef.current?.contains(document.activeElement)) tovabbiGombRef.current?.focus();
      setTovabbiNyitva(false);
    };
    document.addEventListener('mousedown', kattint);
    document.addEventListener('keydown', billentyu);
    return () => {
      document.removeEventListener('mousedown', kattint);
      document.removeEventListener('keydown', billentyu);
    };
  }, [tovabbiNyitva]);
  useEffect(() => {
    if (nyitott !== null) setTovabbiNyitva(false);
  }, [nyitott]);
  const valaszt = (m: GombMegjelenes) => {
    setMegjelenes(m);
    irGombMegjelenes(helyiTarolo(), nezet, m);
  };


  const draftVan = draftNyelvek.length > 0;
  // `golive-waits-for-draft`: while a draft waits, Élesítés and Időzítve… are held and the bar leads to Publikálás….
  const goLiveTitle = draftVan ? t('studio.actionBar.draftWaitsTitle') : undefined;
  const valtozat = valtozatAllapot({ mentetlen, draftVan });
  /** `studio-agent-view-light` D5: the one recommended step of the agent arrangement (none in the full view). */
  const agent = nezet === 'agent';
  const elso = agent ? elsodlegesMuvelet({ mentetlen, draftVan, lapAllapot, mentesVan }) : null;
  const agentOsztaly = (m: 'ment' | 'kozzetesz' | 'lathatova') =>
    elso === m ? `${GOMB} studio-elsodleges` : GOMB;

  /*
   * A TÖRLÉS (ARCHIVÁLÁS) ELSŐ FÁZISA — a párbeszéd MEGNYITÁSA már szerver-hívás.
   *
   * ⚠ Ez szándékos, l. a `torles-parbeszed.tsx` fejlécét: terv nélkül nincs mit megerősíteni, és
   * egy előre kitalált szöveggel megnyitott párbeszéd épp azt a megerősítést venné el, ami a
   * művelet értelme. A hívás NEM ír — a tár feje sem mozdul (3.3 selftest).
   */
  const torlesNyit = () => {
    setNyitott('torles');
    setTorlesTerv(null);
    setTorlesHiba(null);
    indit(async () => {
      const { terv, hiba } = tervValaszbol(await archival(), t);
      setTorlesTerv(terv);
      setTorlesHiba(hiba);
    });
  };

  /**
   * A MÁSODIK FÁZIS — a kapott azonosítóval.
   *
   * ⚠ Az ELAVULT tervet NEM nyeljük el sikerként, és NEM csukjuk be a párbeszédet: a szerver ÚJ
   * tervet ad, és azt kell újra elolvasni. Egy csendben újra-próbálkozó felület pontosan azt
   * archiválná, amit a szerkesztő már nem látott.
   */
  const torlesMegerosit = (tervAzonosito: string) => {
    setMi('archive');
    indit(async () => {
      const v = await archival(tervAzonosito);
      setMi(null);
      if (!v.ok) {
        setValasz({ ok: false, hiba: v.hiba, uzenet: v.uzenet });
        setNyitott(null);
        return;
      }
      if (v.fazis === 'elavult') {
        setTorlesTerv(v.terv);
        setTorlesHiba(null);
        setValasz({ ok: false, hiba: 'konfliktus', uzenet: v.uzenet });
        return;
      }
      if (v.fazis !== 'alkalmazva') {
        // ⚠ TERV a MÁSODIK hívásra: az azonosítót nem fogadta el a szerver. Ezt KIMONDJUK, nem
        // csukjuk be a párbeszédet — különben úgy látszana, hogy archiváltunk, holott nem.
        setTorlesTerv(v.terv);
        setValasz({
          ok: false,
          hiba: 'nem_tamogatott',
          uzenet: t('studio.actionBar.archivePlanChanged'),
        });
        return;
      }
      setValasz({ ok: true, uzenet: v.uzenet, verzio: v.verzio });
      setNyitott(null);
      window.location.assign(postArchiveUrl(window.location.href, nezet));
    });
  };

  const kozzetetelNyit = () => {
    setNyitott('kozzetetel');
    setLista(null);
    indit(async () => {
      setLista(await valtozasok());
    });
  };

  return (
    <div
      className="sticky bottom-0 z-10 border-t border-neutral-800 bg-neutral-950/95 backdrop-blur"
      style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}
    >
      {/* ⚠ A KÉT TENGELY, külön jelzőként (3.2, 3.4). Az élő lap drafttal: „él" ÉS „mentett, nem közzétett". */}
      {lapAllapot === 'utemezett' && draftVan ? (
        // `golive-waits-for-draft`: its own line, so it is never cut: the time puts out the published version
        <p className="px-3 pt-2 text-xs text-amber-200" data-schedule-shows-published="">
          {t('studio.actionBar.scheduleShowsPublished')}
        </p>
      ) : null}
      {/* ⚠ EGY SOR, TÖRÉS NÉLKÜL: a hosszabb állapot-szöveg sem tolhatja le a gombokat — ami nem fér, levágódik. */}
      <p className="flex items-center gap-x-4 overflow-hidden whitespace-nowrap px-3 pt-2 text-xs text-neutral-400" data-muvelet-allapot>
        {/* `studio-agent-view-light` D5: in the agent view each axis is a badge, on the same one row. */}
        <span className={agent ? 'studio-jelveny' : undefined} data-jelveny={agent ? (lapAllapot === 'el' ? 'ok' : undefined) : undefined}>
          {t('studio.actionBar.pageLabel')}{' '}
          <strong className="text-neutral-100" data-lap-allapot={lapAllapot}>{t(LAP_ALLAPOT_KULCS[lapAllapot])}</strong>
          {lapAllapot === 'utemezett' && utemezettIdo ? (
            <span className="ml-1 text-neutral-300" data-utemezett-ido={utemezettIdo}>
              {t('studio.actionBar.scheduledAt', { ido: formatScheduleTimeNeutral(utemezettIdo) })}
            </span>
          ) : null}
        </span>
        <span
          className={agent ? 'studio-jelveny' : undefined}
          data-jelveny={agent ? (valtozat === 'kozzetett' ? 'ok' : 'figyelem') : undefined}
        >
          {t('studio.actionBar.versionLabel')}{' '}
          <strong className="text-neutral-100" data-valtozat-allapot={valtozat}>
            {t(versionLabelKey(valtozat, lapAllapot))}
          </strong>
          {draftVan ? <span className="text-neutral-500">{t('studio.actionBar.draftLanguages', { languages: draftNyelvek.join(', ') })}</span> : null}
        </span>
        {/*
          ⚠ 4.5 — a mentetlen munka határa. NEM saját sor (tulajdonosi kérés 2026-09-27: a szöveg
          nem tolhatja el a gombokat): figyelmeztető ikon, a mondat rámutatásra / fókuszra LEBEG.
        */}
        {mentetlen ? (
          <span className="inline-flex shrink-0">
            <button
              type="button"
              aria-describedby="mentetlen-magyarazat"
              aria-label={t('studio.actionBar.unsavedAria')}
              aria-expanded={sugo}
              data-mentetlen-jel=""
              onMouseEnter={() => setSugo(true)}
              onMouseLeave={() => setSugo(false)}
              onFocus={() => setSugo(true)}
              onBlur={() => setSugo(false)}
              onClick={() => setSugo((v) => !v)}
              className={`rounded p-0.5 ${tarolasMukodik ? 'text-amber-300/80' : 'text-amber-400'} hover:text-amber-200`}
            >
              <FigyelmeztetesIkon />
            </button>
          </span>
        ) : null}
      </p>

      {/*
        ⚠ A LEBEGŐ RÉTEG — tulajdonosi kérés 2026-09-27: szöveg és figyelmeztetés NEM tolhatja el a
        gombokat. Az üzenet, a futás-jelzés és a három megerősítés a sáv FÖLÉ lebeg (`bottom-full`),
        nem a sávba ékelődik: a gombok helye a kattintás előtt és után ugyanaz.
      */}
      <div className="pointer-events-none absolute inset-x-0 bottom-full flex flex-col gap-2 px-3 pb-2" data-lebego-reteg>
        {mentetlen ? (
          /* ⚠ MINDIG a DOM-ban (az `aria-describedby` célja), csak LÁTHATÓSÁGA vált — helyet nem foglal. */
          <p
            id="mentetlen-magyarazat"
            role="tooltip"
            hidden={!sugo}
            className={`${LEBEGO} border-amber-500/70 text-amber-100`}
            data-mentetlen-magyarazat
          >
            {mentetlenUzenet}
          </p>
        ) : null}
        {fut ? (
          <p role="status" className={`${LEBEGO} flex items-center gap-2 border-neutral-600 text-neutral-200`} data-muvelet-fut>
            <Porgo /> {t('studio.actionBar.running', { action: t(mi === null ? 'studio.actionBar.loading' : MUVELET_KULCS[mi]) })}
          </p>
        ) : valasz === null ? null : (
          <p
            role="status"
            className={`${LEBEGO} flex items-start gap-2 ${
              valasz.ok ? 'border-neutral-600 text-neutral-200' : 'border-amber-500 text-amber-200'
            }`}
          >
            <span className="flex-1">
              {valasz.ok ? (valasz.uzenet ?? t('studio.actionBar.done')) : t('studio.actionBar.errorLine', { error: valasz.hiba, message: valasz.uzenet })}
              {/* `reachability-notice` 3.2: a figyelmeztetés a Menü panelre vezet — a buborékon BELÜL, eltolódás nélkül. */}
              {valasz.ok && valasz.uzenet?.includes(t(MENU_JAVASLAT_KOD).trim()) ? (
                <>
                  {' '}
                  <a
                    href={`?${TAB_KULCS}=menu`}
                    className="underline"
                    data-menu-javaslat
                    onClick={(e) => {
                      // ⚠ A többi paraméter MARAD (`mod=agent`, `lap=`): a sima `?tab=menu` a teljes nézetbe dobna.
                      e.preventDefault();
                      const u = new URL(window.location.href);
                      u.searchParams.set(TAB_KULCS, 'menu');
                      window.location.assign(u.toString());
                    }}
                  >
                    {t('studio.actionBar.openMenu')}
                  </a>
                </>
              ) : null}
              {!valasz.ok && valasz.hiba === 'konfliktus' && ujraolvas ? (
                ujraKerdes ? (
                  <span className="mt-1 block" data-ujraolvas-kerdes>
                    {t('studio.actionBar.reloadQuestion')}{' '}
                    <button
                      type="button"
                      className="underline"
                      data-ujraolvas-igen
                      onClick={() => {
                        setUjraKerdes(false);
                        setMi('reload');
                        indit(async () => {
                          const v = await ujraolvas();
                          setMi(null);
                          setValasz(v.ok ? { ok: true, uzenet: v.uzenet } : { ok: false, hiba: v.hiba, uzenet: v.uzenet });
                        });
                      }}
                    >
                      {t('studio.actionBar.reloadYes')}
                    </button>{' '}
                    <button type="button" className="underline" onClick={() => setUjraKerdes(false)}>
                      {t('studio.actionBar.reloadNo')}
                    </button>
                  </span>
                ) : (
                  <>
                    {' '}
                    <button type="button" className="underline" data-ujraolvas onClick={() => setUjraKerdes(true)}>
                      {t('studio.actionBar.reloadLink')}
                    </button>
                  </>
                )
              ) : null}
            </span>
            <button
              type="button"
              aria-label={t('studio.actionBar.closeMessage')}
              className="studio-button -my-0.5" data-variant="quiet"
              onClick={() => setValasz(null)}
            >
              ×
            </button>
          </p>
        )}

        {nyitott === 'kozzetetel' ? (
          <div className={`${LEBEGO} border-neutral-600`} data-valtozaslista>
            <p className="font-semibold">{t('studio.actionBar.publishTitle', { page: lap })}</p>
            {lista === null ? (
              <p className="mt-2 text-neutral-400">{t('studio.actionBar.changesLoading')}</p>
            ) : !lista.ok ? (
              /* ⚠ Lista nélkül NINCS közzététel: a hiba név szerint, a gomb tiltva (3.3). */
              <p className="mt-2 border-l-2 border-amber-500 pl-2 text-amber-200">
                {t('studio.actionBar.changesFailed', { error: lista.hiba, message: lista.uzenet })}
              </p>
            ) : lista.sorok.length === 0 ? (
              <p className="mt-2 text-neutral-300">
                {t('studio.actionBar.noDifference')}
              </p>
            ) : (
              <ul className="mt-2 max-h-72 space-y-2 overflow-auto">
                {lista.sorok.map((s, i) => (
                  <DiffSorNezet key={i} sor={s} />
                ))}
              </ul>
            )}
            {mentetlen ? (
              <p className="mt-2 text-amber-200">{t('studio.actionBar.unsavedWarning')}</p>
            ) : null}
            {offerGate !== null && nezet !== 'agent' ? (
              <label className="mt-3 flex items-start gap-2 text-amber-200" data-publish-override={offerGate}>
                <input type="checkbox" checked={ack} onChange={(e) => setAck(e.target.checked)} className="mt-1" />
                <span>
                  {offerGate === 'privacy'
                    ? t('studio.actionBar.ackPrivacy')
                    : t('studio.actionBar.ackPlaceholder')}
                </span>
              </label>
            ) : null}
            <div className="mt-3 flex gap-2">
              <button
                type="button"
                disabled={fut || mentetlen || lista === null || !lista.ok}
                className="studio-button" data-variant="publish"
                onClick={() => futtat(kozzetesz, 'publish')}
              >
                {felirat('publish', overriding ? t('studio.actionBar.publishAnyway') : t('studio.actionBar.publishConfirm'))}
              </button>
              <button type="button" className="studio-button" data-variant="quiet" onClick={() => setNyitott(null)}>
                {t('studio.actionBar.cancel')}
              </button>
            </div>
          </div>
        ) : null}

        {nyitott === 'elvetes' ? (
          <div className={`${LEBEGO} border-red-500/60 text-red-100`} data-elvetes-megerosites>
            <MegerositesKerdes>{t('studio.actionBar.discardTitle', { page: lap })}</MegerositesKerdes>
            <ul className="mt-2 list-disc space-y-1 pl-4">
              <li>{t('studio.actionBar.discardLose', { languages: draftNyelvek.join(', ') })}</li>
              <li>{t('studio.actionBar.discardRestore')}</li>
            </ul>
            <div className="mt-3 flex gap-2">
              <button
                type="button"
                className="studio-button" data-variant="danger"
                onClick={() => futtat(elvet, 'discard')}
              >
                {t('studio.actionBar.discardYes')}
              </button>
              <button type="button" className="studio-button" data-variant="quiet" onClick={() => setNyitott(null)}>
                {t('studio.actionBar.cancel')}
              </button>
            </div>
          </div>
        ) : null}

        {nyitott === 'visszavonas' ? (
          <div className={`${LEBEGO} border-red-500/60 text-red-100`}>
            <MegerositesKerdes>{t('studio.actionBar.hideTitle', { page: lap })}</MegerositesKerdes>
            {/* ⚠ A megerősítés KIMONDJA, mi vész el és mi áll vissza helyette. */}
            <ul className="mt-2 list-disc space-y-1 pl-4">
              {lapAllapot === 'utemezett' ? (
                // `scheduled-publish`: a scheduled item is not live yet, so hiding it only takes the time back.
                <li>{t('studio.actionBar.hideScheduled')}</li>
              ) : (
                <>
                  <li>{t('studio.actionBar.hideGone')}</li>
                  <li>{t('studio.actionBar.hideLinks')}</li>
                </>
              )}
              <li>{t('studio.actionBar.hideKept')}</li>
            </ul>
            <div className="mt-3 flex gap-2">
              <button
                type="button"
                className="studio-button" data-variant="danger"
                onClick={() => futtat(visszavon, 'hide')}
              >
                {t('studio.actionBar.hideYes')}
              </button>
              <button type="button" className="studio-button" data-variant="quiet" onClick={() => setNyitott(null)}>
                {t('studio.actionBar.cancel')}
              </button>
            </div>
          </div>
        ) : null}

        {nyitott === 'idozites' ? (
          <div className={`${LEBEGO} border-neutral-500 text-neutral-100`} data-idozites-parbeszed="">
            <p className="font-semibold">{t('studio.actionBar.scheduleTitle', { page: lap })}</p>
            <label className="mt-2 block text-neutral-300">
              {t('studio.actionBar.scheduleField')}
              <input
                type="datetime-local"
                className="studio-field mt-1 block"
                value={idoMezo}
                onChange={(e) => setIdoMezo(e.target.value)}
                data-idozites-mezo=""
              />
            </label>
            <ul className="mt-2 list-disc space-y-1 pl-4">
              <li>{t('studio.actionBar.scheduleHidden')}</li>
              <li>{t('studio.actionBar.scheduleUndo')}</li>
            </ul>
            <div className="mt-3 flex gap-2">
              <button
                type="button"
                className="studio-button" data-variant="primary"
                disabled={idoMezo === ''}
                data-idozites-igen=""
                onClick={() => futtat(idozit, 'schedule')}
              >
                {t('studio.actionBar.scheduleYes')}
              </button>
              <button type="button" className="studio-button" data-variant="quiet" onClick={() => setNyitott(null)}>
                {t('studio.actionBar.cancel')}
              </button>
            </div>
          </div>
        ) : null}

        {nyitott === 'torles' ? (
          <TorlesParbeszed
            lap={lap}
            terv={torlesTerv}
            hiba={torlesHiba}
            fut={fut}
            megerosit={torlesMegerosit}
            megse={() => setNyitott(null)}
            osztaly={`${LEBEGO} border-red-500/60 text-red-100`}
            multiLocale={routing.locales.length > 1}
          />
        ) : null}

        {nyitott === 'valtozatok' && history !== undefined ? (
          <PageHistoryDialog
            lap={lap}
            locale={locale ?? routing.defaultLocale}
            restoreBlocked={restoreBlocked}
            list={history.list}
            diff={history.diff}
            restore={(oid, kind) => futtat(() => history.restore(oid, kind), 'restore')}
            close={() => setNyitott(null)}
            osztaly={`${LEBEGO} border-neutral-600`}
          />
        ) : null}

      </div>

      {agent ? (
        /*
         * `studio-agent-view-light` D5 — THE AGENT ARRANGEMENT. One recommended step in the primary style, the rest
         * quiet, the rare and destructive steps behind „Továbbiak”. Only one arrangement is mounted, so every data
         * attribute stays unique in the DOM; the full arrangement below is unchanged (`muvelet-sav.test.ts` pins it).
         */
        <div className="flex flex-wrap items-center gap-2 px-3 pb-3 pt-2" data-agent-sav="">
          {mentesVan ? (
            <SavGomb
              szoveg={t('studio.actionBar.save')}
              ikon={<MentesIkon />}
              megjelenes={megjelenes}
              porog={fut && mi === 'save'}
              disabled={fut}
              jel={mentetlen ? <span aria-hidden data-agent-mentes-potty="" className="absolute -right-1 -top-1 h-2.5 w-2.5 rounded-full bg-amber-400 ring-2 ring-neutral-950" /> : null}
              aria-describedby={mentetlen ? 'mentetlen-magyarazat' : undefined}
              className={agentOsztaly('ment')}
              data-elsodleges={elso === 'ment' ? '' : undefined}
              onClick={() => futtat(ment, 'save')}
            />
          ) : null}
          <SavGomb
            szoveg={t('studio.actionBar.publishEllipsis')}
            ikon={<PublikalasIkon />}
            megjelenes={megjelenes}
            porog={fut && mi === 'publish'}
            disabled={fut || jogNelkul || !draftVan || mentetlen}
            title={jogCim ?? (!draftVan ? t('studio.actionBar.noDraftTitle') : mentetlen ? t('studio.actionBar.unsavedPublishTitle') : undefined)}
            data-variant="publish"
            className={agentOsztaly('kozzetesz')}
            data-elsodleges={elso === 'kozzetesz' ? '' : undefined}
            data-kozzetetel-kesz={draftVan ? '' : undefined}
            onClick={kozzetetelNyit}
          />
          {lapAllapot === 'nem-el' || lapAllapot === 'utemezett' ? (
            <SavGomb
              szoveg={t('studio.actionBar.goLive')}
              ikon={<ElesitesIkon />}
              megjelenes={megjelenes}
              porog={fut && mi === 'goLive'}
              disabled={fut || jogNelkul || draftVan}
              title={jogCim ?? goLiveTitle}
              className={agentOsztaly('lathatova')}
              data-elsodleges={elso === 'lathatova' ? '' : undefined}
              onClick={() => futtat(elesit, 'goLive')}
            />
          ) : null}
          {lapAllapot === 'nem-el' || lapAllapot === 'utemezett' ? (
            <SavGomb
              szoveg={t(lapAllapot === 'utemezett' ? 'studio.actionBar.reschedule' : 'studio.actionBar.schedule')}
              ikon={<ElesitesIkon />}
              megjelenes={megjelenes}
              porog={fut && mi === 'schedule'}
              disabled={fut || jogNelkul || draftVan}
              title={jogCim ?? goLiveTitle}
              className={agentOsztaly('ment')}
              data-idozites=""
              onClick={idozitesNyit}
            />
          ) : null}

          <div
            ref={tovabbiRef}
            className="relative ml-auto"
            onBlur={(e) => {
              // Focus left the wrapper (Tab past the last item): close.
              if (e.relatedTarget instanceof Node && !e.currentTarget.contains(e.relatedTarget)) setTovabbiNyitva(false);
            }}
            onKeyDown={(e) => {
              // Tab past the pane's last element leaves the document with a null `relatedTarget` (PL-1, win-test
              // 2026-12-21), which the blur above cannot tell from a click on nothing. After a Tab, close when focus
              // is no longer inside the wrapper.
              if (e.key !== 'Tab') return;
              // The list opens upward, so a Tab out of its last stop (the button-look radios) goes to the trigger
              // under it, not to the top of the page.
              if (
                !e.shiftKey &&
                !e.ctrlKey &&
                !e.altKey &&
                !e.metaKey &&
                e.target instanceof HTMLInputElement &&
                e.target.type === 'radio' &&
                tovabbiListaRef.current?.contains(e.target)
              ) {
                e.preventDefault();
                setTovabbiNyitva(false);
                tovabbiGombRef.current?.focus();
                return;
              }
              const wrapper = e.currentTarget;
              window.setTimeout(() => {
                if (!wrapper.contains(document.activeElement)) setTovabbiNyitva(false);
              }, 0);
            }}
          >
            <button
              ref={tovabbiGombRef}
              type="button"
              aria-label={t('studio.actionBar.more')}
              aria-haspopup="true"
              aria-expanded={tovabbiNyitva}
              data-tovabbiak=""
              data-variant="quiet"
              className={GOMB}
              onClick={(e) => {
                tovabbiByKeyboard.current = e.detail === 0;
                setTovabbiNyitva((v) => !v);
              }}
            >
              {megjelenes === 'ikon' ? '⋯' : t('studio.actionBar.moreMenu')}
            </button>
            {/* ⚠ `hidden`, not conditional rendering: the buttons stay in the DOM (design D5). */}
            <div
              ref={tovabbiListaRef}
              hidden={!tovabbiNyitva}
              onKeyDown={(e) => {
                // Only from a button: the button-look radios inside this group keep their native arrow selection.
                if (!(e.target instanceof HTMLButtonElement)) return;
                if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp' && e.key !== 'Home' && e.key !== 'End') return;
                const gombok = tovabbiGombok();
                if (gombok.length === 0) return;
                e.preventDefault();
                const i = gombok.indexOf(document.activeElement as HTMLElement);
                const kovetkezo =
                  e.key === 'Home' ? 0 : e.key === 'End' ? gombok.length - 1 : e.key === 'ArrowDown' ? (i + 1) % gombok.length : (i <= 0 ? gombok.length : i) - 1;
                gombok[kovetkezo]?.focus();
              }}
              role="group"
              aria-label={t('studio.actionBar.moreActions')}
              data-tovabbiak-lista=""
              className="absolute bottom-full right-0 z-20 mb-2 w-52 rounded-md border border-neutral-700 bg-neutral-900 p-2 shadow-lg"
            >
              <div className="flex flex-col items-stretch gap-1.5">
                {history === undefined ? null : (
                  <SavGomb
                    szoveg={t('studio.pageHistory.entry')}
                    ikon={<HistoryIcon />}
                    megjelenes={megjelenes}
                    porog={fut && mi === 'restore'}
                    disabled={fut}
                    data-variant="quiet"
                    className={GOMB}
                    data-valtozatok-gomb=""
                    onClick={() => setNyitott('valtozatok')}
                  />
                )}
                <SavGomb
                  szoveg={t('studio.actionBar.discardEllipsis')}
                  ikon={<ElvetesIkon />}
                  megjelenes={megjelenes}
                  porog={false}
                  disabled={fut || jogNelkul || !draftVan}
                  title={jogCim}
                  data-variant="danger"
                  className={GOMB}
                  onClick={() => setNyitott('elvetes')}
                />
                {lapAllapot === 'el' || lapAllapot === 'utemezett' ? (
                  <SavGomb
                    szoveg={t('studio.actionBar.hideEllipsis')}
                    ikon={<ElrejtesIkon />}
                    megjelenes={megjelenes}
                    porog={fut && mi === 'hide'}
                    disabled={fut || jogNelkul}
                    title={jogCim}
                    data-variant="danger"
                  className={GOMB}
                    onClick={() => setNyitott('visszavonas')}
                  />
                ) : null}
                <SavGomb
                  szoveg={t('studio.actionBar.archiveEllipsis')}
                  ikon={<ArchivalasIkon />}
                  megjelenes={megjelenes}
                  porog={fut && mi === 'archive'}
                  disabled={fut || jogNelkul}
                  title={jogCim}
                  data-variant="danger"
                  className={GOMB}
                  data-torles-gomb=""
                  onClick={torlesNyit}
                />
              </div>
              {/* The button look (the gear of the full view) lives here in the agent view: one row at 420 px. */}
              <div role="group" aria-label={t('studio.actionBar.buttonLook')} className="mt-2 border-t border-neutral-800 pt-2 text-xs text-neutral-300" data-gomb-beallitas="">
                <p className="studio-label mb-1 px-1">{t('studio.actionBar.buttons')}</p>
                {GOMB_MEGJELENESEK.map((m) => (
                  <label key={m} className="flex cursor-pointer items-center gap-2 rounded px-1 py-0.5 hover:bg-neutral-800">
                    <input
                      type="radio"
                      name="gomb-megjelenes-agent"
                      id={`gomb-megjelenes-agent-${m}`}
                      checked={megjelenes === m}
                      onChange={() => valaszt(m)}
                    />
                    {t(GOMB_MEGJELENES_KULCS[m])}
                  </label>
                ))}
              </div>
            </div>
          </div>

        </div>
      ) : (
      <div className="flex flex-wrap items-center gap-2 p-3">
        <SavGomb
          szoveg={t('studio.actionBar.save')}
          ikon={<MentesIkon />}
          megjelenes={megjelenes}
          porog={fut && mi === 'save'}
          disabled={fut}
          /* A mentetlen munka jele A GOMBON — pötty a sarokban, helyet nem foglal. */
          jel={mentetlen ? <span aria-hidden data-mentes-potty="" className="absolute -right-1 -top-1 h-2.5 w-2.5 rounded-full bg-amber-400 ring-2 ring-neutral-950" /> : null}
          aria-describedby={mentetlen ? 'mentetlen-magyarazat' : undefined}
          data-variant="primary"
          className={GOMB}
          onClick={() => futtat(ment, 'save')}
        />
        <SavGomb
          szoveg={t('studio.actionBar.publishEllipsis')}
          ikon={<PublikalasIkon />}
          megjelenes={megjelenes}
          porog={fut && mi === 'publish'}
          // unsaved edits are not in the draft the dialog lists, and the rebuild after publishing would drop them
          disabled={fut || jogNelkul || !draftVan || mentetlen}
          title={jogCim ?? (!draftVan ? t('studio.actionBar.noDraftTitle') : mentetlen ? t('studio.actionBar.unsavedPublishTitle') : undefined)}
          /* ⚠ ZÖLD, ha van mit közzétenni (szabály): a „mentett, nem közzétett" állapot
             következő lépése — a lista-színekkel egy nyelven (`success` = ami bekerül). */
          data-variant="publish"
          className={`${GOMB} ${draftVan ? 'border-success bg-success/15 font-semibold text-success hover:bg-success/25' : 'border-neutral-600 text-neutral-400'}`}
          data-kozzetetel-kesz={draftVan ? '' : undefined}
          onClick={kozzetetelNyit}
        />
        {/* ⚠ VIZUÁLIS ELKÜLÖNÍTÉS: a romboló dokumentum-művelet piros kerettel. */}
        <SavGomb
          szoveg={t('studio.actionBar.discardEllipsis')}
          ikon={<ElvetesIkon />}
          megjelenes={megjelenes}
          porog={false}
          disabled={fut || jogNelkul || !draftVan}
          title={jogCim}
          data-variant="danger"
              className={`${GOMB} border-red-500/70 text-red-300 hover:bg-red-500/10`}
          onClick={() => setNyitott('elvetes')}
        />
        {history === undefined ? null : (
          <SavGomb
            szoveg={t('studio.pageHistory.entry')}
            ikon={<HistoryIcon />}
            megjelenes={megjelenes}
            porog={fut && mi === 'restore'}
            disabled={fut}
            data-variant="quiet"
            className={GOMB}
            data-valtozatok-gomb=""
            onClick={() => setNyitott('valtozatok')}
          />
        )}

        {/* A LAP-ÁLLAPOT tengelye, a sáv másik végén — a két tengely gombjai nem keverednek. */}
        <span className="ml-auto flex items-center gap-2" data-lap-allapot-muveletek>
          {lapAllapot === 'el' ? (
            <SavGomb
              szoveg={t('studio.actionBar.hideEllipsis')}
              ikon={<ElrejtesIkon />}
              megjelenes={megjelenes}
              porog={fut && mi === 'hide'}
              disabled={fut || jogNelkul}
              title={jogCim}
              data-variant="danger"
              className={`${GOMB} border-red-500/70 text-red-300 hover:bg-red-500/10`}
              onClick={() => setNyitott('visszavonas')}
            />
          ) : lapAllapot === 'nincs-publikalt' ? null : (
            <SavGomb
              szoveg={t('studio.actionBar.goLive')}
              ikon={<ElesitesIkon />}
              megjelenes={megjelenes}
              porog={fut && mi === 'goLive'}
              disabled={fut || jogNelkul || draftVan}
              title={jogCim ?? goLiveTitle}
              className={GOMB}
              onClick={() => futtat(elesit, 'goLive')}
            />
          )}
          {lapAllapot === 'nem-el' || lapAllapot === 'utemezett' ? (
            <SavGomb
              szoveg={t(lapAllapot === 'utemezett' ? 'studio.actionBar.reschedule' : 'studio.actionBar.schedule')}
              ikon={<ElesitesIkon />}
              megjelenes={megjelenes}
              porog={fut && mi === 'schedule'}
              disabled={fut || jogNelkul || draftVan}
              title={jogCim ?? goLiveTitle}
              className={GOMB}
              data-idozites=""
              onClick={idozitesNyit}
            />
          ) : null}
          {lapAllapot === 'utemezett' ? (
            // `scheduled-publish`: cancelling a schedule is hiding the item (the time goes, the content stays).
            <SavGomb
              szoveg={t('studio.actionBar.hideEllipsis')}
              ikon={<ElrejtesIkon />}
              megjelenes={megjelenes}
              porog={fut && mi === 'hide'}
              disabled={fut || jogNelkul}
              title={jogCim}
              data-variant="danger"
              className={`${GOMB} border-red-500/70 text-red-300 hover:bg-red-500/10`}
              data-idozites-visszavonas=""
              onClick={() => setNyitott('visszavonas')}
            />
          ) : null}

          {/*
            A TÖRLÉS (ARCHIVÁLÁS) — a LAP-ÁLLAPOT tengelyén, mert az egész lapra hat, nem a
            dokumentum-változatra. ⚠ A FELIRAT „Archiválás…", nem „Törlés": a művelet MOZGAT
            (`pages-archive/`) és visszaállítható — egy „Törlés" felirat olyat ígérne, amit a
            rendszer nem tesz meg, és a tulajdonos épp ezt a fajta hazugságot kérte ki a
            felületből (ezért lett a „Közzététel"-ből „Publikálás"). A hármas pont ugyanaz,
            mint a sáv többi helyén: kérdez, nem cselekszik.
          */}
          <SavGomb
            szoveg={t('studio.actionBar.archiveEllipsis')}
            ikon={<ArchivalasIkon />}
            megjelenes={megjelenes}
            porog={fut && mi === 'archive'}
            disabled={fut || jogNelkul}
            title={jogCim}
            data-variant="danger"
              className={`${GOMB} border-red-500/70 text-red-300 hover:bg-red-500/10`}
            data-torles-gomb=""
            onClick={torlesNyit}
          />

          {/* A FOGASKERÉK — a sáv gombjainak megjelenése, nézetenként (agent / szerkesztő). */}
          <div ref={beallitasRef} className="relative">
            <button
              type="button"
              aria-label={t('studio.actionBar.buttonSettings')}
              title={t('studio.actionBar.buttonSettings')}
              aria-haspopup="true"
              aria-expanded={beallitasNyitva}
              data-gomb-beallitas=""
              className="studio-button" data-variant="quiet"
              onClick={() => setBeallitasNyitva((v) => !v)}
            >
              <BeallitasIkon />
            </button>
            {beallitasNyitva ? (
              <div
                role="group"
                aria-label={t('studio.actionBar.buttonLook')}
                className="absolute bottom-full right-0 mb-2 w-52 rounded border border-neutral-700 bg-neutral-900 p-2 text-xs text-neutral-200 shadow-lg"
              >
                <p className="studio-label mb-1.5 px-1">
                  {/* The agent view mounts its own arrangement above, so this branch is the editor view. */}
                  {t('studio.actionBar.buttonsEditorView')}
                </p>
                {GOMB_MEGJELENESEK.map((m) => (
                  <label key={m} className="flex cursor-pointer items-center gap-2 rounded px-1 py-1 hover:bg-neutral-800">
                    <input
                      type="radio"
                      name={`gomb-megjelenes-${nezet}`}
                      id={`gomb-megjelenes-${nezet}-${m}`}
                      checked={megjelenes === m}
                      onChange={() => valaszt(m)}
                    />
                    {t(GOMB_MEGJELENES_KULCS[m])}
                  </label>
                ))}
              </div>
            ) : null}
          </div>
        </span>
      </div>
      )}
    </div>
  );
}
