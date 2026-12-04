/**
 * The site's images and the alt text stored on the image itself — `media-list` (design D1–D5).
 *
 * The asset store cannot list, so the images are found where they are used: every page document, published and
 * draft, every language. The walk fails open (principle 2): a document that does not parse is skipped and counted,
 * a record that does not parse reads as "no record". The image's own alt lives in the content repo as
 * `media/<asset name>.json` = `{ "alt": "…" }`; it changes no placement, and a later placement takes it by default.
 *
 * ⚠ The imports are RELATIVE (the studio modules are loaded by Node tests).
 */
import { routing } from '../../i18n/routing.ts';
import type { PageDocument } from '../blocks/block-model.ts';
import { PAGES_DRAFT_PREFIX, PAGES_PREFIX } from '../blocks/document-key.ts';
import { isTartalomKep } from '../blocks/kep.ts';
import { assetNevUrlbol, ASSET_NAME_RE, assetUrl } from '../content-store/asset-nev.ts';
import type { AssetStore, ContentStore } from '../content-store/contract.ts';
import { resolveCopy, type CopyLang } from '../copy-resolver.ts';
import { utNormal } from '../pages/ut-or.ts';
import { checkAlt, checkAltNames, noteGate, readGateLists, type GateWarning } from './article-gate.ts';
import { withAudit, type AuditContext, type AuditNotes } from './audit/index.ts';
import { requireCapability } from './authz.ts';
import { assertContentWriteScope } from './content-scope.ts';
import type { ApiHibaKod } from './error-codes.ts';
import { kepMezok } from './lap-kep.ts';
import { valaszHibabol } from './lap-mentes.ts';
import type { Subject } from './types.ts';
import { parsePageDocument } from '../blocks/parse-page.ts';

/** The record prefix in the content repo (design D3). */
export const MEDIA_PREFIX = 'media/';
export const mediaKey = (name: string) => `${MEDIA_PREFIX}${name}.json`;
/** Answer caps (design D2): a product limit, the same for every company profile. */
export const MAX_IMAGES = 200;
export const MAX_USES_PER_IMAGE = 50;
/** The alt bound, the same as `set_block_image`'s. */
export const ALT_MAX = 300;

export type ImageUse = {
  readonly path: string;
  readonly locale: string;
  readonly block: string;
  readonly field: string;
  readonly alt: string;
  readonly in: readonly ('published' | 'draft')[];
};

export type SiteImage = {
  readonly name: string;
  readonly url: string;
  readonly width: number;
  readonly height: number;
  /** The image's own stored alt, or `null`. */
  readonly alt: string | null;
  /** The distinct alt texts of its placements. */
  readonly alts: readonly string[];
  readonly uses: readonly ImageUse[];
};

export type MediaRefusal = { readonly ok: false; readonly error: ApiHibaKod; readonly message: string; readonly nextStep?: string };

const t = (key: string, vars: Record<string, string | number>, lang?: CopyLang) => resolveCopy(`mcp.media.${key}`, vars, lang);
const refuse = (error: ApiHibaKod, message: string): MediaRefusal => ({ ok: false, error, message });
const dec = new TextDecoder();

/** The image's own alt record. A record that does not parse, or has no string alt, reads as none (fail open). */
export async function readImageAlt(store: ContentStore, name: string): Promise<string | null> {
  const doc = await store.read(mediaKey(name));
  if (doc === null) return null;
  try {
    const v = JSON.parse(dec.decode(doc.bytes)) as { alt?: unknown };
    return typeof v.alt === 'string' && v.alt.trim() !== '' ? v.alt : null;
  } catch {
    console.warn(`[media-list] WARNING unreadable record ${mediaKey(name)}: read as none`);
    return null;
  }
}

const KEY = /^(pages|pages-draft)\/(.+)\.([a-z]{2})\.json$/;

/** The site's images, grouped per asset (design D1, D2). */
export async function listSiteImages(
  store: ContentStore,
  k: { path?: string; locale?: string } = {},
  lang?: CopyLang,
): Promise<
  | { ok: true; images: SiteImage[]; pages: number; skipped: number; truncated: boolean; scope: string }
  | MediaRefusal
> {
  if (k.locale !== undefined && !routing.locales.includes(k.locale as (typeof routing.locales)[number])) {
    return refuse('ismeretlen_nyelv', t('unknownLocale', { locale: k.locale, known: routing.locales.join(', ') }, lang));
  }
  const onlyPath = k.path === undefined ? undefined : utNormal(k.path);
  const keys = [...(await store.list(PAGES_PREFIX)), ...(await store.list(PAGES_DRAFT_PREFIX))];

  type Acc = { width: number; height: number; uses: Map<string, { use: Omit<ImageUse, 'in' | 'alt'>; alt: { published?: string; draft?: string } }> };
  const byName = new Map<string, Acc>();
  const pages = new Set<string>();
  let skipped = 0;

  for (const key of keys) {
    const m = KEY.exec(key);
    if (!m) continue;
    const kind = m[1] === 'pages' ? 'published' : 'draft';
    const path = m[2].replaceAll('__', '/');
    const locale = m[3];
    if (onlyPath !== undefined && path !== onlyPath) continue;
    if (k.locale !== undefined && locale !== k.locale) continue;
    const doc = await store.read(key);
    if (doc === null) continue;
    let page: PageDocument;
    try {
      page = parsePageDocument(doc.bytes);
      if (!Array.isArray(page.blocks)) throw new Error('no blocks');
    } catch {
      skipped += 1;
      console.warn(`[media-list] WARNING unreadable page document ${key}: skipped`);
      continue;
    }
    pages.add(`${path}\u0000${locale}`);
    for (const f of kepMezok(page)) {
      if (!isTartalomKep(f.ertek)) continue;
      const name = assetNevUrlbol(f.ertek.url);
      if (name === null) continue;
      const dot = f.ut.indexOf('.');
      const block = dot < 0 ? f.ut : f.ut.slice(0, dot);
      const field = dot < 0 ? '' : f.ut.slice(dot + 1);
      const acc = byName.get(name) ?? { width: f.ertek.szelesseg, height: f.ertek.magassag, uses: new Map() };
      const useKey = `${path}\u0000${locale}\u0000${f.ut}`;
      const u = acc.uses.get(useKey) ?? { use: { path, locale, block, field }, alt: {} };
      u.alt[kind] = f.ertek.alt;
      acc.uses.set(useKey, u);
      byName.set(name, acc);
    }
  }

  const names = [...byName.keys()].sort();
  let truncated = names.length > MAX_IMAGES;
  const images: SiteImage[] = [];
  for (const name of names.slice(0, MAX_IMAGES)) {
    const acc = byName.get(name)!;
    const all = [...acc.uses.values()];
    if (all.length > MAX_USES_PER_IMAGE) truncated = true;
    const uses: ImageUse[] = all.slice(0, MAX_USES_PER_IMAGE).map((u) => ({
      ...u.use,
      // The draft is the editor document: its alt wins when the two differ (design D2).
      alt: u.alt.draft ?? u.alt.published ?? '',
      in: [...(u.alt.published !== undefined ? (['published'] as const) : []), ...(u.alt.draft !== undefined ? (['draft'] as const) : [])],
    }));
    images.push({
      name,
      url: assetUrl(name),
      width: acc.width,
      height: acc.height,
      alt: await readImageAlt(store, name),
      alts: [...new Set(all.flatMap((u) => [u.alt.draft, u.alt.published]).filter((a): a is string => typeof a === 'string'))],
      uses,
    });
  }
  return { ok: true, images, pages: pages.size, skipped, truncated, scope: t('scope', {}, lang) };
}

export type MediaDeps = {
  store: ContentStore;
  assets: AssetStore;
  subject: Subject;
  audit: AuditContext;
  lang?: CopyLang;
  /** The call's audit notes (`toolFutas`): the alt check's code goes there. */
  notes?: AuditNotes;
  /** Whether the site runs on its own line (the marker's fallback, `readGateLists`). Absent, `sajatVonalon()` decides. */
  selfHosted?: boolean;
};

/** The asset name from a URL or a bare name; `null` when it is neither. */
export function imageName(image: string): string | null {
  const s = image.trim();
  if (ASSET_NAME_RE.test(s)) return s;
  const fromUrl = assetNevUrlbol(s.replace(/^https?:\/\/[^/]+/i, ''));
  return fromUrl;
}

/** Stores the image's own alt (design D3). Changes no placement; the same alt again writes nothing. */
export async function setImageAlt(
  f: MediaDeps,
  k: { image: string; alt: string },
): Promise<
  | { ok: true; name: string; alt: string; changed: boolean; differingUses: ImageUse[]; message: string; warnings?: readonly GateWarning[] }
  | MediaRefusal
> {
  const lang = f.lang;
  const name = imageName(k.image);
  if (name === null || !(await f.assets.exists(name))) return refuse('not_found', t('noSuchImage', {}, lang));
  const alt = k.alt.trim();
  if (alt.length === 0 || alt.length > ALT_MAX) return refuse('kep_alt_ervenytelen', t('altLength', { max: ALT_MAX }, lang));
  const stem = name.replace(/\.[a-z]+$/, '');
  if (alt.toLowerCase() === name.toLowerCase() || alt.toLowerCase() === stem.toLowerCase() || /^[\w-]+\.(png|jpe?g|gif|webp|avif)$/i.test(alt)) {
    return refuse('kep_alt_ervenytelen', t('altIsFileName', {}, lang));
  }

  try {
    requireCapability(f.subject, 'content.write');
    // `shared-studio-plugin` D4: the hook's alt check (a placeholder, a hidden character), here too. After the
    // capability, so a caller without `content.write` gets the authorisation refusal first (merge review 4.6).
    const altFault = checkAlt(alt, 'alt', lang);
    if (altFault) {
      noteGate(f.notes, [altFault.auditCode], true);
      return { ok: false, error: altFault.refusal.error, message: altFault.refusal.message, nextStep: altFault.refusal.nextStep };
    }
    // an alt is public, so it gets the named-client check too (refused on a shared tenant, a warning on a
    // per-tenant one), with the lists read once for this call.
    const names = checkAltNames(await readGateLists(f.store, f.selfHosted), alt, 'alt', lang);
    noteGate(f.notes, names.auditCodes, names.refusal !== null);
    if (names.refusal) return { ok: false, error: names.refusal.error, message: names.refusal.message, nextStep: names.refusal.nextStep };
    const before = await readImageAlt(f.store, name);
    let changed = false;
    if (before !== alt) {
      await withAudit(f.subject, { action: 'media.alt', resource: mediaKey(name) }, f.audit, async () => {
        const writes = [{ op: 'put' as const, path: mediaKey(name), bytes: new TextEncoder().encode(`${JSON.stringify({ alt }, null, 2)}\n`) }];
        assertContentWriteScope(writes.map((w) => w.path));
        await f.store.commit(writes, { message: `studio: kép alt szövege — ${name}`, expectedVersion: await f.store.head() });
      });
      changed = true;
    }
    const list = await listSiteImages(f.store, {}, lang);
    const differingUses = list.ok ? (list.images.find((i) => i.name === name)?.uses.filter((u) => u.alt !== alt) ?? []) : [];
    return {
      ok: true,
      name,
      alt,
      changed,
      differingUses,
      message: t(changed ? 'altSaved' : 'altUnchanged', { count: differingUses.length }, lang),
      ...(names.warnings.length > 0 ? { warnings: names.warnings } : {}),
    };
  } catch (err) {
    // The save's own translation (design D3): a missing capability and a conflict become named
    // answers instead of throwing into `toolFutas`.
    const v = valaszHibabol(err, lang);
    const code = v.ok ? 'mentes_sikertelen' : v.hiba;
    return refuse(code === 'konfliktus' ? 'draft_conflict' : (code as ApiHibaKod), v.ok ? '' : (v.uzenet ?? ''));
  }
}
