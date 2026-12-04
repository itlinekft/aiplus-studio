import { test } from 'node:test';
import assert from 'node:assert/strict';

import { createMailSender, describeMail, parseMailMode } from './mail.ts';

test('a hiányzó és az üres érték OFF — a küldés kimondott állapot', () => {
  assert.equal(parseMailMode(undefined), 'off');
  assert.equal(parseMailMode(''), 'off');
  assert.equal(parseMailMode('   '), 'off');
});

test('a két érvényes mód átmegy', () => {
  assert.equal(parseMailMode('console'), 'console');
  assert.equal(parseMailMode('off'), 'off');
});

test('⚠⚠ az elgépelt mód DOB, nem esik vissza', () => {
  // Ez a projekt visszatérő szabálya: a némán degradált beállítás bekapcsoltnak LÁTSZIK.
  assert.throws(() => parseMailMode('consoel'), /STUDIO_MAIL/);
  assert.throws(() => parseMailMode('smtp'), /console \| off/);
  assert.throws(() => parseMailMode('ON'), /STUDIO_MAIL/);
});

test('a console mód kiírja a címet ÉS a linket', async () => {
  const sorok: string[] = [];
  const send = createMailSender('console', (l) => sorok.push(l));
  await send('a@b.hu', 'https://x.hu/belepes?token=abc', 'hu', 'KD7Q-3MZP');
  assert.equal(sorok.length, 1);
  assert.match(sorok[0]!, /a@b\.hu/);
  assert.match(sorok[0]!, /token=abc/);
});

test('⚠ az off mód sem NÉMA — az üzemeltető megtudja, a hívó nem', async () => {
  // A hívónak azonos választ kell kapnia (enumeráció ellen), de egy csendes `return`
  // pont a keresett hibát rejtené el az üzemeltető elől.
  const sorok: string[] = [];
  const send = createMailSender('off', (l) => sorok.push(l));
  await send('a@b.hu', 'https://x.hu/belepes?token=abc', 'hu', 'KD7Q-3MZP');
  assert.equal(sorok.length, 1, 'az off ág nem írt naplósort');
  assert.match(sorok[0]!, /off/);
});

test('⚠⚠ az off mód NEM szivárogtatja ki a tokent a naplóba', async () => {
  const sorok: string[] = [];
  await createMailSender('off', (l) => sorok.push(l))('a@b.hu', 'https://x.hu/belepes?token=TITKOS', 'hu', 'KD7Q-3MZP');
  assert.ok(!sorok[0]!.includes('TITKOS'), 'ki nem küldött link tokenje a naplóba került');
});

test('a leírás mindkét módnál KIMONDJA a korlátot', () => {
  assert.match(describeMail('console'), /EVERY editor.s sign-in link/);
  assert.match(describeMail('off'), /NO magic link goes out/);
});

// ── resend (studio-mailer, F11) ──────────────────────────────────────────────

import { belepesiLevel, parseResendConfig } from './mail.ts';
import { readStudioLoginConfig } from './login-deps.ts';

const RESEND = { key: 'rk_TITKOS', from: 'AI+ Studio <studio@example.com>' };

function hamisFetch(valasz: { status: number; body: unknown } | Error) {
  const hivasok: { url: string; init: RequestInit }[] = [];
  const fn = (async (url: string, init: RequestInit) => {
    hivasok.push({ url, init });
    if (valasz instanceof Error) throw valasz;
    return new Response(JSON.stringify(valasz.body), { status: valasz.status });
  }) as unknown as typeof fetch;
  return { fn, hivasok };
}

test('ML-01 the resend mode is accepted, and a missing key or sender stops the config read', () => {
  assert.equal(parseMailMode('resend'), 'resend');
  assert.equal(parseResendConfig('off', {}), null);
  assert.throws(() => parseResendConfig('resend', { STUDIO_MAIL_FROM: 'a@b.hu' }), /STUDIO_RESEND_KEY/);
  assert.throws(() => parseResendConfig('resend', { STUDIO_RESEND_KEY: 'k' }), /STUDIO_MAIL_FROM/);
  assert.deepEqual(parseResendConfig('resend', { STUDIO_RESEND_KEY: ' k ', STUDIO_MAIL_FROM: 'a@b.hu' }), { key: 'k', from: 'a@b.hu' });
  assert.throws(
    () => readStudioLoginConfig({ STUDIO_SESSION_SECRET: 's', STUDIO_MAIL: 'resend' }),
    /STUDIO_RESEND_KEY, STUDIO_MAIL_FROM/,
  );
});

test('ML-02 resend sends one mail to the editor, and logs neither the address, the link nor the key', async () => {
  const sorok: string[] = [];
  const { fn, hivasok } = hamisFetch({ status: 200, body: { id: 're_123' } });
  const send = createMailSender('resend', (l) => sorok.push(l), RESEND, { ttlPerc: 10, fetchFn: fn });
  await send('szerk@example.com', 'https://x.hu/studio/belepes?token=TOKEN1', 'hu', 'KD7Q-3MZP');
  assert.equal(hivasok.length, 1);
  assert.equal(hivasok[0]!.url, 'https://api.resend.com/emails');
  const fej = hivasok[0]!.init.headers as Record<string, string>;
  assert.equal(fej.Authorization, 'Bearer rk_TITKOS');
  assert.match(fej['Idempotency-Key']!, /^studio-belepes-[0-9a-f]{32}$/);
  assert.ok(!fej['Idempotency-Key']!.includes('TOKEN1'));
  const body = JSON.parse(String(hivasok[0]!.init.body));
  assert.deepEqual(body.to, ['szerk@example.com']);
  assert.equal(body.from, RESEND.from);
  assert.match(body.text, /token=TOKEN1/);
  assert.match(body.text, /10 percig/);
  assert.equal(sorok.length, 1);
  for (const titok of ['szerk@example.com', 'TOKEN1', 'rk_TITKOS']) assert.ok(!sorok[0]!.includes(titok), `${titok} a naplóban`);
  assert.match(sorok[0]!, /re_123/);
});

test('ML-02b a sent mail goes to the info sink when one is given; a failed one stays on the warn log', async () => {
  const warn: string[] = [];
  const info: string[] = [];
  const ok = hamisFetch({ status: 200, body: { id: 're_456' } });
  await createMailSender('resend', (l) => warn.push(l), RESEND, { fetchFn: ok.fn, info: (l) => info.push(l) })('szerk@example.com', 'https://x.hu/?token=T', 'hu', 'KD7Q-3MZP');
  assert.deepEqual([warn.length, info.length], [0, 1]);
  assert.match(info[0]!, /re_456/);
  const bad = hamisFetch({ status: 500, body: {} });
  await createMailSender('resend', (l) => warn.push(l), RESEND, { fetchFn: bad.fn, info: (l) => info.push(l) })('szerk@example.com', 'https://x.hu/?token=T', 'hu', 'KD7Q-3MZP');
  assert.deepEqual([warn.length, info.length], [1, 1]);
});

test('ML-03 a failed send is logged with its status only, and the caller gets no error', async () => {
  for (const v of [{ status: 422, body: { name: 'validation_error', message: 'szerk@example.com is invalid' } }, new TypeError('fetch failed')]) {
    const sorok: string[] = [];
    const { fn } = hamisFetch(v);
    await createMailSender('resend', (l) => sorok.push(l), RESEND, { fetchFn: fn })('szerk@example.com', 'https://x.hu/?token=TOKEN2', 'hu', 'KD7Q-3MZP');
    assert.equal(sorok.length, 1);
    assert.match(sorok[0]!, /NEM ment ki/);
    for (const titok of ['szerk@example.com', 'TOKEN2', 'rk_TITKOS']) assert.ok(!sorok[0]!.includes(titok), `${titok} a naplóban`);
  }
});

test('ML-04 the html link is escaped, and the copy names the link lifetime', () => {
  const l = belepesiLevel('https://x.hu/?a=1&b="2"', 10, 'hu');
  assert.match(l.html, /href="https:\/\/x\.hu\/\?a=1&amp;b=&quot;2&quot;"/);
  assert.match(l.szoveg, /10 percig érvényes/);
  assert.equal(describeMail('resend').includes('is logged'), true);
});

// ── studio-editor-ui-lang 3.2: the sign-in mail in the editor's language ────

test('UL-M1 the Hungarian mail is byte for byte the mail before the catalogue', () => {
  const url = 'https://x.hu/studio/belepes?token=abc%2Edef';
  const l = belepesiLevel(url, 10, 'hu');
  assert.equal(l.targy, 'Belépés a Studióba');
  assert.equal(
    l.szoveg,
    `Szia!\n\nEzzel a linkkel léphetsz be a Studióba:\n${url}\n\n` +
      'A link 10 percig érvényes. Ha nem te kérted, nyugodtan töröld ezt a levelet.\n',
  );
  assert.equal(
    l.html,
    `<p>Szia!</p><p>Ezzel a linkkel léphetsz be a Studióba:<br><a href="${url}">Belépés a Studióba</a></p>` +
      '<p>A link 10 percig érvényes. Ha nem te kérted, nyugodtan töröld ezt a levelet.</p>',
  );
});

test('UL-M2 an English mail has an English subject and both bodies, and the link is escaped in the html', () => {
  const l = belepesiLevel('https://x.hu/?a=1&b="2"', 15, 'en');
  assert.equal(l.targy, 'Sign in to the Studio');
  assert.match(l.szoveg, /^Hi,\n\nUse this link to sign in to the Studio:\nhttps:\/\/x\.hu\/\?a=1&b="2"\n\nThe link is valid for 15 minutes\./);
  assert.match(l.html, /href="https:\/\/x\.hu\/\?a=1&amp;b=&quot;2&quot;"/);
  assert.match(l.html, />Sign in to the Studio<\/a>/);
  assert.match(l.html, /valid for 15 minutes/);
  for (const hu of ['Szia', 'Belépés', 'percig', 'levelet']) {
    assert.ok(!l.szoveg.includes(hu) && !l.html.includes(hu) && !l.targy.includes(hu), `${hu} in the English mail`);
  }
});

test('UL-M3 the resend branch sends the mail in the language it is given', async () => {
  const { fn, hivasok } = hamisFetch({ status: 200, body: { id: 're_9' } });
  await createMailSender('resend', () => {}, RESEND, { ttlPerc: 10, fetchFn: fn })('szerk@example.com', 'https://x.hu/?token=T', 'en', 'KD7Q-3MZP');
  const body = JSON.parse(String(hivasok[0]!.init.body));
  assert.equal(body.subject, 'Sign in to the Studio');
  assert.match(body.text, /valid for 10 minutes/);
  assert.match(body.html, /Sign in to the Studio<\/a>/);
});

test('UL-M4 the console branch names the language', async () => {
  const sorok: string[] = [];
  await createMailSender('console', (l) => sorok.push(l))('a@b.hu', 'https://x.hu/?token=T', 'en', 'KD7Q-3MZP');
  assert.match(sorok[0]!, /lang: en/);
});

// ── studio-sign-in-code D3: the code beside the link ────────────────────────

test('SC-M1 the mail carries the code on its own line with its lifetime, in hu and en; html escapes it', () => {
  const hu = belepesiLevel('https://x.hu/studio/belepes?token=T', 10, 'hu', 'KD7Q-3MZP');
  assert.match(hu.szoveg, /\n\nHa nem abban a böngészőben nyílik meg a link, ahol belépnél, .*:\nKD7Q-3MZP\nA kód is 10 percig érvényes, és egyszer használható\.\n\nA link 10 percig érvényes\./);
  assert.match(hu.html, /<strong[^>]*>KD7Q-3MZP<\/strong>/);
  const en = belepesiLevel('https://x.hu/?token=T', 10, 'en', 'KD7Q-3MZP');
  assert.match(en.szoveg, /:\nKD7Q-3MZP\nThe code is valid for 10 minutes too, and works once\.\n/);
  assert.ok(!/böngész|kód/.test(en.szoveg + en.html), 'Hungarian in the English mail');
  assert.match(belepesiLevel('https://x.hu/', 10, 'hu', '<b>').html, /&lt;b&gt;/);
});

test('SC-M2 no sender branch logs the code; the resend body carries it', async () => {
  const kod = 'KD7Q-3MZP';
  const sorok: string[] = [];
  await createMailSender('console', (l) => sorok.push(l))('a@b.hu', 'https://x.hu/?token=T', 'hu', kod);
  await createMailSender('off', (l) => sorok.push(l))('a@b.hu', 'https://x.hu/?token=T', 'hu', kod);
  const { fn, hivasok } = hamisFetch({ status: 200, body: { id: 're_7' } });
  await createMailSender('resend', (l) => sorok.push(l), RESEND, { fetchFn: fn })('a@b.hu', 'https://x.hu/?token=T', 'hu', kod);
  assert.equal(sorok.length, 3);
  for (const s of sorok) assert.ok(!s.includes(kod) && !s.includes('KD7Q3MZP'), `the code in a log line: ${s}`);
  const body = JSON.parse(String(hivasok[0]!.init.body));
  assert.ok(body.text.includes(kod) && body.html.includes(kod));
});
