/**
 * `shared-studio-plugin` 3.1 and 3.6: the site a Studio answers for. Invented hosts and ids only; no assertion depends
 * on this tree's own tenant (`src/tenant/*`), so the test holds in every tenant tree.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { studioCegUrl } from './ceg-beallitas.ts';
import { iroValaszKi, masolasValaszKi, olvasoValaszKi } from './social-mcp.ts';
import { socialPosztStudioUrl } from './social-poszt.ts';
import { siteRef, studioSite, studioStatusAnswer, studioStatusFromRequest } from './site-identity.ts';
import { createUploadTicket, feltoltesEredet } from './upload-ticket.ts';

const TITOK = 'teszt-alairo-titok-0123456789';

/** host of `uploadUrl`, of a `studioUrl` and `site.host` agree for one request. */
async function agree(origin: string): Promise<string> {
  const site = studioSite(origin, 'Kitalált Kft.', 'kitalalt-ceg');
  const ticket = await createUploadTicket(TITOK, origin);
  assert.ok(ticket);
  assert.equal(new URL(ticket.uploadUrl).host, site.host, 'uploadUrl and site.host');
  assert.equal(new URL(studioCegUrl(origin)).host, site.host, 'company studioUrl and site.host');
  assert.equal(new URL(socialPosztStudioUrl(origin, 'p1')).host, site.host, 'social studioUrl and site.host');
  return site.host;
}

test('SITE-01 hosted: STUDIO_PUBLIC_ORIGIN decides the host, whatever host the request reached', async () => {
  const env = { STUDIO_PUBLIC_ORIGIN: 'https://studio.kitalalt-ceg.example/' };
  const origin = feltoltesEredet({ host: 'kitalalt-ceg-web.vercel.example' }, 'https://www.kitalalt-ceg.example', env);
  assert.equal(await agree(origin), 'studio.kitalalt-ceg.example');
});

test('SITE-02 self-hosted: without STUDIO_PUBLIC_ORIGIN the host the request reached decides', async () => {
  const origin = feltoltesEredet({ 'x-forwarded-host': 'sajat.kitalalt.example', 'x-forwarded-proto': 'https' }, 'https://tartalek.example', {});
  assert.equal(await agree(origin), 'sajat.kitalalt.example');
  // no header at all: the caller's fallback, still one origin for all three
  assert.equal(await agree(feltoltesEredet(undefined, 'https://tartalek.example/', {})), 'tartalek.example');
});

test('SITE-03 the studio_allapot answer is the closed shape {transport, allapot, ir, site: {id, host, name}} with optional capabilities (W2-5)', () => {
  const extra = { ...studioSite('https://studio.kitalalt.example', 'Kitalált Kft.', 'kitalalt'), titok: 'nem kerülhet ki' } as never;
  const a = studioStatusAnswer(extra);
  assert.deepEqual(Object.keys(a).sort(), ['allapot', 'ir', 'site', 'transport']);
  assert.deepEqual(a, { transport: 'studio', allapot: 'el', ir: true, site: { id: 'kitalalt', host: 'studio.kitalalt.example', name: 'Kitalált Kft.' } });
  const withCaps = studioStatusAnswer(extra, { locales: ['hu'], defaultLocale: 'hu', deploymentMode: 'self-hosted' });
  assert.deepEqual(withCaps.locales, ['hu']);
  assert.equal(withCaps.defaultLocale, 'hu');
  assert.equal(withCaps.deploymentMode, 'self-hosted');
});

test('SITE-04 the id is a parameter: the pure helpers carry exactly the id they are given', () => {
  assert.equal(siteRef('https://a.example', 'kitalalt-ceg').id, 'kitalalt-ceg');
  assert.equal(studioSite('https://a.example', 'Kitalált Kft.', 'masik-ceg').id, 'masik-ceg');
});

test('SITE-05 an origin that is not a URL gives an empty host, not a throw', () => {
  assert.deepEqual(siteRef('', 'kitalalt'), { id: 'kitalalt', host: '' });
});

test('SITE-06 every social post view carries site {id, host} from the request origin (3.6)', () => {
  const view = { ok: true, poszt: { id: 'p1' }, elonezet: {}, findings: [], blokkolo: [], tervAzonosito: 't', lejart: false } as never;
  const origin = 'https://studio.kitalalt.example';
  const read = olvasoValaszKi(view, origin) as { site: unknown };
  assert.equal((read.site as { host: string }).host, 'studio.kitalalt.example');
  assert.match((read.site as { id: string }).id, /^[a-z0-9-]{1,40}$/, 'the call site reads the ledger-id form');
  const copy = masolasValaszKi({ ...(view as object), forras: 'p0', kimaradt: [] } as never, origin, 'en') as { site: unknown };
  assert.deepEqual(copy.site, read.site, 'every social view carries the same site');
});

// ── merge-review findings of group 3 (task 3.7) ──────────────────────────────────────────────────────────────────────

const hdrs = (o: Record<string, string>) => ({ http: { req: { headers: new Headers(o) } } });

test('SITE-07 handler level: the studio_allapot answer from invented request headers, id and name', async () => {
  const a = await studioStatusFromRequest(hdrs({ host: 'studio.kitalalt.example' }), {
    id: 'kitalalt',
    siteUrl: 'https://www.kitalalt.example',
    readName: async () => 'Kitalált Kft.',
    env: {},
  });
  assert.deepEqual(a, { transport: 'studio', allapot: 'el', ir: true, site: { id: 'kitalalt', host: 'studio.kitalalt.example', name: 'Kitalált Kft.' } });
  // No headers at all: the site's own URL is the last resort.
  const b = await studioStatusFromRequest(undefined, { id: 'kitalalt', siteUrl: 'https://www.kitalalt.example', readName: async () => 'X', env: {} });
  assert.equal(b.site.host, 'www.kitalalt.example');
  // A configured public origin wins over the request host.
  const c = await studioStatusFromRequest(hdrs({ host: 'belso.example' }), {
    id: 'kitalalt',
    siteUrl: 'https://www.kitalalt.example',
    readName: async () => 'X',
    env: { STUDIO_PUBLIC_ORIGIN: 'https://studio.kitalalt.example/' },
  });
  assert.equal(c.site.host, 'studio.kitalalt.example');
});

test('SITE-08 the probe never fails on content: a throwing or malformed company-details read answers name ""', async () => {
  const base = { id: 'kitalalt', siteUrl: 'https://www.kitalalt.example', env: {} };
  for (const readName of [
    async () => {
      throw new Error('store hiccup');
    },
    async () => undefined,
    async () => ({ nem: 'szöveg' }),
    async () => 42,
  ]) {
    const a = await studioStatusFromRequest(hdrs({ host: 'studio.kitalalt.example' }), { ...base, readName });
    assert.equal(a.site.name, '');
    assert.equal(a.site.host, 'studio.kitalalt.example');
    assert.equal(a.allapot, 'el');
  }
});

test('SITE-09 another social view (the update result) carries site {id, host} too', () => {
  const view = { ok: true, poszt: { id: 'p1' }, elonezet: {}, findings: [], blokkolo: [], tervAzonosito: 't', lejart: false } as never;
  const written = iroValaszKi(view, 'https://studio.kitalalt.example') as { site: { host: string } };
  assert.equal(written.site.host, 'studio.kitalalt.example');
});
