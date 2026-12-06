/**
 * A TÁROLT DESIGN ELEMZÉSE A DOBOZBAN — `design-upload` D4 (döntés: a szerver a design feltöltése után dolgozik).
 *
 * Az adapter Chromiumot kíván, ami a Vercel-függvényben nincs, ezért a doboz `design-service`-e futtatja. A mag csak
 * egy aláírt kérést küld: `{ repo, branch, version, ts, nonce }`, HMAC-SHA256 a telepítés WRITE kérés-titkával a
 * token-szolgáltatás kanonikus alakjára (`kind: "design-analyze"`, a törzs sha256-ja). A doboz a token-szolgáltatással
 * ellenőrizteti, és csak annak igenje után olvas. Modellt senki nem hív, és semmi nem íródik.
 *
 * - **Box URL nélkül `not_configured`**, ahogy a git-backend nélküli telepítésen is: a tool ott van, a doboz nincs.
 * - **Ha a doboz nem érhető el**, nevesített `analysis_unavailable`, a tárolt design érintetlen.
 * - ⚠ A titok és az aláírás nem kerül naplóba és válaszba.
 */
import { createHash, createHmac, randomBytes } from 'node:crypto';
import { z } from 'zod';
import { aiSurfaceLanguage, resultLang } from './ai-surface-language.ts';
import { mcpNext, mcpParam } from './mcp-copy.ts';
import { resolveCopy, type CopyLang } from '../copy-resolver.ts';

import type { ContentStore } from '../content-store/contract.ts';
import { DESIGN_GYOKER, designManifest, designVerziok, manifestForma } from './design-feltoltes.ts';
import { FILL_IN_RE } from './placeholder-gate.ts';
import { vonalSzoveg } from './sajat-vonal.ts';

const CIMKE = '[studio/design]';
export const ELEMZES_IDOKORLAT_MS = 50_000;

export const AnalyzeDesignSchema = {
  version: z.number().int().positive().optional().describe(mcpParam('analyze_design', 'version')),
};

export type ElemzesHibaKod = 'not_configured' | 'no_such_version' | 'analysis_unavailable' | 'analysis_refused';

export const ELEMZES_UZENETEK: Readonly<Record<ElemzesHibaKod, { readonly nextStep: string }>> = {
  not_configured: {
    // studio-self-host-mode D8: the design service is operator-only
    get nextStep() {
      return vonalSzoveg(mcpNext('designAnalysis.notConfiguredOperator'), 'designServiceOwn', undefined, resultLang(aiSurfaceLanguage()));
    },
  },
  no_such_version: {
    get nextStep() {
      return mcpNext('designAnalysis.noSuchVersion');
    },
  },
  analysis_unavailable: {
    get nextStep() {
      return mcpNext('designAnalysis.unavailable');
    },
  },
  analysis_refused: {
    get nextStep() {
      return mcpNext('designAnalysis.refused');
    },
  },
};

const ELEMZES_KULCS: Record<ElemzesHibaKod, string> = {
  not_configured: 'mcp.designAnalysis.notConfigured',
  no_such_version: 'mcp.designAnalysis.noSuchVersion',
  analysis_unavailable: 'mcp.designAnalysis.unavailable',
  analysis_refused: 'mcp.designAnalysis.refused',
};

export type ElemzesHiba = { ok: false; error: ElemzesHibaKod; message: string; nextStep: string };
const hiba = (error: ElemzesHibaKod, lang?: CopyLang): ElemzesHiba => ({
  ok: false,
  error,
  message: resolveCopy(ELEMZES_KULCS[error], {}, lang),
  ...ELEMZES_UZENETEK[error],
});

export type ElemzesBeallitas = {
  /** A doboz design-szolgáltatása (`STUDIO_DESIGN_SERVICE_URL`), `https://…`. */
  readonly url: string | undefined;
  /** A telepítés write kérés-titka (`STUDIO_CONTENT_TOKEN_SECRET`). */
  readonly secret: string | undefined;
  readonly repo: string | undefined;
  readonly branch: string | undefined;
};

export function elemzesBeallitas(env: Record<string, string | undefined>): ElemzesBeallitas {
  return {
    url: env.STUDIO_DESIGN_SERVICE_URL?.trim() || undefined,
    secret: env.STUDIO_CONTENT_TOKEN_SECRET?.trim() || undefined,
    repo: env.STUDIO_CONTENT_REPO?.trim() || undefined,
    branch: env.STUDIO_CONTENT_BRANCH?.trim() || undefined,
  };
}

/** A token-szolgáltatás `boxKanonikus`-a; a `token-szolgaltatas.vektorok.json` `boxVectors` része méri. */
export function elemzesKanonikus(k: { repo: string; ts: number; nonce: string }, bodySha256: string): string {
  return JSON.stringify({ repo: k.repo, scope: 'write', ts: k.ts, nonce: k.nonce, kind: 'design-analyze', body_sha256: bodySha256 });
}

function urlRendben(nyers: string): boolean {
  try {
    const u = new URL(nyers);
    const helyi = u.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].includes(u.hostname);
    return (u.protocol === 'https:' || helyi) && !u.username && !u.password;
  } catch {
    return false;
  }
}

export async function designElemez(
  store: ContentStore,
  b: ElemzesBeallitas,
  be: { readonly version?: number },
  fetchFn: typeof fetch = fetch,
  most: () => number = Date.now,
  lang?: CopyLang,
): Promise<Record<string, unknown>> {
  if (!b.url || !b.secret || !b.repo || !b.branch || !urlRendben(b.url)) {
    if (b.url && !urlRendben(b.url)) console.warn(`${CIMKE} a STUDIO_DESIGN_SERVICE_URL csak https:// lehet (helyi próbán http://127.0.0.1)`);
    return hiba('not_configured', lang);
  }
  const verziok = await designVerziok(store);
  const version = be.version ?? verziok.at(-1);
  if (version === undefined || !verziok.includes(version)) return hiba('no_such_version', lang);

  const k = { repo: b.repo, branch: b.branch, version, ts: Math.floor(most() / 1000), nonce: randomBytes(16).toString('hex') };
  const torzs = JSON.stringify(k);
  const alairas = createHmac('sha256', b.secret).update(elemzesKanonikus(k, createHash('sha256').update(torzs).digest('hex'))).digest('hex');
  let v: Response;
  try {
    v = await fetchFn(`${b.url.replace(/\/+$/, '')}/v1/analyze`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-aiplus-signature': alairas },
      body: torzs,
      signal: AbortSignal.timeout(ELEMZES_IDOKORLAT_MS),
    });
  } catch (e) {
    console.warn(`${CIMKE} analyze_design v${version}: a doboz nem érhető el (${e instanceof Error ? e.name : 'ismeretlen'})`);
    return hiba('analysis_unavailable', lang);
  }
  if (v.status === 401) {
    console.warn(`${CIMKE} analyze_design v${version}: a doboz elutasította (401)`);
    return hiba('analysis_refused', lang);
  }
  if (v.status === 404) return hiba('no_such_version', lang);
  if (v.status !== 200) {
    console.warn(`${CIMKE} analyze_design v${version}: a doboz ${v.status}-t adott`);
    return hiba('analysis_unavailable', lang);
  }
  let j: Record<string, unknown>;
  try {
    j = (await v.json()) as Record<string, unknown>;
  } catch {
    return hiba('analysis_unavailable', lang);
  }
  // `design-utod` D3: the shape is the core's record (the stored manifest), not the box's guess from the files.
  const manifest = await designManifest(store, version);
  const forma = manifest === null ? 'archivum' : manifestForma(manifest);
  const posztok = Array.isArray(j.posztKepek) ? j.posztKepek.length : 0;
  const placeholders = await designPlaceholders(store, version);
  // `design-analysis-keeps-tenant-blocks`: sections that keep the site's own block types go to the design job, never to
  // developer work; the box's report lists them in `kept`.
  const kept = Array.isArray(j.kept) ? j.kept.length : 0;
  console.info(`${CIMKE} analyze_design v${version}: itelet=${String(j.itelet)}, forma=${forma}, posztKepek=${posztok}, kept=${kept}`);
  return {
    ...j,
    forma,
    placeholders,
    nextStep:
      mcpNext(j.itelet === 'kritikus' ? 'designAnalysis.critical' : 'designAnalysis.ready') +
      (kept > 0 && j.itelet !== 'kritikus' ? ` ${mcpNext('designAnalysis.kept', { count: kept })}` : '') +
      ((j.tenantTypes as { status?: unknown } | undefined)?.status === 'unavailable' ? ` ${mcpNext('designAnalysis.tenantTypesUnavailable')}` : '') +
      (posztok > 0 ? ` ${mcpNext('designAnalysis.socialImages', { count: posztok })}` : '') +
      (placeholders.length > 0
        ? ` ${mcpNext('designAnalysis.placeholders', { count: placeholders.reduce((n, h) => n + h.texts.length, 0) })}`
        : ''),
  };
}

/**
 * The fill-in placeholders („[KITÖLTENDŐ…]", the brief's rule for a fact the client did not give) in a stored
 * version's boards, per file. Found here, before the job, they are fixed in the design once; found at publish, every
 * page holding one is refused (`placeholder-gate.ts`).
 */
export async function designPlaceholders(store: ContentStore, version: number): Promise<{ file: string; texts: string[] }[]> {
  const out: { file: string; texts: string[] }[] = [];
  for (const path of await store.list(`${DESIGN_GYOKER}/v${version}/`)) {
    if (!path.endsWith('.html')) continue;
    const doc = await store.read(path);
    if (doc === null) continue;
    const text = new TextDecoder().decode(doc.bytes).replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]+>/g, ' ');
    const found = [...text.matchAll(/\[\[?\s*KIT[ÖO]LTEND[ŐÖO][^\]]{0,80}\]?\]?/gi)].map((m) => m[0].replace(/\s+/g, ' ').trim());
    if (found.length && FILL_IN_RE.test(found[0]!)) out.push({ file: path.split('/').pop()!, texts: [...new Set(found)] });
  }
  return out;
}
