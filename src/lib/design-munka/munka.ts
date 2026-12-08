/**
 * THE DESIGN JOB RECORD — `design-onallo` D4. One closed JSON document per job in the tenant's content repo,
 * `content/design/munkak/<id>.json` (`design/munkak/<id>.json` in the store).
 *
 * Pure and dependency-free: the Studio (store, MCP, the „Kinézet" section) and the provisioner's worker
 * (`services/provisioner/src/design-munka.ts`, through the GitHub API) read and write the same shape from here.
 *
 * - **Closed** (principle 12): a document with another field or state reads as absent, with a warning.
 * - **States:** `varakozik → fut → (javit) → elonezeten → elesites-kerve → elesitve`; `hiba` from a running state;
 *   `lecserelve` for a preview a newer job replaced; `elonezeten → elvetes-kerve → elvetve` when the person discards
 *   the preview (`design-preview-discard`), or `elvetes-kerve → hiba` (`discard_stuck`) when it can never finish.
 *   `atmenetEngedett` is the only table of allowed moves.
 * - **No free text from a runner:** an error is a code; its sentence comes from `MUNKA_HIBAK` (principle 6, 8).
 */

export const MUNKA_MAPPA = 'design/munkak';
/** The same folder in the content repo (the worker reads it through the GitHub API). */
export const MUNKA_REPO_MAPPA = `content/${MUNKA_MAPPA}`;

export const MUNKA_ALLAPOTOK = ['varakozik', 'fut', 'javit', 'elonezeten', 'elesites-kerve', 'elesitve', 'elvetes-kerve', 'elvetve', 'hiba', 'lecserelve'] as const;
export type MunkaAllapot = (typeof MUNKA_ALLAPOTOK)[number];

/**
 * A job in one of these blocks a new start (D5): it is queued, running, or waiting on its go-live or its discard. A
 * pending discard blocks too: a new install on `dev` before the reset would be reset away with it.
 */
export const FOGLALT_ALLAPOTOK: readonly MunkaAllapot[] = ['varakozik', 'fut', 'javit', 'elesites-kerve', 'elvetes-kerve'];
/** The worker's own running states; a job left in one past `ELAVULT_ORA` with no lock is a crashed run. */
export const FUTO_ALLAPOTOK: readonly MunkaAllapot[] = ['fut', 'javit'];

const ATMENETEK: Readonly<Record<MunkaAllapot, readonly MunkaAllapot[]>> = {
  varakozik: ['fut'],
  fut: ['javit', 'elonezeten', 'hiba'],
  javit: ['elonezeten', 'hiba'],
  elonezeten: ['elesites-kerve', 'elvetes-kerve', 'lecserelve'],
  'elesites-kerve': ['elesitve', 'hiba'],
  elesitve: [],
  // A refused or long-stuck discard goes back to the preview with `hiba: elvetes_bukott`: the person can retry it once
  // the operator has looked at `dev`, or still take the look live. `hiba` (the state) is reached in one case only: the
  // design is already off `dev` and the guard still refuses past `ELAVULT_ORA` (`discard_stuck`, design.md D3a).
  // There is no preview left to retry or take live, so the dead end is the truth, and it frees the next job.
  'elvetes-kerve': ['elvetve', 'elonezeten', 'hiba'],
  elvetve: [],
  hiba: [],
  lecserelve: [],
};

export function atmenetEngedett(honnan: MunkaAllapot, hova: MunkaAllapot): boolean {
  return ATMENETEK[honnan].includes(hova);
}

export const MUNKA_ID_RE = /^dm-\d{8}-[a-f0-9]{6}$/;

export function ujMunkaId(most: Date, veletlenHex: () => string): string {
  const nap = most.toISOString().slice(0, 10).replaceAll('-', '');
  const v = veletlenHex().toLowerCase().replace(/[^a-f0-9]/g, '').slice(0, 6).padEnd(6, '0');
  return `dm-${nap}-${v}`;
}

export const munkaKulcs = (id: string) => `${MUNKA_MAPPA}/${id}.json`;

/**
 * The measured lean runs (`tema-karcsu`, 2026-11-06: 294–375 s on a test tenant's design) plus the install and the preview
 * build. The worker runs the lean run only, with no agent repair pass, so the old 20–45-minute estimate no longer holds.
 */
export const ETA = {
  minPerc: 6,
  maxPerc: 15,
  alap: 'mért karcsú futások 2026-11-06: a téma-futás 5–6 perc, utána a telepítés és az előnézet buildje',
} as const;

/**
 * The suggested wait, in seconds, before the next `get_design_job` (the answers' `pollAfterSeconds`). A lean run sends
 * one pack after another and the worker publishes the next pack about 12 s after an answer (measured on the worker log),
 * so right after an answer the client looks again soon; a pack that waits is taken at once; the long round is only for
 * the theme run, the gates and the preview build, when no pack is coming.
 */
export const POLL_AFTER_SECONDS = {
  /** A pack waits for the client's Claude: take it now. */
  packWaiting: 0,
  /** `submit_design_pack` closed an answer. */
  afterAnswer: 20,
  /** `get_design_job` within `packFlowWindow` of the last closed answer: the next pack is close. */
  packFlow: 30,
  /** How long after an answer a next pack is still expected. */
  packFlowWindow: 120,
  /** The worker runs the theme, the gates or the preview build. */
  working: 180,
  /** In the queue, or a go-live or discard the worker has not done yet. */
  queued: 300,
  /**
   * A job just started (`start_design_job`), or just claimed with no pack answered yet: the worker's next round takes
   * it and the first pack follows, so the client looks again soon instead of sitting out a long round.
   */
  firstPack: 30,
  /** How long after the start, or after the claim, the first pack is still expected. */
  firstPackWindow: 300,
  /** A held call (`hold.ts`) ended at its bound while the worker still runs: call again now, the next call is held too. */
  heldAgain: 0,
} as const;

/** A running job older than this with no live lock is a crashed run (D6). */
export const ELAVULT_ORA = 6;
/** After this long in the queue, `get_design_job` says the worker is not taking jobs now and that the job stays queued (risk in design.md). */
export const VARAKOZAS_JELZES_PERC = 30;

/** What the person reads per state — the MCP answer and the Studio's „Kinézet” section use the same words. */
export const ALLAPOT_SZOVEG: Readonly<Record<MunkaAllapot, string>> = {
  varakozik: 'Sorban áll, a kinézetet készítő munkás veszi fel.',
  fut: 'Készül a kinézet a designból.',
  javit: 'Készül a kinézet, egy javító kör fut az ellenőrzések után.',
  elonezeten: 'Kész, az előnézeten megnézhető.',
  'elesites-kerve': 'Az élesítést a szerkesztő kérte, hamarosan megtörténik.',
  elesitve: 'Az új kinézet él.',
  'elvetes-kerve': 'Az elvetést a szerkesztő kérte, a munkás néhány percen belül leveszi az előnézetről.',
  elvetve: 'Elvetve. Az előnézet újra az élő oldal kinézetét mutatja.',
  hiba: 'Elakadt.',
  lecserelve: 'Egy újabb munka előnézete váltotta fel.',
};

export const MUNKA_HIBA_KODOK = ['kapu_piros', 'telepites_bukott', 'elesites_bukott', 'design_hianyzik', 'futtato_hiba', 'futtato_megszakadt', 'pack_not_answered', 'elvetes_bukott', 'discard_stuck'] as const;
export type MunkaHibaKod = (typeof MUNKA_HIBA_KODOK)[number];

/**
 * The fixed sentences for a job's error: what happened, and the way out. Never the runner's own text.
 *
 * Every way out is a step the person or the person's Claude takes: a new job, a new design version, a button in the
 * Studio. No sentence sends the person to somebody else. Where only a Studio update helps, the sentence says so.
 */
export const MUNKA_HIBAK: Readonly<Record<MunkaHibaKod, { readonly message: string; readonly nextStep: string }>> = {
  kapu_piros: {
    message: 'A design-ből készült kinézet nem ment át az ellenőrzéseken, ezért nem került az előnézetre.',
    nextStep: 'Az élő oldal változatlan. A get_design_job válasza felsorolja, melyik ellenőrzés akadt el és mit lehet vele tenni: a Claude-od ebből javít egy új munkában. Az egy teljes újabb futás, ezért csak a te igened után indul.',
  },
  telepites_bukott: {
    message: 'A kinézet elkészült, de az előnézetre telepítés nem sikerült.',
    nextStep: 'Az élő oldal és a publikált tartalom változatlan. Indíts új munkát ugyanezzel a design-verzióval. Ha az is a telepítésnél akad el, a hiba a Studio oldalán van, és a Studio következő frissítése javítja.',
  },
  elesites_bukott: {
    message: 'Az új kinézet élesítése nem sikerült.',
    nextStep: 'Az élő oldal a régi kinézettel fut tovább. Indíts új munkát ugyanezzel a design-verzióval: amikor az előnézetre kerül, onnan újra élesíthető.',
  },
  design_hianyzik: {
    message: 'A munkához tartozó design-verzió nincs a Studio tárában.',
    nextStep: 'Nézd meg a get_design hívással, mely verziók vannak tárolva, és azzal indíts új munkát.',
  },
  futtato_hiba: {
    message: 'A kinézet készítése közben hiba történt a Studio oldalán.',
    nextStep: 'Az élő oldal változatlan. Próbáld újra később egy új munkával, a designon nem kell változtatni. Ha megint itt akad el, a Studio következő frissítése javítja.',
  },
  pack_not_answered: {
    message: 'A kinézet egyik lépése a te Claude-odra várt, de nem érkezett rá válasz időben.',
    nextStep: 'Az élő oldal változatlan. Indíts új munkát, és amikor a get_design_job válaszában `pack` jelenik meg, a get_design_pack-kal végezd el a lépést.',
  },
  elvetes_bukott: {
    message: 'Az új kinézet elvetése nem sikerült, az előnézeten még az új kinézet van.',
    nextStep: 'Az élő oldal és a publikált tartalom változatlan. Az elvetést a Studióban újra kérheted, vagy az új kinézetet élesítheted. Ha másik kinézet kell, egy új munka előnézete leváltja ezt.',
  },
  discard_stuck: {
    message: 'Az új kinézet elvetése elakadt, és órák óta nem tud befejeződni.',
    nextStep: 'Az élő oldal és a publikált tartalom változatlan, ezt a kinézetet már nem lehet élesíteni. Az előnézet rendbetétele a Studio oldalán történik, neked ezzel nincs teendőd. Ha új kinézet kell, indíts új munkát.',
  },
  futtato_megszakadt: {
    message: 'A kinézet készítése félbeszakadt, és órák óta nem folytatódott.',
    nextStep: 'Az élő oldal változatlan. Indíts új munkát ugyanezzel a design-verzióval, a designon nem kell változtatni.',
  },
};

/**
 * A discard the worker's guard REFUSED, as against one that only ran out of time: `elvetes_bukott` with the count of
 * what blocks it (`leletek`, a field every released core already reads). Asking again cannot succeed until the preview
 * is put right, so no surface offers it; the worker takes the note off once a dry run of the discard passes.
 */
export function discardBlocked(m: Pick<DesignMunka, 'hiba'>): boolean {
  return m.hiba?.kod === 'elvetes_bukott' && m.hiba.leletek !== undefined;
}

const DISCARD_BLOCKED_TEXT = {
  message: 'Az új kinézet most nem vethető el: az előnézet közben olyan állapotba került, amelyet az elvetés nem tud biztonságosan visszaállítani.',
  nextStep: 'Az élő oldal és a publikált tartalom változatlan, és az elvetés újrakérése most nem segít. Az előnézet rendbetétele a Studio oldalán történik, utána az elvetés gombja visszajön. Ha addig élesítesz, minden kimegy, ami az előnézeten van, ezért előtte nézd meg. Ha ez a kinézet nem kell, addig is kérj a Claude-odtól új kinézetet: az új előnézet leváltja ezt.',
} as const;

/** The sentences of a job's error, for every surface that shows one. */
export function jobErrorText(m: { readonly hiba: NonNullable<DesignMunka['hiba']> }): { readonly message: string; readonly nextStep: string } {
  return discardBlocked(m) ? DISCARD_BLOCKED_TEXT : MUNKA_HIBAK[m.hiba.kod];
}

/** A request of the person the worker has not answered yet: the Studio re-reads the job while it is so. */
export function requestPending(state: MunkaAllapot): boolean {
  return state === 'elesites-kerve' || state === 'elvetes-kerve';
}

export type MunkaNemAtvitt = {
  readonly lap: string;
  readonly blokk: string | null;
  readonly mezo: string;
  readonly fajta: 'szoveg' | 'kep' | 'lap';
  readonly eleje: string;
};

export type MunkaAtvetel = {
  readonly lapok: number;
  readonly szovegek: number;
  readonly seo: number;
  readonly beallitas: number;
  readonly nemAtvitt: readonly MunkaNemAtvitt[];
};

/** A page whose draft the design install kept, so the preview does not show the run's version of it. */
export type KeptPage = { readonly path: string; readonly lang: string };

const KEPT_PATH_RE = /^[\w-]+(\/[\w-]+)*$/;
const KEPT_LANG_RE = /^[a-z]{2}$/;

/** The page behind a content-repo path, or `null` when it is not a page draft (a frame draft, a menu proposal). */
export function keptPageOf(file: string): KeptPage | null {
  const found = /^content\/pages-draft\/([^/]+)\.([a-z]{2})\.json$/.exec(file);
  const path = found?.[1]!.replaceAll('__', '/');
  return path !== undefined && KEPT_PATH_RE.test(path) ? { path, lang: found![2]! } : null;
}

/** The checked list, or `undefined` when it is not exactly the closed shape. */
export function readKeptPages(x: unknown): readonly KeptPage[] | undefined {
  if (!Array.isArray(x)) return undefined;
  const ok = x.every(
    (p) => obj(p) && csakEzek(p, ['path', 'lang']) && typeof p.path === 'string' && KEPT_PATH_RE.test(p.path) && typeof p.lang === 'string' && KEPT_LANG_RE.test(p.lang),
  );
  return ok ? (x as KeptPage[]).map((p) => ({ path: p.path, lang: p.lang })) : undefined;
}

/**
 * Whether the record reader whose source this is accepts `keptPages`. A reader without it (v0.14.19 and older) treats a
 * record with the field as absent, so the worker asks the tenant's own `munka.ts` before it writes the field.
 */
export function knowsKeptPages(readerSource: string): boolean {
  return /MUNKA_MEZOK = \[[^\]]*'keptPages'/.test(readerSource);
}

export type DesignMunka = {
  readonly v: 1;
  readonly id: string;
  /** The stored design version (`design/v<n>/`). */
  readonly verzio: number;
  readonly allapot: MunkaAllapot;
  /** The editor id who started it. */
  readonly kerte: string;
  readonly kerve: string;
  readonly frissitve: string;
  readonly lepesek: readonly { readonly allapot: MunkaAllapot; readonly ido: string }[];
  readonly elonezet: string | null;
  /** The theme run folder's name (no path). */
  readonly futas: string | null;
  readonly hiba: { readonly kod: MunkaHibaKod; readonly leletek?: number } | null;
  readonly atvetel: MunkaAtvetel | null;
  readonly elesites: { readonly kerte: string; readonly kerve: string } | null;
  readonly elesitve: string | null;
  /** Absent when the install kept no page draft (and on a record from before the field). */
  readonly keptPages?: readonly KeptPage[];
};

/**
 * The kept pages a surface names: only while the installed design is still there. After a discard, a replacement or a
 * failed go-live the advice to discard a draft would lose the person's writing for nothing.
 */
export function keptPagesShown(m: Pick<DesignMunka, 'allapot' | 'keptPages'>): readonly KeptPage[] {
  return m.allapot === 'elonezeten' || m.allapot === 'elesites-kerve' || m.allapot === 'elesitve' ? (m.keptPages ?? []) : [];
}

export const MUNKA_MEZOK = ['v', 'id', 'verzio', 'allapot', 'kerte', 'kerve', 'frissitve', 'lepesek', 'elonezet', 'futas', 'hiba', 'atvetel', 'elesites', 'elesitve', 'keptPages'] as const;

const iso = (x: unknown): x is string => typeof x === 'string' && !Number.isNaN(Date.parse(x));
const szam = (x: unknown): x is number => typeof x === 'number' && Number.isInteger(x) && x >= 0;
const allapot = (x: unknown): x is MunkaAllapot => (MUNKA_ALLAPOTOK as readonly string[]).includes(String(x));
const obj = (x: unknown): x is Record<string, unknown> => x !== null && typeof x === 'object' && !Array.isArray(x);
const csakEzek = (x: Record<string, unknown>, mezok: readonly string[]) => Object.keys(x).every((k) => mezok.includes(k));

function nemAtvittOlvas(x: unknown): MunkaNemAtvitt | null {
  if (!obj(x) || !csakEzek(x, ['lap', 'blokk', 'mezo', 'fajta', 'eleje'])) return null;
  if (typeof x.lap !== 'string' || !(x.blokk === null || typeof x.blokk === 'string') || typeof x.mezo !== 'string' || typeof x.eleje !== 'string') return null;
  if (x.fajta !== 'szoveg' && x.fajta !== 'kep' && x.fajta !== 'lap') return null;
  return { lap: x.lap, blokk: x.blokk, mezo: x.mezo, fajta: x.fajta, eleje: x.eleje };
}

export function atvetelOlvas(x: unknown): MunkaAtvetel | null | undefined {
  if (x === null) return null;
  if (!obj(x) || !csakEzek(x, ['lapok', 'szovegek', 'seo', 'beallitas', 'nemAtvitt'])) return undefined;
  if (!szam(x.lapok) || !szam(x.szovegek) || !szam(x.seo) || !szam(x.beallitas) || !Array.isArray(x.nemAtvitt)) return undefined;
  const lista = x.nemAtvitt.map(nemAtvittOlvas);
  if (lista.some((e) => e === null)) return undefined;
  return { lapok: x.lapok, szovegek: x.szovegek, seo: x.seo, beallitas: x.beallitas, nemAtvitt: lista as MunkaNemAtvitt[] };
}

/** The checked record, or `null` (logged with the id only) when the document is not exactly the closed shape. */
export function munkaOlvas(id: string, x: unknown): DesignMunka | null {
  const rossz = (ok: string) => {
    console.warn(`[design-munka] ${id}: the stored job is not the closed shape (${ok}) — treated as absent`);
    return null;
  };
  if (!obj(x)) return rossz('not an object');
  if (!csakEzek(x, MUNKA_MEZOK)) return rossz('unknown field');
  if (x.v !== 1 || x.id !== id || !MUNKA_ID_RE.test(id)) return rossz('v or id');
  if (!szam(x.verzio) || x.verzio < 1 || !allapot(x.allapot)) return rossz('verzio or allapot');
  if (typeof x.kerte !== 'string' || !iso(x.kerve) || !iso(x.frissitve)) return rossz('kerte, kerve or frissitve');
  if (!Array.isArray(x.lepesek) || !x.lepesek.every((l) => obj(l) && csakEzek(l, ['allapot', 'ido']) && allapot(l.allapot) && iso(l.ido))) return rossz('lepesek');
  if (!(x.elonezet === null || (typeof x.elonezet === 'string' && /^https:\/\//.test(x.elonezet)))) return rossz('elonezet');
  if (!(x.futas === null || (typeof x.futas === 'string' && /^[\w.-]+$/.test(x.futas)))) return rossz('futas');
  const h = x.hiba;
  if (!(h === null || (obj(h) && csakEzek(h, ['kod', 'leletek']) && (MUNKA_HIBA_KODOK as readonly string[]).includes(String(h.kod)) && (h.leletek === undefined || szam(h.leletek)))))
    return rossz('hiba');
  const atvetel = atvetelOlvas(x.atvetel);
  if (atvetel === undefined) return rossz('atvetel');
  const e = x.elesites;
  if (!(e === null || (obj(e) && csakEzek(e, ['kerte', 'kerve']) && typeof e.kerte === 'string' && iso(e.kerve)))) return rossz('elesites');
  if (!(x.elesitve === null || iso(x.elesitve))) return rossz('elesitve');
  const keptPages = x.keptPages === undefined ? [] : readKeptPages(x.keptPages);
  if (keptPages === undefined) return rossz('keptPages');
  return {
    v: 1,
    id,
    verzio: x.verzio,
    allapot: x.allapot,
    kerte: x.kerte,
    kerve: x.kerve,
    frissitve: x.frissitve,
    lepesek: (x.lepesek as { allapot: MunkaAllapot; ido: string }[]).map((l) => ({ allapot: l.allapot, ido: l.ido })),
    elonezet: x.elonezet as string | null,
    futas: x.futas as string | null,
    hiba: h === null ? null : { kod: (h as { kod: MunkaHibaKod }).kod, ...(szam((h as { leletek?: unknown }).leletek) ? { leletek: (h as { leletek: number }).leletek } : {}) },
    atvetel,
    elesites: e === null ? null : { kerte: (e as { kerte: string }).kerte, kerve: (e as { kerve: string }).kerve },
    elesitve: x.elesitve as string | null,
    ...(keptPages.length ? { keptPages } : {}),
  };
}

export const munkaJson = (m: DesignMunka) => `${JSON.stringify(m, null, 2)}\n`;

export function ujMunka(be: { id: string; verzio: number; kerte: string; most: Date }): DesignMunka {
  const ido = be.most.toISOString();
  return {
    v: 1,
    id: be.id,
    verzio: be.verzio,
    allapot: 'varakozik',
    kerte: be.kerte,
    kerve: ido,
    frissitve: ido,
    lepesek: [{ allapot: 'varakozik', ido }],
    elonezet: null,
    futas: null,
    hiba: null,
    atvetel: null,
    elesites: null,
    elesitve: null,
  };
}

/** A state change: the step appended, `frissitve` set, the extra fields merged. Throws on a move the table forbids. */
export function atmenet(m: DesignMunka, hova: MunkaAllapot, most: Date, extra: Partial<Omit<DesignMunka, 'v' | 'id' | 'allapot' | 'lepesek' | 'frissitve'>> = {}): DesignMunka {
  if (!atmenetEngedett(m.allapot, hova)) throw new Error(`[design-munka] ${m.id}: ${m.allapot} → ${hova} is not an allowed move`);
  const ido = most.toISOString();
  return { ...m, ...extra, allapot: hova, frissitve: ido, lepesek: [...m.lepesek, { allapot: hova, ido }] };
}
