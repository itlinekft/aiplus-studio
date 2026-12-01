/**
 * KEZDŐ DESIGN FELTÖLTÉSE — `design-upload` D2. A döntések a `design-feltoltes.ts`-ben; ez a burok.
 *
 * ⚠ Node runtime: a jegy-ellenőrzés, a zip-kibontás és a hash `node:*` modult kíván.
 */
import { requireStudioGate } from '@/lib/studio/api-auth';
import { nemTamogatottMetodus, studioApiKapu } from '@/lib/studio/api-kapu';
import { readStudioAuthConfig, studioAuthDeps } from '@/lib/studio/api-deps';
import { kapuHibaValasz } from '@/lib/studio/api-valasz';
import { contentStore } from '@/lib/content-store/server';
import { designFeltoltes } from '@/lib/studio/design-feltoltes';
import { studioEditorStore } from '@/lib/studio/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request): Promise<Response> {
  // ⚠⚠ A LÉTEZÉS KAPUJA ELSŐNEK (`api-kapu.ts`) — kikapcsolt Studión ez az út sincs.
  const zarva = studioApiKapu();
  if (zarva !== null) return zarva;
  return designFeltoltes(request, {
    store: contentStore().store,
    titok: process.env.STUDIO_OAUTH_SIGNING_SECRET?.trim(),
    kapu: (r) => requireStudioGate(r, studioAuthDeps(readStudioAuthConfig(), studioEditorStore()), 'content.write'),
    kapuHiba: (err) => kapuHibaValasz(err, 'content.write'),
  });
}

// ⚠ A hiányzó igék is kapun mennek át (l. `belepes/route.ts`).
const tiltott = nemTamogatottMetodus('POST');
export async function GET(): Promise<Response> {
  return tiltott();
}
export async function DELETE(): Promise<Response> {
  return tiltott();
}
