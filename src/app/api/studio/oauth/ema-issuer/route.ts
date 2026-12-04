/**
 * THE EXPRESS ADMIN SETUP ENDPOINT — `studio-auto-connect` D8 (5.2).
 *
 * Claude PUTs `{"ema_issuer": "https://identity.anthropic.com/issuers/<id>"}` here once, with the five-minute setup
 * token it got for a code a Studio admin approved. The issuer becomes the only trusted issuer and auto-connect is on.
 * Every check and its order is in `oauth-ema-setup.ts`; a refusal writes nothing and answers a 4xx with `error` and
 * `error_description`, which Claude shows to the administrator.
 *
 * ## ⚠ This route does not call `requireStudioGate`: the setup token is its gate
 *
 * The caller is Claude's server, with no session; the token is signed, short-lived, used once (its `jti` goes into the
 * approving admin's ledger before anything else is written), and the approver's `editors.manage` is checked again on
 * their fresh record. `scripts/check-authz.mjs` lists it as deliberately ungated, with this reason.
 *
 * Claude does not follow redirects, so the slash-less path is served here too (`SLASHLESS_API_PATHS`).
 */
import { getPublicOrigin } from 'mcp-handler';

import { contentStoreSource } from '@/lib/content-store/server';
import { nemTamogatottMetodus, studioApiKapu } from '@/lib/studio/api-kapu';
import { readCapped } from '@/lib/studio/oauth-cimd';
import { parseOAuthClients } from '@/lib/studio/oauth-clients';
import { EMA_SETUP_MAX_BODY, applyEmaIssuer, setupLogLine } from '@/lib/studio/oauth-ema-setup';
import { EMA_MUTATE_OPTIONS } from '@/lib/studio/oauth-ema';
import { oauthErrorResponse } from '@/lib/studio/oauth-token-response';
import { studioEditorStore } from '@/lib/studio/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** The body is a few hundred bytes; a slow sender gets five seconds, as the Studio's own fetches do. */
const BODY_TIMEOUT_MS = 5000;

const HEADERS = { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } as const;

export async function PUT(request: Request): Promise<Response> {
  // ⚠⚠ A LÉTEZÉS KAPUJA ELSŐNEK — l. `api-kapu.ts`: a switched-off Studio answers 404 here as on a missing path.
  const zarva = studioApiKapu();
  if (zarva !== null) return zarva;

  const secret = process.env.STUDIO_OAUTH_SIGNING_SECRET?.trim();
  if (secret === undefined || secret === '') {
    return oauthErrorResponse('server_error', 'OAuth issuing is not configured.', 'Set STUDIO_OAUTH_SIGNING_SECRET.', 503);
  }

  const result = await applyEmaIssuer(
    {
      authorization: request.headers.get('authorization'),
      contentType: request.headers.get('content-type'),
      // Read only after the setup token passed, streamed with a byte cap (review sac-g5 m1): a declared or actual body
      // above the cap is refused (as invalid_request) without being read whole.
      readBody: async () => {
        const declared = Number(request.headers.get('content-length') ?? '0');
        if (!Number.isFinite(declared) || declared > EMA_SETUP_MAX_BODY || request.body === null) return null;
        const text = await readCapped(new Response(request.body), EMA_SETUP_MAX_BODY, BODY_TIMEOUT_MS);
        return typeof text === 'string' ? text : null;
      },
      requestOrigin: getPublicOrigin(request),
    },
    {
      // The store's SOURCE, never a cache: the setting and the editors are read fresh and written with a compare-and-swap.
      store: contentStoreSource().store,
      editors: studioEditorStore(),
      typedClients: parseOAuthClients(process.env.STUDIO_OAUTH_CLIENTS),
      secret,
      mutateOptions: EMA_MUTATE_OPTIONS,
    },
  );

  // Codes and counts only: never the issuer, the token or an address (principle 8).
  if (result.ok) {
    console.info(setupLogLine('accepted'));
    return new Response('{}', { status: 200, headers: HEADERS });
  }
  console.warn(setupLogLine(result.audit));
  return oauthErrorResponse(
    result.error,
    result.description,
    result.error === 'access_denied'
      ? 'A Studio admin starts the auto-connect setup in Claude and approves it.'
      : 'Start the auto-connect setup again in Claude; a Studio admin can also set the issuer in the Studio.',
    result.status,
    result.error === 'invalid_token' ? { 'www-authenticate': 'Bearer error="invalid_token"' } : {},
  );
}

// ⚠⚠ A HIÁNYZÓ IGÉK IS KAPUN MENNEK ÁT — l. `nemTamogatottMetodus`: the control verbs `check-authz.mjs` demands, so a
// switched-off Studio answers 404 on them as on a path that does not exist. `PUT` is this route's only handler.
const tiltott = nemTamogatottMetodus('PUT');
export async function GET(): Promise<Response> {
  return tiltott();
}
export async function POST(): Promise<Response> {
  return tiltott();
}
export async function DELETE(): Promise<Response> {
  return tiltott();
}
