/**
 * `content-token-service` 3.1–3.2: the core's token-service source. `CTS-xx`.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { createGitHubTransport, GitHubAuthConflictError } from './transport-github.ts';
import {
  alair,
  createTokenSzolgaltatasForras,
  kanonikus,
  TARTALOM_TOKEN_NEM_ELERHETO,
  TokenSzolgaltatasHiba,
  TOKEN_FRISSITES_ELOTT_MS,
  type TokenScope,
} from './token-szolgaltatas.ts';

const TITOK = 'w'.repeat(40);
const CFG = { url: 'https://token.example.com', secret: TITOK, repo: 'minta-szervezet/proba-tartalom', scope: 'write' as TokenScope };

test('CTS-03 the shared vectors: the core signs exactly what the token service verifies', () => {
  const v = JSON.parse(readFileSync(new URL('./token-szolgaltatas.vektorok.json', import.meta.url), 'utf8')) as {
    vectors: { titok: string; keres: { repo: string; scope: TokenScope; ts: number; nonce: string }; kanonikus: string; alairas: string }[];
  };
  for (const x of v.vectors) {
    assert.equal(kanonikus(x.keres), x.kanonikus);
    assert.equal(alair(x.titok, x.keres), x.alairas);
  }
});

function szolgaltatas(valaszok: (Response | Error)[]) {
  const kerdesek: { url: string; sig: string; body: Record<string, unknown> }[] = [];
  const fetchFn = (async (url: string, init: RequestInit) => {
    const h = init.headers as Record<string, string>;
    kerdesek.push({ url, sig: h['x-aiplus-signature']!, body: JSON.parse(String(init.body)) });
    const v = valaszok.shift();
    if (!v) throw new Error('nincs több válasz');
    if (v instanceof Error) throw v;
    return v;
  }) as unknown as typeof fetch;
  return { fetchFn, kerdesek };
}
const ok = (token: string, lejarMs: number) => new Response(JSON.stringify({ token, expires_at: new Date(lejarMs).toISOString() }), { status: 200 });

test('CTS-04 a signed request for the repo and scope; the token is cached until 5 minutes before expiry', async () => {
  const ora = { most: Date.parse('2026-10-24T02:00:00Z') };
  const sz = szolgaltatas([ok('ghs_1', ora.most + 3600_000), ok('ghs_2', ora.most + 7200_000)]);
  const f = createTokenSzolgaltatasForras(CFG, sz.fetchFn, () => ora.most);
  assert.equal(await f.get(), 'ghs_1');
  assert.equal(await f.get(), 'ghs_1');
  assert.equal(sz.kerdesek.length, 1);
  const k = sz.kerdesek[0]!;
  assert.equal(k.url, 'https://token.example.com/v1/content-token');
  assert.equal(k.body.repo, CFG.repo);
  assert.equal(k.body.scope, 'write');
  assert.equal(k.sig, alair(TITOK, k.body as never));
  ora.most += 3600_000 - TOKEN_FRISSITES_ELOTT_MS + 1;
  assert.equal(await f.get(), 'ghs_2');
});

test('CTS-05 the service down: a token still alive is used until it expires; without one, the fixed sentence', async () => {
  const ora = { most: Date.parse('2026-10-24T02:00:00Z') };
  const sz = szolgaltatas([ok('ghs_1', ora.most + 3600_000), new TypeError('fetch failed'), new TypeError('fetch failed')]);
  const sorok: string[] = [];
  const eredeti = console.warn;
  console.warn = (s: string) => sorok.push(s);
  try {
    const f = createTokenSzolgaltatasForras(CFG, sz.fetchFn, () => ora.most);
    await f.get();
    ora.most += 3600_000 - 60_000; // inside the margin, still alive
    assert.equal(await f.get(), 'ghs_1', 'the live token carries on');
    ora.most += 120_000; // expired
    await assert.rejects(f.get(), (e: unknown) => e instanceof TokenSzolgaltatasHiba && e.message === TARTALOM_TOKEN_NEM_ELERHETO && e.ok === 'nem_erheto_el');
    for (const s of sorok) assert.ok(!s.includes(TITOK) && !s.includes('ghs_'), 'secret or token in the log');
  } finally {
    console.warn = eredeti;
  }
});

test('CTS-06 a refusal (401) and a broken answer are the same sentence for the editor, with different codes for the operator', async () => {
  for (const [v, kod] of [[new Response('{"error":"elutasitva"}', { status: 401 }), 'elutasitva'], [new Response('{}', { status: 200 }), 'hibas_valasz']] as const) {
    const f = createTokenSzolgaltatasForras(CFG, szolgaltatas([v]).fetchFn, Date.now);
    await assert.rejects(f.get(), (e: unknown) => e instanceof TokenSzolgaltatasHiba && e.ok === kod && e.message === TARTALOM_TOKEN_NEM_ELERHETO);
  }
});

test('CTS-07 start-up: a plain http URL, a short secret, and two modes at once are refused with names', () => {
  assert.throws(() => createTokenSzolgaltatasForras({ ...CFG, url: 'http://token.example.com' }, fetch, Date.now), /csak https/);
  assert.throws(() => createTokenSzolgaltatasForras({ ...CFG, secret: 'rovid' }, fetch, Date.now), /túl rövid/);
  assert.throws(() => createGitHubTransport({ token: 'ghp_x', tokenService: CFG }), GitHubAuthConflictError);
  assert.throws(() => createGitHubTransport({ app: { appId: '1', privateKey: 'k', repo: CFG.repo, scope: 'write' }, tokenService: CFG }), /STUDIO_CONTENT_TOKEN_SERVICE_URL/);
});

test('CTS-08 the transport sends the service\'s token to GitHub, and the service call is not counted as a GitHub call', async () => {
  const ora = Date.parse('2026-10-24T02:00:00Z');
  const hivasok: { url: string; auth?: string }[] = [];
  const fetchFn = (async (url: string, init: RequestInit) => {
    hivasok.push({ url, auth: (init.headers as Record<string, string>).authorization });
    if (url.endsWith('/v1/content-token')) return ok('ghs_szolg', ora + 3600_000);
    return new Response(JSON.stringify({ data: { ok: true } }), { status: 200 });
  }) as unknown as typeof fetch;
  const t = createGitHubTransport({ tokenService: CFG, fetchFn, now: () => ora });
  await t.graphql('query { ok }', {});
  const gh = hivasok.find((h) => h.url.includes('api.github.com'))!;
  assert.equal(gh.auth, 'bearer ghs_szolg');
});

test('CTS-09 review fix: the loopback exception is parsed, so a userinfo trick cannot send plain http to another host', () => {
  for (const url of ['http://127.0.0.1:80@evil.example/', 'http://localhost@evil.example', 'https://user:pw@token.example.com']) {
    assert.throws(() => createTokenSzolgaltatasForras({ ...CFG, url }, fetch, Date.now), /csak https/, url);
  }
  createTokenSzolgaltatasForras({ ...CFG, url: 'http://127.0.0.1:7410' }, fetch, Date.now);
});
