import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  SLASHLESS_API_PATHS, hosztDontes, hosztFejlecSzabalyok, hosztNev, nyersFoUt, perjelCel, proxyPathStep, slashlessApiTarget, type HosztCsatolas,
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
  assert.deepEqual([...SLASHLESS_API_PATHS], ['/api/studio/mcp', '/api/mcp', '/api/studio/sse', '/api/studio/oauth/token', '/api/studio/oauth/authorize']);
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
  ] as const) {
    assert.equal(slashlessApiTarget(ut), null, ut);
    assert.deepEqual(proxyPathStep('proba-studio.example.test', ut, false, all), { kind: 'redirect', to: cel }, ut);
  }
  // the .well-known metadata never redirected, and still does not
  assert.deepEqual(proxyPathStep('proba-studio.example.test', '/.well-known/oauth-protected-resource', false, all), { kind: 'continue' });
});

test('MU-03 a mounted host decides first: it answers 404 for the MCP path as before', () => {
  for (const ut of ['/api/studio/mcp', '/api/studio/mcp/', '/api/studio/oauth/token']) {
    assert.deepEqual(proxyPathStep('api.example.test', ut, false, all), { kind: 'mounted', decision: { kind: 'nincs' } }, ut);
  }
  // a host that mounts every path rewrites under its own prefix, never to the Studio's MCP route
  assert.deepEqual(proxyPathStep('app.example.test', '/api/studio/mcp', false, all), { kind: 'mounted', decision: { kind: 'atir', csatolas: app, ut: '/app/api/studio/mcp' } });
});
