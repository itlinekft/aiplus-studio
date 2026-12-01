import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';

import { demoCegAktiv } from '../demo-ceg.ts';
import { alany, csendben, memoriaTar } from './__fixtures__/social-tar.ts';
import { createMemoryAuditBackend } from './audit/index.ts';
import { CreateSocialPostSchema, iroValaszKi, listaValaszKi, UpdateSocialPostSchema } from './social-mcp.ts';
import { posztKulcs, tervezettIdoErtelmez } from './social-poszt.ts';
import { demoJelolt, SOCIAL_POSZT_PLATFORMOK } from './social-poszt-platformok.ts';
import { ALAP_TOKENEK } from './social-kep-tokenek.ts';
import type { SocialKepKeres } from './social-kep-rajzolo.ts';
import {
  frissitSocialPoszt,
  jovahagySocialPoszt,
  kepBeallitSocialPoszt,
  kepRajzolSocialPoszt,
  letrehozSocialPoszt,
  listaSocialPoszt,
  olvasSocialPoszt,
  type SocialKepFuggosegek,
} from './social-poszt-tar.ts';
import type { Subject } from './types.ts';

// SELFTEST — `kozossegi-poszt-2`: the planned time (D3), the per-platform image count (D2), the image format the store
// asks for (D1) and the demo label (D4). The demo flag is set EXPLICITLY in every case, so these hold in any tenant's
// tree (a demo tenant runs this file too); the default reading is checked only against the tenant's own
// `demoCegAktiv()`, never against a preset value.

const MOST = new Date('2026-11-07T10:00:00Z');
const nev = (b: Uint8Array, tipus: string) => `${createHash('sha256').update(b).digest('hex')}.${tipus === 'image/jpeg' ? 'jpg' : 'png'}`;

/** `'berlo'`: inject nothing, so the store reads the tree's own setting (SP2-10). ⚠ Not `undefined`: a default parameter would swallow it. */
function kornyezet(demo: boolean | 'berlo' = false) {
  const tar = memoriaTar();
  const audit = createMemoryAuditBackend();
  const rajzolt: SocialKepKeres[] = [];
  let n = 0;
  const f = (subject: Subject): SocialKepFuggosegek => ({
    store: tar.store,
    subject,
    audit: { backend: audit },
    assets: { exists: async () => true },
    kepTar: { put: async (b, tipus) => nev(b, tipus) },
    rajzolo: async (k) => {
      rajzolt.push(k);
      const tipus = k.kimenet === 'jpeg' ? ('image/jpeg' as const) : ('image/png' as const);
      return { ok: true, kepek: k.diak.map((d) => new TextEncoder().encode(`${k.formatum}:${d.cim}:${k.demoJel}`)), tipus, figyelmeztetesek: [], tokenek: ALAP_TOKENEK };
    },
    siteUrl: 'https://www.pelda.hu',
    nyelvek: ['hu', 'en'],
    szovegEllenor: () => [],
    ...(demo === 'berlo' ? {} : { demo }),
    most: () => MOST,
    veletlen: () => ((n++ * 7) % 36) / 36,
  });
  return { tar, rajzolt, gep: f(alany('machine')), ember: f(alany('human')) };
}

async function uj(k: ReturnType<typeof kornyezet>, extra: Record<string, unknown> = {}) {
  const v = await csendben(() => letrehozSocialPoszt(k.gep, { platform: 'facebook', nyelv: 'hu', szoveg: 'Elkészült az új konyha.', ...extra }));
  assert.ok(v.ok, JSON.stringify(v));
  if (!v.ok) throw new Error('unreachable');
  return v;
}

const kodok = (v: { findings: readonly { code: string }[] }) => v.findings.map((f) => f.code);

/* ── D3: the planned time ────────────────────────────────────────────────── */

test('SP2-01 the time parser: Budapest without an offset (winter +1, summer +2), Z and offsets as given, the spring gap and bad dates refused', () => {
  assert.deepEqual(tervezettIdoErtelmez('2026-11-10T09:00'), { utc: '2026-11-10T08:00:00.000Z' });
  assert.deepEqual(tervezettIdoErtelmez('2026-07-10 09:00:30'), { utc: '2026-07-10T07:00:30.000Z' });
  assert.deepEqual(tervezettIdoErtelmez('2026-11-10T09:00:00Z'), { utc: '2026-11-10T09:00:00.000Z' });
  assert.deepEqual(tervezettIdoErtelmez('2026-11-10T09:00:00-05:00'), { utc: '2026-11-10T14:00:00.000Z' });
  // the clock skips 02:00–03:00 on 2027-03-28 in Budapest
  assert.deepEqual(tervezettIdoErtelmez('2027-03-28T02:30'), { hiba: 'nem_letezo' });
  assert.deepEqual(tervezettIdoErtelmez('2027-03-28T03:30'), { utc: '2027-03-28T01:30:00.000Z' });
  // the autumn hour that repeats takes one of its two instants
  const ketszer = tervezettIdoErtelmez('2026-10-25T02:30');
  assert.ok('utc' in ketszer && ['2026-10-25T00:30:00.000Z', '2026-10-25T01:30:00.000Z'].includes(ketszer.utc), JSON.stringify(ketszer));
  for (const rossz of ['holnap 9-kor', '2026-02-30T10:00', '2026-11-10T24:00', '2026-11-10', '2026-11-10T09:00+15:00']) {
    assert.deepEqual(tervezettIdoErtelmez(rossz), { hiba: 'formatum' }, rossz);
  }
});

test('SP2-02 a draft keeps its planned time in UTC, shows it in Budapest time, counts it in the plan id; null removes it; a past or skipped time writes nothing', async () => {
  const k = kornyezet();
  const v = await uj(k, { tervezettIdo: '2026-11-10T09:00' });
  assert.equal(v.poszt.tervezettIdo, '2026-11-10T08:00:00.000Z');
  assert.equal(k.tar.json(v.poszt.id).tervezettIdo, '2026-11-10T08:00:00.000Z');
  assert.deepEqual(v.elonezet.tervezettIdo, { utc: '2026-11-10T08:00:00.000Z', helyi: '2026. november 10. 9:00' });
  const ki = iroValaszKi(v, 'https://studio.pelda.hu');
  assert.match(String(ki.kovetkezoLepes), /2026\. november 10\. 9:00 \(budapesti idő\)\. Ez csak emlékeztető, a Studio nem teszi ki a posztot\./);

  const elotte = v.tervAzonosito;
  const m = await csendben(() => frissitSocialPoszt(k.gep, v.poszt.id, { tervezettIdo: '2026-11-11T09:00' }));
  assert.ok(m.ok);
  assert.notEqual(m.ok && m.tervAzonosito, elotte);
  const torolt = await csendben(() => frissitSocialPoszt(k.gep, v.poszt.id, { tervezettIdo: null }));
  assert.ok(torolt.ok);
  assert.equal(torolt.ok && torolt.poszt.tervezettIdo, null);
  // without a planned time the plan id is the one a post without the field always had
  const nelkul = await uj(kornyezet());
  assert.equal(torolt.ok && torolt.tervAzonosito, nelkul.tervAzonosito);

  const mult = await csendben(() => letrehozSocialPoszt(k.gep, { platform: 'facebook', nyelv: 'hu', szoveg: 'X', tervezettIdo: '2026-11-07T10:59' }));
  assert.equal(!mult.ok && mult.error, 'ido_mult');
  const nincs = await csendben(() => frissitSocialPoszt(k.gep, v.poszt.id, { tervezettIdo: '2027-03-28T02:30' }));
  assert.equal(!nincs.ok && nincs.error, 'ervenytelen_ido');
  const rossz = await csendben(() => frissitSocialPoszt(k.gep, v.poszt.id, { tervezettIdo: 'jövő kedden' }));
  assert.equal(!rossz.ok && rossz.error, 'ervenytelen_ido');
  assert.equal(k.tar.json(v.poszt.id).tervezettIdo, null, 'the refused updates wrote nothing');
});

test('SP2-03 the planned time only warns: outside Facebook’s 10 min – 30 days, or passed; Instagram and LinkedIn have no window; approval is unchanged', async () => {
  const k = kornyezet();
  const messze = await uj(k, { tervezettIdo: '2026-12-20T09:00' });
  assert.deepEqual(kodok(messze), ['ido-ablak']);
  assert.equal(messze.blokkolo.length, 0);
  const kozel = await uj(k, { tervezettIdo: '2026-11-07T11:05' });
  assert.deepEqual(kodok(kozel), ['ido-ablak'], '11:05 Budapest is 10:05 UTC: 5 minutes ahead');
  const jo = await uj(k, { tervezettIdo: '2026-11-08T09:00' });
  assert.deepEqual(kodok(jo), []);
  const li = await csendben(() => letrehozSocialPoszt(k.gep, { platform: 'linkedin', nyelv: 'hu', szoveg: 'X', tervezettIdo: '2026-12-20T09:00' }));
  assert.ok(li.ok && kodok(li).length === 0);
  assert.equal(SOCIAL_POSZT_PLATFORMOK.instagram.utemezes, null);

  // time passes: read a week later, the plan has passed — a warning, and the person still approves
  const kesobb = { ...k.ember, most: () => new Date('2026-11-14T10:00:00Z') };
  const olvas = await olvasSocialPoszt(kesobb, jo.poszt.id);
  assert.ok(olvas.ok);
  assert.deepEqual(olvas.ok && kodok(olvas), ['ido-elmult']);
  const terv = await jovahagySocialPoszt(kesobb, { id: jo.poszt.id }, '');
  assert.ok(terv.ok);
  const igen = await csendben(() => jovahagySocialPoszt(kesobb, { id: jo.poszt.id, tervAzonosito: terv.ok ? terv.tervAzonosito : '' }, ''));
  assert.equal(igen.ok && igen.fazis, 'alkalmazva');
  // a confirmed machine approval applies too; the planned time still only warns
  const gep = await csendben(() => jovahagySocialPoszt(k.gep, { id: messze.poszt.id, tervAzonosito: messze.tervAzonosito }, ''));
  assert.equal(gep.ok && gep.fazis, 'alkalmazva');
});

test('SP2-04 the tools take the planned time, and the list shows it', async () => {
  assert.ok('tervezettIdo' in CreateSocialPostSchema);
  assert.equal(UpdateSocialPostSchema.tervezettIdo.safeParse(null).success, true);
  const k = kornyezet();
  await uj(k, { tervezettIdo: '2026-11-10T09:00' });
  const lista = listaValaszKi(await listaSocialPoszt(k.gep), '') as { posztok: { tervezettIdo: unknown; kepek: number }[] };
  assert.deepEqual(lista.posztok[0]!.tervezettIdo, { utc: '2026-11-10T08:00:00.000Z', helyi: '2026. november 10. 9:00' });
  assert.equal(lista.posztok[0]!.kepek, 0);
});

/* ── D2, D1: the image count per platform and the format asked for ───────── */

test('SP2-05 slides per platform: Facebook 10, Instagram and LinkedIn 20; the refusal names the platform; the format follows the platform', async () => {
  const k = kornyezet();
  const diak = (n: number) => Array.from({ length: n }, (_, i) => ({ cim: `Dia ${i + 1}` }));
  const fb = await uj(k);
  const tul = await csendben(() => kepRajzolSocialPoszt(k.gep, fb.poszt.id, { diak: diak(11) }));
  assert.equal(!tul.ok && tul.error, 'tul_sok_dia');
  assert.match(!tul.ok ? tul.message : '', /A Facebook egy posztban legfeljebb 10 képet fogad el/);
  const fb10 = await csendben(() => kepRajzolSocialPoszt(k.gep, fb.poszt.id, { diak: diak(10) }));
  assert.ok(fb10.ok && fb10.poszt.kepek.length === 10);
  assert.equal(k.rajzolt.at(-1)?.kimenet, 'kisebb');
  assert.ok(fb10.ok && fb10.poszt.kepek.every((x) => x.endsWith('.png')));

  for (const platform of ['instagram', 'linkedin'] as const) {
    const p = await csendben(() => letrehozSocialPoszt(k.gep, { platform, nyelv: 'hu', szoveg: 'Húsz dia.' }));
    assert.ok(p.ok);
    if (!p.ok) return;
    const husz = await csendben(() => kepRajzolSocialPoszt(k.gep, p.poszt.id, { diak: diak(20) }));
    assert.ok(husz.ok && husz.poszt.kepek.length === 20, platform);
    const huszonegy = await csendben(() => kepRajzolSocialPoszt(k.gep, p.poszt.id, { diak: diak(21) }));
    assert.equal(!huszonegy.ok && huszonegy.error, 'tul_sok_dia', platform);
    if (platform === 'instagram') {
      assert.equal(k.rajzolt.at(-1)?.kimenet, 'jpeg');
      assert.ok(husz.ok && husz.poszt.kepek.every((x) => x.endsWith('.jpg')));
      assert.ok(husz.ok && !kodok(husz).includes('kep-formatum'));
    }
  }
});

test('SP2-06 a stored post with more images than its platform takes is blocked; an Instagram PNG only warns', async () => {
  const k = kornyezet();
  const fb = await uj(k);
  const kepek = Array.from({ length: 11 }, (_, i) => `${String(i).padStart(64, 'a')}.png`);
  k.tar.kulsoIras(posztKulcs(fb.poszt.id), { ...k.tar.json(fb.poszt.id), kep: kepek[0], kepek });
  const v = await olvasSocialPoszt(k.gep, fb.poszt.id);
  assert.ok(v.ok && v.blokkolo.some((b) => b.code === 'kep-darab'));

  const ig = await csendben(() => letrehozSocialPoszt(k.gep, { platform: 'instagram', nyelv: 'hu', szoveg: 'Kép.' }));
  assert.ok(ig.ok);
  if (!ig.ok) return;
  const png = await csendben(() => kepBeallitSocialPoszt(k.gep, ig.poszt.id, `${'b'.repeat(64)}.png`));
  assert.ok(png.ok && kodok(png).includes('kep-formatum') && png.blokkolo.length === 0);
  const jpg = await csendben(() => kepBeallitSocialPoszt(k.gep, ig.poszt.id, `${'b'.repeat(64)}.jpg`));
  assert.ok(jpg.ok && !kodok(jpg).includes('kep-formatum'));
});

/* ── D4: the demo label ──────────────────────────────────────────────────── */

test('SP2-07 a demo tenant’s post without „bemutató” in its text is a draft that cannot be approved; with it, it can', async () => {
  const k = kornyezet(true);
  const v = await uj(k);
  assert.ok(v.blokkolo.some((b) => b.code === 'demo-jeloles'));
  assert.equal(v.elonezet.bemutato, true);
  const terv = await jovahagySocialPoszt(k.ember, { id: v.poszt.id }, '');
  const nem = await csendben(() => jovahagySocialPoszt(k.ember, { id: v.poszt.id, tervAzonosito: terv.ok ? terv.tervAzonosito : '' }, ''));
  assert.equal(!nem.ok && nem.error, 'demo-jeloles');
  assert.equal(k.tar.json(v.poszt.id).allapot, 'draft');

  const jav = await csendben(() => frissitSocialPoszt(k.gep, v.poszt.id, { szoveg: 'Bemutató poszt, a cég kitalált.\nElkészült az új konyha.' }));
  assert.ok(jav.ok && jav.blokkolo.length === 0);
  const terv2 = await jovahagySocialPoszt(k.ember, { id: v.poszt.id }, '');
  const igen = await csendben(() => jovahagySocialPoszt(k.ember, { id: v.poszt.id, tervAzonosito: terv2.ok ? terv2.tervAzonosito : '' }, ''));
  assert.equal(igen.ok && igen.fazis, 'alkalmazva');

  // a real company: no demo finding at all
  const valodi = await uj(kornyezet(false));
  assert.ok(!kodok(valodi).some((c) => c.startsWith('demo')));
  assert.equal(valodi.elonezet.bemutato, false);
});

test('SP2-08 a demo tenant’s drawn image carries the mark; one drawn without it blocks; an uploaded one warns', async () => {
  const k = kornyezet(true);
  const v = await uj(k, { szoveg: 'Bemutató poszt: elkészült az új konyha.' });
  const r = await csendben(() => kepRajzolSocialPoszt(k.gep, v.poszt.id, {}));
  assert.ok(r.ok, JSON.stringify(r));
  assert.equal(k.rajzolt.at(-1)?.demoJel, 'Bemutató');
  assert.equal(k.tar.json(v.poszt.id).grafika.demoJel, 'Bemutató');
  assert.ok(r.ok && r.blokkolo.length === 0);

  // a drawing stored before this change: no mark → blocked until redrawn
  const doc = k.tar.json(v.poszt.id);
  k.tar.kulsoIras(posztKulcs(v.poszt.id), { ...doc, grafika: { v: 1, formatum: '4x5', diak: doc.grafika.diak } });
  const regi = await olvasSocialPoszt(k.gep, v.poszt.id);
  assert.ok(regi.ok && regi.blokkolo.some((b) => b.code === 'demo-kep'));

  const feltoltott = await csendben(() => kepBeallitSocialPoszt(k.gep, v.poszt.id, `${'d'.repeat(64)}.jpg`));
  assert.ok(feltoltott.ok && kodok(feltoltott).includes('demo-kep-feltoltott') && feltoltott.blokkolo.length === 0);

  // an English post of a demo tenant: the mark in English, „demo" in the text counts
  const en = await csendben(() => letrehozSocialPoszt(k.gep, { platform: 'linkedin', nyelv: 'en', szoveg: 'A demo post: the kitchen is done.' }));
  assert.ok(en.ok && en.blokkolo.length === 0);
  await csendben(() => kepRajzolSocialPoszt(k.gep, en.ok ? en.poszt.id : '', {}));
  assert.equal(k.rajzolt.at(-1)?.demoJel, 'Demo');
  // a real company draws no mark
  const valodi = kornyezet(false);
  const vv = await uj(valodi);
  await csendben(() => kepRajzolSocialPoszt(valodi.gep, vv.poszt.id, {}));
  assert.equal(valodi.rajzolt.at(-1)?.demoJel, null);
});

test('SP2-09 the label check: „bemutató” in any case and word form; „demo” only outside Hungarian; a lookalike word is not it', () => {
  assert.equal(demoJelolt('BEMUTATÓ poszt', 'hu'), true);
  assert.equal(demoJelolt('Ez egy bemutatóposzt.', 'hu'), true);
  assert.equal(demoJelolt('Demo poszt', 'hu'), false);
  assert.equal(demoJelolt('Demo post', 'en'), true);
  assert.equal(demoJelolt('Democracy at work', 'en'), false);
});

test('SP2-10 with no flag injected, the store reads the tenant’s own demo-company setting (tenant-neutral: whatever this tree says)', async () => {
  const k = kornyezet('berlo');
  const v = await uj(k);
  assert.equal(v.elonezet.bemutato, demoCegAktiv());
  assert.equal(kodok(v).includes('demo-jeloles'), demoCegAktiv());
});
