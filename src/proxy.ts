import createMiddleware from 'next-intl/middleware';
import { NextResponse } from 'next/server';
import { routing } from './i18n/routing';
import { hosztNev, nyersFoUt, proxyPathStep, ujNonce, type HosztDontes } from './lib/hoszt-csatolas';
import { MEGHIVO_FEJLECEK, isStudioMeghivoPath, studioGate } from './lib/studio/gate';
import { isSessionRenewalPath, renewSessionCookie } from './lib/studio/session-renewal';
import { foHosztNyersElotagok, hosztok } from './tenant/hosztok';

// next-intl's `as-needed` prefixing REQUIRES this proxy (design D11) — it runs
// before everything and handles locale resolution + prefixing.
//
// LOCATION MATTERS: because the app lives in `src/app`, this file MUST be
// `src/proxy.ts`. At the repo root, `next build`/`next start` still picked it up
// (so prod was fine) but `next dev` silently skipped it — `/` and `/materials/`
// 404'd in dev while prod worked. Next 16 also renamed the `middleware`
// convention to `proxy`; the deprecated name compounded the confusion.
const intl = createMiddleware(routing);

// ── A STUDIO-FA KAPUJA — `studio-ui` 1.2/1.4 ────────────────────────────────
//
// ⚠⚠ EZ CSAK A FELÜLET-FÁT KAPUZZA, ÉS EZ NEM MULASZTÁS. A kapu csak az `INTL_UT` útjain fut,
// és az KIZÁRJA az `api`-t, tehát `/api/studio/*` ezt a kaput SOHA nem éri el (licensing-portal
// 1.3 óta a proxy maga lefut rajta, de csak a perjel-szabály miatt). Aki azt hiszi, hogy ez a
// néhány sor az írófelületet is védi, nyitva hagyja az egészet: minden Studio API route
// SAJÁT MAGA kapuz (`requireStudioGate`), és a `check:authz` ezt méri.
//
// ⚠ Itt EDGE runtime van: nincs `node:crypto`, nincs tár-olvasás. A kapu csak a flaget és
// a session-titok MEGLÉTÉT nézi; a szerkesztő feloldása a route dolga.
// ── EXTRA HOSTS AND THE TRAILING SLASH — licensing-portal 1.2/1.3 (design D2, D13) ────────
//
// `next.config.ts` sets `skipTrailingSlashRedirect`, so Next no longer adds the slash itself:
// a mounted API (`POST /v1/refresh`) must answer directly, never with a 308. The marketing host
// gets the same 308s as before from `perjelCel` — Next's own rule, verbatim, with Next's
// `Refresh` header. ⚠ That is why the matcher below now covers every path except `_next/` and
// `_vercel/`: the slash rule used to run on `/api/…` and `/articles/…` too.
//
// The old matcher, kept as the condition for next-intl and the Studio gate (unchanged set).
const INTL_UT =
  /^\/((?!api|_next|_vercel|articles|newsletter|presentations|thumbnails|article-images|newsletter-images|favicon\.svg|og-image\.png|.*\..*).*)$/;

function mountedHost(request: Request, url: URL, d: Exclude<HosztDontes, { kind: 'fo' }>): Response {
  // 404, not 403: an internal tree on the wrong host, or a path the host does not serve.
  if (d.kind === 'nincs') return new Response(null, { status: 404 });
  const target = new URL(d.ut + url.search, url);
  if (!d.csatolas.csp) return NextResponse.rewrite(target);
  const nonce = ujNonce();
  const policy = d.csatolas.csp(nonce);
  const headers = new Headers(request.headers);
  headers.set('x-nonce', nonce);
  headers.set('content-security-policy', policy);
  const res = NextResponse.rewrite(target, { request: { headers } });
  res.headers.set('Content-Security-Policy', policy);
  return res;
}

export default async function proxy(request: Request): Promise<Response | ReturnType<typeof intl>> {
  const url = new URL(request.url);
  // Order: host decision, then the slash-less MCP/OAuth rewrite (mcp-url-no-redirect D1), then the slash redirect.
  // The probe lets an MCP client given a pasted Studio address (`/studio/belepes`) reach the MCP route.
  const probe = { method: request.method, accept: request.headers.get('accept') };
  const step = proxyPathStep(hosztNev(request.headers.get('host'), url), url.pathname, request.headers.has('x-nextjs-data'), hosztok, probe);
  if (step.kind === 'mounted') return mountedHost(request, url, step.decision);
  // An MCP client may not re-send a POST after a 308: the slash-less endpoint is served by the slashed route.
  if (step.kind === 'rewrite') return NextResponse.rewrite(new URL(`${step.to}${url.search}`, url));
  if (step.kind === 'redirect') {
    const cel = step.to;
    // The proxy needs an absolute Location; Next relativizes a same-origin one on the way out.
    const res = NextResponse.redirect(new URL(`${cel}${url.search}`, url), 308);
    res.headers.set('Refresh', `0;url=${cel}${url.search}`);
    return res;
  }
  if (!INTL_UT.test(url.pathname) || nyersFoUt(url.pathname, foHosztNyersElotagok)) return NextResponse.next();

  const verdict = studioGate(url.pathname, process.env);

  if (verdict.kind === 'disabled') {
    // 404, nem 403 és nem 503: a kikapcsolt Studio létezését sem áruljuk el.
    return new Response(null, { status: verdict.status });
  }
  if (verdict.kind === 'misconfigured') {
    // 503: a felület LÉTEZIK, de üzemeltetési hiba van. Egy 404 itt javíthatatlanná
    // rejtené el a hibát — napokig „mindenki ki van zárva"-ként jelenne meg.
    return new Response(verdict.reason, {
      status: verdict.status,
      headers: { 'content-type': 'text/plain; charset=utf-8' },
    });
  }

  // `not-studio` és `pass` egyaránt a szokásos locale-feloldásra megy tovább.
  const res = intl(request as Parameters<typeof intl>[0]);
  // ⚠ A meghívó-lap (hosted-tenants 6.4b): a token az URL-ben — no-referrer, no-store.
  if (verdict.kind === 'pass' && isStudioMeghivoPath(url.pathname)) {
    for (const [k, v] of Object.entries(MEGHIVO_FEJLECEK)) res.headers.set(k, v);
  }
  // Sliding renewal of the Studio session (studio-session-sliding-renewal D3): on a Studio page path other than the
  // sign-in and invitation pages, a session cookie with under half its lifetime left is re-signed. It appends its
  // `Set-Cookie` beside any next-intl wrote, reads no store, and never throws; the route still decides who is signed in.
  if (verdict.kind === 'pass' && isSessionRenewalPath(url.pathname)) {
    await renewSessionCookie(request, res.headers, process.env, new Date());
  }
  return res;
}

export const config = {
  // Run only on locale-routed pages. Everything below is explicitly EXCLUDED so
  // it is never prefixed/redirected (design D11): the locale-independent static
  // content trees, the API surface, Next internals, and any path with a file
  // extension (assets under public/). Articles/newsletters/presentations are
  // served straight from public/ at their canonical URLs — a stray /en/ prefix
  // or a 404 here would be an URL change the plan forbids.
  //
  // ⚠ Az `api` kizárása MÉRT tény, nem feltevés — és a Studio API védelmét ezért NEM
  // szabad ide képzelni (l. fent).
  //
  // ⚠ licensing-portal 1.3: the matcher now runs on every path except Next's internals, because
  // the proxy owns the trailing-slash rule and the extra hosts (above). The locale set it used
  // to express is `INTL_UT`, unchanged.
  matcher: ['/((?!_next/|_vercel/).*)'],
};
