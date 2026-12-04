import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';

import { alany, csendben, memoriaTar } from './__fixtures__/social-tar.ts';
import { createMemoryAuditBackend } from './audit/index.ts';
import { rajzolasValaszKi } from './social-mcp.ts';
import { aiSurfaceLanguage, resultLang } from './ai-surface-language.ts';
import { mcpNext } from './mcp-copy.ts';
import { posztKulcs, tervAzonosito, type SzovegHiba } from './social-poszt.ts';
import { ALAP_TOKENEK } from './social-kep-tokenek.ts';
import type { RajzolasEredmeny, SocialKepKeres } from './social-kep-rajzolo.ts';
import {
  jovahagySocialPoszt,
  kepBeallitSocialPoszt,
  kepRajzolSocialPoszt,
  letrehozSocialPoszt,
  olvasSocialPoszt,
  elvetSocialPoszt,
  type SocialKepFuggosegek,
} from './social-poszt-tar.ts';
import type { Subject } from './types.ts';

// SELFTEST — `kozossegi-kep` D1, D4, D6: the Studio-drawn image on the draft. The renderer is a stand-in here (its own
// test renders for real); what is measured is what the store writes, refuses and resets, and that a machine may draw
// but still never approve.

const TILTOTT = 'gdpr-megfelelő';
const ellenor = (t: string): SzovegHiba[] => (t.toLowerCase().includes(TILTOTT) ? [{ id: 'A1', msg: `A1 mérés nélküli állítás: ${TILTOTT}` }] : []);
const nev = (b: Uint8Array) => `${createHash('sha256').update(b).digest('hex')}.png`;

function kornyezet(rajzolas?: (k: SocialKepKeres) => RajzolasEredmeny) {
  const tar = memoriaTar();
  const audit = createMemoryAuditBackend();
  const tarolt: string[] = [];
  const rajzolt: SocialKepKeres[] = [];
  let n = 0;
  const f = (subject: Subject): SocialKepFuggosegek => ({
    store: tar.store,
    subject,
    audit: { backend: audit },
    assets: { exists: async () => true },
    kepTar: {
      put: async (b) => {
        tarolt.push(nev(b));
        return nev(b);
      },
    },
    rajzolo: async (k) => {
      rajzolt.push(k);
      return rajzolas
        ? rajzolas(k)
        : { ok: true, kepek: k.diak.map((d) => new TextEncoder().encode(`${k.formatum}:${d.cim}:${d.szoveg}`)), tipus: 'image/png', figyelmeztetesek: [], tokenek: ALAP_TOKENEK };
    },
    siteUrl: 'https://www.pelda.hu',
    nyelvek: ['hu', 'en'],
    // the assertions below read Hungarian copy: pin it, whatever the tenant's own AI-surface language
    lang: 'hu',
    szovegEllenor: ellenor,
    // tenant-neutral: a real company, whatever the tree's own `demoCeg` (the demo tests set it)
    demo: false,
    most: () => new Date('2026-11-07T10:00:00Z'),
    veletlen: () => ((n++ * 7) % 36) / 36,
  });
  return { tar, audit, tarolt, rajzolt, gep: f(alany('machine')), ember: f(alany('human')) };
}

async function poszt(k: ReturnType<typeof kornyezet>, platform = 'instagram', szoveg = 'Elkészült Kovácsék új konyhája.\nTölgy, olaj, kézi munka, 12 nap alatt.') {
  const v = await csendben(() => letrehozSocialPoszt(k.gep, { platform, nyelv: 'hu', szoveg, hashtagek: ['konyha'], cel: '/munkaink' }));
  assert.ok(v.ok, JSON.stringify(v));
  return v.ok ? v.poszt.id : '';
}

const KARUSSZEL = [
  { cim: 'Elkészült Kovácsék új konyhája', szoveg: null },
  { cim: 'Tölgy és olaj', szoveg: 'Kézi munka, 12 nap alatt.' },
  { cim: 'Méretre, a te konyhádba', szoveg: null },
];

test('KT-01 a cover from the post’s first line: one PNG asset on the draft, the drawn text kept, audited', async () => {
  const k = kornyezet();
  const id = await poszt(k);
  const v = await csendben(() => kepRajzolSocialPoszt(k.gep, id, {}));
  assert.ok(v.ok, JSON.stringify(v));
  if (!v.ok) return;
  // `kozossegi-poszt-2`: an Instagram post asks for JPEG; a real company's slides carry no demo mark
  assert.deepEqual(k.rajzolt[0], { formatum: '4x5', diak: [{ cim: 'Elkészült Kovácsék új konyhája.', szoveg: null }], kimenet: 'jpeg', demoJel: null });
  assert.equal(k.tarolt.length, 1);
  const doc = k.tar.json(id);
  assert.equal(doc.kep, k.tarolt[0]);
  assert.deepEqual(doc.kepek, k.tarolt);
  assert.deepEqual(doc.grafika, { v: 1, formatum: '4x5', diak: [{ cim: 'Elkészült Kovácsék új konyhája.', szoveg: null }] });
  assert.equal(doc.allapot, 'draft');
  // Instagram had no image: now it is approvable
  assert.equal(v.blokkolo.length, 0);
  assert.equal(v.elonezet.kepUrlek[0], `/api/assets/${k.tarolt[0]}`);
  assert.equal(v.elonezet.grafika?.cimke, '4:5 álló, 1080 × 1350');
  assert.ok((await k.audit.list()).some((e) => e.action === 'social.kep-rajzolas' && e.resource === posztKulcs(id) && e.outcome === 'ok'));
});

test('KT-02 a 3-slide carousel: three assets in order; the answer names it and links the Studio', async () => {
  const k = kornyezet();
  const id = await poszt(k);
  const v = await csendben(() => kepRajzolSocialPoszt(k.gep, id, { formatum: '1x1', diak: KARUSSZEL }));
  assert.ok(v.ok);
  assert.deepEqual(k.tar.json(id).kepek, k.tarolt);
  assert.equal(k.tarolt.length, 3);
  const ki = rajzolasValaszKi(v as never, 'https://studio.pelda.hu');
  // `nextStep` is in the tenant's AI-surface language; the Hungarian wording is asserted where that language is Hungarian
  if (resultLang(aiSurfaceLanguage()) === 'hu') assert.match(String(ki.kovetkezoLepes), /a 3 képből álló körhintát, 1:1 négyzet, 1080 × 1080 méretben/);
  assert.match(String(ki.kovetkezoLepes), /https:\/\/studio\.pelda\.hu\/studio\?tab=kozossegi&mod=agent&poszt=[a-z0-9-]+#/);
  assert.doesNotMatch(String(ki.kovetkezoLepes), /jóváhagytam|kikerült|közzétett/i);
});

test('KT-03 a copy-rule hit on a slide draws nothing and writes nothing', async () => {
  const k = kornyezet();
  const id = await poszt(k);
  const elotte = JSON.stringify(k.tar.json(id));
  const v = await csendben(() => kepRajzolSocialPoszt(k.gep, id, { diak: [{ cim: `Teljesen ${TILTOTT} konyha`, szoveg: null }] }));
  assert.equal(v.ok, false);
  assert.equal(!v.ok && v.error, 'szovegszabaly');
  assert.equal(k.rajzolt.length, 0);
  assert.equal(JSON.stringify(k.tar.json(id)), elotte);
});

test('KT-04 a renderer refusal is named, with the way out, and writes nothing', async () => {
  const k = kornyezet(() => ({ ok: false, error: 'szoveg_nem_fer', dia: 2, resz: 'szoveg' }));
  const id = await poszt(k);
  const v = await csendben(() => kepRajzolSocialPoszt(k.gep, id, { diak: KARUSSZEL }));
  assert.equal(v.ok, false);
  if (v.ok) return;
  assert.equal(v.error, 'szoveg_nem_fer');
  assert.match(v.message, /^A 2\. dia szövege/);
  assert.equal(v.nextStep, mcpNext('socialStore.textDoesNotFitBody')); // the tenant's AI-surface language, so the same text in a tenant tree
  assert.equal(k.tarolt.length, 0);
  assert.equal(k.tar.json(id).kepek.length, 0);
  const emoji = kornyezet(() => ({ ok: false, error: 'hianyzo_betu', dia: 1, karakterek: ['😀'] }));
  const id2 = await poszt(emoji);
  const e = await csendben(() => kepRajzolSocialPoszt(emoji.gep, id2, {}));
  assert.equal(!e.ok && e.error, 'hianyzo_betu');
  assert.match(!e.ok ? e.message : '', /„😀”/);
});

test('KT-05 drawing on an approved post puts it back to draft with a new plan id', async () => {
  const k = kornyezet();
  const id = await poszt(k);
  await csendben(() => kepRajzolSocialPoszt(k.ember, id, {}));
  const terv = await csendben(() => jovahagySocialPoszt(k.ember, { id }, ''));
  assert.ok(terv.ok && terv.fazis === 'terv');
  const jo = await csendben(() => jovahagySocialPoszt(k.ember, { id, tervAzonosito: terv.ok ? terv.tervAzonosito : '' }, ''));
  assert.ok(jo.ok && jo.fazis === 'alkalmazva', JSON.stringify(jo));
  const v = await csendben(() => kepRajzolSocialPoszt(k.gep, id, { formatum: '1x1' }));
  assert.ok(v.ok);
  assert.equal(v.ok && v.visszaallitva, true);
  assert.equal(k.tar.json(id).allapot, 'draft');
  assert.notEqual(v.ok && v.tervAzonosito, terv.ok && terv.tervAzonosito);
});

test('KT-06 a machine may draw, and approve the drawn post with its current plan id', async () => {
  const k = kornyezet();
  const id = await poszt(k);
  const v = await csendben(() => kepRajzolSocialPoszt(k.gep, id, { diak: KARUSSZEL }));
  assert.ok(v.ok);
  const j = await csendben(() => jovahagySocialPoszt(k.gep, { id, tervAzonosito: v.ok ? v.tervAzonosito : '' }, 'https://studio.pelda.hu'));
  assert.equal(j.ok && j.fazis, 'alkalmazva');
  assert.equal(k.tar.json(id).allapot, 'jovahagyva');
});

test('KT-07 bad input: unknown size, a discarded post, more slides than Instagram takes (21), an empty title, a first line too long for a title', async () => {
  const k = kornyezet();
  const id = await poszt(k);
  const r1 = await csendben(() => kepRajzolSocialPoszt(k.gep, id, { formatum: '9x16' }));
  assert.equal(!r1.ok && r1.error, 'ervenytelen_formatum');
  const r2 = await csendben(() => kepRajzolSocialPoszt(k.gep, id, { diak: Array.from({ length: 21 }, (_, i) => ({ cim: `Dia ${i}` })) }));
  assert.equal(!r2.ok && r2.error, 'tul_sok_dia');
  const r3 = await csendben(() => kepRajzolSocialPoszt(k.gep, id, { diak: [{ cim: '   ' }] }));
  assert.equal(!r3.ok && r3.error, 'ures_cim');
  const hosszu = await poszt(k, 'facebook', `${'Ez egy hosszú első sor vessző nélkül '.repeat(6)}`);
  const r4 = await csendben(() => kepRajzolSocialPoszt(k.gep, hosszu, {}));
  assert.equal(!r4.ok && r4.error, 'cim_kell');
  await csendben(() => elvetSocialPoszt(k.gep, id));
  const r5 = await csendben(() => kepRajzolSocialPoszt(k.gep, id, {}));
  assert.equal(!r5.ok && r5.error, 'elvetett');
  assert.equal(k.rajzolt.length, 0);
});

test('KT-08 findings on the drawn text: a number the post lacks warns; a slide that breaks a rule blocks approval', async () => {
  const k = kornyezet();
  const id = await poszt(k);
  const v = await csendben(() => kepRajzolSocialPoszt(k.gep, id, { diak: [{ cim: '30 év a szakmában', szoveg: 'Kézi munka, 12 nap alatt.' }] }));
  assert.ok(v.ok);
  const szam = v.ok ? v.findings.find((x) => x.code === 'kep-szam') : undefined;
  assert.equal(szam?.severity, 'warn');
  assert.match(szam?.message ?? '', /30/);
  assert.equal(v.ok && v.blokkolo.length, 0);
  // the tenant's rules changed after the drawing: the stored slide text now breaks one
  const doc = k.tar.json(id);
  k.tar.kulsoIras(posztKulcs(id), { ...doc, grafika: { ...doc.grafika, diak: [{ cim: `Most már ${TILTOTT}`, szoveg: null }] } });
  const o = await csendben(() => olvasSocialPoszt(k.gep, id));
  assert.ok(o.ok);
  assert.ok(o.ok && o.blokkolo.some((b) => b.code === 'szovegszabaly' && /A kép szövege/.test(b.message)));
});

test('KT-09 a post stored before the image list reads with kepek = [kep], and its plan id is unchanged', async () => {
  const k = kornyezet();
  const id = await poszt(k, 'facebook');
  const regi = { ...k.tar.json(id), kep: `${'c'.repeat(64)}.jpg` };
  delete regi.kepek;
  delete regi.grafika;
  k.tar.kulsoIras(posztKulcs(id), regi);
  const o = await csendben(() => olvasSocialPoszt(k.gep, id));
  assert.ok(o.ok);
  if (!o.ok) return;
  assert.deepEqual(o.poszt.kepek, [regi.kep]);
  assert.equal(o.poszt.grafika, null);
  const { kepek: _k, grafika: _g, ...nelkule } = o.poszt;
  assert.equal(o.tervAzonosito, tervAzonosito(nelkule));
});

test('KT-10 an uploaded image afterwards replaces the drawn ones and the drawn-text note', async () => {
  const k = kornyezet();
  const id = await poszt(k);
  await csendben(() => kepRajzolSocialPoszt(k.gep, id, { diak: KARUSSZEL }));
  const feltoltott = `${'d'.repeat(64)}.jpg`;
  const v = await csendben(() => kepBeallitSocialPoszt(k.gep, id, feltoltott));
  assert.ok(v.ok);
  const doc = k.tar.json(id);
  assert.deepEqual(doc.kepek, [feltoltott]);
  assert.equal(doc.grafika, null);
});
