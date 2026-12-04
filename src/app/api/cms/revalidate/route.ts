/**
 * POST /api/cms/revalidate — a tár-repó push-webhookja (D7).
 *
 * Tézis: `openspec/changes/content-store-interface/` 4.4, 4.5.
 *
 * ⚠ A body NYERSEN kell, ezért `req.arrayBuffer()` és NEM `req.json()`. A parse →
 * re-szerializálás megváltoztatja a bájtokat, és az aláírás jogosan bukna. Az
 * értelmezés CSAK az ellenőrzés UTÁN jön — és akkor is a nyers bájtokból.
 *
 * A válasz szándékosan szűkszavú: aláírás-hibánál nem mondjuk meg, mi nem stimmelt.
 */
import { revalidatePath, revalidateTag } from 'next/cache';

import { CONTENT_TAG } from '@/lib/content-store/l2-cache';
import { frissitUt, ROUTE_HANDLEREK } from '@/lib/content-store/frissit-ut';
import { invalidateContentHead } from '@/lib/content-store/server';
import { pushUtak, verifySignature } from '@/lib/content-store/tar-webhook';
import { tokenProbePing } from '@/lib/content-store/token-probe';

export const dynamic = 'force-dynamic';

export { CONTENT_TAG };

/**
 * ⚠ A Next 16 `revalidateTag`-je KÉT argumentumot kér: `(tag, profile)`, ahol a profil
 * egy cache-élettartam neve vagy `{ expire }`. Mérve a telepített típusban
 * (`next/dist/server/web/spec-extension/revalidate.d.ts:9`) — az egyargumentumú alak a
 * korábbi major maradványa, és `tsc`-n bukik.
 *
 * `expire: 0` = AZONNAL járjon le. Ez a webhook egyetlen feladata: a fej-kép dőljön el,
 * a következő olvasás menjen a tárig.
 */
const EXPIRE_NOW = { expire: 0 } as const;

export async function POST(request: Request): Promise<Response> {
  const raw = new Uint8Array(await request.arrayBuffer());
  const verdict = verifySignature(
    raw,
    request.headers.get('x-hub-signature-256'),
    process.env.STUDIO_TAR_WEBHOOK_SECRET,
  );

  if (!verdict.ok) {
    // SEMMI nem invalidálódik. A `reason` csak a logba való, a válaszba nem.
    console.warn(`[tar-webhook] elutasítva: ${verdict.reason}`);
    return new Response(verdict.status === 401 ? 'unauthorized' : 'not configured', {
      status: verdict.status,
    });
  }

  // studio-self-host-setup D3: on the own line a verified `ping` runs the token probe instead of a revalidation. Every
  // other event, and the hosted line's ping, goes on below as before.
  const probe = await tokenProbePing({
    verified: verdict.ok,
    event: request.headers.get('x-github-event'),
    env: process.env as Record<string, string | undefined>,
  });
  if (probe) return probe;

  // The public deploy's L2 entries (`l2-next.ts`, `public-read-cache`) carry this tag: dropping it drops the head and
  // every document with it. This instance's own L1 head goes too (server.ts). On a VPS this instance is the only one;
  // on a multi-instance host every OTHER warm instance keeps its L1 head for up to 10 s (a known residual).
  invalidateContentHead();
  revalidateTag(CONTENT_TAG, EXPIRE_NOW);

  // `store-page-catch-all` D5 — a push változás-listájából az érintett utak; bizonytalanul MINDEN.
  let payload: unknown = null;
  try {
    payload = JSON.parse(new TextDecoder().decode(raw));
  } catch {
    payload = null;
  }
  const frissites = pushUtak(payload);
  if (frissites.minden) {
    revalidatePath('/', 'layout');
    // ⚠ Measured 2026-11-01 on Vercel (a hosted tenant, v0.9.1): after a page publish this branch ran, `llms.txt` was
    // rebuilt, and `/sitemap.xml` was not, for over an hour (no regenerate line, every GET from the cache). The root
    // layout form does not reach the sitemap's own tag (`_N_T_/sitemap.xml/`, see `frissit-ut.ts`); naming it does.
    for (const ut of ROUTE_HANDLEREK) frissitUt(ut);
    console.info('[tar-webhook] frissítve: minden (menü, ismeretlen fájl vagy értelmezhetetlen payload)');
    return Response.json({ revalidated: true, tag: CONTENT_TAG, minden: true });
  }
  for (const ut of frissites.utak) frissitUt(ut);
  console.info(`[tar-webhook] frissítve: ${frissites.utak.length} út — ${frissites.utak.join(', ')}`);
  return Response.json({ revalidated: true, tag: CONTENT_TAG, utak: frissites.utak });
}
