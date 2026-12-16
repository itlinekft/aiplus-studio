/**
 * SAVING AND PUBLISHING THE SITE FRAME — `design-import-complete` 2.2, design D3.
 *
 * - **Save** writes ONE field of one locale's DRAFT (`oldal-keret-draft.<loc>.json`). The base is draft-first, then the
 *   published frame: reading the base from the published layer while writing the draft would drop every second save
 *   (the page layer learnt this, `page-draft-layer` D3). `content.write`; CAS on the head the caller read.
 * - **Publish** moves each given locale's draft into the published layer (`oldal-keret.<loc>.json`) and deletes the
 *   draft, in ONE commit. `content.publish`, and only a PERSON: an agent's call is refused whatever its role
 *   (spec: the MCP SHALL NOT publish; principle 9 — the person's act stays the person's).
 * - Both go through the audit log and the content-write scope guard.
 *
 * ⚠ Imports are RELATIVE (Node tests load the studio modules).
 */
import { ContentStoreConflictError, type ContentStore, type ContentVersion, type ContentWrite } from '../content-store/contract.ts';
import { keretHibai, keretJson, keretKulcs, keretValtozas, validateKeret, KERET_UTAK, type KeretHiba, type KeretUt, type OldalKeret } from '../oldal-keret/keret.ts';
import { keretOlvas } from '../oldal-keret/read.ts';
import { PAGES_PREFIX, publicPathOf } from '../blocks/document-key.ts';
import { isPublished, type PageDocument } from '../blocks/block-model.ts';
import { locales } from '../../tenant/nyelvek.ts';
import codeRouteList from '../pages/statikus-utak.generated.json' with { type: 'json' };
import { redirectedNodes } from '../site-map.ts';
import { readTenantExtensions } from '../tenant-extensions.ts';
import { tenantRedirectPaths } from '../tenant-routing.ts';
import { redirectSurfaceFaults, redirectsShadowed, type RedirectSurfaceFault } from './redirect-surface.ts';

export { keretOlvas };

import { resolveCopy, type CopyLang } from '../copy-resolver.ts';
import { MissingCapabilityError, requireCapability } from './authz.ts';
import { withAudit, type AuditContext } from './audit/index.ts';
import { assertContentWriteScope } from './content-scope.ts';
import type { Subject } from './types.ts';
import { parsePageDocument } from '../blocks/parse-page.ts';

const TAG = '[oldal-keret]';

export type KeretFuggosegek = { readonly store: ContentStore; readonly subject: Subject; readonly audit: AuditContext; readonly lang?: CopyLang };

export type KeretValasz =
  | { readonly ok: true; readonly irva: boolean; readonly verzio?: string; readonly nyelvek?: readonly string[]; readonly keret?: OldalKeret; readonly uzenet: string }
  | {
      readonly ok: false;
      readonly hiba: 'rossz_argumentum' | 'redirect_from_unservable' | 'nincs_jogosultsag' | 'konfliktus' | 'nincs_draft' | 'mentes_sikertelen';
      readonly uzenet: string;
      readonly hibak?: readonly KeretHiba[];
    };

/** The agent's way out when it may not publish: the fixed sentence (principle 6), never echoing the request. */
export const KERET_PUBLIKALAS_SZEMELYE = resolveCopy('studio.frameSave.agentPublishRefusal', {}, 'hu');

const PAGE_KEY = /^pages\/(.+)\.([a-z]{2})\.json$/;

/**
 * The public paths of the pages published in `locale` now (`page-redirects` D3), read through the caller's store (never
 * the `contentStore()` singleton: the Node tests pass a test store). A document that cannot be read or parsed counts as
 * published, so a save cannot hide a live page behind a row; the frame read's shadow list may then over-report.
 */
export async function publishedPagePaths(store: ContentStore, locale: string, now: Date = new Date()): Promise<Set<string>> {
  const out = new Set<string>();
  for (const key of await store.list(PAGES_PREFIX)) {
    const m = PAGE_KEY.exec(key);
    if (!m || m[2] !== locale) continue;
    const path = publicPathOf(m[1]!.replaceAll('__', '/'));
    try {
      const raw = await store.read(key);
      if (raw === null) continue;
      if (isPublished(parsePageDocument(raw.bytes), now)) out.add(path);
    } catch (err) {
      // the key and the error's name only: a parse message can quote the page (principle 8)
      console.warn(`${TAG} WARNING ${key}: unreadable page document, counted as published (${err instanceof Error ? err.name : 'error'})`);
      out.add(path);
    }
  }
  return out;
}

/** The redirect rows of `frame` whose `from` is a published page of `locale` now: they never fire (`page-redirects` D3). */
export async function frameRedirectsShadowed(store: ContentStore, locale: string, frame: OldalKeret | null): Promise<{ from: string; to: string }[]> {
  if (!frame?.redirects?.list.length) return [];
  return redirectsShadowed(frame.redirects.list, await publishedPagePaths(store, locale));
}

const SURFACE_COPY: Record<RedirectSurfaceFault['reason'], string> = {
  live_page: 'studio.frameSave.redirectLivePage',
  code_route: 'studio.frameSave.redirectOwnPath',
  reserved: 'studio.frameSave.redirectOwnPath',
  locale_prefix: 'studio.frameSave.redirectFromLocale',
  to_locale_prefix: 'studio.frameSave.redirectToLocale',
};

/** The save's surface check of a redirect list: `null` when every row can fire, else the refusal. */
async function redirectSurfaceRefusal(f: KeretFuggosegek, locale: string, frame: OldalKeret): Promise<KeretValasz | null> {
  const list = frame.redirects?.list;
  if (!list?.length) return null;
  const faults = redirectSurfaceFaults(list, {
    publishedPaths: await publishedPagePaths(f.store, locale),
    // a code-level redirect (`next.config.ts` movedRoutes and the tenant's own rows) runs before the catch-all, so its
    // path is a code route too
    codeRoutes: [...codeRouteList.statikus, ...redirectedNodes.map((n) => n.path), ...tenantRedirectPaths(readTenantExtensions(), locales)],
    dynamicPrefixes: codeRouteList.dinamikusElotagok,
    localeCodes: locales,
  });
  if (faults.length === 0) return null;
  const hibak = faults.map((x) => ({ mezo: `redirects.list[${x.row}].${x.field}`, uzenet: resolveCopy(SURFACE_COPY[x.reason], { row: String(x.row + 1) }, f.lang) }));
  console.info(`${TAG} redirect rows refused: ${locale} ${faults.map((x) => `${x.row}:${x.reason}`).join(', ')}`);
  return { ok: false, hiba: 'redirect_from_unservable', uzenet: resolveCopy('studio.frameSave.redirectUnservable', { errors: hibak.map((h) => h.uzenet).join(' ') }, f.lang), hibak };
}

/** The base a save writes onto: the draft if there is one, else the published frame. */
export async function keretSzerkesztoi(store: ContentStore, locale: string): Promise<OldalKeret | null> {
  return (await keretOlvas(store, locale, 'draft')) ?? (await keretOlvas(store, locale, 'publikalt'));
}

function hibaValasz(err: unknown, mit: string, lang?: CopyLang): KeretValasz {
  if (err instanceof MissingCapabilityError) return { ok: false, hiba: 'nincs_jogosultsag', uzenet: err.message };
  if (err instanceof ContentStoreConflictError) {
    console.warn(`${TAG} konfliktus (${mit}): ${err.contendedPaths.join(', ')}`);
    return { ok: false, hiba: 'konfliktus', uzenet: resolveCopy('studio.frameSave.conflict', {}, lang) };
  }
  console.error(`${TAG} ERROR ${mit}: ${err instanceof Error ? err.message : String(err)}`);
  return { ok: false, hiba: 'mentes_sikertelen', uzenet: err instanceof Error ? err.message : String(err) };
}

/** Save ONE field of one locale's draft. `ertek: null` removes the field. */
export async function keretMezoMentes(
  f: KeretFuggosegek,
  input: { readonly locale: string; readonly ut: string; readonly ertek: unknown; readonly expectedVersion: ContentVersion },
): Promise<KeretValasz> {
  if (!(KERET_UTAK as readonly string[]).includes(input.ut)) {
    return { ok: false, hiba: 'rossz_argumentum', uzenet: resolveCopy('studio.frameSave.unknownField', { fields: KERET_UTAK.join(', ') }, f.lang) };
  }
  const ut = input.ut as KeretUt;
  let kulcs: string;
  try {
    kulcs = keretKulcs(input.locale, 'draft');
  } catch (err) {
    return { ok: false, hiba: 'rossz_argumentum', uzenet: (err as Error).message };
  }
  try {
    requireCapability(f.subject, 'content.write');
    return await withAudit(f.subject, { action: 'keret.mentes', resource: `${kulcs}#${ut}` }, f.audit, async (): Promise<KeretValasz> => {
      const regi = await keretSzerkesztoi(f.store, input.locale);
      const uj = keretValtozas(regi, ut, input.ertek);
      const hibak = keretHibai(uj);
      if (hibak.length > 0) {
        return { ok: false, hiba: 'rossz_argumentum', uzenet: resolveCopy('studio.frameSave.validationFailed', { errors: hibak.map((h) => `${h.mezo} — ${h.uzenet}`).join('; ') }, f.lang), hibak };
      }
      const keret = validateKeret(uj, kulcs);
      if (ut === 'redirects.list') {
        const refusal = await redirectSurfaceRefusal(f, input.locale, keret);
        if (refusal !== null) return refusal;
      }
      const draft = await keretOlvas(f.store, input.locale, 'draft');
      if (draft !== null && keretJson(draft) === keretJson(keret)) {
        console.info(`${TAG} nincs változás: ${kulcs} ${ut}`);
        return { ok: true, irva: false, keret, uzenet: resolveCopy('studio.frameSave.noChange', {}, f.lang) };
      }
      assertContentWriteScope([kulcs]);
      const v = await f.store.commit([{ op: 'put', path: kulcs, bytes: new TextEncoder().encode(keretJson(keret)) }], {
        message: `studio: keret piszkozat — ${input.locale} ${ut}`,
        expectedVersion: input.expectedVersion,
      });
      console.info(`${TAG} piszkozat mentve: ${kulcs} ${ut} → ${v.oid}`);
      return { ok: true, irva: true, verzio: v.oid, keret, uzenet: resolveCopy('studio.frameSave.savedToDraft', {}, f.lang) };
    });
  } catch (err) {
    return hibaValasz(err, `mentés ${kulcs} ${ut}`, f.lang);
  }
}

/** Publish each given locale's draft: put the published file, delete the draft, one commit. Only a person. */
export async function keretKozzetesz(
  f: KeretFuggosegek,
  input: { readonly nyelvek: readonly string[]; readonly expectedVersion: ContentVersion },
): Promise<KeretValasz> {
  if (f.subject.origin !== 'human') {
    console.info(`${TAG} publikálás elutasítva: gépi alany (${f.subject.editor.id})`);
    return { ok: false, hiba: 'nincs_jogosultsag', uzenet: resolveCopy('studio.frameSave.agentPublishRefusal', {}, f.lang) };
  }
  try {
    requireCapability(f.subject, 'content.publish');
    return await withAudit(f.subject, { action: 'keret.kozzetetel', resource: 'oldal-keret' }, f.audit, async (): Promise<KeretValasz> => {
      const irasok: ContentWrite[] = [];
      const nyelvek: string[] = [];
      for (const locale of input.nyelvek) {
        const draft = await keretOlvas(f.store, locale, 'draft');
        if (draft === null) continue;
        irasok.push({ op: 'put', path: keretKulcs(locale, 'publikalt'), bytes: new TextEncoder().encode(keretJson(draft)) });
        irasok.push({ op: 'delete', path: keretKulcs(locale, 'draft') });
        nyelvek.push(locale);
      }
      if (nyelvek.length === 0) return { ok: false, hiba: 'nincs_draft', uzenet: resolveCopy('studio.frameSave.noDraft', {}, f.lang) };
      assertContentWriteScope(irasok.map((i) => i.path));
      const v = await f.store.commit(irasok, {
        message: `studio: keret KÖZZÉTÉVE (${nyelvek.join(', ')})`,
        expectedVersion: input.expectedVersion,
      });
      console.info(`${TAG} publikálva: ${nyelvek.join(', ')} → ${v.oid}`);
      return { ok: true, irva: true, verzio: v.oid, nyelvek, uzenet: resolveCopy('studio.frameSave.published', { languages: nyelvek.join(', ') }, f.lang) };
    });
  } catch (err) {
    return hibaValasz(err, 'publikálás', f.lang);
  }
}

/** Discard each given locale's frame draft (`oldal-keret-draft.<loc>.json`), leaving the published frame untouched (`BH-17`). */
export async function discardFrameDraft(
  f: KeretFuggosegek,
  input: { readonly locales: readonly string[]; readonly expectedVersion: ContentVersion },
): Promise<KeretValasz> {
  const keys: { locale: string; path: string }[] = [];
  for (const locale of input.locales) {
    try {
      keys.push({ locale, path: keretKulcs(locale, 'draft') });
    } catch (err) {
      return { ok: false, hiba: 'rossz_argumentum', uzenet: (err as Error).message };
    }
  }
  try {
    requireCapability(f.subject, 'content.write');
    return await withAudit(f.subject, { action: 'keret.draft-elvetes', resource: 'oldal-keret' }, f.audit, async (): Promise<KeretValasz> => {
      const writes: ContentWrite[] = [];
      const discardedLocales: string[] = [];
      for (const { locale, path } of keys) {
        if ((await f.store.read(path)) === null) continue;
        writes.push({ op: 'delete', path });
        discardedLocales.push(locale);
      }
      if (discardedLocales.length === 0) {
        return { ok: false, hiba: 'nincs_draft', uzenet: resolveCopy('studio.frameSave.noDraftDiscard', {}, f.lang) };
      }
      assertContentWriteScope(writes.map((w) => w.path));
      const v = await f.store.commit(writes, {
        message: `studio: keret piszkozat ELVETVE (${discardedLocales.join(', ')})`,
        expectedVersion: input.expectedVersion,
      });
      console.info(`${TAG} draft discarded: ${discardedLocales.join(', ')} → ${v.oid}`);
      return {
        ok: true,
        irva: true,
        verzio: v.oid,
        nyelvek: discardedLocales,
        uzenet: resolveCopy('studio.frameSave.draftDiscarded', { languages: discardedLocales.join(', ') }, f.lang),
      };
    });
  } catch (err) {
    return hibaValasz(err, 'draft discard', f.lang);
  }
}
