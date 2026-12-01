/**
 * THE SEARCH CONSOLE SETTING in the content store — `kereso-konzol` D5, D6.
 *
 * One root file, `kereso.json`: `{ v: 1, googleEllenorzoKod? }`, closed. It holds the Google verification token the
 * person got in Search Console („HTML-címke"), so the site emits it at request time, with no redeploy.
 *
 * - **Write:** `set_search_console_verification` (MCP) through `ellenorzoKodBeallit`. It writes on a live site too
 *   (D5): the tag is invisible to visitors and grants nothing until the person clicks „Ellenőrzés" in their own
 *   Google account. `content.write` is required; the MCP wrapper writes the audit row; the repo keeps the commit.
 * - **Read:** fail open (D6). A missing or invalid file means "no token", with a WARNING naming the fix: a missing
 *   tag only costs the verification, it never hides the site.
 * - A refusal names the format, never the value.
 *
 * ⚠ Imports RELATIVE with extensions: Node tests load it.
 */
import { ContentStoreConflictError, type ContentStore } from '../content-store/contract.ts';
import { requireCapability } from '../studio/authz.ts';
import { assertContentWriteScope } from '../studio/content-scope.ts';
import type { Subject } from '../studio/types.ts';

const CIMKE = '[kereso-konzol]';
export const KERESO_KULCS = 'kereso.json';

export type KeresoBeallitas = { readonly v: 1; readonly googleEllenorzoKod?: string };

/** Google's token: the `content` value of the `google-site-verification` meta tag (43 characters today). */
export const GOOGLE_KOD = /^[A-Za-z0-9_-]{20,100}$/;
/** The whole tag as Search Console shows it for copying; either attribute order. */
const META = /^<meta\s+(?:name=["']google-site-verification["']\s+content=["']([^"']*)["']|content=["']([^"']*)["']\s+name=["']google-site-verification["'])\s*\/?>$/i;

export const KOD_FORMATUM =
  'A Google ellenőrző kódja kell. A Search Console „HTML-címke” lehetőségénél ez a content értéke, 20 és 100 közötti betű, szám, kötőjel vagy aláhúzás. A teljes meta címkét is elfogadjuk.';

/** The token from the person's input: the bare token, or the pasted `<meta>` tag reduced to it; `null` deletes. */
export function ellenorzoKodBol(be: unknown): { readonly ok: true; readonly kod: string | null } | { readonly ok: false } {
  if (be === null) return { ok: true, kod: null };
  if (typeof be !== 'string') return { ok: false };
  const t = be.trim();
  const m = META.exec(t);
  const kod = m ? (m[1] ?? m[2] ?? '') : t;
  return GOOGLE_KOD.test(kod) ? { ok: true, kod } : { ok: false };
}

/** The file's faults: closed fields, the token's format. */
export function keresoHibai(raw: unknown): string[] {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return ['nem objektum'];
  const o = raw as Record<string, unknown>;
  const h: string[] = [];
  if (o.v !== 1) h.push('v');
  for (const k of Object.keys(o)) if (!['v', 'googleEllenorzoKod'].includes(k)) h.push(`ismeretlen mező: ${k}`);
  if (o.googleEllenorzoKod !== undefined && (typeof o.googleEllenorzoKod !== 'string' || !GOOGLE_KOD.test(o.googleEllenorzoKod))) h.push('googleEllenorzoKod');
  return h;
}

export async function readKereso(store: ContentStore): Promise<KeresoBeallitas | null> {
  let found;
  try {
    found = await store.read(KERESO_KULCS);
  } catch (err) {
    console.warn(`${CIMKE} WARNING ${KERESO_KULCS} nem olvasható (${(err as Error).name}) — a futásidejű ellenőrző kód nélkül renderelünk`);
    return null;
  }
  if (found === null) return null;
  let raw: unknown;
  try {
    raw = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(found.bytes));
  } catch {
    console.warn(`${CIMKE} WARNING ${KERESO_KULCS} nem értelmezhető JSON — ellenőrző kód nélkül renderelünk. Javítás: set_search_console_verification`);
    return null;
  }
  const h = keresoHibai(raw);
  if (h.length > 0) {
    console.warn(`${CIMKE} WARNING ${KERESO_KULCS} érvénytelen (${h.join(', ')}) — ellenőrző kód nélkül renderelünk. Javítás: set_search_console_verification`);
    return null;
  }
  return raw as KeresoBeallitas;
}

export type KodEredmeny =
  | { readonly ok: true; readonly irva: boolean; readonly ellenorzoKod: string | null }
  | { readonly ok: false; readonly hiba: 'rossz_argumentum'; readonly uzenet: string }
  | { readonly ok: false; readonly hiba: 'konfliktus'; readonly uzenet: string };

export async function ellenorzoKodBeallit(f: { readonly store: ContentStore; readonly subject: Subject }, be: unknown): Promise<KodEredmeny> {
  requireCapability(f.subject, 'content.write');
  const k = ellenorzoKodBol(be);
  if (!k.ok) return { ok: false, hiba: 'rossz_argumentum', uzenet: `Semmi nem íródott. ${KOD_FORMATUM}` };
  const verzio = await f.store.head();
  const regi = (await readKereso(f.store))?.googleEllenorzoKod ?? null;
  if (regi === k.kod) {
    console.info(`${CIMKE} ellenőrző kód: nincs változás`);
    return { ok: true, irva: false, ellenorzoKod: k.kod };
  }
  const uj: KeresoBeallitas = { v: 1, ...(k.kod !== null ? { googleEllenorzoKod: k.kod } : {}) };
  assertContentWriteScope([KERESO_KULCS]);
  try {
    await f.store.commit([{ op: 'put', path: KERESO_KULCS, bytes: new TextEncoder().encode(`${JSON.stringify(uj, null, 2)}\n`) }], {
      message: k.kod === null ? 'studio: Search Console ellenőrző kód törölve' : 'studio: Search Console ellenőrző kód',
      expectedVersion: verzio,
    });
  } catch (err) {
    if (err instanceof ContentStoreConflictError) {
      console.warn(`${CIMKE} konfliktus: ${err.contendedPaths.join(', ')}`);
      return { ok: false, hiba: 'konfliktus', uzenet: 'Közben más is módosította a beállítást. Hívd újra ugyanazzal a kóddal.' };
    }
    throw err;
  }
  console.info(`${CIMKE} ellenőrző kód ${k.kod === null ? 'törölve' : regi === null ? 'beállítva' : 'cserélve'}`);
  return { ok: true, irva: true, ellenorzoKod: k.kod };
}
