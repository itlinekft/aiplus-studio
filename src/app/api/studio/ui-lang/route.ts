/**
 * THE LANGUAGE STORE ROUTE: stores the signed-in editor's Studio language on their own record.
 *
 * The switch has already written the cookie; this adds the account side with a same-origin `fetch`, beside the page
 * refresh, so the new labels never wait for the write. The decisions (origin, content type, body cap, the closed body)
 * are in `src/lib/studio/ui-lang-route.ts` and the store's branches in `src/lib/studio/ui-lang-store.ts`, both tested
 * there; this file is the existence gate and the real wiring.
 *
 * It asks for a session only, no capability: any signed-in editor, a read-only one too, may set the language on their
 * own record, and without a session it writes nothing (the sign-in and invite pages show the switch too).
 *
 * 404 on a Studio that is switched off (`studioApiKapu`) · 403 not the Studio's own origin, or not JSON · 400 a body
 * that is missing, too long or not `{"lang": "hu" | "en"}` · 200 the store's reply `{ok, stored}`.
 */
import { nemTamogatottMetodus, studioApiKapu } from '@/lib/studio/api-kapu';
import { resolveAuditBackend } from '@/lib/studio/audit/resolve';
import { createThrottle, type Throttle } from '@/lib/studio/login-throttle';
import { currentSubject, studioEditorStore } from '@/lib/studio/server';
import { uiLangRequest } from '@/lib/studio/ui-lang-route';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Per worker, like the sign-in throttle: ten language writes per editor per five minutes. */
const THROTTLE_SLOT = Symbol.for('studio.uiLangThrottle');

function throttle(): Throttle {
  const g = globalThis as { [THROTTLE_SLOT]?: Throttle };
  return (g[THROTTLE_SLOT] ??= createThrottle({ mode: 'memory', limit: 10, windowSeconds: 300 }));
}

export async function POST(request: Request): Promise<Response> {
  // The existence gate first: on a deploy without the Studio this path answers as a missing one.
  const zarva = studioApiKapu();
  if (zarva !== null) return zarva;
  return uiLangRequest(request, {
    subject: () => currentSubject(),
    operationDeps: () => ({ editors: studioEditorStore(), audit: { backend: resolveAuditBackend(process.env).backend } }),
    throttle: throttle(),
    log: (line) => console.warn(line),
  });
}

// The missing verbs go through the gate too, or the framework's own 405 would show that the path exists.
const tiltott = nemTamogatottMetodus('POST');
export async function GET(): Promise<Response> {
  return tiltott();
}
export async function DELETE(): Promise<Response> {
  return tiltott();
}
