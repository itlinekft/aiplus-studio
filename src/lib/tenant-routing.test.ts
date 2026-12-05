import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';

import { PROXY_SKIPPED_PREFIXES } from './studio/redirect-surface.ts';

import type { SiteNode } from './site-map.ts';
import type { TenantRedirect, TenantRewrite } from './tenant-szerzodes.ts';
import {
  assertTenantRouting,
  CORE_REDIRECT_SOURCES,
  movedRouteRows,
  PROXY_SKIPPED,
  proxyLocalises,
  tenantRedirectPaths,
  tenantRedirectRows,
  tenantRewriteRows,
  tenantRoutingProblems,
  withSlash,
} from './tenant-routing.ts';

// `tenant-extension-gaps` D1–D3.

const LOCALES = ['hu', 'en'];
const node = (n: Partial<SiteNode> & { path: string }): SiteNode => ({ role: 'unlisted', index: false, unindexedReason: 'x', ...n });
const redirect = (r: Partial<TenantRedirect>): TenantRedirect => ({ source: '/a.zip', destination: '/b.zip', permanent: true, why: 'moved', ...r });
const rewrite = (r: Partial<TenantRewrite>): TenantRewrite => ({ source: '/n/:i.html', destination: '/hu/hirlevel/:i', why: 'old address', ...r });

test('movedRouteRows: the slashed path and its /en form, to the same-locale target', () => {
  assert.deepEqual(movedRouteRows([node({ path: '/a', redirectTo: '/b' })]), [
    { source: '/a/', destination: '/b/', permanent: true },
    { source: '/en/a/', destination: '/en/b/', permanent: true },
  ]);
});

test('movedRouteRows: redirectHuOnly sends the /en form to the Hungarian target', () => {
  assert.deepEqual(movedRouteRows([node({ path: '/a', redirectTo: '/b', redirectHuOnly: true })]), [
    { source: '/a/', destination: '/b/', permanent: true },
    { source: '/en/a/', destination: '/b/', permanent: true },
  ]);
});

test('movedRouteRows: a redirect to the home page never becomes //', () => {
  const rows = movedRouteRows([node({ path: '/a', redirectTo: '/' })]);
  assert.deepEqual(rows.map((r) => r.destination), ['/', '/en/']);
});

test('movedRouteRows: redirectHuOnly without redirectTo stops the build with the path', () => {
  assert.throws(() => movedRouteRows([node({ path: '/a', redirectHuOnly: true })]), /\/a has redirectHuOnly but no redirectTo/);
});

test('an empty manifest gives no rows and no problem', () => {
  assert.deepEqual(tenantRoutingProblems({}, LOCALES), []);
  assert.deepEqual(tenantRedirectRows({}), []);
  assert.deepEqual(tenantRewriteRows({}), { beforeFiles: [], afterFiles: [], fallback: [] });
});

test('valid rows build into Next rows; a rewrite goes to its phase, afterFiles by default', () => {
  const ext = {
    redirects: [redirect({}), redirect({ source: '/x/', destination: 'https://example.org/y', permanent: false })],
    rewrites: [rewrite({ phase: 'beforeFiles' }), rewrite({ source: '/api/tenant/m/:p*', destination: '/api/tenant/n/:p*' })],
  };
  assert.deepEqual(tenantRoutingProblems(ext, LOCALES), []);
  assert.deepEqual(tenantRedirectRows(ext), [
    { source: '/a.zip', destination: '/b.zip', permanent: true },
    { source: '/x/', destination: 'https://example.org/y', permanent: false },
  ]);
  assert.deepEqual(tenantRewriteRows(ext), {
    beforeFiles: [{ source: '/n/:i.html', destination: '/hu/hirlevel/:i' }],
    afterFiles: [{ source: '/api/tenant/m/:p*', destination: '/api/tenant/n/:p*' }],
    fallback: [],
  });
});

test('a source under a path the core serves is refused, with or without a locale prefix', () => {
  for (const source of ['/studio/:p*', '/en/studio/', '/api/studio/x', '/mcp', '/_next/x', '/.well-known/x', '/', '/en/', '/kereses', '/llms.txt', '/Studio/', '/EN/mcp/'.toLowerCase()]) {
    const p = tenantRoutingProblems({ redirects: [redirect({ source })] }, LOCALES);
    assert.equal(p.length, 1, `${source}: ${p.join('; ')}`);
    assert.match(p[0], /under a path the core serves/);
  }
});

test('the tenant endpoint home and an ordinary path that only looks like a locale stay allowed', () => {
  const ext = { redirects: [redirect({ source: '/api/tenant/old' }), redirect({ source: '/ai/studio/' })] };
  assert.deepEqual(tenantRoutingProblems(ext, LOCALES), []);
});

test('a source that starts with a pattern is refused: it could match a core route', () => {
  for (const source of ['/:slug', '/(.*)']) {
    assert.match(tenantRoutingProblems({ rewrites: [rewrite({ source })] }, LOCALES).join(), /has a pattern in its first segment/);
  }
});

test('a rewrite never targets another host', () => {
  for (const destination of ['https://example.org/x', '//example.org/x', 'x']) {
    assert.match(tenantRoutingProblems({ rewrites: [rewrite({ destination })] }, LOCALES).join(), /not a path on this site/);
  }
});

test('a redirect destination is a path or an https address', () => {
  for (const destination of ['http://example.org', 'javascript:alert(1)', 'b.zip']) {
    assert.match(tenantRoutingProblems({ redirects: [redirect({ destination })] }, LOCALES).join(), /neither a path/);
  }
});

test('every field is checked: why, permanent, phase, duplicates, a relative source', () => {
  const p = tenantRoutingProblems(
    {
      redirects: [
        redirect({ why: ' ' }),
        redirect({ permanent: 'yes' as unknown as boolean }),
        redirect({ source: 'a.zip' }),
      ],
      rewrites: [rewrite({ phase: 'early' as unknown as 'fallback' }), rewrite({})],
    },
    LOCALES,
  );
  assert.ok(p.some((x) => /redirects\[0\]: empty `why`/.test(x)), p.join('\n'));
  assert.ok(p.some((x) => /redirects\[1\]: `permanent` is true or false/.test(x)), p.join('\n'));
  assert.ok(p.some((x) => /redirects\[1\]: source \/a\.zip is declared twice/.test(x)), p.join('\n'));
  assert.ok(p.some((x) => /redirects\[2\]: source a\.zip does not start with a single \//.test(x)), p.join('\n'));
  assert.ok(p.some((x) => /rewrites\[0\]: phase early is not one of/.test(x)), p.join('\n'));
  assert.ok(p.some((x) => /rewrites\[1\]: source \/n\/:i\.html is declared twice/.test(x)), p.join('\n'));
});

test('assertTenantRouting throws on the first problem and names the manifest', () => {
  assert.throws(
    () => assertTenantRouting({ rewrites: [rewrite({ destination: 'https://example.org' })] }, LOCALES),
    /^Error: src\/tenant\/extensions\.ts: rewrites\[0\]: destination https:\/\/example\.org is not a path on this site/,
  );
  assert.doesNotThrow(() => assertTenantRouting({}, LOCALES));
});

test('next.config.ts reads the tenant rows after the core rows, main host only, and stops on a bad list', () => {
  const config = readFileSync(new URL('../../next.config.ts', import.meta.url), 'utf8');
  assert.match(config, /assertTenantRouting\(extensions, locales, coreRedirectSources\(siteMap\), livePageSources\(siteMap, extensions\.pages \?\? \[\]\), foHosztNyersElotagok\);/);
  assert.match(config, /\.\.\.movedRoutes,\n\s+\.\.\.tenantRedirects,\n\s+\]\.map\(foHosztra\);/, 'tenant redirects after the site-map rows, host-conditioned');
  assert.match(config, /beforeFiles: tenantRewrites\.beforeFiles\.map\(foHosztra\)/);
  assert.match(config, /\.\.\.tenantRewrites\.afterFiles\.map\(foHosztra\)\]/, 'tenant afterFiles rows after the core rows');
  assert.match(config, /fallback: tenantRewrites\.fallback\.map\(foHosztra\)/);
  assert.match(config, /const movedRoutes = movedRouteRows\(siteMap\);/);
  // the never-fires check's list of the core's fixed rows is the config's own list
  const fixed = [...config.matchAll(/\{ source: '([^']+)', destination: '[^']+', permanent: true \}/g)].map((m) => m[1]);
  assert.deepEqual(fixed, [...CORE_REDIRECT_SOURCES]);
});

test('a page address carries its trailing slash; files, patterns and /api/ addresses do not need it', () => {
  const p = tenantRoutingProblems({ redirects: [redirect({ source: '/old-page', destination: '/new-page' })] }, LOCALES);
  assert.ok(p.some((x) => /source \/old-page is a page address: write it with its trailing slash \(\/old-page\/\)/.test(x)), p.join('\n'));
  assert.ok(p.some((x) => /destination \/new-page is a page address/.test(x)), p.join('\n'));
  const ok = {
    redirects: [redirect({ source: '/old-page/', destination: '/new-page/' }), redirect({ source: '/api/tenant/old', destination: '/api/tenant/new' })],
    rewrites: [rewrite({ source: '/api/tenant/m/:p*', destination: '/api/tenant/n/:p*' })],
  };
  assert.deepEqual(tenantRoutingProblems(ok, LOCALES), []);
});

test('a destination read as another host is refused for both lists', () => {
  for (const destination of ['//evil.example/x', '/\\evil.example/x', 'https://ok.example\\@evil']) {
    assert.match(tenantRoutingProblems({ redirects: [redirect({ destination })] }, LOCALES).join(), /neither a path on this site/, destination);
    assert.match(tenantRoutingProblems({ rewrites: [rewrite({ destination })] }, LOCALES).join(), /not a path on this site/, destination);
  }
});

test('a loop, a chain and a row that never fires are refused', () => {
  const loop = tenantRoutingProblems({ redirects: [redirect({ source: '/a/', destination: '/a/' })] }, LOCALES);
  assert.match(loop.join(), /source and destination are the same address/);
  const chain = tenantRoutingProblems(
    { redirects: [redirect({ source: '/a/', destination: '/b/' }), redirect({ source: '/b/', destination: '/c/' })] },
    LOCALES,
  );
  assert.match(chain.join(), /redirects\[0\]: destination \/b\/ is another redirect's source/);
  const shadowed = tenantRoutingProblems({ redirects: [redirect({ source: '/moved/' })] }, LOCALES, ['/moved/', '/en/moved/']);
  assert.match(shadowed.join(), /already redirected by the core or the site map, so this row never fires/);
  const both = tenantRoutingProblems({ redirects: [redirect({ source: '/a/', destination: '/b/' })], rewrites: [rewrite({ source: '/a/', destination: '/c/' })] }, LOCALES);
  assert.match(both.join(), /rewrites\[0\]: source \/a\/ is also a redirect's source/);
});

test('coreRedirectSources: the core fixed rows and both forms of every site-map redirect', async () => {
  const { coreRedirectSources } = await import('./tenant-routing.ts');
  assert.deepEqual(coreRedirectSources([node({ path: '/a', redirectTo: '/b' })]), ['/sitemap-index.xml', '/sitemap-0.xml', '/a/', '/en/a/']);
});

test('a row over a live page is refused; livePageSources lists both forms of every live code page', async () => {
  const { livePageSources } = await import('./tenant-routing.ts');
  const nodes = [node({ path: '/' }), node({ path: '/arak' }), node({ path: '/regi', redirectTo: '/arak' }), node({ path: '/kamara/[slug]' })];
  const live = livePageSources(nodes, [{ path: '/slop' }, { path: '/hirlevel/[slug]' }]);
  assert.deepEqual(live, ['/', '/en/', '/arak/', '/en/arak/', '/slop/', '/en/slop/']);
  const p = tenantRoutingProblems({ rewrites: [rewrite({ source: '/arak/', destination: '/x/' })], redirects: [redirect({ source: '/EN/slop/' })] }, LOCALES, [], live);
  assert.match(p.join('\n'), /rewrites\[0\]: source \/arak\/ is a live page of this site/);
  assert.match(p.join('\n'), /redirects\[0\]: source \/EN\/slop\/ is a live page of this site/);
});

test('addresses are compared without case, as Next matches them', () => {
  const dup = tenantRoutingProblems({ redirects: [redirect({ source: '/A/', destination: '/x/' }), redirect({ source: '/a/', destination: '/y/' })] }, LOCALES);
  assert.match(dup.join(), /redirects\[1\]: source \/a\/ is declared twice/);
  assert.match(tenantRoutingProblems({ redirects: [redirect({ source: '/Moved/' })] }, LOCALES, ['/moved/']).join(), /never fires/);
  assert.match(tenantRoutingProblems({ redirects: [redirect({ source: '/a/', destination: '/A/' })] }, LOCALES).join(), /the same address/);
  const chain = tenantRoutingProblems({ redirects: [redirect({ source: '/a/', destination: '/B/' }), redirect({ source: '/b/', destination: '/c/' })] }, LOCALES);
  assert.match(chain.join(), /another redirect's source/);
});

test('a fragment or a query keeps its place: the slash goes before it', () => {
  assert.equal(withSlash('/new#faq'), '/new/#faq');
  assert.equal(withSlash('/old?x=1'), '/old/?x=1');
  const p = tenantRoutingProblems({ redirects: [redirect({ source: '/old-page/', destination: '/new#faq' })] }, LOCALES);
  assert.match(p.join(), /destination \/new#faq is a page address: write it with its trailing slash \(\/new\/#faq\)/);
  assert.deepEqual(tenantRoutingProblems({ redirects: [redirect({ source: '/old-page/', destination: '/new/#faq' })] }, LOCALES), []);
});

test('a rewrite works only beside the proxy: a localised source never fires, a localised destination needs its locale', () => {
  const page = tenantRoutingProblems({ rewrites: [rewrite({ source: '/old-page/', destination: '/hu/new/' })] }, LOCALES);
  assert.match(page.join(), /source \/old-page\/ is a page address the proxy localises before any rewrite runs/);
  const dest = tenantRoutingProblems({ rewrites: [rewrite({ source: '/n/:i.html', destination: '/hirlevel/:i' })] }, LOCALES);
  assert.match(dest.join(), /destination \/hirlevel\/:i is reached only through the proxy's locale step.*\(\/hu\/hirlevel\/:i\)/);
  // a locale-independent tree of the main host is served without the locale step (an old newsletter archive's case)
  assert.deepEqual(tenantRoutingProblems({ rewrites: [rewrite({ source: '/newsletter/:n(\\d{4}-W\\d{2}).html', destination: '/hirlevel/:n' })] }, LOCALES, [], [], ['/hirlevel']), []);
  // a locale-independent tree lives outside the locale routes: a locale prefix on it reaches no route
  const raw = tenantRoutingProblems({ rewrites: [rewrite({ source: '/n/:i.html', destination: '/hu/hirlevel/:i' })] }, LOCALES, [], [], ['/hirlevel']);
  assert.match(raw.join(), /destination \/hu\/hirlevel\/:i puts a locale on a locale-independent tree.*\(\/hirlevel\/:i\)/);
  for (const destination of ['/en/hirlevel/:i', '/api/tenant/x', '/files/a.pdf']) {
    assert.deepEqual(tenantRoutingProblems({ rewrites: [rewrite({ destination })] }, LOCALES), [], destination);
  }
  // a redirect goes through the proxy on the visitor's next request: no locale rule for it
  assert.deepEqual(tenantRoutingProblems({ redirects: [redirect({ source: '/old-page/', destination: '/new-page/' })] }, LOCALES), []);
});

test('proxyLocalises answers as the proxy does (INTL_UT read from src/proxy.ts), and its list is the redirect surface\'s', () => {
  assert.deepEqual([...PROXY_SKIPPED], [...PROXY_SKIPPED_PREFIXES]);
  const proxy = readFileSync(new URL('../proxy.ts', import.meta.url), 'utf8');
  const m = /const INTL_UT =\s*(\/\^.*\/);/.exec(proxy);
  assert.ok(m, 'INTL_UT not found in src/proxy.ts');
  const intl = new RegExp(m[1].slice(1, -1));
  for (const p of ['/', '/a/', '/hu/a/', '/apiary', '/api/tenant/x', '/x.zip', '/newsletter/1.html', '/articles/x', '/studio/', '/_next/x', '/hirlevel/a']) {
    assert.equal(proxyLocalises(p), intl.test(p), p);
  }
  assert.equal(proxyLocalises('/hirlevel/a', ['/hirlevel']), false);
  assert.equal(proxyLocalises('/files/:name.zip'), false, 'a pattern is judged by the address it stands for');
  assert.equal(proxyLocalises('/x/:p(.*)'), true);
});

test('a pattern anywhere in the first segment is refused: it could reach a core route', () => {
  for (const source of ['/api(.*)', '/studio(.*)', '/en(.*)', '/st(u)dio/:p*', '/kereses(/?)', '/(en|hu)/studio/', '/a+b/x.zip', '/en/st{u}dio/x.zip']) {
    assert.match(tenantRoutingProblems({ redirects: [redirect({ source })] }, LOCALES).join(), /has a pattern in its first segment/, source);
  }
  assert.deepEqual(tenantRoutingProblems({ redirects: [redirect({ source: '/regi/:p(.*).zip' })] }, LOCALES), [], 'a pattern after the first segment stays allowed');
});

test('a tenant redirect onto a site-map redirect is a chain, and back onto its source a loop', () => {
  const core = ['/a/', '/en/a/'];
  const loop = tenantRoutingProblems({ redirects: [redirect({ source: '/b/', destination: '/a/' })] }, LOCALES, core);
  assert.match(loop.join(), /destination \/a\/ is redirected again by the core or the site map/);
  const q = tenantRoutingProblems({ redirects: [redirect({ source: '/c/', destination: '/a/?x=1' })] }, LOCALES, core);
  assert.match(q.join(), /redirected again/, 'a query does not hide the chain');
  const chain = tenantRoutingProblems({ redirects: [redirect({ source: '/x/', destination: '/y/#z' }), redirect({ source: '/y/', destination: '/w/' })] }, LOCALES);
  assert.match(chain.join(), /another redirect's source/, 'a fragment does not hide the chain');
});

test('tenantRedirectPaths: the frame-form paths of the tenant redirects; the Studio frame check counts them', () => {
  const ext = { redirects: [redirect({ source: '/Regi-Oldal/' }), redirect({ source: '/en/old/' }), redirect({ source: '/a.zip' }), redirect({ source: '/x/:p*' })] };
  assert.deepEqual(tenantRedirectPaths(ext, LOCALES), ['/regi-oldal', '/old', '/a.zip']);
  assert.deepEqual(tenantRedirectPaths({}, LOCALES), []);
  const save = readFileSync(new URL('./studio/keret-mentes.ts', import.meta.url), 'utf8');
  assert.match(save, /codeRoutes: \[[^\]]*\.\.\.tenantRedirectPaths\(readTenantExtensions\(\), locales\)\]/);
});

test('_vercel is reserved: the proxy keeps it for the platform', () => {
  assert.match(tenantRoutingProblems({ redirects: [redirect({ source: '/_vercel/x.zip' })] }, LOCALES).join(), /under a path the core serves/);
});

