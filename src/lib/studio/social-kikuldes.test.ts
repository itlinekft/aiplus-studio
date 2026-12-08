import assert from 'node:assert/strict';
import { test } from 'node:test';

import { alany, csendben, memoriaTar } from './__fixtures__/social-tar.ts';
import { createMemoryAuditBackend } from './audit/index.ts';
import { kikuldesKeres, kikuldesValaszKi, listaValaszKi } from './social-mcp.ts';
import { ervenyesPermalink, posztKulcs } from './social-poszt.ts';
import {
  allapotSzamok,
  elvetSocialPoszt,
  frissitSocialPoszt,
  jovahagySocialPoszt,
  kepBeallitSocialPoszt,
  kikuldesRogzit,
  letrehozSocialPoszt,
  listaSocialPoszt,
  olvasSocialPoszt,
  type SocialFuggosegek,
  type SocialKikuldesJelentes,
} from './social-poszt-tar.ts';
import type { EditorRole, Subject } from './types.ts';

// SELFTEST — `meta-kapu` D5 (task 2.1): the Studio records a send the client's own gateway made. A machine subject
// may record; only an approved post is recorded; every reported field is checked against a closed shape; a sent post
// takes no further change. Nothing here posts anywhere.

const KEP = `${'c'.repeat(64)}.jpg`;
const PERMA = 'https://www.facebook.com/123456789/posts/987654321';

function kornyezet() {
  const tar = memoriaTar();
  const audit = createMemoryAuditBackend();
  let n = 0;
  const f = (subject: Subject): SocialFuggosegek => ({
    store: tar.store,
    subject,
    audit: { backend: audit },
    assets: { exists: async (nev: string) => nev === KEP },
    siteUrl: 'https://www.pelda.hu',
    nyelvek: ['hu'],
    szovegEllenor: () => [],
    demo: false,
    most: () => new Date('2026-11-12T10:00:00Z'),
    veletlen: () => ((n++ * 7) % 36) / 36,
  });
  return { tar, audit, gep: f(alany('machine')), ember: f(alany('human')), f };
}

type K = ReturnType<typeof kornyezet>;

async function jovahagyott(k: K, platform = 'facebook', extra: Record<string, unknown> = {}) {
  const v = await csendben(() => letrehozSocialPoszt(k.gep, { platform, nyelv: 'hu', szoveg: 'Elkészült az új konyhánk.', cel: '/munkaink', ...extra }));
  if (!v.ok) throw new Error(JSON.stringify(v));
  if (platform === 'instagram') {
    const kep = await csendben(() => kepBeallitSocialPoszt(k.gep, v.poszt.id, KEP));
    assert.equal(kep.ok, true, JSON.stringify(kep));
  }
  const terv = await jovahagySocialPoszt(k.ember, { id: v.poszt.id }, '');
  if (!terv.ok) throw new Error(JSON.stringify(terv));
  const r = await csendben(() => jovahagySocialPoszt(k.ember, { id: v.poszt.id, tervAzonosito: terv.tervAzonosito }, ''));
  assert.equal(r.ok && r.fazis, 'alkalmazva', JSON.stringify(r));
  return v.poszt.id;
}

const jelentes = (id: string, x: Partial<SocialKikuldesJelentes> = {}): SocialKikuldesJelentes => ({
  id,
  platform: id.split('-')[0]!,
  postId: '123456789_987654321',
  permalink: PERMA,
  ido: '2026-11-12T10:00:05.000Z',
  idozitve: false,
  ...x,
});

test('SK-01 a machine subject records the send of an approved post: kikuldve, the log on the file, audited, the answer names the permalink', async () => {
  const k = kornyezet();
  const id = await jovahagyott(k);
  const r = await csendben(() => kikuldesRogzit(k.gep, jelentes(id)));
  assert.equal(r.ok, true, JSON.stringify(r));
  const d = k.tar.json(id);
  assert.equal(d.allapot, 'kikuldve');
  assert.deepEqual(d.kikuldesek, [
    {
      platform: 'facebook',
      postId: '123456789_987654321',
      permalink: PERMA,
      ido: '2026-11-12T10:00:05.000Z',
      idozitve: false,
      rogzitette: 'machine-admin',
      rogzitve: '2026-11-12T10:00:00.000Z',
    },
  ]);
  assert.equal(d.jovahagyta, 'human-admin', 'the approval stays on record');
  assert.ok((await k.audit.list()).some((e) => e.action === 'social.kikuldes' && e.outcome === 'ok'), 'the record is audited');
  const ki = kikuldesValaszKi(r, 'https://s.example');
  assert.equal(ki.marRogzitve, false);
  assert.match(String(ki.kovetkezoLepes), new RegExp(PERMA.replace(/[./]/g, '\\$&')));
  const lista = listaValaszKi(await listaSocialPoszt(k.gep), '');
  assert.equal((lista.posztok as { permalink: string | null }[])[0]!.permalink, PERMA);
  assert.equal(allapotSzamok(await listaSocialPoszt(k.gep)).kikuldve, 1);
});

test('SK-02 the same send reported twice is answered as recorded, without a second write; a different one is refused', async () => {
  const k = kornyezet();
  const id = await jovahagyott(k);
  await csendben(() => kikuldesRogzit(k.gep, jelentes(id)));
  const elotte = await k.tar.store.head();
  const ujra = await csendben(() => kikuldesRogzit(k.gep, jelentes(id)));
  assert.equal(ujra.ok && ujra.marRogzitve, true);
  assert.deepEqual(await k.tar.store.head(), elotte, 'nothing written the second time');
  const mas = await csendben(() => kikuldesRogzit(k.gep, jelentes(id, { postId: '123456789_111' })));
  assert.equal(!mas.ok && mas.error, 'mar_kikuldve');
  assert.equal(k.tar.json(id).kikuldesek.length, 1);
});

test('SK-03 a draft or a discarded post is refused and stays unchanged', async () => {
  const k = kornyezet();
  const v = await csendben(() => letrehozSocialPoszt(k.gep, { platform: 'facebook', nyelv: 'hu', szoveg: 'Piszkozat.' }));
  if (!v.ok) throw new Error('unreachable');
  const elotte = JSON.stringify(k.tar.json(v.poszt.id));
  const r = await csendben(() => kikuldesRogzit(k.gep, jelentes(v.poszt.id)));
  assert.equal(!r.ok && r.error, 'nincs_jovahagyva');
  assert.equal(JSON.stringify(k.tar.json(v.poszt.id)), elotte);
  await csendben(() => elvetSocialPoszt(k.gep, v.poszt.id));
  const e = await csendben(() => kikuldesRogzit(k.gep, jelentes(v.poszt.id)));
  assert.equal(!e.ok && e.error, 'elvetett');
  assert.equal(k.tar.json(v.poszt.id).kikuldesek, undefined);
});

test('SK-04 every reported field is checked against a closed shape; a refusal writes nothing and never echoes the value', async () => {
  const k = kornyezet();
  const id = await jovahagyott(k);
  const esetek: [Partial<SocialKikuldesJelentes>, string][] = [
    [{ platform: 'instagram' }, 'mas_platform'],
    [{ postId: '../editors' }, 'ervenytelen_post_id'],
    [{ postId: '123 OR 1=1' }, 'ervenytelen_post_id'],
    [{ permalink: 'https://evil.example/facebook.com/x' }, 'ervenytelen_permalink'],
    [{ permalink: 'http://www.facebook.com/x' }, 'ervenytelen_permalink'],
    [{ permalink: 'https://user:pw@www.facebook.com/x' }, 'ervenytelen_permalink'],
    [{ permalink: 'https://www.instagram.com/p/x' }, 'ervenytelen_permalink'],
    [{ permalink: 'javascript:alert(1)' }, 'ervenytelen_permalink'],
    [{ ido: 'tegnap' }, 'ervenytelen_ido'],
    [{ ido: '1731405605' }, 'ervenytelen_ido'],
  ];
  for (const [x, kod] of esetek) {
    const r = await csendben(() => kikuldesRogzit(k.gep, jelentes(id, x)));
    assert.equal(!r.ok && r.error, kod, JSON.stringify(x));
    if (!r.ok) {
      const ertek = String(Object.values(x)[0]);
      assert.ok(!r.message.includes(ertek) && !r.nextStep.includes(ertek), `the refusal echoes ${ertek}`);
    }
  }
  assert.equal(k.tar.json(id).allapot, 'jovahagyva');
  const nincsCim = await csendben(() => kikuldesRogzit(k.gep, jelentes(id, { permalink: null })));
  assert.equal(nincsCim.ok, true, 'a send without a permalink is still recorded');
  assert.equal(k.tar.json(id).kikuldesek[0].permalink, null);
});

test('SK-05 a sent post takes no edit, image, approval or discard', async () => {
  const k = kornyezet();
  const id = await jovahagyott(k);
  await csendben(() => kikuldesRogzit(k.gep, jelentes(id)));
  const elotte = JSON.stringify(k.tar.json(id));
  const lepesek: (() => Promise<{ readonly ok: true } | { readonly ok: false; readonly error: string }>)[] = [
    () => frissitSocialPoszt(k.gep, id, { szoveg: 'Más szöveg.' }),
    () => kepBeallitSocialPoszt(k.gep, id, KEP),
    () => jovahagySocialPoszt(k.ember, { id }, ''),
    () => elvetSocialPoszt(k.gep, id),
  ];
  for (const lepes of lepesek) {
    const r = await csendben(lepes);
    assert.equal(!r.ok && r.error, 'kikuldve');
  }
  assert.equal(JSON.stringify(k.tar.json(id)), elotte);
});

test('SK-06 an Instagram post records with an instagram.com permalink; LinkedIn and YouTube are not recordable', async () => {
  const k = kornyezet();
  const ig = await jovahagyott(k, 'instagram');
  const r = await csendben(() =>
    kikuldesRogzit(k.gep, jelentes(ig, { postId: '17900000000000000', permalink: 'https://www.instagram.com/p/AbC123/' })),
  );
  assert.equal(r.ok, true, JSON.stringify(r));
  const li = await jovahagyott(k, 'linkedin');
  const l = await csendben(() => kikuldesRogzit(k.gep, jelentes(li, { platform: 'linkedin' })));
  assert.equal(!l.ok && l.error, 'nem_kikuldheto', 'a gateway record for LinkedIn; by hand it is SK-11');
  assert.equal(k.tar.json(li).allapot, 'jovahagyva');
});

test('SK-07 a reader without content.write cannot record', async () => {
  const k = kornyezet();
  const id = await jovahagyott(k);
  const olvaso = k.f(alany('machine', 'olvaso' as EditorRole));
  const r = await csendben(() => kikuldesRogzit(olvaso, jelentes(id)));
  assert.equal(!r.ok && r.error, 'nincs_jogosultsag');
  assert.equal(k.tar.json(id).allapot, 'jovahagyva');
});

test('SK-08 a stored send log is read tolerantly: a malformed entry is dropped, a good one kept', async () => {
  const k = kornyezet();
  const id = await jovahagyott(k);
  await csendben(() => kikuldesRogzit(k.gep, jelentes(id)));
  const d = k.tar.json(id);
  k.tar.kulsoIras(posztKulcs(id), { ...d, kikuldesek: [...d.kikuldesek, { platform: 'facebook', postId: 'x', permalink: 'https://evil.example' }] });
  const g = await csendben(() => olvasSocialPoszt(k.gep, id));
  assert.equal(g.ok && g.poszt.kikuldesek?.length, 1);
});

test('SK-09 the permalink check is a closed host set over https', () => {
  assert.equal(ervenyesPermalink('facebook', 'https://m.facebook.com/story.php?id=1'), true);
  assert.equal(ervenyesPermalink('facebook', 'https://facebook.com.evil.example/x'), false);
  assert.equal(ervenyesPermalink('facebook', 'https://www.facebook.com:8443/x'), false);
  assert.equal(ervenyesPermalink('instagram', 'https://instagram.com/p/x'), true);
  assert.equal(ervenyesPermalink('instagram', 'https://www.facebook.com/x'), false);
  assert.equal(ervenyesPermalink('facebook', 'https://www.facebook.com/l.php?u=https%3A%2F%2Fevil.example'), false, 'the redirector');
  assert.equal(ervenyesPermalink('linkedin', 'https://www.linkedin.com/feed/update/urn:li:activity:1/'), true);
  assert.equal(ervenyesPermalink('youtube', 'https://youtu.be/abc'), true);
});

test('SK-11: a post put out by hand is recorded on any platform, without a platform id, the link optional', async () => {
  const k = kornyezet();
  const li = await jovahagyott(k, 'linkedin');
  const r = await csendben(() => kikuldesRogzit(k.ember, { id: li, platform: 'linkedin', kezi: true, permalink: 'https://www.linkedin.com/feed/update/urn:li:activity:1/' }));
  assert.equal(r.ok, true, JSON.stringify(r));
  const d = k.tar.json(li);
  assert.equal(d.allapot, 'kikuldve');
  assert.deepEqual(d.kikuldesek[0], {
    platform: 'linkedin',
    postId: null,
    kezi: true,
    permalink: 'https://www.linkedin.com/feed/update/urn:li:activity:1/',
    ido: '2026-11-12T10:00:00.000Z',
    idozitve: false,
    rogzitette: 'human-admin',
    rogzitve: '2026-11-12T10:00:00.000Z',
  });
  assert.match(String(kikuldesValaszKi(r, '').kovetkezoLepes), /kitette/);
  // a second press is answered as recorded; a gateway send after it is refused
  const elotte = await k.tar.store.head();
  const ujra = await csendben(() => kikuldesRogzit(k.ember, { id: li, platform: 'linkedin', kezi: true }));
  assert.equal(ujra.ok && ujra.marRogzitve, true);
  assert.deepEqual(await k.tar.store.head(), elotte);
  const fb = await jovahagyott(k);
  const kezi = await csendben(() => kikuldesRogzit(k.gep, { id: fb, platform: 'facebook', kezi: true }));
  assert.equal(kezi.ok, true);
  const kapu = await csendben(() => kikuldesRogzit(k.gep, jelentes(fb)));
  assert.equal(!kapu.ok && kapu.error, 'mar_kikuldve');
});

test('SK-12 a manual record with a platform id, or a gateway record without one, is refused; a stored manual entry reads back', async () => {
  const k = kornyezet();
  const fb = await jovahagyott(k);
  const a = await csendben(() => kikuldesRogzit(k.gep, { id: fb, platform: 'facebook', kezi: true, postId: '1_2' }));
  assert.equal(!a.ok && a.error, 'ervenytelen_post_id');
  const b = await csendben(() => kikuldesRogzit(k.gep, { id: fb, platform: 'facebook', ido: '2026-11-12T10:00:00Z' }));
  assert.equal(!b.ok && b.error, 'ervenytelen_post_id');
  await csendben(() => kikuldesRogzit(k.gep, { id: fb, platform: 'facebook', kezi: true }));
  const g = await csendben(() => olvasSocialPoszt(k.gep, fb));
  assert.equal(g.ok && g.poszt.kikuldesek?.[0]?.kezi, true);
});

test('SK-10 the MCP request keeps only the fields given', () => {
  assert.deepEqual(kikuldesKeres({ id: 'a', platform: 'facebook', postId: '1', ido: 't' }), { id: 'a', platform: 'facebook', postId: '1', ido: 't' });
  assert.deepEqual(kikuldesKeres({ id: 'a', platform: 'facebook', postId: '1', ido: 't', permalink: null, idozitve: true }), {
    id: 'a',
    platform: 'facebook',
    postId: '1',
    ido: 't',
    permalink: null,
    idozitve: true,
  });
});

test('SK-13: a link given after a manual record without one is written beside it; an existing link is never replaced', async () => {
  const k = kornyezet();
  const fb = await jovahagyott(k);
  const elso = await csendben(() => kikuldesRogzit(k.ember, { id: fb, platform: 'facebook', kezi: true }));
  assert.equal(elso.ok, true, JSON.stringify(elso));
  assert.match(String(kikuldesValaszKi(elso, '').kovetkezoLepes), /Link nincs mellette/);
  const r = await csendben(() => kikuldesRogzit(k.gep, { id: fb, platform: 'facebook', kezi: true, permalink: PERMA }));
  assert.equal(r.ok && r.marRogzitve && r.linkPotolva, true, JSON.stringify(r));
  const ki = kikuldesValaszKi(r, '');
  assert.equal(ki.linkPotolva, true);
  assert.match(String(ki.kovetkezoLepes), /beírta mellé a linket/);
  const d = k.tar.json(fb);
  assert.equal(d.allapot, 'kikuldve');
  assert.equal(d.kikuldesek.length, 1);
  assert.equal(d.kikuldesek[0].permalink, PERMA);
  assert.equal(d.kikuldesek[0].kezi, true);
  assert.equal(d.kikuldesek[0].rogzitette, 'human-admin');
  // a second, different link changes nothing and writes nothing
  const elotte = await k.tar.store.head();
  const mas = await csendben(() => kikuldesRogzit(k.gep, { id: fb, platform: 'facebook', kezi: true, permalink: 'https://www.facebook.com/1/posts/2' }));
  assert.equal(mas.ok && mas.marRogzitve && !('linkPotolva' in mas), true, JSON.stringify(mas));
  assert.deepEqual(await k.tar.store.head(), elotte);
  assert.equal(k.tar.json(fb).kikuldesek[0].permalink, PERMA);
  // a link off the platform's own hosts is refused before anything is read
  const rossz = await csendben(() => kikuldesRogzit(k.gep, { id: fb, platform: 'facebook', kezi: true, permalink: 'https://pelda.hu/x' }));
  assert.equal(!rossz.ok && rossz.error, 'ervenytelen_permalink');
});
