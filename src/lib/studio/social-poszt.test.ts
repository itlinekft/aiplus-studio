import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  SOCIAL_POSZT_ID_RE,
  blokkolja,
  ervenyesCel,
  feedVagas,
  hashtagSzam,
  nezet,
  posztKommentar,
  socialPosztStudioUrl,
  szabalyFindings,
  tervAzonosito,
  ujSocialPosztId,
  utmLink,
  type SocialPosztDraft,
} from './social-poszt.ts';

// SELFTEST — `social-drafts` D1–D4: the model, the platform rules and the plan id. Pure; no store.

const POSZT: SocialPosztDraft = {
  v: 1,
  id: 'facebook-20261107-ab12cd',
  platform: 'facebook',
  nyelv: 'hu',
  cel: '/szolgaltatasok',
  szoveg: 'Elkészült az új konyhánk.',
  hashtagek: ['konyha', '#asztalos'],
  link: 'https://www.pelda.hu/szolgaltatasok?utm_source=facebook&utm_medium=social',
  kampany: null,
  kep: null,
  kepek: [],
  grafika: null,
  tervezettIdo: null,
  youtube: null,
  allapot: 'draft',
  letrehozta: 'e1',
  letrehozva: '2026-11-07T10:00:00.000Z',
  modositotta: 'e1',
  modositva: '2026-11-07T10:00:00.000Z',
  jovahagyta: null,
  jovahagyva: null,
};

test('SP-01 the id is <platform>-<yyyymmdd>-<6> and its regex refuses anything else', () => {
  const id = ujSocialPosztId('instagram', new Date('2026-11-07T08:00:00Z'), () => 0.5);
  assert.equal(id, 'instagram-20261107-iiiiii');
  assert.match(id, SOCIAL_POSZT_ID_RE);
  for (const rossz of ['x-20261107-abcdef', 'facebook-2026110-abcdef', 'facebook-20261107-ABCDEF', '../facebook-20261107-abcdef', 'twitter-20261107-abcdef']) {
    assert.doesNotMatch(rossz, SOCIAL_POSZT_ID_RE, rossz);
  }
});

test('SP-02 the UTM link: source = platform, medium = social, campaign only when given; the fragment stays last', () => {
  assert.equal(utmLink('https://www.pelda.hu', '/szolgaltatasok', 'linkedin', null), 'https://www.pelda.hu/szolgaltatasok?utm_source=linkedin&utm_medium=social');
  assert.equal(
    utmLink('https://www.pelda.hu/', '/articles/x.html#ajanlat', 'facebook', 'tavasz-2026'),
    'https://www.pelda.hu/articles/x.html?utm_source=facebook&utm_medium=social&utm_campaign=tavasz-2026#ajanlat',
  );
  for (const rossz of ['https://mas.hu/x', '//mas.hu/x', 'szolgaltatasok', '/../editors.json', '/x?y=1', '/a b']) assert.equal(ervenyesCel(rossz), false, rossz);
  assert.equal(ervenyesCel('/'), true);
});

test('SP-03 the one text: text, link, hashtags; Instagram carries the bio line instead of the URL', () => {
  assert.equal(posztKommentar(POSZT), `Elkészült az új konyhánk.\n\n${POSZT.link}\n\n#konyha #asztalos`);
  const ig = { ...POSZT, platform: 'instagram' as const };
  assert.equal(posztKommentar(ig), 'Elkészült az új konyhánk.\n\nLink a bióban.\n\n#konyha #asztalos');
  assert.equal(posztKommentar({ ...POSZT, link: null, hashtagek: [] }), 'Elkészült az új konyhánk.');
  assert.equal(hashtagSzam('#a szöveg #b és#nem\n#c'), 3);
});

test('SP-04 the feed cut is characters or lines, whichever is shorter', () => {
  const v = feedVagas('1\n2\n3\n4', 'instagram');
  assert.deepEqual(v, { lathato: '1\n2', vagott: true });
  assert.equal(feedVagas('rövid', 'facebook').vagott, false);
});

test('SP-05 the platform blockers: over-long text, too many hashtags, Instagram without an image', () => {
  assert.deepEqual(szabalyFindings(POSZT, []), [], 'a clean post has no finding');
  const hosszu = szabalyFindings({ ...POSZT, platform: 'linkedin', szoveg: 'a'.repeat(3001) }, []);
  assert.deepEqual(hosszu.map((f) => f.code), ['szoveg-hossz']);
  const tagek = szabalyFindings({ ...POSZT, hashtagek: ['a', 'b', 'c', 'd', 'e'], szoveg: 'Szöveg #inline' }, []);
  assert.deepEqual(tagek.map((f) => f.code), ['hashtag-szam'], 'the inline hashtag counts too');
  const ig = szabalyFindings({ ...POSZT, platform: 'instagram' }, []);
  assert.deepEqual(ig.map((f) => f.code), ['kep-hianyzik']);
  assert.deepEqual(szabalyFindings({ ...POSZT, platform: 'instagram', kep: `${'a'.repeat(64)}.jpg` }, []), []);
  for (const f of [...hosszu, ...tagek, ...ig]) assert.equal(blokkolja([f]).length, 1, `${f.code} blocks approval`);
});

test('SP-06 a copy-rule hit is a blocking finding that carries the rule message', () => {
  const f = szabalyFindings(POSZT, [{ id: 'A1', msg: 'A1 mérés nélküli állítás: gdpr-megfelelő' }]);
  assert.deepEqual(f.map((x) => x.code), ['szovegszabaly']);
  assert.match(f[0]!.message, /gdpr-megfelelő/);
  assert.equal(nezet(POSZT, [{ id: 'A1', msg: 'x' }]).blokkolo.length, 1);
});

test('SP-07 the plan id is stable for the same content and changes with EVERY approvable field', () => {
  const alap = tervAzonosito(POSZT);
  assert.match(alap, /^[a-f0-9]{64}$/);
  assert.equal(tervAzonosito({ ...POSZT }), alap);
  assert.equal(tervAzonosito({ ...POSZT, allapot: 'jovahagyva', jovahagyta: 'x', modositva: 'z' } as SocialPosztDraft), alap, 'state and authorship are not content');
  const valtozatok: Partial<SocialPosztDraft>[] = [
    { platform: 'linkedin' },
    { nyelv: 'en' },
    { cel: '/mas' },
    { szoveg: 'Más szöveg.' },
    { hashtagek: ['konyha'] },
    { link: null },
    { kampany: 'k1' },
    { kep: `${'b'.repeat(64)}.png` },
  ];
  for (const v of valtozatok) assert.notEqual(tervAzonosito({ ...POSZT, ...v }), alap, JSON.stringify(v));
});

test('SP-08 the Studio link opens the Közösségi panel in the agent view, at the post', () => {
  assert.equal(
    socialPosztStudioUrl('https://pelda-studio.example/', 'facebook-20261107-ab12cd'),
    'https://pelda-studio.example/studio?tab=kozossegi&mod=agent&poszt=facebook-20261107-ab12cd#facebook-20261107-ab12cd',
  );
  assert.equal(socialPosztStudioUrl(''), '/studio?tab=kozossegi&mod=agent');
});

test('SOCIAL-VIEW-EN finding messages carry no Hungarian accented letters when lang is en', () => {
  const HU_ACCENT = /[áéíóöőúüűÁÉÍÓÖŐÚÜŰ]/;
  const ytPoszt: SocialPosztDraft = {
    ...POSZT,
    platform: 'youtube',
    youtube: { v: 1, cim: '', cimkek: [], fajta: 'video', lathatosag: 'unlisted', kategoria: null, video: null },
    kep: null, kepek: [], grafika: null, tervezettIdo: '2024-01-01T00:00:00.000Z',
  };
  const enFindings = szabalyFindings(ytPoszt, [], [], { lang: 'en' });
  for (const f of enFindings) {
    assert.doesNotMatch(f.message, HU_ACCENT, `EN finding ${f.code} has HU accents: ${f.message}`);
  }
  const huFindings = szabalyFindings({ ...ytPoszt, youtube: { ...ytPoszt.youtube!, cim: 'cím' } }, [], [], { lang: 'hu' });
  const ytVideoMissing = huFindings.find((f) => f.code === 'yt-video-hianyzik');
  assert.ok(ytVideoMissing, 'yt-video-hianyzik finding expected');
  assert.equal(ytVideoMissing!.message, 'Még nincs megadva, melyik videóhoz tartozik ez a piszkozat.');
  const enElonezet = nezet(ytPoszt, [], [], { lang: 'en' }).elonezet;
  assert.ok(enElonezet.youtube, 'youtube elonezet expected');
  assert.doesNotMatch(enElonezet.youtube!.fajtaCimke, HU_ACCENT, `EN fajtaCimke has HU accents: ${enElonezet.youtube!.fajtaCimke}`);
  assert.doesNotMatch(enElonezet.youtube!.lathatosagCimke, HU_ACCENT, `EN lathatosagCimke has HU accents: ${enElonezet.youtube!.lathatosagCimke}`);
});
