/**
 * `GET /api/block-types/?types=tenant-a,tenant-b` — which of the asked tenant block types this build registers
 * (`live-block-types` D1). Public and outside `/api/studio/` on purpose: a live deployment with the Studio off must
 * answer too, and every route under `/api/studio/` is gated. Presence only, at most 20 names, `no-store`.
 */
import { osszesBlokkTipus } from '../../../lib/blocks/berlo-tipusok.ts';
import { presenceAnswer } from '../../../lib/blocks/block-types-presence.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request): Promise<Response> {
  const answer = presenceAnswer(new URL(request.url).searchParams.get('types'), osszesBlokkTipus());
  return new Response(JSON.stringify(answer.body), {
    status: answer.status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });
}
