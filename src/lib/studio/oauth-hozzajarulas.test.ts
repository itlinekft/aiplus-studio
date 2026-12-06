// Security review 2026-11-12: the OAuth authorize GET no longer issues a code; it shows a consent page
// whose POST, from the same origin only, does.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { REFRESH_TOKEN_TTL_SECONDS } from './oauth.ts';
import { approvalRedirectUrl, authorizeParams, azonosEredet, fetchMetadataOk, hozzajarulasLap, tovabbLap } from './oauth-hozzajarulas.ts';

const CLIENT = { clientId: 'claude', redirectUri: 'https://claude.ai/api/mcp/auth_callback', redirectUris: ['https://claude.ai/api/mcp/auth_callback'] };
const q = new URLSearchParams({
  client_id: 'claude',
  redirect_uri: CLIENT.redirectUri,
  response_type: 'code',
  code_challenge: 'abc"><script>x</script>',
  code_challenge_method: 'S256',
  state: 's1',
});

test('the consent page posts every parameter back, escaped, and names the client and where it goes', async () => {
  const res = hozzajarulasLap(authorizeParams(q), CLIENT, '/api/studio/oauth/authorize/', 'szerk@example.test');
  assert.equal(res.headers.get('cache-control'), 'no-store');
  const body = await res.text();
  assert.match(body, /<form method="post" action="\/api\/studio\/oauth\/authorize\/">/);
  for (const n of ['client_id', 'redirect_uri', 'response_type', 'code_challenge', 'code_challenge_method', 'state']) {
    assert.match(body, new RegExp(`<input type="hidden" name="${n}" value=`), n);
  }
  assert.doesNotMatch(body, /<script>x<\/script>/, 'a typed value cannot break out of its attribute');
  assert.match(body, /abc&quot;&gt;&lt;script&gt;/);
  assert.match(body, /<code>claude\.ai<\/code>/);
  assert.doesNotMatch(body, /[?&]code=/, 'no code on the consent page');
});

test('the consent page carries stable element ids an automated test sign-in can prove it by, in every language', async () => {
  for (const lang of ['hu', 'en'] as const) {
    const body = await hozzajarulasLap(authorizeParams(q), CLIENT, '/api/studio/oauth/authorize/', 'szerk@example.test', lang).text();
    for (const id of ['studio-oauth-consent', 'studio-oauth-approve', 'studio-oauth-cancel']) {
      assert.equal(body.split(`id="${id}"`).length - 1, 1, `${lang}: exactly one ${id}`);
    }
    assert.match(body, /<button type="submit" id="studio-oauth-approve">/);
  }
});

test('the approval page moves on by meta refresh (a 303 would meet the form-action CSP) and keeps a link', async () => {
  const body = await tovabbLap('https://claude.ai/cb?code=K&state=s1').text();
  assert.match(body, /<meta http-equiv="refresh" content="0;url=https:\/\/claude\.ai\/cb\?code=K&amp;state=s1">/);
  assert.match(body, /<a href="https:\/\/claude\.ai\/cb\?code=K&amp;state=s1">/);
});

test('only a same-origin POST is accepted; a missing Origin is refused', () => {
  const h = (o: Record<string, string>) => new Headers(o);
  assert.equal(azonosEredet(h({ origin: 'https://studio.example.test', host: 'studio.example.test' })), true);
  assert.equal(azonosEredet(h({ origin: 'https://evil.example', host: 'studio.example.test' })), false);
  assert.equal(azonosEredet(h({ host: 'studio.example.test' })), false);
  assert.equal(azonosEredet(h({ origin: 'null', host: 'studio.example.test' })), false);
});

test('OC-04 the origin check counts the scheme: https on the host, plain http only on loopback', () => {
  const h = (origin: string | null, host: string) => new Headers({ ...(origin === null ? {} : { origin }), host });
  assert.equal(azonosEredet(h('https://a-studio.example.test', 'a-studio.example.test')), true);
  assert.equal(azonosEredet(h('http://a-studio.example.test', 'a-studio.example.test')), false);
  assert.equal(azonosEredet(h('https://b-studio.example.test', 'a-studio.example.test')), false, 'a sibling tenant host');
  assert.equal(azonosEredet(h('null', 'a-studio.example.test')), false);
  assert.equal(azonosEredet(h(null, 'a-studio.example.test')), false);
  assert.equal(azonosEredet(h('http://localhost:3123', 'localhost:3123')), true);
});

test('OC-05 fetch metadata: a framed or cross-site submission is refused; a top-level same-origin one or none passes', () => {
  const h = (x: Record<string, string>) => new Headers(x);
  assert.equal(fetchMetadataOk(h({ 'sec-fetch-dest': 'document', 'sec-fetch-site': 'same-origin' })), true);
  assert.equal(fetchMetadataOk(h({})), true);
  assert.equal(fetchMetadataOk(h({ 'sec-fetch-dest': 'iframe', 'sec-fetch-site': 'same-origin' })), false);
  assert.equal(fetchMetadataOk(h({ 'sec-fetch-dest': 'document', 'sec-fetch-site': 'same-site' })), false);
  assert.equal(fetchMetadataOk(h({ 'sec-fetch-dest': 'document', 'sec-fetch-site': 'cross-site' })), false);
});

test('OC-06 behind the platform edge: the forwarded host is the browser domain', () => {
  const h = new Headers({ origin: 'https://a-studio.example.test', host: 'internal-abc.vercel.app', 'x-forwarded-host': 'a-studio.example.test' });
  assert.equal(azonosEredet(h), true);
  const foreign = new Headers({ origin: 'https://evil.example.test', host: 'internal-abc.vercel.app', 'x-forwarded-host': 'a-studio.example.test' });
  assert.equal(azonosEredet(foreign), false);
});

test('OC-07 both pages go out with referrer-policy same-origin: no-referrer makes the browser send Origin: null on the POST', () => {
  const p = authorizeParams(q);
  for (const r of [hozzajarulasLap(p, CLIENT, '/api/studio/oauth/authorize/', 'szerkeszto@example.test'), tovabbLap('https://claude.ai/api/mcp/auth_callback?code=x')]) {
    assert.equal(r.headers.get('referrer-policy'), 'same-origin');
  }
});

test('the consent page speaks the UI language and keeps every value escaped inside its markup', async () => {
  const evil = { ...CLIENT, clientId: 'x<b>y' } as typeof CLIENT;
  const en = await hozzajarulasLap(authorizeParams(q), evil, '/api/studio/oauth/authorize/', 'a<i>@example.test', 'en').text();
  assert.match(en, /<html lang="en">/);
  assert.match(en, /<title>Allow access<\/title>/);
  assert.match(en, /The client <code>x&lt;b&gt;y<\/code> asks for access to the Studio in your name \(<strong>a&lt;i&gt;@example\.test<\/strong>\)/);
  assert.match(en, /<button type="submit" id="studio-oauth-approve">Allow<\/button>/);
  assert.ok(!en.includes('\u0000'), 'no slot marker left');
  const hu = await hozzajarulasLap(authorizeParams(q), CLIENT, '/api/studio/oauth/authorize/', 'szerk@example.test').text();
  assert.match(hu, /<html lang="hu">/);
  assert.match(hu, /<button type="submit" id="studio-oauth-approve">Engedélyezem<\/button>/);
  const on = await tovabbLap('https://claude.ai/cb?code=K', 'en').text();
  assert.match(on, /Allowed\. If you do not move on by yourself, <a href="https:\/\/claude\.ai\/cb\?code=K">click here<\/a>\./);
});

// studio-auto-connect D2: the CIMD client is named Claude on the consent page, never by its document URL.
test('the consent page names a metadata-document client by its display name, not its URL', async () => {
  const cimd = {
    clientId: 'https://claude.ai/oauth/mcp-oauth-client-metadata',
    redirectUris: ['https://claude.ai/api/mcp/auth_callback'],
    displayName: 'Claude',
  };
  const p = authorizeParams(new URLSearchParams({ ...Object.fromEntries(q), client_id: cimd.clientId }));
  for (const lang of ['hu', 'en'] as const) {
    const body = await hozzajarulasLap(p, cimd, '/api/studio/oauth/authorize/', 'szerk@example.test', lang).text();
    assert.match(body, /<code>Claude<\/code>/, lang);
    assert.doesNotMatch(body, /<code>https:\/\/claude\.ai\/oauth/, `${lang}: the URL is not shown as the client`);
    // The request still posts its own client_id back, so the POST resolves the same client.
    assert.match(body, /<input type="hidden" name="client_id" value="https:\/\/claude\.ai\/oauth\/mcp-oauth-client-metadata">/);
  }
});

// studio-auto-connect D8 / task 2.3: RFC 9207 `iss` on the success redirect.
test('the success redirect carries code, state and iss, and keeps the callback’s own query', () => {
  const at = new URL(approvalRedirectUrl('https://claude.ai/api/mcp/auth_callback', 'C0DE', 's&1', 'https://a-studio.example.test'));
  assert.equal(at.origin + at.pathname, 'https://claude.ai/api/mcp/auth_callback');
  assert.equal(at.searchParams.get('code'), 'C0DE');
  assert.equal(at.searchParams.get('state'), 's&1');
  assert.equal(at.searchParams.get('iss'), 'https://a-studio.example.test');

  const noState = new URL(approvalRedirectUrl('https://app.example.test/cb?keep=1', 'K', null, 'https://s.example.test'));
  assert.equal(noState.searchParams.get('keep'), '1');
  assert.equal(noState.searchParams.has('state'), false);
  assert.equal(noState.searchParams.get('iss'), 'https://s.example.test');
});

// The route wiring (refusals never redirect, the success redirect follows a code) is proved through the handlers in
// `oauth-routes.test.ts` (studio-auto-connect 8.1).

// studio-auto-connect 5.2 (D8): the express setup's consent page. It names the site, says that approval turns
// auto-connect on and replaces the trusted issuers, and carries the requested scope back as the REQUEST only.
const setupQ = new URLSearchParams({
  client_id: 'claude',
  redirect_uri: CLIENT.redirectUri,
  response_type: 'code',
  code_challenge: 'c1',
  code_challenge_method: 'S256',
  state: 's1',
  scope: 'ema_issuer:manage',
});

test('the setup consent page names the site and says approval replaces the trusted issuers, in both languages', async () => {
  const expected = {
    hu: { title: 'Automatikus csatlakozás bekapcsolása', replaces: 'a mostaniakat lecseréli' },
    en: { title: 'Turn on auto-connect', replaces: 'replaces the current ones' },
  };
  for (const lang of ['hu', 'en'] as const) {
    const body = await hozzajarulasLap(authorizeParams(setupQ), CLIENT, '/api/studio/oauth/authorize/', 'admin@example.test', lang, { site: 'site.example' }).text();
    assert.match(body, new RegExp(`<h1>${expected[lang].title}</h1>`), lang);
    assert.match(body, /<code>site\.example<\/code>/, `${lang}: the site is named`);
    assert.match(body, /id="studio-oauth-setup-replaces"/);
    assert.ok(body.includes(expected[lang].replaces), `${lang}: approval replaces the issuers`);
    assert.match(body, /<input type="hidden" name="scope" value="ema_issuer:manage">/);
    assert.match(body, /<input type="hidden" name="consent_kind" value="setup">/);
    for (const id of ['studio-oauth-consent', 'studio-oauth-approve', 'studio-oauth-cancel']) {
      assert.equal(body.split(`id="${id}"`).length - 1, 1, `${lang}: exactly one ${id}`);
    }
  }
});

test('the ordinary consent page never marks itself as the setup page, and says nothing about issuers', async () => {
  const body = await hozzajarulasLap(authorizeParams(setupQ), CLIENT, '/api/studio/oauth/authorize/', 'szerk@example.test', 'en').text();
  assert.doesNotMatch(body, /name="consent_kind"/);
  assert.doesNotMatch(body, /studio-oauth-setup-replaces/);
  assert.match(body, /<input type="hidden" name="scope" value="ema_issuer:manage">/, 'the request is carried back as it came');
  assert.deepEqual(
    { scope: authorizeParams(setupQ).scope, consentKind: authorizeParams(setupQ).consentKind },
    { scope: 'ema_issuer:manage', consentKind: null },
  );
});

// The setup grant's server-side decision on GET and POST is proved through the handlers in `oauth-routes.test.ts` (8.1, R-3, R-5).

// studio-auto-connect 8.4 (security S2): the setup page tells the admin to approve only a setup they started in their
// own Claude organisation's settings, and the ordinary page does not carry that line.
test('the setup consent page warns to approve only a setup the admin started, in both languages', async () => {
  const expected = { hu: 'Csak akkor engedélyezd, ha a beállítást te indítottad', en: 'Allow this only if you started the setup yourself' };
  for (const lang of ['hu', 'en'] as const) {
    const body = await hozzajarulasLap(authorizeParams(setupQ), CLIENT, '/api/studio/oauth/authorize/', 'admin@example.test', lang, { site: 'site.example' }).text();
    assert.match(body, /id="studio-oauth-setup-warn"/, lang);
    assert.ok(body.includes(expected[lang]), `${lang}: the warning text`);
  }
  const plain = await hozzajarulasLap(authorizeParams(setupQ), CLIENT, '/api/studio/oauth/authorize/', 'szerk@example.test', 'en').text();
  assert.doesNotMatch(plain, /studio-oauth-setup-warn/);
});

test('the consent page says how long the grant really lasts: renewed while in use, a new sign-in after the idle window, never "one hour"', async () => {
  const days = String(REFRESH_TOKEN_TTL_SECONDS / 86400);
  const hu = await hozzajarulasLap(authorizeParams(q), CLIENT, '/api/studio/oauth/authorize/', 'szerk@example.test').text();
  const en = await hozzajarulasLap(authorizeParams(q), CLIENT, '/api/studio/oauth/authorize/', 'szerk@example.test', 'en').text();
  assert.ok(hu.includes(`ha ${days} napig nem használtad`), 'hu names the idle window from the refresh lifetime');
  assert.ok(en.includes(`after ${days} days without use`), 'en names the idle window from the refresh lifetime');
  assert.ok(hu.includes('ha jelszót cseréltél') && hu.includes('ha a hozzáférésedet visszavonták'), 'hu names the two ways the grant ends early');
  assert.ok(en.includes('after a password change') && en.includes('when your access is revoked'), 'en names the two ways the grant ends early');
  for (const page of [hu, en]) {
    assert.ok(!/egy órán át|for one hour/.test(page), 'the access token’s hour is not the length of the grant');
    assert.ok(!page.includes('{days}') && !page.includes('\u0000'), 'the slot is filled');
  }
});
