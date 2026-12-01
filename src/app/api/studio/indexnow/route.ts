/**
 * THE OPERATOR'S INDEXNOW REQUEST — `kereshetoseg-uzem` D1. After a pushed operator publish the operator step
 * (`scripts/operator/indexnow.ts`) POSTs a signed `indexnow` request; the Studio announces the named pages and
 * articles with its own key and its own rules, and answers the outcome. The decision is in `src/lib/indexnow-keres.ts`.
 *
 * 404 on a Studio that is switched off (`studioApiKapu`) · 503 no console key · 401 unknown key or bad signature ·
 * 400 any other refusal · 200 the ping's result (`{kuldve, kod}` or `{kuldve, status, elfogadva, urlSzam}` or
 * `{kuldve, hiba, urlSzam}`).
 */
import { indexNowKeres } from '@/lib/indexnow-keres';
import { indexNowFuttat, nyilvanosUrlok } from '@/lib/indexnow-szerver';
import { konzolKulcsok } from '@/lib/oldal/konzol-kerdes';
import { nemTamogatottMetodus, studioApiKapu } from '@/lib/studio/api-kapu';
import { berlo } from '@/tenant';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request): Promise<Response> {
  const zarva = studioApiKapu();
  if (zarva !== null) return zarva;
  // The size check is the decision's (`MAX_INDEXNOW_KERDES`), as on the status route.
  const v = await indexNowKeres(new Uint8Array(await request.arrayBuffer()), {
    kulcsok: konzolKulcsok(process.env),
    berloId: berlo.azonossag.id,
    most: new Date(),
    urlok: nyilvanosUrlok,
    futtat: indexNowFuttat,
  });
  return Response.json(v.body, { status: v.status, headers: { 'cache-control': 'no-store' } });
}

// ⚠ A hiányzó igék is kapun mennek át (l. `belepes/route.ts`).
const tiltott = nemTamogatottMetodus('POST');
export async function GET(): Promise<Response> {
  return tiltott();
}
export async function DELETE(): Promise<Response> {
  return tiltott();
}
