'use server';

/**
 * Stores the signed-in editor's Studio language on their own record — `studio-editor-ui-lang` 2.2, D4.
 *
 * The switch has already written the cookie; this only adds the account side. The logic lives in
 * `src/lib/studio/ui-lang-store.ts` (tested there); this file is the env gate and the real wiring.
 */
import { notFound } from 'next/navigation';

import { resolveAuditBackend } from '@/lib/studio/audit/resolve';
import { studioEnvGate } from '@/lib/studio/gate';
import { createThrottle, type Throttle } from '@/lib/studio/login-throttle';
import { currentSubject, studioEditorStore } from '@/lib/studio/server';
import { storeOwnUiLang, type UiLangStoreReply } from '@/lib/studio/ui-lang-store';

/** Per worker, like the sign-in throttle: ten language writes per editor per five minutes. */
const TAROLO = Symbol.for('studio.uiLangThrottle');

function throttle(): Throttle {
  const g = globalThis as { [TAROLO]?: Throttle };
  return (g[TAROLO] ??= createThrottle({ mode: 'memory', limit: 10, windowSeconds: 300 }));
}

export async function storeOwnUiLangAction(raw: unknown): Promise<UiLangStoreReply> {
  // Like every Studio action: on a deploy without the Studio there is no action to reach.
  if (studioEnvGate(process.env).kind !== 'pass') notFound();
  return storeOwnUiLang(raw, {
    subject: () => currentSubject(),
    operationDeps: () => ({ editors: studioEditorStore(), audit: { backend: resolveAuditBackend(process.env).backend } }),
    throttle: throttle(),
    log: (line) => console.warn(line),
  });
}
