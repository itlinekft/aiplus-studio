/**
 * The Studio's language store request, without the Next.js wiring, so every branch is testable.
 *
 * The switch has already written the cookie; this request only adds the account side, beside the page refresh. It is a
 * state-changing POST that rides on the session cookie, so it accepts the Studio's own origin only, and it fails closed:
 *
 * 1. origin: a present `Sec-Fetch-Site` must be `same-origin`; without it the `Origin` must be the Studio's own
 *    (`azonosEredet`: against `x-forwarded-host` and `host`, with the scheme). Neither header, `Origin: null`, an
 *    unparsable or a foreign `Origin` → 403. The side pane's browser may send no Fetch Metadata, which is why the
 *    `Origin` branch exists. `fetchMetadataOk` is not used here: it refuses `Sec-Fetch-Dest: empty`, which every
 *    `fetch` sends.
 * 2. `Content-Type: application/json` (parameters allowed), else 403: a cross-site form cannot send it without a
 *    preflight.
 * 3. the body: a declared length above the cap, no body, or a streamed body above the cap → 400, never read whole.
 * 4. the body is exactly `{"lang": "hu" | "en"}`, else 400.
 * 5. otherwise 200 with the store's reply (`{ok, stored}`): no session, a throttled editor and a failed write are
 *    answers of the store, not refusals of the request.
 *
 * A 403 or 400 writes nothing and does not look at the session. Every reply is `cache-control: no-store`. A refusal
 * answers the store's own closed shape (`{ok: false, stored: false}`) and never echoes the request; which check
 * refused it goes to the log line only, as a fixed word, so the client-facing error registry gets no new code.
 *
 * Relative value imports (`./x.ts`): the node tests load the file this way.
 */
import { readCapped } from './oauth-cimd.ts';
import { azonosEredet } from './oauth-hozzajarulas.ts';
import { storeOwnUiLang, type StoreOwnUiLangDeps, type UiLangStoreReply } from './ui-lang-store.ts';
import { parseUiLang, type StudioUiLang } from './ui-lang.ts';

/** `{"lang":"en"}` is 13 bytes; the cap leaves room for whitespace and nothing else. */
export const UI_LANG_MAX_BODY = 64;

/** A slow sender gets five seconds, as the Studio's other capped reads do. */
const BODY_TIMEOUT_MS = 2000; // a 13-byte body needs no more (security audit, finding 2)

/** Which check refused the request: for the log line only, never in the reply. */
export type UiLangRefusal = 'origin' | 'content_type' | 'body' | 'value';

const NO_STORE = { 'cache-control': 'no-store' } as const;

function reply(status: number, body: UiLangStoreReply): Response {
  return Response.json(body, { status, headers: NO_STORE });
}

/** Same-origin, fail closed: the browser's own mark first, the `Origin` header only where the mark is absent. */
function sameOrigin(h: Headers): boolean {
  const site = h.get('sec-fetch-site');
  if (site !== null) return site === 'same-origin';
  return azonosEredet(h);
}

function isJson(h: Headers): boolean {
  const type = (h.get('content-type') ?? '').split(';')[0]?.trim().toLowerCase();
  return type === 'application/json';
}

/** The body as text, or `null` when it is missing or past the cap (declared or streamed). */
async function cappedBody(request: Request): Promise<string | null> {
  const declared = Number(request.headers.get('content-length') ?? '0');
  if (!Number.isFinite(declared) || declared > UI_LANG_MAX_BODY || request.body === null) return null;
  const text = await readCapped(new Response(request.body), UI_LANG_MAX_BODY, BODY_TIMEOUT_MS);
  return typeof text === 'string' ? text : null;
}

/** The closed body shape: one key, `lang`, with a known language. Anything else is `null`. */
function parseBody(text: string): StudioUiLang | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return null;
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return null;
  const keys = Object.keys(parsed);
  if (keys.length !== 1 || keys[0] !== 'lang') return null;
  return parseUiLang((parsed as { lang: unknown }).lang);
}

export async function uiLangRequest(request: Request, deps: StoreOwnUiLangDeps): Promise<Response> {
  const refuse = (status: 400 | 403, check: UiLangRefusal): Response => {
    deps.log(`[studio.uiLang] refused — ${check}`);
    return reply(status, { ok: false, stored: false });
  };

  if (!sameOrigin(request.headers)) return refuse(403, 'origin');
  if (!isJson(request.headers)) return refuse(403, 'content_type');

  const text = await cappedBody(request);
  if (text === null) return refuse(400, 'body');

  const lang = parseBody(text);
  if (lang === null) return refuse(400, 'value');

  return reply(200, await storeOwnUiLang(lang, deps));
}
