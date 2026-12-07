/**
 * THE DESIGN JOB STORE — `design-onallo` D4, D5, D7. The Studio side of the job record: the MCP tools and the Studio's
 * „Kinézet" section both call this module; the rules live here once.
 *
 * - **Start** (`designMunkaIndit`): the version exists → no job is busy → the box's analysis says
 *   `epitheto` → one version-checked commit of the record plus the `legutobbi.json` pointer, so two starts at the same
 *   moment cannot both pass the busy check (the second commit conflicts on the pointer).
 * - **Read** (`designMunkaOlvas`, `designMunkak`): never gated (principle 7).
 * - **The go-live request** (`designElesitesKeres`), two phases, in the shape of `jovahagySocialPoszt`:
 *   ⚠⚠ the gate is the request's ORIGIN. A machine-origin subject never writes, whatever its role or plan id; it gets
 *   `szemely_teszi_elesre` with the Studio link. Only a human with `content.publish` writes `elesites-kerve`, after the
 *   plan id is re-checked against the stored job. The provisioner's worker then runs the go-live.
 * - **The discard request** (`designElvetesKeres`, `design-preview-discard` D2): the same two phases and the same
 *   gate; a machine gets `szemely_veti_el`. Its plan id is purpose-tagged, so a go-live plan id never confirms a
 *   discard. The worker then moves `dev` back to `main` and removes the design's untouched drafts.
 *
 * ⚠ Imports are RELATIVE (Node tests load this module).
 */
import { createHash, randomBytes } from 'node:crypto';

import { ContentStoreConflictError, type ContentStore, type ContentVersion } from '../content-store/contract.ts';
import { MissingCapabilityError, requireCapability } from '../studio/authz.ts';
import type { ApiHibaKod } from '../studio/error-codes.ts';
import { withAudit, type AuditContext } from '../studio/audit/index.ts';
import { assertContentWriteScope } from '../studio/content-scope.ts';
import { designVerziok } from '../studio/design-feltoltes.ts';
import { SZEMELY_TESZI_ELESRE_KOD } from '../studio/szemely-eles.ts';
import { TAB_KULCS } from '../studio/studio-tab.ts';
import type { Subject } from '../studio/types.ts';
import {
  FOGLALT_ALLAPOTOK,
  MUNKA_ID_RE,
  MUNKA_MAPPA,
  atmenet,
  munkaJson,
  munkaKulcs,
  munkaOlvas,
  ujMunka,
  ujMunkaId,
  type DesignMunka,
  discardBlocked,
  jobErrorText,
} from './munka.ts';

const CIMKE = '[design-munka]';
export const MUTATO_KULCS = `${MUNKA_MAPPA}/legutobbi.json`;

export type MunkaOlvasoFuggosegek = { readonly store: ContentStore; readonly most?: () => Date };
export type MunkaIroFuggosegek = MunkaOlvasoFuggosegek & { readonly subject: Subject; readonly audit: AuditContext };
export type MunkaInditoFuggosegek = MunkaIroFuggosegek & {
  /** The box's analysis of a stored version (`designElemez`), injected: the route passes the real call, tests a stub. */
  readonly elemez: (version: number) => Promise<Record<string, unknown>>;
  readonly veletlen?: () => string;
};

export type ElesitesTerv = {
  readonly id: string;
  readonly verzio: number;
  readonly elonezet: string;
  readonly nemAtvitt: number;
  /** What happens, in order, as the person reads it. */
  readonly lepesek: readonly string[];
  readonly tervAzonosito: string;
};

export type MunkaHiba = {
  readonly ok: false;
  readonly error: ApiHibaKod;
  readonly message: string;
  readonly nextStep: string;
  /** With `job_running`: the busy job. */
  readonly munka?: { readonly id: string; readonly allapot: string };
  /** With `szemely_teszi_elesre` and `terv_elavult`: the fresh plan and where the person acts. */
  readonly terv?: ElesitesTerv;
  /** With `szemely_veti_el` and a discard's `terv_elavult`: the fresh discard plan. */
  readonly elvetesTerv?: ElvetesTerv;
  readonly studioUrl?: string;
};

const hiba = (error: MunkaHiba['error'], message: string, nextStep: string, extra: Partial<Pick<MunkaHiba, 'munka' | 'terv' | 'elvetesTerv' | 'studioUrl'>> = {}): MunkaHiba => ({
  ok: false,
  error,
  message,
  nextStep,
  ...extra,
});

export function hibaHibabol(err: unknown): MunkaHiba {
  if (err instanceof MissingCapabilityError)
    return hiba('nincs_jogosultsag', err.message, `A belépésed érvényes, de hiányzik hozzá a jog (${err.capability}). Kérd a Studio adminisztrátorától.`);
  if (err instanceof ContentStoreConflictError)
    return hiba('konfliktus', 'A design-munkák közben változtak. Semmi nem íródott.', 'Kérd le újra az állapotot a get_design_job hívással, és ha kell, indítsd újra.');
  throw err;
}

/** The Studio's „Indulás" tab, where the „Kinézet" section is (the request's host is the Studio the agent reached). */
export function kinezetStudioUrl(eredet: string): string {
  return `${eredet.replace(/\/+$/, '')}/studio?${TAB_KULCS}=indulas&mod=agent`;
}

/** Every readable job with the store version it was read at, newest first. */
export async function designMunkak(store: ContentStore): Promise<{ readonly munka: DesignMunka; readonly version: ContentVersion }[]> {
  const ki: { munka: DesignMunka; version: ContentVersion }[] = [];
  for (const kulcs of await store.list(`${MUNKA_MAPPA}/`)) {
    const id = /^design\/munkak\/([^/]+)\.json$/.exec(kulcs)?.[1];
    if (id === undefined || !MUNKA_ID_RE.test(id)) continue;
    const d = await store.read(kulcs);
    if (d === null) continue;
    let x: unknown;
    try {
      x = JSON.parse(new TextDecoder().decode(d.bytes));
    } catch {
      console.warn(`${CIMKE} ${id}: the stored job is not JSON — treated as absent`);
      continue;
    }
    const munka = munkaOlvas(id, x);
    if (munka) ki.push({ munka, version: d.version });
  }
  return ki.sort((a, b) => b.munka.kerve.localeCompare(a.munka.kerve) || b.munka.id.localeCompare(a.munka.id));
}

const ido = (f: MunkaOlvasoFuggosegek) => (f.most ?? (() => new Date()))();

/* ══════════════════════════════════════════════════════════════════════════
   START
   ══════════════════════════════════════════════════════════════════════════ */

const ELEMZES_KODOK: ReadonlySet<string> = new Set<ApiHibaKod>(['not_configured', 'no_such_version', 'analysis_unavailable', 'analysis_refused']);

export async function designMunkaIndit(f: MunkaInditoFuggosegek, be: { readonly version?: number }): Promise<{ readonly ok: true; readonly munka: DesignMunka } | MunkaHiba> {
  try {
    requireCapability(f.subject, 'content.write');
    const verziok = await designVerziok(f.store);
    const version = be.version ?? verziok.at(-1);
    if (version === undefined || !verziok.includes(version))
      return hiba(
        'no_such_version',
        'Ilyen design-verzió nincs tárolva. Semmi nem indult el.',
        'Hívd a get_design-t verzió nélkül, a válasz felsorolja a tárolt verziókat. Ha még nincs, a create_design_upload a kezdet.',
      );
    const fej = await f.store.head();
    const munkak = await designMunkak(f.store);
    const foglalt = munkak.find((m) => FOGLALT_ALLAPOTOK.includes(m.munka.allapot));
    if (foglalt)
      return hiba(
        'job_running',
        'Már fut egy design-munka ennél az oldalnál, egyszerre csak egy lehet. Semmi nem indult el.',
        'A get_design_job megmondja, hol tart. Ha elkészült, és mégis újat szeretnél, utána indíthatsz újat.',
        { munka: { id: foglalt.munka.id, allapot: foglalt.munka.allapot } },
      );
    // The analysis is asked again, not trusted from the conversation: a model run on a non-buildable design is wasted.
    const e = await f.elemez(version);
    if (e.ok === false) {
      const kod = String(e.error);
      return hiba(
        ELEMZES_KODOK.has(kod) ? (kod as ApiHibaKod) : 'analysis_unavailable',
        `${String(e.message ?? 'A design elemzése most nem érhető el.')} Semmi nem indult el.`,
        String(e.nextStep ?? 'Próbáld újra néhány perc múlva.'),
      );
    }
    if (e.itelet !== 'epitheto')
      return hiba(
        'design_not_buildable',
        'Az elemzés szerint ebből a designból így nem építhető oldal. Semmi nem indult el.',
        'Az analyze_design megmutatja a kritikus leleteket. Javítsd őket a Claude Designban, töltsd fel új verzióként, és indítsd azzal.',
      );
    const most = ido(f);
    const id = ujMunkaId(most, f.veletlen ?? (() => randomBytes(3).toString('hex')));
    const munka = ujMunka({ id, verzio: version, kerte: f.subject.editor.id, most });
    return await withAudit(f.subject, { action: 'design.munka.inditas', resource: munkaKulcs(id) }, f.audit, async () => {
      const utak = [munkaKulcs(id), MUTATO_KULCS];
      assertContentWriteScope(utak);
      await f.store.commit(
        [
          { op: 'put', path: munkaKulcs(id), bytes: new TextEncoder().encode(munkaJson(munka)) },
          { op: 'put', path: MUTATO_KULCS, bytes: new TextEncoder().encode(`${JSON.stringify({ id })}\n`) },
        ],
        { message: `studio: design-munka ${id} indítva (v${version})`, expectedVersion: fej },
      );
      console.info(`${CIMKE} ${id} queued: v${version}, by ${f.subject.editor.id} (${f.subject.origin})`);
      return { ok: true as const, munka };
    });
  } catch (err) {
    return hibaHibabol(err);
  }
}

/* ══════════════════════════════════════════════════════════════════════════
   READ
   ══════════════════════════════════════════════════════════════════════════ */

export async function designMunkaOlvas(f: MunkaOlvasoFuggosegek, be: { readonly id?: string } = {}): Promise<{ readonly ok: true; readonly munka: DesignMunka } | MunkaHiba> {
  if (be.id !== undefined && !MUNKA_ID_RE.test(be.id))
    return hiba('ervenytelen_id', 'Ez nem egy design-munka azonosítója.', 'Pontosan azt az azonosítót add meg, amit a start_design_job adott (például dm-20261106-ab12cd), vagy hagyd el a legújabbhoz.');
  const munkak = await designMunkak(f.store);
  const m = be.id === undefined ? munkak[0] : munkak.find((x) => x.munka.id === be.id);
  if (!m)
    return be.id === undefined
      ? hiba('no_job', 'Ennél az oldalnál még nem indult design-munka.', 'Ha a design fel van töltve és az analyze_design szerint építhető, a start_design_job indítja.')
      : hiba('not_found', 'Nincs ilyen azonosítójú design-munka.', 'Hívd azonosító nélkül: a legújabb munkát adja.');
  return { ok: true, munka: m.munka };
}

/* ══════════════════════════════════════════════════════════════════════════
   THE GO-LIVE REQUEST — two phases, a person only (D7)
   ══════════════════════════════════════════════════════════════════════════ */

/** The plan id covers what the person is shown: the job, its state, its last change and its run. */
export function elesitesTervAzonosito(m: DesignMunka): string {
  return createHash('sha256').update(JSON.stringify([m.id, m.allapot, m.frissitve, m.futas, m.elonezet])).digest('hex').slice(0, 32);
}

export function elesitesTerv(m: DesignMunka): ElesitesTerv {
  const nemAtvitt = m.atvetel?.nemAtvitt.length ?? 0;
  const elonezet = m.elonezet ?? '';
  return {
    id: m.id,
    verzio: m.verzio,
    elonezet,
    nemAtvitt,
    lepesek: [
      `Az élő oldal az előnézet kinézetét kapja meg: ${elonezet}`,
      'A lapok szövege addig a mostani marad. Az új kinézet piszkozatait a Studióban publikálod: a lapokat, a menü-javaslatot és a keretet.',
      ...(nemAtvitt > 0 ? [`${nemAtvitt} szöveg vagy kép a mostani oldalról nem került át a piszkozatokba. A listájuk a Kinézet részben van, publikálás előtt nézd át.`] : []),
    ],
    tervAzonosito: elesitesTervAzonosito(m),
  };
}

export type ElesitesKeresValasz =
  | { readonly ok: true; readonly fazis: 'terv'; readonly terv: ElesitesTerv; readonly studioUrl: string }
  | { readonly ok: true; readonly fazis: 'kerve'; readonly munka: DesignMunka }
  | MunkaHiba;

/**
 * `eredet`: the Studio origin the caller reached (MCP: the request's host; the Studio: '' — the person is already there).
 * Without an id the newest job is meant.
 */
export async function designElesitesKeres(
  f: MunkaIroFuggosegek,
  keres: { readonly id?: string; readonly tervAzonosito?: string },
  eredet: string,
): Promise<ElesitesKeresValasz> {
  try {
    const olvas = await designMunkaOlvas(f, keres.id === undefined ? {} : { id: keres.id });
    if (!olvas.ok) return olvas;
    const m = olvas.munka;
    const studioUrl = kinezetStudioUrl(eredet);
    if (m.allapot !== 'elonezeten')
      return hiba('nincs_elonezeten', 'Ennek a munkának nincs élesíthető előnézete.', 'Csak egy előnézeten álló munka élesíthető. A get_design_job megmondja, hol tart.');
    const terv = elesitesTerv(m);

    // PHASE 1 — the plan. Read-only; anybody who can read the job gets it.
    if (!keres.tervAzonosito) return { ok: true, fazis: 'terv', terv, studioUrl };

    // ⚠⚠ THE GATE: the request's origin. A machine never applies, whatever its role and whatever plan id it holds.
    if (f.subject.origin === 'machine') {
      console.info(`${CIMKE} go-live request refused for a machine-origin caller on ${m.id}: ${SZEMELY_TESZI_ELESRE_KOD}`);
      return hiba(
        SZEMELY_TESZI_ELESRE_KOD,
        `Az új kinézetet csak a szerkesztő élesítheti, a Studióban, az Indulás fülön: ${studioUrl}. Semmi nem változott.`,
        'Mutasd meg a szerkesztőnek a tervet változatlanul, és add meg neki ezt a linket. Ott az „Élesítem az új kinézetet” gombbal indítja.',
        { terv, studioUrl },
      );
    }
    requireCapability(f.subject, 'content.publish');

    return await withAudit(f.subject, { action: 'design.munka.elesites-keres', resource: munkaKulcs(m.id), tervAzonosito: keres.tervAzonosito }, f.audit, async () => {
      // Re-read inside the audit: the job may have moved since the plan was shown.
      const friss = (await designMunkak(f.store)).find((x) => x.munka.id === m.id);
      if (!friss || friss.munka.allapot !== 'elonezeten' || elesitesTervAzonosito(friss.munka) !== keres.tervAzonosito)
        return hiba(
          'terv_elavult',
          'A munka azóta megváltozott, hogy a tervet megnézted. Semmi nem változott.',
          'Nézd meg a friss tervet, és azt erősítsd meg.',
          friss && friss.munka.allapot === 'elonezeten' ? { terv: elesitesTerv(friss.munka) } : {},
        );
      const most = ido(f);
      // `hiba: null`: a note from a refused discard (`elvetes_bukott`) does not follow the job into its go-live.
      const uj = atmenet(friss.munka, 'elesites-kerve', most, { elesites: { kerte: f.subject.editor.id, kerve: most.toISOString() }, hiba: null });
      assertContentWriteScope([munkaKulcs(m.id)]);
      try {
        await f.store.commit([{ op: 'put', path: munkaKulcs(m.id), bytes: new TextEncoder().encode(munkaJson(uj)) }], {
          message: `studio: design-munka ${m.id} élesítése kérve`,
          expectedVersion: friss.version,
        });
      } catch (err) {
        if (!(err instanceof ContentStoreConflictError)) throw err;
        return hiba('terv_elavult', 'A munka élesítés közben megváltozott. Semmi nem változott.', 'Nézd meg a friss tervet, és azt erősítsd meg.');
      }
      console.info(`${CIMKE} ${m.id}: go-live requested by ${f.subject.editor.id} (elonezeten -> elesites-kerve)`);
      return { ok: true as const, fazis: 'kerve' as const, munka: uj };
    });
  } catch (err) {
    return hibaHibabol(err);
  }
}

/* ══════════════════════════════════════════════════════════════════════════
   THE DISCARD REQUEST — two phases, a person only (`design-preview-discard` D2)
   ══════════════════════════════════════════════════════════════════════════ */

export type ElvetesTerv = {
  readonly id: string;
  readonly verzio: number;
  readonly elonezet: string;
  /** What happens, in order, as the person reads it. */
  readonly lepesek: readonly string[];
  readonly tervAzonosito: string;
};

/** The discard's plan id: the purpose tag keeps a go-live plan id from confirming a discard, and the other way round. */
export function elvetesTervAzonosito(m: DesignMunka): string {
  return createHash('sha256').update(JSON.stringify(['elvetes', m.id, m.allapot, m.frissitve, m.futas, m.elonezet])).digest('hex').slice(0, 32);
}

/** The fixed steps of a discard. The brand line is a condition: this module does not read the brand record. */
export const DISCARD_STEPS: readonly string[] = [
  'Az új kinézet lekerül az előnézetről. A Studio előnézete újra az élő oldal kinézetét mutatja.',
  'Törlődnek a kinézet piszkozatai, amiket a munka írt, és azóta senki nem módosított: a lapok és a keret piszkozatai, a menü- és a cégadat-javaslat. Amit valaki átírt, megmarad.',
  'Az élő oldal és a publikált tartalom nem változik. A design-verzió a tárban marad, belőle később új munka indítható.',
  'Ha az előnézeten márkakészlet is várt, az is lekerül. Utána mentsd el újra a készletet.',
];

export function elvetesTerv(m: DesignMunka): ElvetesTerv {
  return { id: m.id, verzio: m.verzio, elonezet: m.elonezet ?? '', lepesek: DISCARD_STEPS, tervAzonosito: elvetesTervAzonosito(m) };
}

export type ElvetesKeresValasz =
  | { readonly ok: true; readonly fazis: 'terv'; readonly terv: ElvetesTerv; readonly studioUrl: string }
  | { readonly ok: true; readonly fazis: 'kerve'; readonly munka: DesignMunka }
  | MunkaHiba;

/**
 * `eredet`: the Studio origin the caller reached (MCP: the request's host; the Studio: '' — the person is already there).
 * Without an id the newest job is meant. Only a job on the preview can be discarded.
 */
export async function designElvetesKeres(
  f: MunkaIroFuggosegek,
  keres: { readonly id?: string; readonly tervAzonosito?: string },
  eredet: string,
): Promise<ElvetesKeresValasz> {
  try {
    const read = await designMunkaOlvas(f, keres.id === undefined ? {} : { id: keres.id });
    if (!read.ok) return read;
    const m = read.munka;
    const studioUrl = kinezetStudioUrl(eredet);
    if (m.allapot !== 'elonezeten')
      return hiba('nincs_elonezeten', 'Ennek a munkának nincs elvethető előnézete.', 'Csak egy előnézeten álló munka vethető el. A get_design_job megmondja, hol tart.');
    // A site still being built (no carry-over): its install wrote the menu, the company details and hid the sample pages
    // in the published layer, which a discard cannot take back. A newer job replaces the preview instead.
    if (m.atvetel === null)
      return hiba(
        'nincs_elonezeten',
        'Az oldal még épül, és ez a kinézet már a menübe és a lapokba is beírta magát, ezért nem vethető el. Semmi nem változott.',
        'Ha másik kinézet kell, tölts fel új design-verziót, és indíts vele új munkát: az előnézetre kerülve leváltja ezt.',
      );
    // The guard refused it and the preview is not put right yet (`discardBlocked`): a new request would end the same.
    if (m.hiba && discardBlocked(m)) {
      const text = jobErrorText({ hiba: m.hiba });
      return hiba('nincs_elonezeten', `${text.message} Semmi nem változott.`, text.nextStep);
    }
    // A queued or running sibling installs onto `dev` itself; a reset beside it would take its install off too.
    const busySibling = (await designMunkak(f.store)).find((x) => x.munka.id !== m.id && FOGLALT_ALLAPOTOK.includes(x.munka.allapot));
    if (busySibling)
      return hiba(
        'job_running',
        'Közben egy másik design-munka fut ennél az oldalnál, ezért az előnézet most nem vethető el. Semmi nem változott.',
        'Várd meg, amíg a get_design_job szerint a másik munka végez: az előnézetre kerülve az új munka leváltja ezt.',
        { munka: { id: busySibling.munka.id, allapot: busySibling.munka.allapot } },
      );
    const plan = elvetesTerv(m);

    // PHASE 1 — the plan. Read-only; anybody who can read the job gets it.
    if (!keres.tervAzonosito) return { ok: true, fazis: 'terv', terv: plan, studioUrl };

    // ⚠⚠ THE GATE: the request's origin. A machine never applies, whatever its role and whatever plan id it holds.
    if (f.subject.origin === 'machine') {
      console.info(`${CIMKE} discard request refused for a machine-origin caller on ${m.id}: szemely_veti_el`);
      return hiba(
        'szemely_veti_el',
        `Az új kinézetet csak a szerkesztő vetheti el, a Studióban, az Indulás fülön: ${studioUrl}. Semmi nem változott.`,
        'Mutasd meg a szerkesztőnek a tervet változatlanul, és add meg neki ezt a linket. Ott az „Elvetem az új kinézetet” gombbal indítja.',
        { elvetesTerv: plan, studioUrl },
      );
    }
    requireCapability(f.subject, 'content.publish');

    return await withAudit(f.subject, { action: 'design.munka.elvetes-keres', resource: munkaKulcs(m.id), tervAzonosito: keres.tervAzonosito }, f.audit, async () => {
      // Re-read inside the audit: the job may have moved since the plan was shown.
      const allJobs = await designMunkak(f.store);
      const fresh = allJobs.find((x) => x.munka.id === m.id);
      // the sibling check again, on the fresh list: a start may have landed since the plan (merge review O2)
      const busyNow = allJobs.find((x) => x.munka.id !== m.id && FOGLALT_ALLAPOTOK.includes(x.munka.allapot));
      if (busyNow)
        return hiba('job_running', 'Közben egy másik design-munka indult ennél az oldalnál, ezért az előnézet most nem vethető el. Semmi nem változott.', 'Várd meg, amíg a get_design_job szerint a másik munka végez.', {
          munka: { id: busyNow.munka.id, allapot: busyNow.munka.allapot },
        });
      if (!fresh || fresh.munka.allapot !== 'elonezeten' || elvetesTervAzonosito(fresh.munka) !== keres.tervAzonosito)
        return hiba(
          'terv_elavult',
          'A munka azóta megváltozott, hogy a tervet megnézted. Semmi nem változott.',
          'Nézd meg a friss tervet, és azt erősítsd meg.',
          fresh && fresh.munka.allapot === 'elonezeten' ? { elvetesTerv: elvetesTerv(fresh.munka) } : {},
        );
      const now = ido(f);
      const next = atmenet(fresh.munka, 'elvetes-kerve', now, { hiba: null });
      assertContentWriteScope([munkaKulcs(m.id)]);
      try {
        await f.store.commit([{ op: 'put', path: munkaKulcs(m.id), bytes: new TextEncoder().encode(munkaJson(next)) }], {
          message: `studio: design-munka ${m.id} elvetése kérve`,
          expectedVersion: fresh.version,
        });
      } catch (err) {
        if (!(err instanceof ContentStoreConflictError)) throw err;
        return hiba('terv_elavult', 'A munka elvetés közben megváltozott. Semmi nem változott.', 'Nézd meg a friss tervet, és azt erősítsd meg.');
      }
      console.info(`${CIMKE} ${m.id}: discard requested by ${f.subject.editor.id} (elonezeten -> elvetes-kerve)`);
      return { ok: true as const, fazis: 'kerve' as const, munka: next };
    });
  } catch (err) {
    return hibaHibabol(err);
  }
}
