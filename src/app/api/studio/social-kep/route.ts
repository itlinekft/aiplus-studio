/**
 * A KÖZÖSSÉGI POSZT KÉPÉNEK RAJZOLÁSA — `kozossegi-kep` D7. A döntések a `social-kep-keres.ts`-ben; ez a burok.
 *
 * ⚠ Node runtime: a rajzoló `node:fs`-ből olvassa a weboldal token-CSS-ét, és a `next/og` Node-ágát hívja.
 */
import { routing } from '@/i18n/routing';
import { contentStore } from '@/lib/content-store/server';
import { SITE_URL } from '@/lib/seo';
import { requireStudioGate } from '@/lib/studio/api-auth';
import { readStudioAuthConfig, studioAuthDeps } from '@/lib/studio/api-deps';
import { nemTamogatottMetodus, studioApiKapu } from '@/lib/studio/api-kapu';
import { kapuHibaValasz } from '@/lib/studio/api-valasz';
import { resolveAuditBackend } from '@/lib/studio/audit/resolve';
import { studioEditorStore } from '@/lib/studio/server';
import { socialKepKeres } from '@/lib/studio/social-kep-keres';
import { tenantSocialKepRajzolo } from '@/lib/studio/social-kep-szerver';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request): Promise<Response> {
  // ⚠⚠ A LÉTEZÉS KAPUJA ELSŐNEK (`api-kapu.ts`) — kikapcsolt Studión ez az út sincs.
  const zarva = studioApiKapu();
  if (zarva !== null) return zarva;
  return socialKepKeres(request, {
    kapu: (r) => requireStudioGate(r, studioAuthDeps(readStudioAuthConfig(), studioEditorStore()), 'content.write'),
    kapuHiba: (err) => kapuHibaValasz(err, 'content.write'),
    fuggosegek: (subject) => {
      const { store, assets } = contentStore();
      const { backend } = resolveAuditBackend(process.env);
      return { store, assets, kepTar: assets, subject, audit: { backend }, siteUrl: SITE_URL, nyelvek: routing.locales, rajzolo: tenantSocialKepRajzolo() };
    },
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
