import assert from 'node:assert/strict';
import { test } from 'node:test';

import { alany, csendben, memoriaTar } from './__fixtures__/social-tar.ts';
import { UnauthenticatedError } from './api-auth.ts';
import { kapuHibaValasz } from './api-valasz.ts';
import { createMemoryAuditBackend } from './audit/index.ts';
import { MissingCapabilityError } from './authz.ts';
import { SOCIAL_KEP_KERES_MAX, socialKepKeres, type SocialKepKeresFuggosegek } from './social-kep-keres.ts';
import { ALAP_TOKENEK } from './social-kep-tokenek.ts';
import { letrehozSocialPoszt, type SocialKepFuggosegek } from './social-poszt-tar.ts';
import type { Subject } from './types.ts';

// SELFTEST — `kozossegi-kep` D7: `POST /api/studio/social-kep`, offline. The gate, the body rules, the status of each
// answer, and that the body is the MCP tool's answer shape.

const URL_ = 'https://studio.pelda.hu/api/studio/social-kep';

function kornyezet(kapu: (r: Request) => Promise<Subject> = async () => alany('human', 'szerkeszto')) {
  const tar = memoriaTar();
  const audit = createMemoryAuditBackend();
  const tarolt: string[] = [];
  const fuggosegek = (subject: Subject): SocialKepFuggosegek => ({
    store: tar.store,
    subject,
    audit: { backend: audit },
    kepTar: {
      put: async () => {
        const nev = `${String(tarolt.length).padStart(64, 'a')}.png`;
        tarolt.push(nev);
        return nev;
      },
    },
    rajzolo: async (k) => ({ ok: true, kepek: k.diak.map(() => new Uint8Array([1])), tipus: 'image/png', figyelmeztetesek: [], tokenek: ALAP_TOKENEK }),
    siteUrl: 'https://www.pelda.hu',
    nyelvek: ['hu'],
    szovegEllenor: () => [],
    demo: false,
    most: () => new Date('2026-11-07T10:00:00Z'),
    veletlen: () => 0.1,
  });
  const f: SocialKepKeresFuggosegek = { kapu, kapuHiba: (err) => kapuHibaValasz(err, 'content.write'), fuggosegek };
  return { tar, tarolt, f, fuggosegek };
}

const keres = (torzs: unknown, fej: Record<string, string> = { 'content-type': 'application/json' }) =>
  new Request(URL_, { method: 'POST', headers: fej, body: typeof torzs === 'string' ? torzs : JSON.stringify(torzs) });

async function poszt(k: ReturnType<typeof kornyezet>): Promise<string> {
  const v = await csendben(() => letrehozSocialPoszt(k.fuggosegek(alany('human')), { platform: 'instagram', nyelv: 'hu', szoveg: 'Elkészült az új konyha.' }));
  assert.ok(v.ok);
  return v.ok ? v.poszt.id : '';
}

test('SKR-01 the person’s session draws a 4:5 cover: 200, the tool’s answer shape, a Studio link relative to this host', async () => {
  const k = kornyezet();
  const id = await poszt(k);
  const r = await csendben(() => socialKepKeres(keres({ id }), k.f));
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('cache-control'), 'no-store');
  const v = (await r.json()) as Record<string, unknown> & { elonezet: { kepUrlek: string[] } };
  assert.equal(v.ok, true);
  assert.equal(v.studioUrl, `/studio?tab=kozossegi&mod=agent&poszt=${id}#${id}`);
  assert.equal(v.elonezet.kepUrlek.length, 1);
  assert.equal(v.jovahagyhato, true);
  assert.equal(k.tar.json(id).allapot, 'draft');
});

test('SKR-02 the gate: no subject → 401, a subject without content.write → 403; nothing drawn', async () => {
  const k401 = kornyezet(async () => {
    throw new UnauthenticatedError('no session');
  });
  const r401 = await csendben(() => socialKepKeres(keres({ id: 'instagram-20261107-aaaaaa' }), k401.f));
  assert.equal(r401.status, 401);
  const k403 = kornyezet(async () => {
    throw new MissingCapabilityError('content.write');
  });
  const r403 = await csendben(() => socialKepKeres(keres({ id: 'instagram-20261107-aaaaaa' }), k403.f));
  assert.equal(r403.status, 403);
  assert.equal(k401.tarolt.length + k403.tarolt.length, 0);
});

test('SKR-03 the body: JSON only, at most 16 KB, the known fields only', async () => {
  const k = kornyezet();
  const id = await poszt(k);
  assert.equal((await socialKepKeres(keres({ id }, { 'content-type': 'text/plain' }), k.f)).status, 415);
  assert.equal((await socialKepKeres(keres(`{"id":"${id}","x":"${'a'.repeat(SOCIAL_KEP_KERES_MAX)}"}`), k.f)).status, 413);
  assert.equal((await socialKepKeres(keres('{not json'), k.f)).status, 400);
  assert.equal((await socialKepKeres(keres({ id, tervAzonosito: 'x' }), k.f)).status, 400);
  assert.equal((await socialKepKeres(keres({ id, formatum: '3x2' }), k.f)).status, 400);
  // `youtube-platform` D4: a known size of another platform is the store's refusal, with its code
  assert.equal((await csendben(() => socialKepKeres(keres({ id, formatum: '9x16' }), k.f))).status, 422);
  assert.equal((await socialKepKeres(keres({ id, diak: [] }), k.f)).status, 400);
  assert.equal(k.tarolt.length, 0);
});

test('SKR-04 refusals keep their code: an unknown post → 404 with the way out; a malformed id → 422', async () => {
  const k = kornyezet();
  const r = await csendben(() => socialKepKeres(keres({ id: 'instagram-20261107-zzzzzz' }), k.f));
  assert.equal(r.status, 404);
  const v = (await r.json()) as { ok: boolean; error: string; nextStep: string };
  assert.equal(v.error, 'not_found');
  assert.ok(v.nextStep.length > 0);
  const ervenytelen = await csendben(() => socialKepKeres(keres({ id: '../../etc' }), k.f));
  assert.equal(ervenytelen.status, 422);
});

test('SKR-05 a 3-slide carousel through the route stores three images in order', async () => {
  const k = kornyezet();
  const id = await poszt(k);
  const r = await csendben(() =>
    socialKepKeres(keres({ id, formatum: '4x5', diak: [{ cim: 'Egy' }, { cim: 'Kettő', szoveg: 'Második dia.' }, { cim: 'Három' }] }), k.f),
  );
  assert.equal(r.status, 200);
  assert.deepEqual(k.tar.json(id).kepek, k.tarolt);
  assert.equal(k.tarolt.length, 3);
});

test('SOCIAL-IMAGE-EN: the request refusals and the ZIP refusals are English, and the Hungarian is pinned byte for byte', async () => {
  const { resolveCopy } = await import('../copy-resolver.ts');
  const k = kornyezet();
  const r = (await (await socialKepKeres(keres({ id: 'x' }, { 'content-type': 'text/plain' }), k.f)).json()) as { message: string };
  assert.equal(r.message, 'A kérés törzse JSON legyen.');
  const hu: Record<string, string> = {
    'mcp.socialImage.jsonRequired': 'A kérés törzse JSON legyen.',
    'mcp.socialImage.tooLarge': 'A kérés túl nagy.',
    'mcp.socialImage.badRequest': 'A kérés nem a várt alakú. Semmi nem íródott.',
    'mcp.socialImage.zipInvalidId': 'Ez nem egy közösségi poszt azonosítója.',
    'mcp.socialImage.zipNotApproved': 'A poszt képeit jóváhagyás után lehet egyben letölteni.',
    'mcp.socialImage.zipNoImage': 'Ennek a posztnak nincs képe.',
    'mcp.socialImage.zipImageMissing': 'A poszt 3. képe nincs a Studio tárában.',
  };
  for (const [key, szoveg] of Object.entries(hu)) {
    assert.equal(resolveCopy(key, { i: 3 }, 'hu'), szoveg, `hu: ${key}`);
    const en = resolveCopy(key, { i: 3 }, 'en');
    assert.ok(en.length > 0 && !/[áéíóöőúüűÁÉÍÓÖŐÚÜŰ]/.test(en), `en: ${key}: ${en}`);
  }
  assert.equal(resolveCopy('studio.socialStore.notFound', {}, 'en'), 'No social post with this identifier was found.');
});
