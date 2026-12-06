/**
 * OAUTH HOZZÁJÁRULÁS — a jóváhagyó lépés az authorize-ban (biztonsági review 2026-11-12).
 *
 * ## Miért kell
 *
 * Korábban egy belépett szerkesztő GET-je AZONNAL kódot adott ki. A session-süti `SameSite=Lax`,
 * tehát egy idegen oldalról indított felső szintű navigáció is viszi: aki egy belépett szerkesztőt
 * rávett egy authorize-link megnyitására, annak a kliensébe a szerkesztő Studio-jogai kerültek,
 * kattintás nélkül. Most a GET csak egy lapot ad, és a kódot egy UGYANARRÓL az eredetről jött POST
 * adja ki.
 *
 * ## ⚠ Miért nem 303 a POST válasza
 *
 * A lapon a fő hoszt CSP-je ül, benne `form-action 'self' …`. A Chrome a form-action-t a
 * beküldés UTÁNI átirányításokra is alkalmazza, tehát egy 303 a kliens callbackjére (pl. claude.ai)
 * a böngészőben elakadna. Ezért a POST egy kis lapot ad, ami meta refresh-sel lép tovább,
 * és látható linket is hagy.
 *
 * ⚠ Relatív érték-importok (`./x.ts`): a node-tesztek így töltik be (memória: node-24-for-tests).
 */
import { resolveCopy, type CopyLang } from '../copy-resolver.ts';
import { REFRESH_TOKEN_TTL_SECONDS } from './oauth.ts';
import type { OAuthClient } from './oauth-clients.ts';

export type AuthorizeParams = {
  readonly clientId: string;
  readonly redirectUri: string;
  readonly state: string | null;
  readonly challenge: string;
  readonly method: string;
  readonly responseType: string;
  /** The requested `scope` (D8); carried back by the form as the request, never as the grant. */
  readonly scope: string | null;
  /**
   * Which consent page the person saw (`setup` for the express setup's page). The POST only NARROWS with it: a setup
   * grant whose page was not the setup page is refused. It never grants anything.
   */
  readonly consentKind: string | null;
};

export function authorizeParams(q: URLSearchParams): AuthorizeParams {
  return {
    clientId: q.get('client_id') ?? '',
    redirectUri: q.get('redirect_uri') ?? '',
    state: q.get('state'),
    challenge: q.get('code_challenge') ?? '',
    method: q.get('code_challenge_method') ?? '',
    responseType: q.get('response_type') ?? '',
    scope: q.get('scope'),
    consentKind: q.get('consent_kind'),
  };
}

const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

const html = (body: string, lang: CopyLang = 'hu', status = 200) =>
  new Response(`<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex">${body}</html>`, {
    status,
    headers: {
      'content-type': 'text/html; charset=utf-8',
      'cache-control': 'no-store',
      // ⚠ `same-origin`, NOT `no-referrer` (measured 2026-11-14 on the test tenant, Chromium): under `no-referrer` the
      // browser sends `Origin: null` with the consent form's POST, and the origin check refuses the editor's own
      // approval. `same-origin` keeps the Origin for our own POST and sends no Referer to the client's host. Nothing
      // sensitive is in a Studio page's URL anyway (the POST page's URL is the bare path).
      'referrer-policy': 'same-origin',
    },
  });

const STILUS =
  '<style>body{font-family:system-ui,sans-serif;background:#0a0a0f;color:#e8e8ee;margin:0;padding:16px}' +
  'main{max-width:30rem;margin:12vh auto}h1{font-size:1.4rem}code{background:#1c1c24;padding:1px 4px;border-radius:4px}' +
  'button{font:inherit;background:#e8e8ee;color:#0a0a0f;border:0;border-radius:6px;padding:.6rem 1.2rem;cursor:pointer}' +
  'a{color:#93c5fd}.sor{display:flex;gap:1rem;align-items:center;margin-top:1.5rem}</style>';

/**
 * A sentence of the page from the catalogue (`studio.oauthConsent.*`), escaped, with each value put back as its own
 * escaped markup: the catalogue holds the words, the code keeps the markup, so a value never meets an unescaped tag.
 */
function sentence(key: string, lang: CopyLang, marks: Readonly<Record<string, string>> = {}): string {
  const slot = (name: string) => `\u0000${name}\u0000`;
  let out = esc(resolveCopy(`studio.oauthConsent.${key}`, Object.fromEntries(Object.keys(marks).map((k) => [k, slot(k)])), lang));
  for (const [k, markup] of Object.entries(marks)) out = out.split(slot(k)).join(markup);
  return out;
}

/**
 * A jóváhagyó lap: a kérés MINDEN paramétere rejtett mezőben megy vissza ugyanerre az útra.
 *
 * With `setup` it is the express admin setup's page (`studio-auto-connect` D8): it names the site, says that approval
 * turns auto-connect on and replaces the trusted issuers, and is shown only to an admin (the caller decided that).
 */
export function hozzajarulasLap(
  p: AuthorizeParams,
  client: OAuthClient,
  action: string,
  szerkeszto: string,
  lang: CopyLang = 'hu',
  setup?: { readonly site: string },
): Response {
  const cel = new URL(p.redirectUri).host;
  const rejtett = (
    [
      ['client_id', p.clientId],
      ['redirect_uri', p.redirectUri],
      ['response_type', p.responseType],
      ['code_challenge', p.challenge],
      ['code_challenge_method', p.method],
      ...(p.state === null ? [] : [['state', p.state]]),
      ...(p.scope === null ? [] : [['scope', p.scope]]),
      ...(setup === undefined ? [] : [['consent_kind', 'setup']]),
    ] as const
  )
    .map(([n, v]) => `<input type="hidden" name="${n}" value="${esc(v)}">`)
    .join('');
  const title = sentence(setup === undefined ? 'title' : 'setupTitle', lang);
  const body =
    setup === undefined
      ? // The page states how long the grant really lasts: the idle window comes from the refresh token's lifetime, so
        // the sentence cannot drift from what the token endpoint issues.
        `<p>${sentence('asks', lang, { client: `<code>${esc(client.displayName ?? client.clientId)}</code>`, editor: `<strong>${esc(szerkeszto)}</strong>`, days: String(Math.floor(REFRESH_TOKEN_TTL_SECONDS / 86400)) })}</p>`
      : `<p>${sentence('setupAsks', lang, { client: `<code>${esc(client.displayName ?? client.clientId)}</code>`, editor: `<strong>${esc(szerkeszto)}</strong>`, site: `<code>${esc(setup.site)}</code>` })}</p>` +
        `<p id="studio-oauth-setup-replaces">${sentence('setupReplaces', lang)}</p>` +
        `<p id="studio-oauth-setup-warn"><strong>${sentence('setupWarn', lang)}</strong></p>`;
  return html(
    // Stable ids: an automated, owner-approved test sign-in (devauth on the test machines) proves it reached this
    // page by element id, not by text. Same ids in every language; they carry no tenant or person data.
    `<title>${title}</title>${STILUS}</head><body><main id="studio-oauth-consent">` +
      `<h1>${title}</h1>` +
      body +
      `<p>${sentence('next', lang, { host: `<code>${esc(cel)}</code>` })}</p>` +
      `<p>${sentence('notYou', lang)}</p>` +
      `<form method="post" action="${esc(action)}">${rejtett}<div class="sor"><button type="submit" id="studio-oauth-approve">${sentence('approve', lang)}</button><a href="/studio/" id="studio-oauth-cancel">${sentence('cancel', lang)}</a></div></form>` +
      `</main></body>`,
    lang,
  );
}

/**
 * The success redirect after the consent: the client's callback with `code`, the `state` it sent (the client's own CSRF
 * guard, so it is never swallowed) and `iss` (RFC 9207, `studio-auto-connect` D8), the issuer the metadata publishes.
 * This is the only redirect back to a client: every authorize refusal is answered on the Studio's own origin.
 */
export function approvalRedirectUrl(redirectUri: string, code: string, state: string | null, issuer: string): string {
  const target = new URL(redirectUri);
  target.searchParams.set('code', code);
  if (state !== null) target.searchParams.set('state', state);
  target.searchParams.set('iss', issuer);
  return target.toString();
}

/** A POST válasza: meta refresh a kliens callbackjére (l. a fejlécet: miért nem 303). */
export function tovabbLap(target: string, lang: CopyLang = 'hu'): Response {
  const t = esc(target);
  return html(
    `<title>${sentence('movingOn', lang)}</title><meta http-equiv="refresh" content="0;url=${t}">${STILUS}</head><body><main>` +
      `<p>${sentence('approved', lang, { link: `<a href="${t}">${sentence('clickHere', lang)}</a>` })}</p></main></body>`,
    lang,
  );
}

/**
 * A POST csak ugyanarról az eredetről jöhet. Hiányzó Origin = elutasítva: a mai böngészők
 * minden POST-űrlapnál küldik, tehát a hiánya maga gyanús.
 */
export function azonosEredet(h: Headers): boolean {
  const origin = h.get('origin');
  if (origin === null) return false;
  // Either host header may carry the browser's domain (Vercel's edge sets `x-forwarded-host`, as `upload-ticket.ts`
  // reads it; on the test tenant `host` matched too, measured 2026-11-14). The browser sets `Origin`, which a page
  // cannot forge, so matching either keeps the check.
  const hosts = [h.get('x-forwarded-host'), h.get('host')].filter((x): x is string => x !== null && x !== '');
  // port-itw-dev-fixes audit: the scheme counts too — https, or plain http only on a loopback dev host
  return hosts.some((host) => origin === `https://${host}` || (/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(host) && origin === `http://${host}`));
}

/**
 * port-itw-dev-fixes audit: the approval must be a top-level, same-origin form submission. A browser that sends Fetch
 * Metadata says so; a framed submission (`sec-fetch-dest: iframe`) or a cross-site one is refused even from a page on
 * the same host (tenant content could frame the consent page there). A request without the headers is judged by the
 * Origin check alone.
 */
export function fetchMetadataOk(h: Headers): boolean {
  const dest = h.get('sec-fetch-dest');
  const site = h.get('sec-fetch-site');
  if (dest !== null && dest !== 'document') return false;
  if (site !== null && site !== 'same-origin') return false;
  return true;
}
