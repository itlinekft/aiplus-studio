// Security review 2026-11-12: the OAuth authorize GET no longer issues a code; it shows a consent page
// whose POST, from the same origin only, does.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { authorizeParams, azonosEredet, fetchMetadataOk, hozzajarulasLap, tovabbLap } from './oauth-hozzajarulas.ts';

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
