/**
 * `POST /api/studio/social-kep` — `kozossegi-kep` D7. The Studio tab's „Kép rajzolása" button calls it with the
 * person's session; the MCP tool `render_social_post_image` calls the same core (`kepRajzolSocialPoszt`) with a
 * bearer. The route file is a thin shell (existence gate + dependencies); the decisions are here, so the selftest
 * measures them with a `Request`, offline.
 *
 * - The gate is the usual one: a session or a bearer with `content.write` (401 without a subject, 403 without the
 *   right). Rendering is a draft edit, so a machine may ask for it; approval is not reachable from here.
 * - JSON only (`content-type: application/json`, at most 16 KB): a cross-site form cannot send it without a CORS
 *   preflight, and the session cookie is `SameSite=Lax` besides.
 * - The answer is the MCP tool's answer shape (`rajzolasValaszKi`), with the Studio link relative to this host.
 *
 * ⚠ Imports are RELATIVE (Node tests load this module).
 */
import { z } from 'zod';

import { RenderSocialPostImageSchema, rajzolasValaszKi } from './social-mcp.ts';
import { kepRajzolSocialPoszt, type SocialKepFuggosegek } from './social-poszt-tar.ts';
import type { Subject } from './types.ts';
import { mcpNext } from './mcp-copy.ts';
import { aiSurfaceLanguage, resultLang } from './ai-surface-language.ts';
import { resolveCopy } from '../copy-resolver.ts';

const CIMKE = '[studio/social-kep]';
export const SOCIAL_KEP_KERES_MAX = 16 * 1024;

export type SocialKepKeresFuggosegek = {
  /** A subject with `content.write`, or a throw (401 / 403). */
  readonly kapu: (request: Request) => Promise<Subject>;
  readonly kapuHiba: (err: unknown) => Response;
  /** The store, assets, audit, renderer … for this subject. */
  readonly fuggosegek: (subject: Subject) => SocialKepFuggosegek;
};

const valasz = (status: number, torzs: Record<string, unknown>) => Response.json(torzs, { status, headers: { 'cache-control': 'no-store' } });

const Torzs = z.object(RenderSocialPostImageSchema).strict();

/** The HTTP status of a refusal: the code decides, the body is the same answer the MCP tool gives. */
function statusz(error: string): number {
  if (error === 'not_found') return 404;
  // the same status `kapuHibaValasz` gives it at the gate
  if (error === 'nincs_jogosultsag') return 403;
  if (error === 'konfliktus') return 409;
  return 422;
}

export async function socialKepKeres(request: Request, f: SocialKepKeresFuggosegek): Promise<Response> {
  let subject: Subject;
  try {
    subject = await f.kapu(request);
  } catch (err) {
    return f.kapuHiba(err);
  }
  const lang = resultLang(aiSurfaceLanguage());
  if (!/^application\/json(;|$)/i.test(request.headers.get('content-type') ?? '')) {
    return valasz(415, { ok: false, error: 'json_kell', message: resolveCopy('mcp.socialImage.jsonRequired', {}, lang), nextStep: mcpNext('socialImage.jsonRequired') });
  }
  const nyers = await request.text();
  if (nyers.length > SOCIAL_KEP_KERES_MAX) {
    return valasz(413, { ok: false, error: 'tul_nagy', message: resolveCopy('mcp.socialImage.tooLarge', {}, lang), nextStep: mcpNext('socialImage.tooLarge') });
  }
  let adat: unknown;
  try {
    adat = JSON.parse(nyers);
  } catch {
    adat = null;
  }
  const b = Torzs.safeParse(adat);
  if (!b.success) {
    return valasz(400, {
      ok: false,
      error: 'rossz_keres',
      message: resolveCopy('mcp.socialImage.badRequest', {}, lang),
      nextStep: mcpNext('socialImage.badRequest'),
    });
  }
  const { id, formatum, diak, hatterKep } = b.data;
  const v = await kepRajzolSocialPoszt(f.fuggosegek(subject), id, { ...(formatum ? { formatum } : {}), ...(diak ? { diak } : {}), ...(hatterKep ? { hatterKep } : {}) });
  console.info(`${CIMKE} ${subject.origin}:${subject.editor.id} ${id} → ${v.ok ? 'ok' : v.error}`);
  return valasz(v.ok ? 200 : statusz(v.error), rajzolasValaszKi(v, ''));
}
