/**
 * `GET /api/studio/social-kep-csomag?id=<post id>` — `kozossegi-anyagok` D4. Every image of an APPROVED post in one
 * ZIP, in the carousel's order (`<id>-01.jpg`, `<id>-02.jpg` …), so the person puts a carousel up by hand without ten
 * downloads. The single images keep their own links (`/api/assets/<name>`); this adds the bundle.
 *
 * - The gate is the usual one, with `content.read`: the post id is not a secret the way an asset's content hash is.
 * - Only an approved post: the tab offers the download after approval, and the bundle is what goes out.
 * - Nothing is written; the log line carries the id's platform, the count and the bytes, never content.
 *
 * ⚠ Imports are RELATIVE (Node tests load this module).
 */
import type { AssetStore, ContentStore } from '../content-store/contract.ts';
import { SOCIAL_POSZT_ID_RE } from './social-poszt.ts';
import { olvasSocialPoszt } from './social-poszt-tar.ts';
import type { Subject } from './types.ts';
import { mcpNext } from './mcp-copy.ts';
import { aiSurfaceLanguage, resultLang } from './ai-surface-language.ts';
import { resolveCopy } from '../copy-resolver.ts';
import { zipIr } from './zip-iro.ts';

const CIMKE = '[studio/social-kep-csomag]';

export type SocialKepCsomagFuggosegek = {
  /** A subject with `content.read`, or a throw (401 / 403). */
  readonly kapu: (request: Request) => Promise<Subject>;
  readonly kapuHiba: (err: unknown) => Response;
  readonly store: ContentStore;
  readonly assets: Pick<AssetStore, 'read'>;
};

const hiba = (status: number, error: string, message: string, nextStep: string) =>
  Response.json({ ok: false, error, message, nextStep }, { status, headers: { 'cache-control': 'no-store' } });

/** The file names inside the ZIP: the post id, the 1-based position padded so they sort in order, the extension. */
export function csomagNevek(id: string, kepek: readonly string[]): string[] {
  const szel = String(kepek.length).length < 2 ? 2 : String(kepek.length).length;
  return kepek.map((k, i) => `${id}-${String(i + 1).padStart(szel, '0')}${k.slice(k.lastIndexOf('.'))}`);
}

export async function socialKepCsomag(request: Request, f: SocialKepCsomagFuggosegek): Promise<Response> {
  let subject: Subject;
  try {
    subject = await f.kapu(request);
  } catch (err) {
    return f.kapuHiba(err);
  }
  const lang = resultLang(aiSurfaceLanguage());
  const id = new URL(request.url).searchParams.get('id') ?? '';
  if (!SOCIAL_POSZT_ID_RE.test(id)) {
    return hiba(400, 'ervenytelen_id', resolveCopy('mcp.socialImage.zipInvalidId', {}, lang), mcpNext('socialImage.zipInvalidId'));
  }
  // only the stored post is read here: the demo setting changes findings, not the images
  const v = await olvasSocialPoszt({ store: f.store, demo: false }, id);
  if (!v.ok) return hiba(404, 'not_found', resolveCopy('studio.socialStore.notFound', {}, lang), mcpNext('socialImage.zipNotFound'));
  const { poszt } = v;
  // `meta-kapu` D5: a sent post keeps its download, so the images can still be posted by hand elsewhere
  if (poszt.allapot !== 'jovahagyva' && poszt.allapot !== 'kikuldve') {
    return hiba(409, 'nincs_jovahagyva', resolveCopy('mcp.socialImage.zipNotApproved', {}, lang), mcpNext('socialImage.zipNotApproved'));
  }
  if (poszt.kepek.length === 0) return hiba(404, 'nincs_kep', resolveCopy('mcp.socialImage.zipNoImage', {}, lang), mcpNext('socialImage.zipNoImage'));
  const nevek = csomagNevek(id, poszt.kepek);
  const bejegyzesek = [];
  for (const [i, kep] of poszt.kepek.entries()) {
    const adat = await f.assets.read(kep);
    if (adat === null) {
      console.warn(`${CIMKE} WARNING ${id}: image ${i + 1} of ${poszt.kepek.length} is missing from the asset store`);
      return hiba(404, 'kep_nem_talalhato', resolveCopy('mcp.socialImage.zipImageMissing', { i: i + 1 }, lang), mcpNext('socialImage.zipImageMissing'));
    }
    bejegyzesek.push({ nev: nevek[i]!, adat });
  }
  const zip = zipIr(bejegyzesek);
  console.info(`${CIMKE} ${subject.origin}:${subject.editor.id} ${id}: ${bejegyzesek.length} image(s), ${zip.byteLength} bytes`);
  return new Response(zip as BodyInit, {
    headers: {
      'content-type': 'application/zip',
      'content-disposition': `attachment; filename="${id}-kepek.zip"`,
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
    },
  });
}
