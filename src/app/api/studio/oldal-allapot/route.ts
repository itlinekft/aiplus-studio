/**
 * THE CONSOLE'S STATUS CALL — `first-run-in-desktop` 6.1, design D6/D6a. The console POSTs a signed `site-status`
 * query; to v1 the Studio answers exactly `{allapot, elesitve, elsoKapcsolat}` from `oldal.json`, to v2
 * (`kereshetoseg-uzem` D3) also `v` and `kereshetoseg`: the AI-readiness score from the head-keyed cache (D4), which
 * waits at most 1.5 s and finishes a slow computation after the response. The decisions are in
 * `src/lib/oldal/konzol-kerdes.ts` and `src/lib/ai-keszultseg/konzol.ts`; this is the shell.
 *
 * 404 on a Studio that is switched off (`studioApiKapu`) · 503 when `STUDIO_KONZOL_KULCSOK` holds no usable key
 * (the fix is named, principle 6) · 401 unknown key or bad signature · 400 any other refusal · 200 the answer.
 */
import { after } from 'next/server';

import { konzolKereshetoseg } from '@/lib/ai-keszultseg/konzol';
import { aiKeszultsegMeres } from '@/lib/ai-keszultseg/szerver';
import { contentStore } from '@/lib/content-store/server';
import { KerdesElutasitva, KONZOL_KULCSOK_ENV, kerdesEllenoriz, konzolKulcsok, konzolValasz, konzolValaszV2, MAX_KERDES } from '@/lib/oldal/konzol-kerdes';
import { ContentTokenRejectedError } from '@/lib/content-store/token-state';
import { readOldal } from '@/lib/oldal/read';
import { nemTamogatottMetodus, studioApiKapu } from '@/lib/studio/api-kapu';
import { berlo } from '@/tenant';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const valasz = (status: number, body: Record<string, unknown>) =>
  Response.json(body, { status, headers: { 'cache-control': 'no-store' } });

export async function POST(request: Request): Promise<Response> {
  const zarva = studioApiKapu();
  if (zarva !== null) return zarva;
  const kulcsok = konzolKulcsok(process.env);
  if (!kulcsok) {
    console.warn(`[konzol-kerdes] WARNING no trusted console key — 503`);
    return valasz(503, { hiba: 'nincs_kulcs', javitas: `Set the ${KONZOL_KULCSOK_ENV} variable: provision konzol-kulcs --berlo ${berlo.azonossag.id}` });
  }
  const bajtok = new Uint8Array(await request.arrayBuffer());
  if (bajtok.length > MAX_KERDES) return valasz(400, { hiba: 'boritek' });
  try {
    const { kid, v } = kerdesEllenoriz(bajtok, kulcsok, berlo.azonossag.id, new Date());
    const { store } = contentStore();
    const o = await readOldal(store);
    console.info(`[konzol-kerdes] állapot kiadva (kid ${kid}, v${v}): ${o.allapot}`);
    if (v === 1) return valasz(200, konzolValasz(o));
    const k = await konzolKereshetoseg({ fej: async () => (await store.head()).oid, szamol: () => aiKeszultsegMeres(store) });
    if (k.folytat) after(() => k.folytat!);
    return valasz(200, konzolValaszV2(o, k.kereshetoseg));
  } catch (err) {
    if (err instanceof ContentTokenRejectedError) return valasz(503, { hiba: err.code });
    if (!(err instanceof KerdesElutasitva)) throw err;
    console.warn(`[konzol-kerdes] WARNING elutasítva: ${err.kod}`);
    return valasz(err.kod === 'kulcs' || err.kod === 'alairas' ? 401 : 400, { hiba: err.kod });
  }
}

// ⚠ A hiányzó igék is kapun mennek át (l. `belepes/route.ts`).
const tiltott = nemTamogatottMetodus('POST');
export async function GET(): Promise<Response> {
  return tiltott();
}
export async function DELETE(): Promise<Response> {
  return tiltott();
}
