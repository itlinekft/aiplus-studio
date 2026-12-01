/**
 * GET /<key>.txt → here — the IndexNow key file (`kereshetoseg-mag` D4). `next.config.ts` rewrites a 32-hex `.txt`
 * name at the site root to this route, because a file-name segment cannot be dynamic in the App Router. The key is
 * derived, not stored (`src/lib/indexnow.ts`, D3): the right name gets the key as plain text, any other name 404.
 *
 * The key is public by design (IndexNow fetches it to prove the host is ours); the secret it comes from never
 * appears.
 */
import { kulcsFajl } from '@/lib/indexnow';
import { SITE_URL } from '@/lib/seo';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(_request: Request, { params }: { params: Promise<{ kulcs: string }> }): Promise<Response> {
  const { kulcs } = await params;
  const valasz = kulcsFajl(kulcs, process.env.STUDIO_TAR_WEBHOOK_SECRET, SITE_URL);
  if (valasz === null) return new Response(null, { status: 404 });
  return new Response(valasz, { headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'public, max-age=3600' } });
}
