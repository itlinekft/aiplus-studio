/**
 * A FELTÖLTÖTT KÉP KISZOLGÁLÁSA — `studio-images` D5; size variants: `r2-media-variants` (`?w=<width>`).
 *
 * ⚠ NYILVÁNOS, hitelesítés nélkül, és NEM a `/api/studio/` alatt: a publikált lap képe a
 * Studio kikapcsolt állapotában is kell. A draft-képet a kitalálhatatlan tartalom-hash név
 * védi, ugyanúgy, mint a referenciában.
 *
 * The decisions (the name check, the closed width ladder, the cache headers, the fail-open fallback) are in
 * `serveAsset` (`src/lib/studio/asset-serve.ts`); this file only wires the store and the real resizer.
 */
import { contentStore } from '@/lib/content-store/server';
import { serveAsset, sharpResize } from '@/lib/studio/asset-serve';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request, ctx: { params: Promise<{ name: string }> }): Promise<Response> {
  const { name } = await ctx.params;
  return serveAsset(contentStore().assets, name, new URL(request.url).search, sharpResize);
}
