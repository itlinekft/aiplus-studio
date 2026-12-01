/**
 * LOGO UPLOAD FOR THE BRAND KIT — `marka-keszlet` D3. The decisions are in `src/lib/marka/tar.ts`; this is the wrapper.
 *
 * ⚠ Node runtime: the ticket check and the content hash need `node:crypto`.
 */
import { requireStudioGate } from '@/lib/studio/api-auth';
import { nemTamogatottMetodus, studioApiKapu } from '@/lib/studio/api-kapu';
import { readStudioAuthConfig, studioAuthDeps } from '@/lib/studio/api-deps';
import { kapuHibaValasz } from '@/lib/studio/api-valasz';
import { contentStore } from '@/lib/content-store/server';
import { markaFeltoltes } from '@/lib/marka/tar';
import { studioEditorStore } from '@/lib/studio/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request): Promise<Response> {
  // ⚠⚠ The existence gate first (`api-kapu.ts`): on a Studio that is switched off this path does not exist either.
  const zarva = studioApiKapu();
  if (zarva !== null) return zarva;
  return markaFeltoltes(request, {
    store: contentStore().store,
    titok: process.env.STUDIO_OAUTH_SIGNING_SECRET?.trim(),
    kapu: (r) => requireStudioGate(r, studioAuthDeps(readStudioAuthConfig(), studioEditorStore()), 'content.write'),
    kapuHiba: (err) => kapuHibaValasz(err, 'content.write'),
  });
}

// ⚠ The unsupported verbs go through the gate too (see `belepes/route.ts`).
const tiltott = nemTamogatottMetodus('POST');
export async function GET(): Promise<Response> {
  return tiltott();
}
export async function DELETE(): Promise<Response> {
  return tiltott();
}
