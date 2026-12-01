/**
 * PLUGIN-REPÓ HOZZÁFÉRÉS — `tenant-plugin-marketplace` 3.1. A döntések a `plugin-hozzaferes.ts`-ben;
 * ez a burok.
 */
import { requireStudioGate } from '@/lib/studio/api-auth';
import { nemTamogatottMetodus, studioApiKapu } from '@/lib/studio/api-kapu';
import { readStudioAuthConfig, studioAuthDeps } from '@/lib/studio/api-deps';
import { kapuHibaValasz } from '@/lib/studio/api-valasz';
import { pluginGitEnv, pluginHozzaferes } from '@/lib/studio/plugin-hozzaferes';
import { studioEditorStore } from '@/lib/studio/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request): Promise<Response> {
  // ⚠⚠ A LÉTEZÉS KAPUJA ELSŐNEK (`api-kapu.ts`) — kikapcsolt Studión ez az út sincs.
  const zarva = studioApiKapu();
  if (zarva !== null) return zarva;
  return pluginHozzaferes(request, {
    git: pluginGitEnv(),
    kapu: (r) => requireStudioGate(r, studioAuthDeps(readStudioAuthConfig(), studioEditorStore()), 'content.read'),
    kapuHiba: (err) => kapuHibaValasz(err, 'content.read'),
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
