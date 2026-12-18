import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  PASTED_STUDIO_PATHS, SLASHLESS_API_PATHS, hosztDontes, isMcpClientRequest, pastedStudioMcpTarget, hosztFejlecSzabalyok, hosztNev, nyersFoUt, perjelCel, proxyPathStep, slashlessApiTarget, type HosztCsatolas,
} from './hoszt-csatolas.ts';

// SELFTEST — licensing-portal 1.2–1.4 (design D2, D13). Made-up hosts: core stays brand-free.

const app: HosztCsatolas = {
  nev: 'app',
  hosztok: ['app.example.test'],
  elotag: '/app',
  fejlecek: [{ key: 'X-Frame-Options', value: 'DENY' }],
};
const api: HosztCsatolas = {
  nev: 'api',
  hosztok: ['api.example.test'],
  elotag: '/api-tree',
  utak: ['/v1/ping'],
  fejlecek: [{ key: 'Cache-Control', value: 'no-store' }],
};
const all = [app, api];

test('a mounted host is rewritten under its prefix', () => {
  assert.deepEqual(hosztDontes('app.example.test', '/fiok', all), { kind: 'atir', csatolas: app, ut: '/app/fiok' });
  assert.deepEqual(hosztDontes('app.example.test', '/', all), { kind: 'atir', csatolas: app, ut: '/app/' });
});

test('an allow-listed host serves only its exact paths', () => {
  assert.deepEqual(hosztDontes('api.example.test', '/v1/ping', all), { kind: 'atir', csatolas: api, ut: '/api-tree/v1/ping' });
  for (const ut of ['/', '/v1/ping/', '/v1', '/robots.txt', '/api-tree/v1/ping']) {
    assert.deepEqual(hosztDontes('api.example.test', ut, all), { kind: 'nincs' }, ut);
  }
});

test('the main host cannot reach a mounted tree by path', () => {
  for (const ut of ['/app', '/app/', '/app/fiok', '/api-tree/v1/ping']) {
    assert.deepEqual(hosztDontes('www.example.test', ut, all), { kind: 'nincs' }, ut);
  }
  // A path that merely starts with the same letters is not the tree.
  assert.deepEqual(hosztDontes('www.example.test', '/application', all), { kind: 'fo' });
  assert.deepEqual(hosztDontes('www.example.test', '/materials', all), { kind: 'fo' });
});

test('hosztNev reads the Host header, lower case, without port', () => {
  const u = new URL('http://localhost:3218/x');
  assert.equal(hosztNev('App.Example.Test:3000', u), 'app.example.test');
  assert.equal(hosztNev('app.example.test', u), 'app.example.test');
  assert.equal(hosztNev('[::1]:3000', u), '[::1]');
  assert.equal(hosztNev(null, u), 'localhost', 'no Host header: the URL');
});

test("perjelCel is Next 16's trailingSlash rule", () => {
  const cases: [string, string | null][] = [
    ['/', null],
    ['/materials', '/materials/'],
    ['/materials/', null],
    ['/a/b', '/a/b/'],
    ['/a.b/c', '/a.b/c/'],
    ['/og-image.png/', '/og-image.png'],
    ['/og-image.png', null],
    ['/x.y-z', null],
    ['/.well-known/x', null],
    ['/.well-known/x/', null],
    // Next's own rule still says 308 here; the proxy rewrites this path before the rule runs (mcp-url-no-redirect D1).
    ['/api/studio/mcp', '/api/studio/mcp/'],
  ];
  for (const [ut, cel] of cases) assert.equal(perjelCel(ut), cel, ut);
  assert.equal(perjelCel('/og-image.png/', true), null, 'Next skips the file rule for x-nextjs-data');
});

test('header rules: the main set excludes every mounted host, each host gets only its own', () => {
  const fo = [{ key: 'Content-Security-Policy', value: "default-src 'self'" }];
  const rules = hosztFejlecSzabalyok(all, fo);
  assert.deepEqual(rules[0], {
    source: '/:path*',
    missing: [
      { type: 'host', value: '^app\\.example\\.test$' },
      { type: 'host', value: '^api\\.example\\.test$' },
    ],
    headers: fo,
  });
  assert.deepEqual(rules.slice(1), [
    { source: '/:path*', has: [{ type: 'host', value: '^app\\.example\\.test$' }], headers: app.fejlecek },
    { source: '/:path*', has: [{ type: 'host', value: '^api\\.example\\.test$' }], headers: api.fejlecek },
  ]);
  assert.deepEqual(hosztFejlecSzabalyok([], fo), [{ source: '/:path*', headers: fo }], 'no extra host: the old single rule');
});

test('nyersFoUt: the declared trees and below, nothing that merely shares the letters', () => {
  assert.equal(nyersFoUt('/jobs', ['/jobs']), true);
  assert.equal(nyersFoUt('/jobs/prune/', ['/jobs']), true);
  assert.equal(nyersFoUt('/jobsearch/', ['/jobs']), false);
  assert.equal(nyersFoUt('/jobs', []), false);
});

// mcp-url-no-redirect D1: the slash-less MCP/OAuth endpoints are rewritten, never redirected.
test('MU-01 every listed endpoint is served by its slashed route, with no redirect', () => {
  assert.deepEqual([...SLASHLESS_API_PATHS], [
    '/api/studio/mcp',
    '/api/mcp',
    '/api/studio/sse',
    '/api/studio/oauth/token',
    '/api/studio/oauth/authorize',
    '/api/studio/oauth/ema-issuer',
  ]);
  for (const ut of SLASHLESS_API_PATHS) {
    assert.equal(slashlessApiTarget(ut), `${ut}/`, ut);
    // the step does not depend on the method: POST, GET and OPTIONS go through the same decision
    assert.deepEqual(proxyPathStep('proba-studio.example.test', ut, false, all), { kind: 'rewrite', to: `${ut}/` }, ut);
    // the slashed form is untouched and reaches the same route (and its requireStudioGate)
    assert.deepEqual(proxyPathStep('proba-studio.example.test', `${ut}/`, false, all), { kind: 'continue' }, `${ut}/`);
  }
});

test('MU-02 exact paths only: a look-alike or a mistyped path keeps the ordinary 308', () => {
  for (const [ut, cel] of [
    ['/api/studio/mcpx', '/api/studio/mcpx/'],
    ['/api/tudio/mcp', '/api/tudio/mcp/'],
    ['/api/studio/MCP', '/api/studio/MCP/'],
    ['/api/studio/mcp/extra', '/api/studio/mcp/extra/'],
    ['/api/studio/oauth/tokens', '/api/studio/oauth/tokens/'],
    ['/api/studio/oauth/ema-issuers', '/api/studio/oauth/ema-issuers/'],
    ['/api/studio/oauth/ema-issuer/x', '/api/studio/oauth/ema-issuer/x/'],
    ['/api/studio/oauth/EMA-issuer', '/api/studio/oauth/EMA-issuer/'],
  ] as const) {
    assert.equal(slashlessApiTarget(ut), null, ut);
    assert.deepEqual(proxyPathStep('proba-studio.example.test', ut, false, all), { kind: 'redirect', to: cel }, ut);
  }
  // the .well-known metadata never redirected, and still does not
  assert.deepEqual(proxyPathStep('proba-studio.example.test', '/.well-known/oauth-protected-resource', false, all), { kind: 'continue' });
});

// studio-auto-connect 5.3: the express setup endpoint is reached at both forms with no redirect, and it is the only
// path this change made slash-less (MU-01 pins the whole list).
test('MU-04 the setup endpoint is served slashed and slash-less, with no redirect, after the host decision', () => {
  const ut = '/api/studio/oauth/ema-issuer';
  assert.equal(slashlessApiTarget(ut), `${ut}/`);
  assert.deepEqual(proxyPathStep('proba-studio.example.test', ut, false, all), { kind: 'rewrite', to: `${ut}/` });
  assert.deepEqual(proxyPathStep('proba-studio.example.test', `${ut}/`, false, all), { kind: 'continue' });
  assert.deepEqual(proxyPathStep('api.example.test', ut, false, all), { kind: 'mounted', decision: { kind: 'nincs' } }, 'a mounted host still answers 404');
});

test('MU-03 a mounted host decides first: it answers 404 for the MCP path as before', () => {
  for (const ut of ['/api/studio/mcp', '/api/studio/mcp/', '/api/studio/oauth/token']) {
    assert.deepEqual(proxyPathStep('api.example.test', ut, false, all), { kind: 'mounted', decision: { kind: 'nincs' } }, ut);
  }
  // a host that mounts every path rewrites under its own prefix, never to the Studio's MCP route
  assert.deepEqual(proxyPathStep('app.example.test', '/api/studio/mcp', false, all), { kind: 'mounted', decision: { kind: 'atir', csatolas: app, ut: '/app/api/studio/mcp' } });
});

test('hosztDontes: a mount under /api/tenant/ is a 404 on the main host by its old /api/berlo/ spelling too (english-public-names D5 rewrite)', () => {
  const portal: HosztCsatolas = { nev: 'portal', hosztok: ['portal.example.test'], elotag: '/api/tenant/portal', fejlecek: [] };
  for (const ut of ['/api/tenant/portal', '/api/tenant/portal/x', '/api/berlo/portal', '/api/berlo/portal/x', '/API/Berlo/portal/x', '/api/BERLO/portal']) {
    assert.deepEqual(hosztDontes('main.example.test', ut, [portal]), { kind: 'nincs' }, ut);
  }
  assert.deepEqual(hosztDontes('main.example.test', '/api/berlo/other/x', [portal]), { kind: 'fo' });
  assert.deepEqual(hosztDontes('main.example.test', '/api/berlonev', [portal]), { kind: 'fo' }, 'only the whole segment maps');
  assert.deepEqual(hosztDontes('portal.example.test', '/x', [portal]), { kind: 'atir', csatolas: portal, ut: '/api/tenant/portal/x' });
});

const MCP_POST = { method: 'POST', accept: 'application/json, text/event-stream' } as const;

test('MP-01 an MCP client given a pasted Studio address reaches the MCP route, with no redirect', () => {
  assert.deepEqual([...PASTED_STUDIO_PATHS], ['/', '/studio', '/studio/', '/studio/belepes', '/studio/belepes/']);
  for (const ut of PASTED_STUDIO_PATHS) {
    assert.deepEqual(proxyPathStep('proba-studio.example.test', ut, false, all, MCP_POST), { kind: 'rewrite', to: '/api/studio/mcp/' }, ut);
    assert.deepEqual(
      proxyPathStep('proba-studio.example.test', ut, false, all, { method: 'GET', accept: 'text/event-stream' }),
      { kind: 'rewrite', to: '/api/studio/mcp/' },
      `${ut} stream GET`,
    );
  }
});

test('MP-02 a browser keeps the Studio pages: page loads, form posts and fetches are not MCP', () => {
  const browser = [
    { method: 'GET', accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8' },
    { method: 'POST', accept: 'text/html,application/xhtml+xml,*/*;q=0.8' },
    { method: 'POST', accept: 'application/json' },
    { method: 'POST', accept: '*/*' },
    { method: 'POST', accept: null },
    { method: 'POST', accept: 'text/html, text/event-stream' },
    { method: 'PUT', accept: 'application/json, text/event-stream' },
  ];
  for (const probe of browser) {
    assert.equal(isMcpClientRequest(probe), false, JSON.stringify(probe));
    assert.deepEqual(proxyPathStep('proba-studio.example.test', '/studio/belepes', false, all, probe), { kind: 'redirect', to: '/studio/belepes/' });
    assert.deepEqual(proxyPathStep('proba-studio.example.test', '/studio/belepes/', false, all, probe), { kind: 'continue' });
  }
  // no probe: the step is unchanged
  assert.deepEqual(proxyPathStep('proba-studio.example.test', '/studio/belepes/', false, all), { kind: 'continue' });
});

test('MP-03 exact paths only, and a mounted host decides first', () => {
  for (const ut of ['/studio/tartalmak/', '/studio/belepes/x', '/studiox', '/kapcsolat/']) {
    assert.equal(pastedStudioMcpTarget(ut, MCP_POST), null, ut);
  }
  assert.deepEqual(proxyPathStep('api.example.test', '/studio/belepes/', false, all, MCP_POST).kind, 'mounted');
});

// live-block-types 1.2: the presence route is public and slashed; the proxy leaves it alone on the main host.
test('/api/block-types/ passes the proxy untouched on a normal host, and a mounted host answers as hosztDontes decides', async () => {
  const { readFileSync } = await import('node:fs');
  const proxy = readFileSync(new URL('../proxy.ts', import.meta.url), 'utf8');
  const m = /const INTL_UT =\s*(\/\^.*\/);/.exec(proxy);
  assert.ok(m, 'INTL_UT not found in src/proxy.ts');
  const intl = (0, eval)(m[1]) as RegExp;
  assert.equal(intl.test('/api/block-types/'), false, 'no locale or Studio-tree step on the api path');

  assert.deepEqual(proxyPathStep('www.example.test', '/api/block-types/', false, all), { kind: 'continue' });
  assert.deepEqual(proxyPathStep('www.example.test', '/api/block-types/', true, all), { kind: 'continue' });

  // A mounted host serves it only as its own tree decides: rewritten under the prefix, or 404 on an allow-list.
  assert.deepEqual(hosztDontes('app.example.test', '/api/block-types/', all), { kind: 'atir', csatolas: app, ut: '/app/api/block-types/' });
  assert.deepEqual(hosztDontes('api.example.test', '/api/block-types/', all), { kind: 'nincs' });
  assert.equal(proxyPathStep('api.example.test', '/api/block-types/', false, all).kind, 'mounted');
});
