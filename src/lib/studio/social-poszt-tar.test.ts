import assert from 'node:assert/strict';
import { test } from 'node:test';
import { resolveCopy } from '../copy-resolver.ts';

import { alany, csendben, memoriaTar } from './__fixtures__/social-tar.ts';
import { createMemoryAuditBackend } from './audit/index.ts';
import { iroValaszKi, jovahagyasValaszKi } from './social-mcp.ts';
import { posztKulcs, type SzovegHiba } from './social-poszt.ts';
import {
  atirasKerSocialPoszt,
  elvetSocialPoszt,
  frissitSocialPoszt,
  jovahagySocialPoszt,
  kepBeallitSocialPoszt,
  letrehozSocialPoszt,
  listaSocialPoszt,
  olvasSocialPoszt,
  visszaPiszkozatbaSocialPoszt,
  type SocialFuggosegek,
} from './social-poszt-tar.ts';
import type { EditorRole, Subject } from './types.ts';

// SELFTEST — `social-drafts` D1, D4, D5: the store round trip, staleness, the copy-rule block, and the one trap:
// a MACHINE-origin subject never approves, whatever its role and whatever plan id it holds.

const KEP = `${'c'.repeat(64)}.jpg`;
const TILTOTT = 'gdpr-megfelelő';
/** A stand-in copy check: flags the banned phrase like the A1 rule. */
const ellenor = (t: string): SzovegHiba[] => (t.toLowerCase().includes(TILTOTT) ? [{ id: 'A1', msg: `A1 mérés nélküli állítás: ${TILTOTT}` }] : []);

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
    nyelvek: ['hu', 'en'],
    szovegEllenor: ellenor,
    // tenant-neutral: a real company, whatever the tree's own `demoCeg` (the demo tests set it)
    demo: false,
    most: () => new Date('2026-11-07T10:00:00Z'),
    // a distinct id per create
    veletlen: () => ((n++ * 7) % 36) / 36,
  });
  return { tar, audit, gep: f(alany('machine')), ember: f(alany('human')), f };
}

async function letrehoz(k: ReturnType<typeof kornyezet>, extra: Record<string, unknown> = {}) {
  const v = await csendben(() =>
    letrehozSocialPoszt(k.gep, { platform: 'facebook', nyelv: 'hu', szoveg: 'Elkészült az új konyhánk.', hashtagek: ['konyha'], cel: '/munkaink', ...extra }),
  );
  assert.equal(v.ok, true, JSON.stringify(v));
  if (!v.ok) throw new Error('unreachable');
  return v;
}

test('SPT-01 create writes one JSON under social-posztok/ as a draft, with the UTM link; get and list read it back', async () => {
  const k = kornyezet();
  const v = await letrehoz(k);
  assert.match(v.poszt.id, /^facebook-20261107-[a-z0-9]{6}$/);
  const d = k.tar.json(v.poszt.id);
  assert.equal(d.allapot, 'draft');
  assert.equal(d.link, 'https://www.pelda.hu/munkaink?utm_source=facebook&utm_medium=social');
  assert.equal(d.letrehozta, 'machine-admin');
  assert.equal(d.jovahagyta, null);
  const g = await olvasSocialPoszt(k.gep, v.poszt.id);
  assert.equal(g.ok && g.tervAzonosito, v.tervAzonosito);
  assert.deepEqual((await listaSocialPoszt(k.gep)).map((n) => n.poszt.id), [v.poszt.id]);
  const ki = iroValaszKi(v, 'https://pelda-studio.example');
  assert.equal(ki.studioUrl, `https://pelda-studio.example/studio?tab=kozossegi&mod=agent&poszt=${v.poszt.id}#${v.poszt.id}`);
  assert.ok((await k.audit.list()).some((e) => e.action === 'social.letrehozas' && e.outcome === 'ok'), 'the write is audited');
});

test('SPT-02 bad input is refused by name and writes nothing', async () => {
  const k = kornyezet();
  const esetek: [Record<string, unknown>, string][] = [
    [{ platform: 'x' }, 'ismeretlen_platform'],
    [{ nyelv: 'de' }, 'ismeretlen_nyelv'],
    [{ szoveg: '   ' }, 'ures_szoveg'],
    [{ hashtagek: ['két szó'] }, 'ervenytelen_hashtag'],
    [{ cel: 'https://mas.hu/' }, 'ervenytelen_cel'],
    [{ kampany: 'Nagy Kampány' }, 'ervenytelen_kampany'],
  ];
  for (const [extra, kod] of esetek) {
    const v = await csendben(() => letrehozSocialPoszt(k.gep, { platform: 'facebook', nyelv: 'hu', szoveg: 'Szöveg.', ...extra }));
    assert.equal(!v.ok && v.error, kod, JSON.stringify(extra));
  }
  assert.deepEqual(await k.tar.store.list('social-posztok/'), []);
  assert.equal((await olvasSocialPoszt(k.gep, '../editors')).ok, false);
});

test('SPT-03 a MACHINE-origin subject applies an approval with the current plan id when it may publish; without content.publish nothing is written', async () => {
  for (const role of ['admin', 'publikalo'] as const) {
    const k = kornyezet();
    const v = await letrehoz(k);
    const gep = k.f(alany('machine', role));
    const terv = await jovahagySocialPoszt(gep, { id: v.poszt.id }, 'https://pelda-studio.example');
    assert.equal(terv.ok && terv.fazis, 'terv', 'the plan is given to the machine');
    if (!terv.ok || terv.fazis !== 'terv') throw new Error('unreachable');
    assert.equal(terv.jovahagyhato, true);
    const r = await csendben(() => jovahagySocialPoszt(gep, { id: v.poszt.id, tervAzonosito: terv.tervAzonosito }, 'https://pelda-studio.example'));
    assert.equal(r.ok && r.fazis, 'alkalmazva', `${role}: the confirmed machine approval did not apply`);
    assert.equal(k.tar.json(v.poszt.id).allapot, 'jovahagyva');
    const ki = jovahagyasValaszKi(r, 'https://s.example');
    assert.notEqual(ki.error, 'szemely_teszi_elesre');
  }
  const k = kornyezet();
  const v = await letrehoz(k);
  const elotte = JSON.stringify(k.tar.json(v.poszt.id));
  const szerk = k.f(alany('machine', 'szerkeszto'));
  const r = await csendben(() => jovahagySocialPoszt(szerk, { id: v.poszt.id, tervAzonosito: v.tervAzonosito }, 'https://pelda-studio.example'));
  assert.equal(r.ok, false, 'an editor without content.publish approved');
  assert.equal(JSON.stringify(k.tar.json(v.poszt.id)), elotte, 'the stored post changed');
});

test('SPT-04 a HUMAN-origin subject approves with the current plan id; the approver and time are stored', async () => {
  const k = kornyezet();
  const v = await letrehoz(k);
  const r = await csendben(() => jovahagySocialPoszt(k.ember, { id: v.poszt.id, tervAzonosito: v.tervAzonosito }, ''));
  assert.equal(r.ok && r.fazis, 'alkalmazva', JSON.stringify(r));
  const d = k.tar.json(v.poszt.id);
  assert.equal(d.allapot, 'jovahagyva');
  assert.equal(d.jovahagyta, 'human-admin');
  assert.equal(d.jovahagyva, '2026-11-07T10:00:00.000Z');
  assert.ok((await k.audit.list()).some((e) => e.action === 'social.jovahagyas' && e.origin === 'human' && e.tervAzonosito === v.tervAzonosito));
  const head = (await k.tar.store.head()).oid;
  const nezet = await csendben(() => jovahagySocialPoszt(k.ember, { id: v.poszt.id }, ''));
  assert.ok(nezet.ok);
  const again = await csendben(() => jovahagySocialPoszt(k.ember, { id: v.poszt.id, tervAzonosito: nezet.tervAzonosito }, ''));
  assert.equal(again.ok && again.fazis === 'alkalmazva' && again.changed, false, JSON.stringify(again));
  assert.equal((await k.tar.store.head()).oid, head, 'a second approval writes nothing');
});

test('SPT-05 a human without the publish right is refused; nothing is written', async () => {
  const k = kornyezet();
  const v = await letrehoz(k);
  const r = await csendben(() => jovahagySocialPoszt(k.f(alany('human', 'szerkeszto')), { id: v.poszt.id, tervAzonosito: v.tervAzonosito }, ''));
  assert.equal(!r.ok && r.error, 'nincs_jogosultsag');
  assert.equal(k.tar.json(v.poszt.id).allapot, 'draft');
});

test('SPT-06 any edit puts an approved post back to draft, and the old plan is stale (terv_elavult)', async () => {
  const k = kornyezet();
  const v = await letrehoz(k);
  await csendben(() => jovahagySocialPoszt(k.ember, { id: v.poszt.id, tervAzonosito: v.tervAzonosito }, ''));
  const u = await csendben(() => frissitSocialPoszt(k.gep, v.poszt.id, { szoveg: 'Elkészült a konyha, nézd meg.' }));
  assert.equal(u.ok && u.visszaallitva, true);
  const d = k.tar.json(v.poszt.id);
  assert.equal(d.allapot, 'draft');
  assert.equal(d.jovahagyta, null);
  assert.ok(u.ok && u.tervAzonosito !== v.tervAzonosito, 'a new plan id');
  const r = await csendben(() => jovahagySocialPoszt(k.ember, { id: v.poszt.id, tervAzonosito: v.tervAzonosito }, ''));
  assert.equal(!r.ok && r.error, 'terv_elavult');
  assert.equal(!r.ok && r.terv?.tervAzonosito, u.ok && u.tervAzonosito, 'the fresh plan comes with the refusal');
  // the image and the target are approvable fields too
  const kep = await csendben(() => kepBeallitSocialPoszt(k.gep, v.poszt.id, `/api/assets/${KEP}`));
  assert.ok(kep.ok && u.ok && kep.tervAzonosito !== u.tervAzonosito);
  assert.equal(k.tar.json(v.poszt.id).kep, KEP);
});

test('SPT-07 a copy-rule hit is a warning on create and a block on approval, with the rule message', async () => {
  const k = kornyezet();
  const v = await letrehoz(k, { szoveg: 'GDPR-megfelelő műhely vagyunk.' });
  assert.deepEqual(v.blokkolo.map((b) => b.code), ['szovegszabaly'], 'written, with the finding');
  assert.match(String(iroValaszKi(v, '').kovetkezoLepes), /nem hagyható jóvá/);
  const r = await csendben(() => jovahagySocialPoszt(k.ember, { id: v.poszt.id, tervAzonosito: v.tervAzonosito }, ''));
  assert.equal(!r.ok && r.error, 'szovegszabaly');
  assert.match(!r.ok ? r.message : '', /gdpr-megfelelő/);
  assert.equal(k.tar.json(v.poszt.id).allapot, 'draft');
});

test('SPT-08 Instagram without an image cannot be approved; an unknown or foreign image is refused', async () => {
  const k = kornyezet();
  const v = await letrehoz(k, { platform: 'instagram' });
  const r = await csendben(() => jovahagySocialPoszt(k.ember, { id: v.poszt.id, tervAzonosito: v.tervAzonosito }, ''));
  assert.equal(!r.ok && r.error, 'kep-hianyzik');
  assert.equal((await kepBeallitSocialPoszt(k.gep, v.poszt.id, 'https://mas.hu/kep.jpg')).ok, false);
  const nincs = await kepBeallitSocialPoszt(k.gep, v.poszt.id, `${'d'.repeat(64)}.png`);
  assert.equal(!nincs.ok && nincs.error, 'kep_nem_talalhato');
  const kep = await csendben(() => kepBeallitSocialPoszt(k.gep, v.poszt.id, KEP));
  assert.ok(kep.ok);
  if (!kep.ok) throw new Error('unreachable');
  assert.equal(kep.elonezet.kepUrl, `/api/assets/${KEP}`);
  const ok = await csendben(() => jovahagySocialPoszt(k.ember, { id: v.poszt.id, tervAzonosito: kep.tervAzonosito }, ''));
  assert.equal(ok.ok, true);
});

test('SPT-09 discard: hidden from the default list, no further edit or approval; a second discard writes nothing', async () => {
  const k = kornyezet();
  const v = await letrehoz(k);
  assert.equal((await csendben(() => elvetSocialPoszt(k.gep, v.poszt.id))).ok, true);
  assert.deepEqual(await listaSocialPoszt(k.gep), []);
  assert.equal((await listaSocialPoszt(k.gep, { allapot: 'elvetett' })).length, 1);
  const u = await csendben(() => frissitSocialPoszt(k.gep, v.poszt.id, { szoveg: 'x' }));
  assert.equal(!u.ok && u.error, 'elvetett');
  const a = await csendben(() => jovahagySocialPoszt(k.ember, { id: v.poszt.id, tervAzonosito: v.tervAzonosito }, ''));
  assert.equal(!a.ok && a.error, 'elvetett');
  const fej = (await k.tar.store.head()).oid;
  const again = await csendben(() => elvetSocialPoszt(k.gep, v.poszt.id));
  assert.equal((await k.tar.store.head()).oid, fej);
  assert.equal(again.ok && again.changed, false, 'the answer says nothing changed (next-step-server-hint)');
});

test('SPT-10 a concurrent write between read and commit is a conflict, not a silent overwrite', async () => {
  const k = kornyezet();
  const v = await letrehoz(k);
  const kulcs = posztKulcs(v.poszt.id);
  // the store moves under the update: someone else writes the same file between our read and our commit
  const eredeti = k.tar.store.commit.bind(k.tar.store);
  let egyszer = true;
  k.tar.store.commit = async (w, o) => {
    if (egyszer) {
      egyszer = false;
      k.tar.kulsoIras(kulcs, { ...k.tar.json(v.poszt.id), szoveg: 'Más írta.' });
    }
    return eredeti(w, o);
  };
  const u = await csendben(() => frissitSocialPoszt(k.gep, v.poszt.id, { szoveg: 'Én írtam.' }));
  assert.equal(!u.ok && u.error, 'konfliktus');
  assert.equal(k.tar.json(v.poszt.id).szoveg, 'Más írta.');
});

const HU_ACCENT = /[áéíóöőúüűÁÉÍÓÖŐÚÜŰ]/;

test('SOCIAL-EN message strings carry no Hungarian accented letters when lang is en', async () => {
  const k = kornyezet();
  const enGep = { ...k.gep, lang: 'en' as const };
  const enEmber = { ...k.ember, lang: 'en' as const };

  // 1. Unknown platform (create path)
  const r1 = await csendben(() => letrehozSocialPoszt(enGep, { platform: 'ismeretlen' as never, nyelv: 'hu', szoveg: 'x' }));
  assert.equal(r1.ok, false);
  if (!r1.ok) {
    assert.doesNotMatch(r1.message, HU_ACCENT, `unknownPlatform en message has HU accents: ${r1.message}`);
    assert.match(r1.message, /Studio/, `unknownPlatform en message missing expected word: ${r1.message}`);
  }

  // 2. Empty change (update path)
  const v = await letrehoz(k);
  const r2 = await csendben(() => frissitSocialPoszt(enGep, v.poszt.id, {}));
  assert.equal(r2.ok, false);
  if (!r2.ok) {
    assert.doesNotMatch(r2.message, HU_ACCENT, `emptyChange en message has HU accents: ${r2.message}`);
  }

  // 3. Already draft (back-to-draft path)
  const r3 = await csendben(() => visszaPiszkozatbaSocialPoszt(enEmber, v.poszt.id));
  assert.equal(r3.ok, false);
  if (!r3.ok) {
    assert.doesNotMatch(r3.message, HU_ACCENT, `alreadyDraft en message has HU accents: ${r3.message}`);
  }

  // 4. Empty rework note (atirasKer path)
  const r4 = await csendben(() => atirasKerSocialPoszt(enEmber, v.poszt.id, ''));
  assert.equal(r4.ok, false);
  if (!r4.ok) {
    assert.doesNotMatch(r4.message, HU_ACCENT, `invalidFeedbackEmpty en message has HU accents: ${r4.message}`);
  }

  // 5. Verify Hungarian is byte-identical when lang is hu
  const huR = await csendben(() => frissitSocialPoszt(k.gep, v.poszt.id, {}));
  assert.equal(huR.ok, false);
  if (!huR.ok) {
    assert.equal(huR.message, 'Nincs mit módosítani.');
  }
});

test('SOCIAL-STORE-EN image and slide labels: English, and the Hungarian article pinned', () => {
  const hu = (k: string, i: number) => resolveCopy(`studio.socialStore.${k}`, { i }, 'hu');
  const en = (k: string, i: number) => resolveCopy(`studio.socialStore.${k}`, { i }, 'en');
  assert.deepEqual([1, 2, 5].map((i) => hu('imageN', i)), ['Az 1. kép', 'A 2. kép', 'Az 5. kép']);
  assert.deepEqual([1, 2, 5].map((i) => hu('slideN', i)), ['Az 1. dia', 'A 2. dia', 'Az 5. dia']);
  assert.equal(resolveCopy('studio.socialStore.theImage', {}, 'hu'), 'A kép');
  assert.deepEqual([1, 2].map((i) => en('imageN', i)), ['Image 1', 'Image 2']);
  assert.deepEqual([1, 2].map((i) => en('slideN', i)), ['Slide 1', 'Slide 2']);
  assert.equal(resolveCopy('studio.socialStore.theImage', {}, 'en'), 'The image');
});
