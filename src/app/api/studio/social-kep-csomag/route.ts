/**
 * EGY JÓVÁHAGYOTT POSZT ÖSSZES KÉPE EGY ZIP-BEN — `kozossegi-anyagok` D4. A döntések a `social-kep-csomag.ts`-ben; ez a burok.
 */
import { contentStore } from '@/lib/content-store/server';
import { requireStudioGate } from '@/lib/studio/api-auth';
import { readStudioAuthConfig, studioAuthDeps } from '@/lib/studio/api-deps';
import { nemTamogatottMetodus, studioApiKapu } from '@/lib/studio/api-kapu';
import { kapuHibaValasz } from '@/lib/studio/api-valasz';
import { studioEditorStore } from '@/lib/studio/server';
import { socialKepCsomag } from '@/lib/studio/social-kep-csomag';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request): Promise<Response> {
  // ⚠⚠ A LÉTEZÉS KAPUJA ELSŐNEK (`api-kapu.ts`) — kikapcsolt Studión ez az út sincs.
  const zarva = studioApiKapu();
  if (zarva !== null) return zarva;
  const { store, assets } = contentStore();
  return socialKepCsomag(request, {
    kapu: (r) => requireStudioGate(r, studioAuthDeps(readStudioAuthConfig(), studioEditorStore()), 'content.read'),
    kapuHiba: (err) => kapuHibaValasz(err, 'content.read'),
    store,
    assets,
  });
}

// ⚠ A hiányzó igék is kapun mennek át (l. `belepes/route.ts`).
const tiltott = nemTamogatottMetodus('GET');
export async function POST(): Promise<Response> {
  return tiltott();
}
export async function DELETE(): Promise<Response> {
  return tiltott();
}
