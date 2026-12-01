import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import { z } from 'zod';

import { alany, csendben, memoriaTar } from './__fixtures__/social-tar.ts';
import { createMemoryAuditBackend } from './audit/index.ts';
import { ALAP_TOKENEK } from './social-kep-tokenek.ts';
import type { SocialKepKeres } from './social-kep-rajzolo.ts';
import { CreateSocialPostSchema, iroValaszKi, jovahagyasValaszKi, listaValaszKi, UpdateSocialPostSchema } from './social-mcp.ts';
import { ellenorzottSzoveg, posztKulcs, szabalyFindings, tervAzonosito, type SocialPosztDraft } from './social-poszt.ts';
import { SOCIAL_POSZT_PLATFORMOK, utf8Bajt, youtubeCimkeHossz } from './social-poszt-platformok.ts';
import {
  frissitSocialPoszt,
  jovahagySocialPoszt,
  kepRajzolSocialPoszt,
  letrehozSocialPoszt,
  listaSocialPoszt,
  olvasSocialPoszt,
  type SocialKepFuggosegek,
} from './social-poszt-tar.ts';
import type { Subject } from './types.ts';

// SELFTEST — `youtube-platform`: YouTube as the fourth platform of the social drafts. The demo flag and the copy check
// are injected in every case, so these hold in any tenant's tree (a demo tenant runs this file too); nothing here reads
// `src/tenant/**` or a tenant's content.

const MOST = new Date('2026-11-07T10:00:00Z');
const nev = (b: Uint8Array, tipus: string) => `${createHash('sha256').update(b).digest('hex')}.${tipus === 'image/jpeg' ? 'jpg' : 'png'}`;

function kornyezet(o: { demo?: boolean; ellenor?: (s: string) => { id: string; msg: string }[] } = {}) {
  const tar = memoriaTar();
  const audit = createMemoryAuditBackend();
  const rajzolt: SocialKepKeres[] = [];
  const ellenorzott: string[] = [];
  let n = 0;
  const f = (subject: Subject): SocialKepFuggosegek => ({
    store: tar.store,
    subject,
    audit: { backend: audit },
    assets: { exists: async () => true },
    kepTar: { put: async (b, tipus) => nev(b, tipus) },
    rajzolo: async (k) => {
      rajzolt.push(k);
      return { ok: true, kepek: k.diak.map((d) => new TextEncoder().encode(`${k.formatum}:${d.cim}:${k.demoJel}`)), tipus: 'image/png', figyelmeztetesek: [], tokenek: ALAP_TOKENEK };
    },
    siteUrl: 'https://www.pelda.hu',
    nyelvek: ['hu', 'en'],
    szovegEllenor: (s) => {
      ellenorzott.push(s);
      return o.ellenor ? o.ellenor(s) : [];
    },
    demo: o.demo ?? false,
    most: () => MOST,
    veletlen: () => ((n++ * 7) % 36) / 36,
  });
  return { tar, rajzolt, ellenorzott, gep: f(alany('machine')), ember: f(alany('human')) };
}

const ALAP = { platform: 'youtube', nyelv: 'hu', szoveg: 'Egy klubest egy órában: mit tanultunk a tölgyfa konyhapultról.', cel: '/munkaink' };

async function uj(k: ReturnType<typeof kornyezet>, extra: Record<string, unknown> = {}, youtube: Record<string, unknown> = {}) {
  const v = await csendben(() =>
    letrehozSocialPoszt(k.gep, { ...ALAP, ...extra, youtube: { cim: 'Tölgyfa konyhapult: három tanulság', video: 'klubest.mp4', ...youtube } }),
  );
  assert.ok(v.ok, JSON.stringify(v));
  if (!v.ok) throw new Error('unreachable');
  return v;
}

const kodok = (v: { findings: readonly { code: string }[] }) => v.findings.map((f) => f.code);
const blokk = (v: { blokkolo: readonly { code: string }[] }) => v.blokkolo.map((f) => f.code);

/* ── D2: YouTube's own rules, pure ───────────────────────────────────────── */

const YT: Pick<SocialPosztDraft, 'platform' | 'nyelv' | 'szoveg' | 'hashtagek' | 'link' | 'kep' | 'youtube' | 'tervezettIdo'> = {
  platform: 'youtube',
  nyelv: 'hu',
  szoveg: 'Leírás.',
  hashtagek: [],
  link: null,
  kep: null,
  tervezettIdo: null,
  youtube: { v: 1, cim: 'Cím', cimkek: [], fajta: 'video', lathatosag: 'private', kategoria: null, video: 'a.mp4' },
};

test('YT-01 the rules: the title at 100 characters, `<` `>` refused, the description in UTF-8 bytes, the tags as YouTube counts them, title hashtags counted', () => {
  const yt = YT.youtube!;
  assert.deepEqual(szabalyFindings({ ...YT, youtube: { ...yt, cim: 'é'.repeat(100) } }, []), []);
  assert.deepEqual(kodok({ findings: szabalyFindings({ ...YT, youtube: { ...yt, cim: 'é'.repeat(101) } }, []) }), ['yt-cim-hossz']);
  assert.deepEqual(kodok({ findings: szabalyFindings({ ...YT, szoveg: 'A <b> jel' }, []) }), ['yt-tiltott-jel']);
  assert.deepEqual(kodok({ findings: szabalyFindings({ ...YT, youtube: { ...yt, cim: 'a > b' } }, []) }), ['yt-tiltott-jel']);
  // 5 000 bytes pass; 2 501 „ő" are 2 501 characters but 5 002 bytes
  assert.deepEqual(szabalyFindings({ ...YT, szoveg: 'a'.repeat(5000) }, []), []);
  assert.equal(utf8Bajt('ő'.repeat(2501)), 5002);
  const hosszu = szabalyFindings({ ...YT, szoveg: 'ő'.repeat(2501) }, []);
  assert.deepEqual(kodok({ findings: hosszu }), ['szoveg-hossz']);
  assert.match(hosszu[0]!.message, /5002 bájt.*5000 bájtot/);
  // snippet.tags: „Foo-Baz" is 7, „Foo Baz" is 9 (the quotes), the comma between them 1
  assert.equal(youtubeCimkeHossz(['Foo-Baz']), 7);
  assert.equal(youtubeCimkeHossz(['Foo Baz']), 9);
  assert.equal(youtubeCimkeHossz(['Foo-Baz', 'Foo Baz']), 17);
  assert.equal(youtubeCimkeHossz([]), 0);
  assert.deepEqual(szabalyFindings({ ...YT, youtube: { ...yt, cimkek: ['x'.repeat(250), 'y'.repeat(249)] } }, []), []);
  assert.deepEqual(kodok({ findings: szabalyFindings({ ...YT, youtube: { ...yt, cimkek: ['x'.repeat(250), 'y'.repeat(250)] } }, []) }), ['yt-cimke-hossz']);
  // at most 3 on YouTube, and the title's hashtags count with the description's: 2 + 1 passes, 2 + 2 does not
  assert.equal(SOCIAL_POSZT_PLATFORMOK.youtube.hashtagMax.ertek, 3);
  assert.deepEqual(szabalyFindings({ ...YT, hashtagek: ['a', 'b'], youtube: { ...yt, cim: 'Cím #d' } }, []), []);
  const tagek = szabalyFindings({ ...YT, hashtagek: ['a', 'b'], youtube: { ...yt, cim: 'Cím #d #e' } }, []);
  assert.deepEqual(kodok({ findings: tagek }), ['hashtag-szam']);
  // the table names its sources and its unit
  assert.equal(SOCIAL_POSZT_PLATFORMOK.youtube.szovegEgyseg, 'bajt');
  assert.match(SOCIAL_POSZT_PLATFORMOK.youtube.szovegMax.forras, /developers\.google\.com\/youtube\/v3\/docs\/videos/);
  assert.equal(SOCIAL_POSZT_PLATFORMOK.youtube.utemezes, null);
  // a YouTube draft without its fields cannot be approved
  assert.deepEqual(blokk({ blokkolo: szabalyFindings({ ...YT, youtube: null }, []).filter((f) => f.severity === 'error') }), ['yt-cim-hianyzik']);
});

test('YT-02 the plan id: a non-YouTube post keeps its id; on YouTube every video field counts, in a fixed order', () => {
  const fb = { ...YT, platform: 'facebook' as const, cel: null, kampany: null, youtube: null };
  const { youtube: _, ...fbRegi } = fb;
  assert.equal(tervAzonosito(fb), tervAzonosito(fbRegi));
  const yt = { ...YT, cel: null, kampany: null };
  const alap = tervAzonosito(yt);
  for (const valtozas of [{ cim: 'Más' }, { cimkek: ['x'] }, { fajta: 'short' as const }, { lathatosag: 'public' as const }, { kategoria: '27' }, { video: 'b.mp4' }]) {
    assert.notEqual(tervAzonosito({ ...yt, youtube: { ...yt.youtube!, ...valtozas } }), alap, JSON.stringify(valtozas));
  }
  const y = yt.youtube!;
  const forditott = { video: y.video, kategoria: y.kategoria, lathatosag: y.lathatosag, fajta: y.fajta, cimkek: y.cimkek, cim: y.cim, v: 1 as const };
  assert.equal(tervAzonosito({ ...yt, youtube: forditott }), alap);
});

/* ── D1: create, update, read ────────────────────────────────────────────── */

test('YT-03 a YouTube draft: its id, the description with the UTM link, private by default; refusals write nothing', async () => {
  const k = kornyezet();
  const v = await uj(k, { hashtagek: ['asztalos'] }, { cimkek: ['#tölgyfa konyha', ' asztalos '] });
  assert.match(v.poszt.id, /^youtube-20261107-[a-z0-9]{6}$/);
  assert.equal(v.poszt.link, 'https://www.pelda.hu/munkaink?utm_source=youtube&utm_medium=social');
  assert.deepEqual(v.poszt.youtube, { v: 1, cim: 'Tölgyfa konyhapult: három tanulság', cimkek: ['tölgyfa konyha', 'asztalos'], fajta: 'video', lathatosag: 'private', kategoria: null, video: 'klubest.mp4' });
  assert.equal(v.elonezet.kommentar, `${ALAP.szoveg}\n\n${v.poszt.link}\n\n#asztalos`);
  assert.equal(v.elonezet.youtube?.lathatosagCimke, 'Privát');
  assert.equal(v.elonezet.youtube?.cimkek, 'tölgyfa konyha, asztalos');
  assert.deepEqual(v.elonezet.youtube?.cimMelletti, ['#asztalos']);
  assert.deepEqual(v.blokkolo, []);
  assert.equal((await olvasSocialPoszt(k.gep, v.poszt.id)).ok, true);

  const elotte = (await k.tar.store.list('social-posztok/')).length;
  const elutasitott = [
    [{ ...ALAP }, 'yt_cim_kell'],
    [{ ...ALAP, youtube: { cim: '   ' } }, 'yt_cim_kell'],
    [{ ...ALAP, platform: 'facebook', youtube: { cim: 'x' } }, 'csak_youtube'],
    [{ ...ALAP, youtube: { cim: 'x', fajta: 'reel' } }, 'ervenytelen_fajta'],
    [{ ...ALAP, youtube: { cim: 'x', lathatosag: 'mindenki' } }, 'ervenytelen_lathatosag'],
    [{ ...ALAP, youtube: { cim: 'x', kategoria: '99' } }, 'ervenytelen_kategoria'],
    [{ ...ALAP, youtube: { cim: 'x', cimkek: ['a, b'] } }, 'ervenytelen_cimke'],
    [{ ...ALAP, youtube: { cim: 'x', video: 'a\nb' } }, 'ervenytelen_video'],
  ] as const;
  for (const [b, kod] of elutasitott) {
    const r = await csendben(() => letrehozSocialPoszt(k.gep, b));
    assert.equal(r.ok, false, kod);
    if (!r.ok) {
      assert.equal(r.error, kod);
      assert.ok(r.nextStep.length > 0);
    }
  }
  assert.equal((await k.tar.store.list('social-posztok/')).length, elotte, 'nothing written');
});

test('YT-04 update: a field changes and the rest stays; null removes; an approved video goes back to draft; the fields stay YouTube-only', async () => {
  const k = kornyezet();
  const v = await uj(k, {}, { kategoria: '27' });
  const terv = await jovahagySocialPoszt(k.ember, { id: v.poszt.id }, '');
  assert.ok(terv.ok && terv.fazis === 'terv');
  if (!terv.ok) return;
  const jo = await csendben(() => jovahagySocialPoszt(k.ember, { id: v.poszt.id, tervAzonosito: terv.tervAzonosito }, ''));
  assert.ok(jo.ok && jo.fazis === 'alkalmazva', JSON.stringify(jo));

  const m = await csendben(() => frissitSocialPoszt(k.gep, v.poszt.id, { youtube: { lathatosag: 'unlisted', kategoria: null } }));
  assert.ok(m.ok);
  if (!m.ok) return;
  assert.equal(m.visszaallitva, true);
  assert.equal(m.poszt.allapot, 'draft');
  assert.equal(m.poszt.youtube?.lathatosag, 'unlisted');
  assert.equal(m.poszt.youtube?.kategoria, null);
  assert.equal(m.poszt.youtube?.cim, v.poszt.youtube?.cim);
  assert.notEqual(m.tervAzonosito, v.tervAzonosito);

  const ures = await frissitSocialPoszt(k.gep, v.poszt.id, { youtube: {} });
  assert.equal(ures.ok ? '' : ures.error, 'ures_valtozas');
  const cimNelkul = await csendben(() => frissitSocialPoszt(k.gep, v.poszt.id, { youtube: { cim: '' } }));
  assert.equal(cimNelkul.ok ? '' : cimNelkul.error, 'yt_cim_kell');
  const fb = await csendben(() => letrehozSocialPoszt(k.gep, { platform: 'facebook', nyelv: 'hu', szoveg: 'X' }));
  assert.ok(fb.ok);
  if (!fb.ok) return;
  const rossz = await csendben(() => frissitSocialPoszt(k.gep, fb.poszt.id, { youtube: { cim: 'x' } }));
  assert.equal(rossz.ok ? '' : rossz.error, 'csak_youtube');
});

test('YT-05 warnings that never block: no video named; a planned time on a video that will not be public; no Facebook-style window', async () => {
  const k = kornyezet();
  const v = await uj(k, { tervezettIdo: '2027-02-20T09:00' }, { video: undefined });
  assert.deepEqual(kodok(v), ['yt-video-hianyzik', 'yt-ido-lathatosag']);
  assert.deepEqual(v.blokkolo, []);
  const m = await csendben(() => frissitSocialPoszt(k.gep, v.poszt.id, { youtube: { lathatosag: 'public', video: 'klubest.mp4' } }));
  assert.ok(m.ok);
  if (m.ok) assert.deepEqual(kodok(m), []);
});

test('YT-06 a confirmed machine approval applies; an over-long title blocks every approver', async () => {
  const k = kornyezet();
  const v = await uj(k);
  const gep = await csendben(() => jovahagySocialPoszt(k.gep, { id: v.poszt.id, tervAzonosito: v.tervAzonosito }, 'https://studio.pelda.hu'));
  assert.equal(gep.ok && gep.fazis, 'alkalmazva');
  assert.equal(k.tar.json(v.poszt.id).allapot, 'jovahagyva');

  const hosszu = await csendben(() => frissitSocialPoszt(k.gep, v.poszt.id, { youtube: { cim: 'x'.repeat(101) } }));
  assert.ok(hosszu.ok);
  if (!hosszu.ok) return;
  assert.deepEqual(blokk(hosszu), ['yt-cim-hossz']);
  const r = await csendben(() => jovahagySocialPoszt(k.ember, { id: v.poszt.id, tervAzonosito: hosszu.tervAzonosito }, ''));
  assert.equal(r.ok ? '' : r.error, 'yt-cim-hossz');
  assert.equal(k.tar.json(v.poszt.id).allapot, 'draft');
});

test('YT-07 a demo tenant: „bemutató" in the title or the description; neither blocks', async () => {
  const k = kornyezet({ demo: true });
  const nincs = await uj(k);
  assert.deepEqual(blokk(nincs), ['demo-jeloles']);
  assert.match(nincs.findings.find((f) => f.code === 'demo-jeloles')!.message, /címében vagy leírásában/);
  const cimben = await uj(k, {}, { cim: 'Bemutató videó: tölgyfa konyhapult' });
  assert.deepEqual(blokk(cimben), []);
  const leirasban = await uj(k, { szoveg: 'Bemutató videó, a cég kitalált. Egy klubest egy órában.' });
  assert.deepEqual(blokk(leirasban), []);
  assert.equal(leirasban.elonezet.bemutato, true);
});

test('YT-08 the copy rules read the title, the description and the tags', async () => {
  const k = kornyezet({ ellenor: (s) => (s.includes('100%') ? [{ id: 'C1', msg: 'tiltott állítás' }] : []) });
  const v = await uj(k, {}, { cim: '100% tölgyfa', cimkek: ['konyha'] });
  assert.deepEqual(blokk(v), ['szovegszabaly']);
  assert.ok(k.ellenorzott.some((s) => s.startsWith('100% tölgyfa\n\n') && s.endsWith('konyha')), JSON.stringify(k.ellenorzott));
  assert.equal(ellenorzottSzoveg({ ...YT, youtube: null }), 'Leírás.');
});

/* ── D4: the thumbnail ───────────────────────────────────────────────────── */

test('YT-09 the thumbnail: 16:9 for a video, 9:16 for Shorts, the title as the cover; one slide only; the feed sizes refused; the demo mark drawn', async () => {
  const k = kornyezet({ demo: true });
  const v = await uj(k, {}, { cim: 'Bemutató: tölgyfa konyhapult' });
  const r = await csendben(() => kepRajzolSocialPoszt(k.gep, v.poszt.id, {}));
  assert.ok(r.ok, JSON.stringify(r));
  if (!r.ok) return;
  assert.deepEqual(k.rajzolt.at(-1), { formatum: '16x9', diak: [{ cim: 'Bemutató: tölgyfa konyhapult', szoveg: null }], kimenet: 'kisebb', demoJel: 'Bemutató' });
  assert.equal(r.poszt.kepek.length, 1);
  assert.deepEqual(kodok(r), []);

  // Shorts: the default follows the kind; the 16:9 image now warns
  const s = await csendben(() => frissitSocialPoszt(k.gep, v.poszt.id, { youtube: { fajta: 'short' } }));
  assert.ok(s.ok);
  if (s.ok) assert.deepEqual(kodok(s), ['yt-kep-arany']);
  const s2 = await csendben(() => kepRajzolSocialPoszt(k.gep, v.poszt.id, {}));
  assert.ok(s2.ok);
  assert.equal(k.rajzolt.at(-1)?.formatum, '9x16');
  if (s2.ok) assert.deepEqual(kodok(s2), []);

  const db = k.rajzolt.length;
  const negyzet = await csendben(() => kepRajzolSocialPoszt(k.gep, v.poszt.id, { formatum: '4x5' }));
  assert.equal(negyzet.ok ? '' : negyzet.error, 'ervenytelen_formatum');
  // the format names are catalogue keys in the table: the sentences carry the resolved label, never the key
  if (!negyzet.ok) {
    assert.equal(negyzet.message, 'YouTube-poszthoz 4:5 álló, 1080 × 1350 képet a Studio nem rajzol. Semmi nem íródott.');
    assert.doesNotMatch(`${negyzet.message} ${negyzet.nextStep}`, /studio\.socialPlatforms/);
  }
  const ket = await csendben(() => kepRajzolSocialPoszt(k.gep, v.poszt.id, { diak: [{ cim: 'a' }, { cim: 'b' }] }));
  assert.equal(ket.ok ? '' : ket.error, 'tul_sok_dia');
  if (!ket.ok) assert.match(ket.message, /egy bélyegképe van/);
  // and the feed platforms do not take YouTube's sizes
  const fb = await csendben(() => letrehozSocialPoszt(k.gep, { platform: 'facebook', nyelv: 'hu', szoveg: 'Bemutató poszt.' }));
  assert.ok(fb.ok);
  if (fb.ok) {
    const x = await csendben(() => kepRajzolSocialPoszt(k.gep, fb.poszt.id, { formatum: '16x9' }));
    assert.equal(x.ok ? '' : x.error, 'ervenytelen_formatum');
  }
  assert.equal(k.rajzolt.length, db, 'nothing drawn');
});

test('YT-10 a stored YouTube document reads tolerantly: unreadable fields take the safe defaults; no title blocks', async () => {
  const k = kornyezet();
  const id = 'youtube-20261107-zzzzzz';
  const alap = {
    v: 1,
    id,
    platform: 'youtube',
    nyelv: 'hu',
    szoveg: 'Leírás.',
    hashtagek: [],
    allapot: 'draft',
    letrehozta: 'x',
    letrehozva: MOST.toISOString(),
    modositotta: 'x',
    modositva: MOST.toISOString(),
    jovahagyta: null,
    jovahagyva: null,
  };
  k.tar.kulsoIras(posztKulcs(id), { ...alap, youtube: { cim: 'Cím', cimkek: ['a', 3], fajta: 'reel', lathatosag: 'mindenki', kategoria: '99', video: 5 } });
  const v = await olvasSocialPoszt(k.gep, id);
  assert.ok(v.ok);
  if (!v.ok) return;
  assert.deepEqual(v.poszt.youtube, { v: 1, cim: 'Cím', cimkek: ['a'], fajta: 'video', lathatosag: 'private', kategoria: null, video: null });
  k.tar.kulsoIras(posztKulcs(id), alap);
  const ures = await olvasSocialPoszt(k.gep, id);
  assert.ok(ures.ok);
  if (ures.ok) assert.deepEqual(blokk(ures), ['yt-cim-hianyzik']);
});

/* ── D8: the tools ───────────────────────────────────────────────────────── */

test('YT-11 the tools: the schema takes the youtube object and refuses an unknown field; list rows carry the title; the plan names the title', async () => {
  const create = z.object(CreateSocialPostSchema);
  assert.equal(create.safeParse({ platform: 'youtube', szoveg: 'x', youtube: { cim: 'C', fajta: 'short', lathatosag: 'unlisted', kategoria: '27' } }).success, true);
  assert.equal(create.safeParse({ platform: 'youtube', szoveg: 'x', youtube: { cim: 'C', feltolt: true } }).success, false);
  assert.equal(create.safeParse({ platform: 'youtube', szoveg: 'x', youtube: { cim: 'C', kategoria: '99' } }).success, false);
  assert.equal(z.object(UpdateSocialPostSchema).safeParse({ id: 'youtube-20261107-aaaaaa', youtube: { video: null, kategoria: null } }).success, true);

  const k = kornyezet();
  const v = await uj(k);
  const ki = iroValaszKi(v, 'https://studio.pelda.hu') as { kovetkezoLepes: string };
  assert.match(ki.kovetkezoLepes, /YouTube Studióban/);
  const lista = listaValaszKi(await listaSocialPoszt(k.gep, { platform: 'youtube' }), 'https://studio.pelda.hu') as { posztok: { cim: string | null }[] };
  assert.deepEqual(
    lista.posztok.map((p) => p.cim),
    ['Tölgyfa konyhapult: három tanulság'],
  );
  const terv = await jovahagySocialPoszt(k.gep, { id: v.poszt.id }, 'https://studio.pelda.hu');
  const tervKi = jovahagyasValaszKi(terv, 'https://studio.pelda.hu') as { kovetkezoLepes: string };
  assert.match(tervKi.kovetkezoLepes, /elonezet\.youtube\.cim/);
});
