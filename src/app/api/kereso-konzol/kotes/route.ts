/**
 * GET /api/kereso-konzol/kotes — the site's proof that it is served from its content repo (`kereso-konzol` D3). The
 * central Search Console reader fetches it before it reads a property for this tenant. Public by design; the secret it
 * is made from never appears. 404 without the secret.
 */
import { kotesErtek } from '@/lib/kereso-konzol/kotes';
import { SITE_URL } from '@/lib/seo';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(): Promise<Response> {
  const ertek = kotesErtek(process.env.STUDIO_CONTENT_TOKEN_SECRET, SITE_URL);
  if (ertek === null) return new Response(null, { status: 404 });
  return new Response(ertek, { headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' } });
}
