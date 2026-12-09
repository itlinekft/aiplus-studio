/**
 * THE COMPANY-DETAILS PROPOSAL — `ceg-javaslat` D1–D7.
 *
 * On a live site `set_company_details` does not write `ceg.json`: the footer, the contact page and the JSON-LD would
 * change live, and that is the person's act (principle 9, `first-run-in-desktop` D4). Until this change the prepared
 * values existed only in the chat, and the person retyped them on the Cégadatok tab (rehearsal on a Windows test machine, 2026-11-06,
 * row 3b). Now the validated change waits here, in `ceg-javaslat.json`, and the tab opens with it pre-filled.
 *
 * - **Never public.** The public site reads `ceg.json` only; the content mirror and the tenant snapshot are allow
 *   lists without this file; the push webhook skips it (`pushUtak`).
 * - **The change, not the document.** `valtozas` holds only the fields Claude sent (`null`: remove). The Studio lays
 *   it over the CURRENT `ceg.json`, so a field nobody proposed is never rolled back.
 * - **Stale per field.** `alap` keeps a sha256 fingerprint of each touched field as it was when proposed (`null`:
 *   absent). A touched field that changed since makes the proposal stale; the tab then warns and never pre-fills.
 * - **Closed shape** (principle 12): anything else makes the file unusable, read as „no proposal" with a WARNING that
 *   names a fault code, never a value.
 * - **Only the person saves or discards.** The gate is the request's ORIGIN (`social-drafts` D4's precedent).
 *
 * ⚠ Imports are RELATIVE with extensions (Node tests load the studio modules).
 */
import { createHash, randomBytes } from 'node:crypto';

import { resolveCopy, type CopyLang } from '../copy-resolver.ts';
import { ContentStoreConflictError, type ContentStore, type ContentWrite } from '../content-store/contract.ts';
import { CEG_MEZOK, cegHibai, cegValtozas, type CegAdat, type CegMezo } from '../oldal/ceg.ts';

import { requireCapability } from './authz.ts';
import { assertContentWriteScope } from './content-scope.ts';
import { SZEMELY_TESZI_ELESRE_KOD } from './szemely-eles.ts';
import type { Subject } from './types.ts';

export const CEG_JAVASLAT_KULCS = 'ceg-javaslat.json';

const TAG = '[ceg-javaslat]';

export type CegJavaslat = {
  readonly v: 1;
  readonly id: string;
  /** ISO 8601, UTC. */
  readonly letrehozva: string;
  /** The fields Claude sent, in `CEG_MEZOK` order. */
  readonly mezok: readonly CegMezo[];
  /** The validated, trimmed value of each field; `null` = remove the field. */
  readonly valtozas: Readonly<Partial<Record<CegMezo, unknown>>>;
  /** sha256 hex of each touched field's JSON when proposed; `null` = the field was absent. */
  readonly alap: Readonly<Partial<Record<CegMezo, string | null>>>;
};

const KULCSOK = ['alap', 'id', 'letrehozva', 'mezok', 'v', 'valtozas'];
const ID_RE = /^[0-9a-f]{16}$/;
const HASH_RE = /^[0-9a-f]{64}$/;
const IDO_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/;

/** A field's fingerprint in a document: sha256 of its JSON, or `null` when the field is absent. */
export function mezoUjjlenyomat(c: CegAdat | null, m: CegMezo): string | null {
  const v = c?.[m];
  return v === undefined ? null : createHash('sha256').update(JSON.stringify(v)).digest('hex');
}

/**
 * The file's fault codes; empty = usable. A code names the key or the field, never a value (the values may be
 * personal data).
 */
export function cegJavaslatHibai(raw: unknown): string[] {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return ['nem-objektum'];
  const d = raw as Record<string, unknown>;
  const h: string[] = [];
  const kulcsok = Object.keys(d).sort();
  for (const k of kulcsok) if (!KULCSOK.includes(k)) h.push('ismeretlen-kulcs');
  for (const k of KULCSOK) if (!(k in d)) h.push(`hianyzo-kulcs:${k}`);
  if (h.length > 0) return [...new Set(h)];
  if (d.v !== 1) h.push('v');
  if (typeof d.id !== 'string' || !ID_RE.test(d.id)) h.push('id');
  if (typeof d.letrehozva !== 'string' || !IDO_RE.test(d.letrehozva) || Number.isNaN(Date.parse(d.letrehozva))) h.push('letrehozva');
  const mezok = d.mezok;
  const sorrend = (m: unknown) => (CEG_MEZOK as readonly unknown[]).indexOf(m);
  if (
    !Array.isArray(mezok) ||
    mezok.length === 0 ||
    !mezok.every((m) => sorrend(m) >= 0) ||
    mezok.some((m, i) => i > 0 && sorrend(m) <= sorrend(mezok[i - 1]))
  ) {
    h.push('mezok');
    return h;
  }
  const lista = (mezok as CegMezo[]).join();
  for (const k of ['valtozas', 'alap'] as const) {
    const o = d[k];
    if (o === null || typeof o !== 'object' || Array.isArray(o)) {
      h.push(k);
      continue;
    }
    if (CEG_MEZOK.filter((m) => m in (o as object)).join() !== lista || Object.keys(o).length !== mezok.length) h.push(`${k}:mezok`);
  }
  if (h.length > 0) return h;
  const valtozas = d.valtozas as Record<string, unknown>;
  const alap = d.alap as Record<string, unknown>;
  for (const m of mezok as CegMezo[]) {
    if (valtozas[m] !== null && cegHibai({ v: 1, [m]: valtozas[m] }).length > 0) h.push(`valtozas.${m}`);
    if (alap[m] !== null && (typeof alap[m] !== 'string' || !HASH_RE.test(alap[m] as string))) h.push(`alap.${m}`);
  }
  return h;
}

/** Why a stored proposal could not be read: the fault and the error's name or the fault codes, never a value. */
export class ProposalFault extends Error {
  readonly fault: 'read' | 'json' | 'shape';
  readonly detail: string;
  constructor(fault: 'read' | 'json' | 'shape', detail: string) {
    super(`proposal ${fault}`);
    this.name = 'ProposalFault';
    this.fault = fault;
    this.detail = detail;
  }
}

/**
 * The stored proposal, or `null` when there is none. A read that fails and an unusable file THROW, for a caller that
 * must not take „could not read” for „nothing waits” (`next-step/read.ts`). The message names a fault, never a value.
 */
export async function readCegJavaslatStrict(store: ContentStore): Promise<CegJavaslat | null> {
  let found;
  try {
    found = await store.read(CEG_JAVASLAT_KULCS);
  } catch (err) {
    throw new ProposalFault('read', (err as Error).name);
  }
  if (found === null) return null;
  let raw: unknown;
  try {
    raw = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(found.bytes));
  } catch {
    throw new ProposalFault('json', '');
  }
  const h = cegJavaslatHibai(raw);
  if (h.length > 0) throw new ProposalFault('shape', h.join(', '));
  return raw as CegJavaslat;
}

/** The stored proposal, or `null`. An unreadable or unusable file is `null` with a WARNING: it only offers. */
export async function readCegJavaslat(store: ContentStore): Promise<CegJavaslat | null> {
  try {
    return await readCegJavaslatStrict(store);
  } catch (err) {
    const { fault, detail } = err as ProposalFault;
    if (fault === 'read') console.warn(`${TAG} WARNING ${CEG_JAVASLAT_KULCS} nem olvasható (${detail}) — a Cégadatok fül nem kínálja fel`);
    else if (fault === 'json') console.warn(`${TAG} WARNING ${CEG_JAVASLAT_KULCS} nem értelmezhető JSON — a Cégadatok fül nem kínálja fel`);
    else console.warn(`${TAG} WARNING ${CEG_JAVASLAT_KULCS} használhatatlan (${detail}) — a Cégadatok fül nem kínálja fel`);
    return null;
  }
}

/**
 * A new proposal from a validated change. `keres` is the caller's request (which fields, which `null`), `uj` the
 * validated, trimmed document the change gives over `regi`.
 */
export function cegJavaslatKeszit(
  regi: CegAdat | null,
  mezok: readonly CegMezo[],
  uj: CegAdat,
  most: Date,
  id: string = randomBytes(8).toString('hex'),
): CegJavaslat {
  const valtozas: Partial<Record<CegMezo, unknown>> = {};
  const alap: Partial<Record<CegMezo, string | null>> = {};
  for (const m of CEG_MEZOK) {
    if (!mezok.includes(m)) continue;
    valtozas[m] = uj[m] === undefined ? null : uj[m];
    alap[m] = mezoUjjlenyomat(regi, m);
  }
  return { v: 1, id, letrehozva: most.toISOString(), mezok: CEG_MEZOK.filter((m) => mezok.includes(m)), valtozas, alap };
}

export const cegJavaslatBajtok = (j: CegJavaslat): Uint8Array => new TextEncoder().encode(`${JSON.stringify(j, null, 2)}\n`);

/** The proposal laid over the current values. Does not validate; the caller does. */
export const cegJavaslatAlkalmaz = (j: CegJavaslat, most: CegAdat | null): Record<string, unknown> => cegValtozas(most, j.valtozas);

/** What the Cégadatok tab needs (`ceg-javaslat` D6). Built on the server; the panel imports only the type. */
export type CegJavaslatNezet = {
  readonly id: string;
  readonly letrehozva: string;
  /** The time for the person, in Budapest time. */
  readonly ido: string;
  readonly mezok: readonly CegMezo[];
  /** The touched fields whose proposed value differs from the live one: these are marked. */
  readonly valtozott: readonly CegMezo[];
  /** The touched fields that changed in `ceg.json` since the proposal: non-empty = stale. */
  readonly elavult: readonly CegMezo[];
  /** The proposal laid over the current values. */
  readonly ertekek: CegAdat;
};

const BUDAPEST = new Intl.DateTimeFormat('hu-HU', { timeZone: 'Europe/Budapest', year: 'numeric', month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit' });

export function cegJavaslatNezet(j: CegJavaslat | null, most: CegAdat | null): CegJavaslatNezet | null {
  if (j === null) return null;
  const ertekek = cegJavaslatAlkalmaz(j, most);
  if (cegHibai(ertekek).length > 0) {
    // every field is valid on its own, so this only happens on a document that changed shape since; offer nothing
    console.warn(`${TAG} WARNING ${j.id}: a javaslat a mostani adatokra téve érvénytelen — a Cégadatok fül nem kínálja fel`);
    return null;
  }
  const kesz = ertekek as CegAdat;
  return {
    id: j.id,
    letrehozva: j.letrehozva,
    ido: BUDAPEST.format(new Date(j.letrehozva)),
    mezok: j.mezok,
    valtozott: j.mezok.filter((m) => mezoUjjlenyomat(kesz, m) !== mezoUjjlenyomat(most, m)),
    elavult: j.mezok.filter((m) => (j.alap[m] ?? null) !== mezoUjjlenyomat(most, m)),
    ertekek: kesz,
  };
}

/**
 * The delete that goes into the person's save commit (`ceg-javaslat` D4): only when the stored proposal is the one the
 * form showed. A proposal that arrived meanwhile stays.
 */
export async function cegJavaslatTorlesIras(store: ContentStore, id: string | undefined): Promise<ContentWrite[]> {
  if (id === undefined) return [];
  const j = await readCegJavaslat(store);
  if (j === null || j.id !== id) {
    if (j !== null) console.info(`${TAG} a mentés nem törli: a tárban újabb javaslat áll (${j.id})`);
    return [];
  }
  assertContentWriteScope([CEG_JAVASLAT_KULCS]);
  return [{ op: 'delete', path: CEG_JAVASLAT_KULCS }];
}

export type CegJavaslatElvetEredmeny =
  | { readonly ok: true; readonly torolve: boolean }
  | { readonly ok: false; readonly hiba: 'javaslat_valtozott' | 'konfliktus' | typeof SZEMELY_TESZI_ELESRE_KOD; readonly uzenet: string };

/** The person's „Javaslat elvetése" (`ceg-javaslat` D5): human origin only, and only the proposal the tab showed. */
export async function cegJavaslatElvet(
  f: { readonly store: ContentStore; readonly subject: Subject; readonly lang?: CopyLang },
  id: string,
): Promise<CegJavaslatElvetEredmeny> {
  requireCapability(f.subject, 'content.write');
  if (f.subject.origin !== 'human') {
    console.info(`${TAG} elvetés elutasítva gép-eredetű hívónak: ${SZEMELY_TESZI_ELESRE_KOD}`);
    return { ok: false, hiba: SZEMELY_TESZI_ELESRE_KOD, uzenet: resolveCopy('studio.company.dismissPersonOnly', {}, f.lang) };
  }
  const verzio = await f.store.head();
  const j = await readCegJavaslat(f.store);
  const van = (await f.store.read(CEG_JAVASLAT_KULCS)) !== null;
  if (j !== null && j.id !== id) {
    return { ok: false, hiba: 'javaslat_valtozott', uzenet: resolveCopy('studio.company.dismissChanged', {}, f.lang) };
  }
  // an unusable file is discarded too: it was never shown, and nothing else would remove it
  if (!van) return { ok: true, torolve: false };
  assertContentWriteScope([CEG_JAVASLAT_KULCS]);
  try {
    await f.store.commit([{ op: 'delete', path: CEG_JAVASLAT_KULCS }], { message: 'studio: cégadat-javaslat elvetve', expectedVersion: verzio });
  } catch (err) {
    if (err instanceof ContentStoreConflictError) {
      console.warn(`${TAG} konfliktus az elvetésnél: ${err.contendedPaths.join(', ')}`);
      return { ok: false, hiba: 'konfliktus', uzenet: resolveCopy('studio.company.dismissConflict', {}, f.lang) };
    }
    throw err;
  }
  console.info(`${TAG} javaslat törölve: ${j?.id ?? '(használhatatlan)'} (elvetés)`);
  return { ok: true, torolve: true };
}
