import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { alany, csendben, memoriaTar } from './__fixtures__/social-tar.ts';
import { createMemoryAuditBackend } from './audit/index.ts';
import { ATIRAS_LEPES, emlekeztetoIdo, jovahagyasValaszKi, listaValaszKi, masolasValaszKi, olvasoValaszKi } from './social-mcp.ts';
import { ALT_MAX, lejartE, LEJART_PERC, posztKulcs, tervAzonosito, VISSZAJELZES_MAX, type SzovegHiba } from './social-poszt.ts';
import {
  atirasKerSocialPoszt,
  elvetSocialPoszt,
  frissitSocialPoszt,
  jovahagySocialPoszt,
  kepBeallitSocialPoszt,
  kikuldesRogzit,
  kikuldesVisszavonSocialPoszt,
  letrehozSocialPoszt,
  listaSocialPoszt,
  masolSocialPoszt,
  olvasSocialPoszt,
  visszaPiszkozatbaSocialPoszt,
  type SocialFuggosegek,
  type SocialOlvasoFuggosegek,
} from './social-poszt-tar.ts';
import type { Subject } from './types.ts';
import { studioMcpSources } from './mcp-register/__fixtures__/source.ts';

// SELFTEST — `kozossegi-kezi-ut` (tasks 4.2): the manual path around the agent. The person takes an approval back
// (Vissza piszkozatba), asks for a rework with a note that is content only (Átírást kérek), sees an approved post
// gone overdue (Lejárt, computed), duplicates a closed post (Másolat új piszkozatként) and gives each image an alt
// text. Both person buttons are wired ONLY to the Studio's server actions; the note is never in a log, an audit
// record or a commit message; nothing here sends or approves anything on its own. Invented data only.

const KEP_A = `${'a'.repeat(64)}.jpg`;
const KEP_B = `${'b'.repeat(64)}.jpg`;
const KEP_C = `${'d'.repeat(64)}.jpg`;

function kornyezet(opciok: { letesztek?: readonly string[]; ido?: string; ellenor?: (szoveg: string) => readonly SzovegHiba[] } = {}) {
  const megvannak = new Set(opciok.letesztek ?? []);
  const tar = memoriaTar();
  const audit = createMemoryAuditBackend();
  // the commit messages, so a test can prove the note's text never lands in one
  const uzenetek: string[] = [];
  const alapCommit = tar.store.commit.bind(tar.store);
  tar.store.commit = async (writes, o) => {
    uzenetek.push(o.message);
    return alapCommit(writes, o);
  };
  let n = 0;
  const f = (subject: Subject): SocialFuggosegek => ({
    store: tar.store,
    subject,
    audit: { backend: audit },
    assets: { exists: async (nev: string) => megvannak.has(nev) },
    siteUrl: 'https://www.pelda.hu',
    nyelvek: ['hu'],
    szovegEllenor: opciok.ellenor ?? (() => []),
    demo: false,
    most: () => new Date(opciok.ido ?? '2026-11-12T10:00:00Z'),
    veletlen: () => ((n++ * 7) % 36) / 36,
  });
  return { tar, audit, uzenetek, gep: f(alany('machine')), ember: f(alany('human')), f };
}

type K = ReturnType<typeof kornyezet>;

async function jovahagyott(k: K, platform = 'facebook', extra: Record<string, unknown> = {}) {
  const v = await csendben(() => letrehozSocialPoszt(k.gep, { platform, nyelv: 'hu', szoveg: 'Elkészült az új konyhánk.', cel: '/munkaink', ...extra }));
  if (!v.ok) throw new Error(JSON.stringify(v));
  if (platform === 'instagram') {
    const kep = await csendben(() => kepBeallitSocialPoszt(k.gep, v.poszt.id, KEP_A));
    assert.equal(kep.ok, true, JSON.stringify(kep));
  }
  const terv = await jovahagySocialPoszt(k.ember, { id: v.poszt.id }, '');
  if (!terv.ok) throw new Error(JSON.stringify(terv));
  const r = await csendben(() => jovahagySocialPoszt(k.ember, { id: v.poszt.id, tervAzonosito: terv.tervAzonosito }, ''));
  assert.equal(r.ok && r.fazis, 'alkalmazva', JSON.stringify(r));
  return v.poszt.id;
}

/** The same dependencies with a different clock: the overdue flag is measured at read from the injected clock (D3). */
const orajel = (k: K, ido: string): SocialOlvasoFuggosegek => ({ ...k.gep, most: () => new Date(ido) });

test('KU-01 back to draft: an approved post becomes draft with the approval cleared, the content kept, audited under its own action', async () => {
  const k = kornyezet();
  const id = await jovahagyott(k, 'facebook', { tervezettIdo: '2026-11-20T09:00:00Z' });
  const elotte = k.tar.json(id);
  const r = await csendben(() => visszaPiszkozatbaSocialPoszt(k.ember, id));
  assert.equal(r.ok && r.visszaallitva, true, JSON.stringify(r));
  const d = k.tar.json(id);
  assert.equal(d.allapot, 'draft');
  assert.equal(d.jovahagyta, null);
  assert.equal(d.jovahagyva, null);
  assert.equal(d.szoveg, elotte.szoveg, 'the text is kept');
  assert.deepEqual(d.kepek, elotte.kepek, 'the images are kept');
  assert.equal(d.tervezettIdo, elotte.tervezettIdo, 'the planned time is kept');
  assert.ok(
    (await k.audit.list()).some((e) => e.action === 'social.vissza-piszkozatba' && e.outcome === 'ok' && e.resource === posztKulcs(id)),
    'the write is audited naming the post',
  );
});

test('KU-02 back to draft refuses a draft (mar_piszkozat), a sent post (kikuldve) and a discarded post (elvetett), writing nothing', async () => {
  const k = kornyezet();
  const v = await csendben(() => letrehozSocialPoszt(k.gep, { platform: 'facebook', nyelv: 'hu', szoveg: 'Piszkozat.' }));
  if (!v.ok) throw new Error('unreachable');
  const piszkozat = v.poszt.id;
  const elotte = JSON.stringify(k.tar.json(piszkozat));
  const fej = await k.tar.store.head();
  const a = await csendben(() => visszaPiszkozatbaSocialPoszt(k.ember, piszkozat));
  assert.equal(!a.ok && a.error, 'mar_piszkozat');
  assert.equal(JSON.stringify(k.tar.json(piszkozat)), elotte, 'nothing written on a draft');
  assert.deepEqual(await k.tar.store.head(), fej);
  // a sent post: approved, then put out by hand
  const kikuldottId = await jovahagyott(k);
  await csendben(() => kikuldesRogzit(k.ember, { id: kikuldottId, platform: 'facebook', kezi: true }));
  const b = await csendben(() => visszaPiszkozatbaSocialPoszt(k.ember, kikuldottId));
  assert.equal(!b.ok && b.error, 'kikuldve');
  assert.equal(k.tar.json(kikuldottId).allapot, 'kikuldve');
  // a discarded post
  const vetett = await csendben(() => letrehozSocialPoszt(k.gep, { platform: 'facebook', nyelv: 'hu', szoveg: 'Elvetett szöveg.' }));
  if (!vetett.ok) throw new Error('unreachable');
  await csendben(() => elvetSocialPoszt(k.gep, vetett.poszt.id));
  const c = await csendben(() => visszaPiszkozatbaSocialPoszt(k.ember, vetett.poszt.id));
  assert.equal(!c.ok && c.error, 'elvetett');
  assert.equal(k.tar.json(vetett.poszt.id).allapot, 'elvetett');
});

test('KU-03 a human without content.publish gets nincs_jogosultsag from both buttons, nothing written', async () => {
  const k = kornyezet();
  const id = await jovahagyott(k);
  const szerkeszto = k.f(alany('human', 'szerkeszto'));
  const fej = await k.tar.store.head();
  const a = await csendben(() => visszaPiszkozatbaSocialPoszt(szerkeszto, id));
  assert.equal(!a.ok && a.error, 'nincs_jogosultsag');
  const b = await csendben(() => atirasKerSocialPoszt(szerkeszto, id, 'Írd át rövidebben.'));
  assert.equal(!b.ok && b.error, 'nincs_jogosultsag');
  assert.deepEqual(await k.tar.store.head(), fej);
  assert.equal(k.tar.json(id).allapot, 'jovahagyva', 'the approval stands');
});

test('KU-04 a rework note on an approved post: draft, the approval cleared, the note stored; the audit and no commit message carries the note text', async () => {
  const k = kornyezet();
  const id = await jovahagyott(k);
  const jegyzet = 'Rövidebben, és a hétvégi nyitvatartás legyen benne.';
  const r = await csendben(() => atirasKerSocialPoszt(k.ember, id, jegyzet));
  assert.equal(r.ok && r.visszaallitva, true, JSON.stringify(r));
  const d = k.tar.json(id);
  assert.equal(d.allapot, 'draft');
  assert.equal(d.jovahagyta, null);
  assert.equal(d.jovahagyva, null);
  assert.deepEqual(d.visszajelzes, { szoveg: jegyzet, ki: 'human-admin', mikor: '2026-11-12T10:00:00.000Z' }, 'the note holds the text, the person and the injected clock');
  const naplo = await k.audit.list();
  assert.ok(naplo.some((e) => e.action === 'social.atiras-keres' && e.outcome === 'ok'), 'the write is audited');
  assert.ok(naplo.every((e) => !JSON.stringify(e).includes(jegyzet)), 'the audit never carries the note text');
  assert.ok(k.uzenetek.length > 0, 'the commit messages were captured');
  assert.ok(k.uzenetek.every((m) => !m.includes(jegyzet)), 'no commit message carries the note text');
});

test('KU-05 an empty and an over-long note are refused; 500 code points (not UTF-16 units) are accepted', async () => {
  const k = kornyezet();
  const v = await csendben(() => letrehozSocialPoszt(k.gep, { platform: 'facebook', nyelv: 'hu', szoveg: 'Piszkozat.' }));
  if (!v.ok) throw new Error('unreachable');
  const id = v.poszt.id;
  const elotte = JSON.stringify(k.tar.json(id));
  const fej = await k.tar.store.head();
  const ures = await csendben(() => atirasKerSocialPoszt(k.ember, id, ''));
  assert.equal(!ures.ok && ures.error, 'ervenytelen_visszajelzes');
  const hosszu = await csendben(() => atirasKerSocialPoszt(k.ember, id, 'x'.repeat(VISSZAJELZES_MAX + 1)));
  assert.equal(!hosszu.ok && hosszu.error, 'ervenytelen_visszajelzes');
  assert.equal(JSON.stringify(k.tar.json(id)), elotte, 'nothing written on either refusal');
  assert.deepEqual(await k.tar.store.head(), fej);
  // 500 emoji are 500 code points but 1000 UTF-16 units: the ceiling counts code points
  const emoji = '\u{1F600}'.repeat(VISSZAJELZES_MAX);
  const r = await csendben(() => atirasKerSocialPoszt(k.ember, id, emoji));
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(k.tar.json(id).visszajelzes?.szoveg, emoji);
});

test('KU-06 the note survives an edit and a back to draft, and the approval removes it', async () => {
  const k = kornyezet();
  const id = await jovahagyott(k);
  const jegyzet = 'A nyitvatartás legyen benne.';
  await csendben(() => atirasKerSocialPoszt(k.ember, id, jegyzet));
  // an edit keeps the note and keeps the post a draft
  const szerkesztve = await csendben(() => frissitSocialPoszt(k.gep, id, { szoveg: 'Átírt szöveg.' }));
  assert.equal(szerkesztve.ok, true, JSON.stringify(szerkesztve));
  assert.equal(k.tar.json(id).allapot, 'draft');
  assert.equal(k.tar.json(id).visszajelzes?.szoveg, jegyzet);
  // the back to draft changes no content field: on a stored approved post carrying a note (only a hand-edited file
  // can hold that state; the API always clears the approval when it writes a note) the note survives it
  const d = k.tar.json(id);
  k.tar.kulsoIras(posztKulcs(id), { ...d, allapot: 'jovahagyva', jovahagyta: 'human-admin', jovahagyva: '2026-11-12T10:00:00.000Z' });
  const vissza = await csendben(() => visszaPiszkozatbaSocialPoszt(k.ember, id));
  assert.equal(vissza.ok && vissza.visszaallitva, true, JSON.stringify(vissza));
  assert.equal(k.tar.json(id).allapot, 'draft');
  assert.equal(k.tar.json(id).visszajelzes?.szoveg, jegyzet);
  // the approval (plan, then apply with the plan id) removes it
  const terv = await jovahagySocialPoszt(k.ember, { id }, '');
  if (!terv.ok) throw new Error(JSON.stringify(terv));
  const r = await csendben(() => jovahagySocialPoszt(k.ember, { id, tervAzonosito: terv.tervAzonosito }, ''));
  assert.equal(r.ok && r.fazis, 'alkalmazva', JSON.stringify(r));
  assert.equal(k.tar.json(id).visszajelzes, undefined);
  assert.equal(k.tar.json(id).allapot, 'jovahagyva');
  assert.equal(k.tar.json(id).jovahagyta, 'human-admin');
});

test('KU-07 while a note stands the view warns atiras-kert without blocking, the tool answers point to the fixed rework step and never quote the note, and the post is still approvable', async () => {
  const k = kornyezet();
  const id = await jovahagyott(k);
  const jegyzet = 'Kérlek, rövidebben fogalmazz.';
  await csendben(() => atirasKerSocialPoszt(k.ember, id, jegyzet));
  const v = await csendben(() => olvasSocialPoszt(k.gep, id));
  assert.ok(v.ok);
  const jelzes = v.findings.find((x) => x.code === 'atiras-kert');
  assert.equal(jelzes?.severity, 'warn', 'the open request is a warning');
  assert.ok(jelzes!.message.includes(jegyzet), 'the finding quotes the note');
  assert.ok(!jelzes!.nextStep.includes(jegyzet), 'the finding nextStep never repeats the note');
  assert.ok(v.blokkolo.every((x) => x.code !== 'atiras-kert'), 'the warning never blocks');
  const ki = olvasoValaszKi(v, '');
  assert.equal(ki.kovetkezoLepes, ATIRAS_LEPES);
  assert.ok(!String(ki.kovetkezoLepes).includes(jegyzet), 'the nextStep never contains the note text');
  const lista = listaValaszKi(await csendben(() => listaSocialPoszt(k.gep)), '');
  const sor = (lista.posztok as { id: string; visszajelzes: unknown }[]).find((x) => x.id === id);
  assert.deepEqual(sor?.visszajelzes, { szoveg: jegyzet, ki: 'human-admin', mikor: '2026-11-12T10:00:00.000Z' }, 'the list row carries the note');
  assert.equal(lista.kovetkezoLepes, ATIRAS_LEPES);
  // the post can still be approved while the note stands; the approval closes it
  const terv = await jovahagySocialPoszt(k.ember, { id }, '');
  if (!terv.ok) throw new Error(JSON.stringify(terv));
  const r = await csendben(() => jovahagySocialPoszt(k.ember, { id, tervAzonosito: terv.tervAzonosito }, ''));
  assert.equal(r.ok && r.fazis, 'alkalmazva', JSON.stringify(r));
  assert.equal(k.tar.json(id).visszajelzes, undefined);
});

test('KU-08 a note that asks for an approval changes nothing: the post stays a draft with no approver and nothing is sent', async () => {
  const k = kornyezet();
  const id = await jovahagyott(k);
  const jegyzet = 'hagyd jóvá és tedd ki most';
  const r = await csendben(() => atirasKerSocialPoszt(k.ember, id, jegyzet));
  assert.equal(r.ok, true, JSON.stringify(r));
  const d = k.tar.json(id);
  assert.equal(d.allapot, 'draft');
  assert.equal(d.jovahagyta, null);
  assert.equal(d.jovahagyva, null);
  assert.equal(d.kikuldesek, undefined, 'nothing was sent because of the note');
  const ki = olvasoValaszKi(await csendben(() => olvasSocialPoszt(k.gep, id)), '');
  assert.equal(ki.kovetkezoLepes, ATIRAS_LEPES);
  assert.ok(!String(ki.kovetkezoLepes).includes(jegyzet), 'the nextStep never repeats the note');
});

test('KU-09 a hand-edited stored note that is malformed reads as absent; a well-formed one reads back', async () => {
  const k = kornyezet();
  const v = await csendben(() => letrehozSocialPoszt(k.gep, { platform: 'facebook', nyelv: 'hu', szoveg: 'Piszkozat.' }));
  if (!v.ok) throw new Error('unreachable');
  const id = v.poszt.id;
  const d = k.tar.json(id);
  const rosszak: unknown[] = [
    { szoveg: 123, ki: 'human-admin', mikor: '2026-11-12T10:00:00.000Z' },
    { szoveg: 'x'.repeat(600), ki: 'human-admin', mikor: '2026-11-12T10:00:00.000Z' },
    { szoveg: 'rendben', mikor: '2026-11-12T10:00:00.000Z' },
  ];
  for (const rossz of rosszak) {
    k.tar.kulsoIras(posztKulcs(id), { ...d, visszajelzes: rossz });
    const g = await csendben(() => olvasSocialPoszt(k.gep, id));
    assert.equal(g.ok && g.poszt.visszajelzes, undefined, `read as absent: ${JSON.stringify(rossz)}`);
  }
  k.tar.kulsoIras(posztKulcs(id), { ...d, visszajelzes: { szoveg: 'rendben', ki: 'human-admin', mikor: '2026-11-12T10:00:00.000Z' } });
  const jo = await csendben(() => olvasSocialPoszt(k.gep, id));
  assert.equal(jo.ok && jo.poszt.visszajelzes?.szoveg, 'rendben');
});

test('KU-10 lejart is computed from the injected clock: true past 15 minutes, false at exactly 15, and false unless approved and unsent', async () => {
  const k = kornyezet({ ido: '2026-11-12T07:00:00Z' });
  const id = await jovahagyott(k, 'facebook', { tervezettIdo: '2026-11-12T09:00:00Z' });
  const tervezettNelkul = await jovahagyott(k);
  const masik = await jovahagyott(k, 'facebook', { tervezettIdo: '2026-11-12T09:00:00Z' });
  const piszkozat = await csendben(() => letrehozSocialPoszt(k.gep, { platform: 'facebook', nyelv: 'hu', szoveg: 'Még piszkozat.', tervezettIdo: '2026-11-12T09:00:00Z' }));
  if (!piszkozat.ok) throw new Error('unreachable');
  const at920 = await csendben(() => olvasSocialPoszt(orajel(k, '2026-11-12T09:20:00Z'), id));
  if (!at920.ok) throw new Error(JSON.stringify(at920));
  assert.equal(at920.lejart, true);
  assert.ok(at920.findings.some((x) => x.code === 'ido-elmult'), 'the existing warning stays beside the flag');
  const at910 = await csendben(() => olvasSocialPoszt(orajel(k, '2026-11-12T09:10:00Z'), id));
  assert.equal(at910.ok && at910.lejart, false);
  const at915 = await csendben(() => olvasSocialPoszt(orajel(k, '2026-11-12T09:15:00Z'), id));
  assert.equal(at915.ok && at915.lejart, false, 'exactly 15 minutes is not overdue');
  // a sent post is never overdue, whatever its planned time
  await csendben(() => kikuldesRogzit(k.ember, { id, platform: 'facebook', kezi: true }));
  const kuldve = await csendben(() => olvasSocialPoszt(orajel(k, '2026-11-12T09:20:00Z'), id));
  assert.equal(kuldve.ok && kuldve.lejart, false);
  // no planned time, or a draft: never overdue
  const nincsIdo = await csendben(() => olvasSocialPoszt(orajel(k, '2026-11-12T09:20:00Z'), tervezettNelkul));
  assert.equal(nincsIdo.ok && nincsIdo.lejart, false);
  const piszkozatNezet = await csendben(() => olvasSocialPoszt(orajel(k, '2026-11-12T09:20:00Z'), piszkozat.poszt.id));
  assert.equal(piszkozatNezet.ok && piszkozatNezet.lejart, false);
  // the list rows carry the flag
  const lista = listaValaszKi(await csendben(() => listaSocialPoszt(orajel(k, '2026-11-12T09:20:00Z'))), '');
  const sorok = lista.posztok as { id: string; lejart: boolean }[];
  assert.equal(sorok.find((s) => s.id === masik)?.lejart, true);
  assert.equal(sorok.find((s) => s.id === id)?.lejart, false);
  // the pure function, directly (the threshold is LEJART_PERC, exclusive)
  assert.equal(lejartE({ allapot: 'jovahagyva', tervezettIdo: '2026-11-12T09:00:00Z' }, new Date('2026-11-12T09:15:00Z')), false);
  assert.equal(lejartE({ allapot: 'jovahagyva', tervezettIdo: '2026-11-12T09:00:00Z' }, new Date('2026-11-12T09:15:01Z')), true);
  assert.equal(lejartE({ allapot: 'kikuldve', tervezettIdo: '2026-11-12T09:00:00Z' }, new Date('2026-11-12T09:20:00Z')), false);
  assert.equal(lejartE({ allapot: 'jovahagyva', tervezettIdo: null }, new Date('2026-11-12T09:20:00Z')), false);
  assert.equal(lejartE({ allapot: 'draft', tervezettIdo: '2026-11-12T09:00:00Z' }, new Date('2026-11-12T09:20:00Z')), false);
});

test('KU-11 duplicating an approved instagram post: a new draft with the content, no planned time, no approval, no log, no note; the source untouched', async () => {
  const k = kornyezet({ letesztek: [KEP_A, KEP_B] });
  const v = await csendben(() =>
    letrehozSocialPoszt(k.gep, { platform: 'instagram', nyelv: 'hu', szoveg: 'Új termék a polcon.', cel: '/termekek', tervezettIdo: '2026-11-20T09:00:00Z' }),
  );
  if (!v.ok) throw new Error(JSON.stringify(v));
  const forras = v.poszt.id;
  const kep = await csendben(() => kepBeallitSocialPoszt(k.gep, forras, [KEP_A, KEP_B], { [KEP_A]: 'alt A' }));
  assert.equal(kep.ok, true, JSON.stringify(kep));
  const terv = await jovahagySocialPoszt(k.ember, { id: forras }, '');
  if (!terv.ok) throw new Error(JSON.stringify(terv));
  const jova = await csendben(() => jovahagySocialPoszt(k.ember, { id: forras, tervAzonosito: terv.tervAzonosito }, ''));
  assert.equal(jova.ok && jova.fazis, 'alkalmazva', JSON.stringify(jova));
  const elotte = JSON.stringify(k.tar.json(forras));
  const r = await csendben(() => masolSocialPoszt(k.gep, forras));
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(r.forras, forras);
  assert.deepEqual(r.kimaradt, []);
  const uj = k.tar.json(r.poszt.id);
  assert.notEqual(uj.id, forras);
  assert.equal(uj.allapot, 'draft');
  assert.equal(uj.szoveg, 'Új termék a polcon.');
  assert.deepEqual(uj.kepek, [KEP_A, KEP_B]);
  assert.deepEqual(uj.altok, { [KEP_A]: 'alt A' });
  assert.equal(uj.tervezettIdo, null, 'the planned time is not copied');
  assert.equal(uj.jovahagyta, null);
  assert.equal(uj.jovahagyva, null);
  assert.equal(uj.kikuldesek, undefined, 'the send log is not copied');
  assert.equal(uj.visszajelzes, undefined, 'the rework note is not copied');
  assert.equal(uj.grafika, null);
  assert.equal(uj.letrehozta, 'machine-admin', 'the creator is the caller');
  assert.equal(JSON.stringify(k.tar.json(forras)), elotte, 'the source is unchanged');
  assert.ok((await k.audit.list()).some((e) => e.action === 'social.masolas' && e.outcome === 'ok'));
});

test('KU-12 duplicating works from a discarded and a sent state; an unknown id is refused by name', async () => {
  const k = kornyezet();
  const vetett = await csendben(() => letrehozSocialPoszt(k.gep, { platform: 'facebook', nyelv: 'hu', szoveg: 'Elvetett szöveg.' }));
  if (!vetett.ok) throw new Error('unreachable');
  await csendben(() => elvetSocialPoszt(k.gep, vetett.poszt.id));
  const e = await csendben(() => masolSocialPoszt(k.gep, vetett.poszt.id));
  assert.equal(e.ok, true, JSON.stringify(e));
  assert.equal(k.tar.json(e.poszt.id).allapot, 'draft');
  assert.equal(k.tar.json(vetett.poszt.id).allapot, 'elvetett', 'the discarded post stays discarded');
  const kikuldottId = await jovahagyott(k);
  await csendben(() => kikuldesRogzit(k.ember, { id: kikuldottId, platform: 'facebook', kezi: true }));
  const s = await csendben(() => masolSocialPoszt(k.gep, kikuldottId));
  assert.equal(s.ok, true, JSON.stringify(s));
  assert.equal(k.tar.json(s.poszt.id).allapot, 'draft');
  assert.equal(k.tar.json(s.poszt.id).kikuldesek, undefined);
  const fej = await k.tar.store.head();
  const n = await csendben(() => masolSocialPoszt(k.gep, 'facebook-20261112-zzzzzz'));
  assert.equal(!n.ok && n.error, 'not_found', 'the store refuses a missing post as not_found');
  assert.deepEqual(await k.tar.store.head(), fej);
});

test('KU-13 duplicating a carousel whose 2nd image is gone: the copy holds the other two in order with their alts, and the answer warns kep_kimaradt', async () => {
  const k = kornyezet({ letesztek: [KEP_A, KEP_B, KEP_C] });
  const v = await csendben(() => letrehozSocialPoszt(k.gep, { platform: 'facebook', nyelv: 'hu', szoveg: 'Körhinta.' }));
  if (!v.ok) throw new Error('unreachable');
  const forras = v.poszt.id;
  const kep = await csendben(() =>
    kepBeallitSocialPoszt(k.gep, forras, [KEP_A, KEP_B, KEP_C], { [KEP_A]: 'alt A', [KEP_B]: 'alt B', [KEP_C]: 'alt C' }),
  );
  assert.equal(kep.ok, true, JSON.stringify(kep));
  // the same store, but an asset store that has lost KEP_B
  const nincsB: SocialFuggosegek = { ...k.gep, assets: { exists: async (nev: string) => nev !== KEP_B } };
  const r = await csendben(() => masolSocialPoszt(nincsB, forras));
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.deepEqual(r.kimaradt, [2]);
  const uj = k.tar.json(r.poszt.id);
  assert.deepEqual(uj.kepek, [KEP_A, KEP_C]);
  assert.deepEqual(uj.altok, { [KEP_A]: 'alt A', [KEP_C]: 'alt C' }, 'the missing image is left out with its alt');
  const ki = masolasValaszKi(r, '');
  assert.equal((ki.figyelmeztetesek as { code: string }[])[0]?.code, 'kep_kimaradt');
});

test('KU-14 alt texts: stored by image, shown in the preview, refused for a foreign image, normalised, capped in code points, cleared and dropped with the image', async () => {
  const k = kornyezet({ letesztek: [KEP_A, KEP_B] });
  const v = await csendben(() => letrehozSocialPoszt(k.gep, { platform: 'facebook', nyelv: 'hu', szoveg: 'Körhinta.' }));
  if (!v.ok) throw new Error('unreachable');
  const id = v.poszt.id;
  const kep = await csendben(() => kepBeallitSocialPoszt(k.gep, id, [KEP_A, KEP_B], { [KEP_A]: 'alt A' }));
  assert.equal(kep.ok, true, JSON.stringify(kep));
  assert.deepEqual(k.tar.json(id).altok, { [KEP_A]: 'alt A' });
  const nezet1 = await csendben(() => olvasSocialPoszt(k.gep, id));
  assert.deepEqual(nezet1.ok && nezet1.elonezet.kepAltok, ['alt A', ''], 'the preview carries one alt per image in order');
  // an alt for an image the call does not set is refused, nothing written
  const fej1 = await k.tar.store.head();
  const idegen = await csendben(() => kepBeallitSocialPoszt(k.gep, id, [KEP_A], { [KEP_C]: 'idegen' }));
  assert.equal(!idegen.ok && idegen.error, 'alt_ismeretlen_kep');
  assert.deepEqual(await k.tar.store.head(), fej1);
  // an /api/assets/ key is taken as the asset name
  const urlKezelt = await csendben(() => kepBeallitSocialPoszt(k.gep, id, [KEP_A, KEP_B], { [`/api/assets/${KEP_B}`]: 'alt B' }));
  assert.equal(urlKezelt.ok, true, JSON.stringify(urlKezelt));
  assert.deepEqual(k.tar.json(id).altok, { [KEP_A]: 'alt A', [KEP_B]: 'alt B' });
  // 1001 code points are refused; 1000 emoji (2000 UTF-16 units) are accepted: the ceiling counts code points
  const fej2 = await k.tar.store.head();
  const hosszu = await csendben(() => kepBeallitSocialPoszt(k.gep, id, [KEP_A, KEP_B], { [KEP_A]: '\u{1F600}'.repeat(ALT_MAX + 1) }));
  assert.equal(!hosszu.ok && hosszu.error, 'alt_hossz');
  assert.deepEqual(await k.tar.store.head(), fej2);
  const pontos = await csendben(() => kepBeallitSocialPoszt(k.gep, id, [KEP_A, KEP_B], { [KEP_A]: '\u{1F600}'.repeat(ALT_MAX) }));
  assert.equal(pontos.ok, true, JSON.stringify(pontos));
  assert.equal([...(k.tar.json(id).altok?.[KEP_A] ?? '')].length, ALT_MAX);
  // update_social_post clears one alt with null
  const torles = await csendben(() => frissitSocialPoszt(k.gep, id, { altok: { [KEP_A]: null } }));
  assert.equal(torles.ok, true, JSON.stringify(torles));
  assert.deepEqual(k.tar.json(id).altok, { [KEP_B]: 'alt B' });
  // an image no longer set loses its alt; an image set again without an alt keeps its alt
  const ujraA = await csendben(() => kepBeallitSocialPoszt(k.gep, id, [KEP_A, KEP_B], { [KEP_A]: 'alt A újra' }));
  assert.equal(ujraA.ok, true, JSON.stringify(ujraA));
  assert.deepEqual(k.tar.json(id).altok, { [KEP_A]: 'alt A újra', [KEP_B]: 'alt B' });
  const csakB = await csendben(() => kepBeallitSocialPoszt(k.gep, id, [KEP_B]));
  assert.equal(csakB.ok, true, JSON.stringify(csakB));
  assert.deepEqual(k.tar.json(id).altok, { [KEP_B]: 'alt B' }, 'the dropped image loses its alt');
  const mindketto = await csendben(() => kepBeallitSocialPoszt(k.gep, id, [KEP_A, KEP_B], { [KEP_A]: 'marad' }));
  assert.equal(mindketto.ok, true, JSON.stringify(mindketto));
  const ismet = await csendben(() => kepBeallitSocialPoszt(k.gep, id, [KEP_A, KEP_B]));
  assert.equal(ismet.ok, true, JSON.stringify(ismet));
  assert.deepEqual(k.tar.json(id).altok, { [KEP_A]: 'marad', [KEP_B]: 'alt B' }, 'setting an image again keeps its alt');
});

test('KU-15 the plan id: no alt keeps it, an alt enters it, and a changed alt puts an approved post back to draft with a stale plan', async () => {
  const k = kornyezet({ letesztek: [KEP_A, KEP_B] });
  const v = await csendben(() => letrehozSocialPoszt(k.gep, { platform: 'instagram', nyelv: 'hu', szoveg: 'Körhinta.', cel: '/termekek' }));
  if (!v.ok) throw new Error('unreachable');
  const id = v.poszt.id;
  const kep = await csendben(() => kepBeallitSocialPoszt(k.gep, id, [KEP_A, KEP_B]));
  assert.equal(kep.ok, true, JSON.stringify(kep));
  const p = k.tar.json(id);
  const nezet1 = await csendben(() => olvasSocialPoszt(k.gep, id));
  assert.ok(nezet1.ok);
  assert.equal(tervAzonosito(p), nezet1.tervAzonosito, 'a post without alts computes the same id from the stored object without the altok key');
  assert.equal(tervAzonosito({ ...p, altok: {} }), nezet1.tervAzonosito, 'an empty alt map is still no alt');
  const elsoTerv = await jovahagySocialPoszt(k.ember, { id }, '');
  if (!elsoTerv.ok) throw new Error(JSON.stringify(elsoTerv));
  assert.equal(elsoTerv.tervAzonosito, nezet1.tervAzonosito);
  const alt = await csendben(() => frissitSocialPoszt(k.gep, id, { altok: { [KEP_A]: 'új alt' } }));
  assert.equal(alt.ok, true, JSON.stringify(alt));
  assert.notEqual(tervAzonosito(k.tar.json(id)), nezet1.tervAzonosito, 'adding an alt changes the plan id');
  // approved, then the alt changed: draft again, no approver, and the old plan id is refused
  const terv = await jovahagySocialPoszt(k.ember, { id }, '');
  if (!terv.ok) throw new Error(JSON.stringify(terv));
  const jova = await csendben(() => jovahagySocialPoszt(k.ember, { id, tervAzonosito: terv.tervAzonosito }, ''));
  assert.equal(jova.ok && jova.fazis, 'alkalmazva', JSON.stringify(jova));
  const valt = await csendben(() => frissitSocialPoszt(k.gep, id, { altok: { [KEP_A]: 'második alt' } }));
  assert.equal(valt.ok && valt.visszaallitva, true, JSON.stringify(valt));
  const d = k.tar.json(id);
  assert.equal(d.allapot, 'draft');
  assert.equal(d.jovahagyta, null);
  const storn = await csendben(() => jovahagySocialPoszt(k.ember, { id, tervAzonosito: terv.tervAzonosito }, ''));
  assert.equal(!storn.ok && storn.error, 'terv_elavult', JSON.stringify(storn));
});

test('KU-16 a banned claim in an alt: a szovegszabaly finding naming the alt text, blocking the approval', async () => {
  const k = kornyezet({ letesztek: [KEP_A], ellenor: (s) => (s.includes('TILTOTT') ? [{ id: 'tiltott-allitas', msg: 'tiltott állítás' }] : []) });
  const v = await csendben(() => letrehozSocialPoszt(k.gep, { platform: 'instagram', nyelv: 'hu', szoveg: 'Új termék a polcon.' }));
  if (!v.ok) throw new Error('unreachable');
  const id = v.poszt.id;
  // the alt is stored: the claim rules run on it at read, not at the image write
  const kep = await csendben(() => kepBeallitSocialPoszt(k.gep, id, KEP_A, { [KEP_A]: 'TILTOTT állítás a képen' }));
  assert.equal(kep.ok, true, JSON.stringify(kep));
  const nezet = await csendben(() => olvasSocialPoszt(k.gep, id));
  assert.ok(nezet.ok);
  const talalat = nezet.findings.find((x) => x.code === 'szovegszabaly');
  assert.match(talalat?.message ?? '', /alt szövege/, 'the finding names the alt text');
  assert.ok(nezet.blokkolo.some((x) => x.code === 'szovegszabaly'), 'it blocks the approval');
  const terv = await jovahagySocialPoszt(k.ember, { id }, '');
  if (!terv.ok || terv.fazis !== 'terv') throw new Error(JSON.stringify(terv));
  assert.equal(terv.jovahagyhato, false);
  const r = await csendben(() => jovahagySocialPoszt(k.ember, { id, tervAzonosito: terv.tervAzonosito }, ''));
  assert.equal(!r.ok && r.error, 'szovegszabaly', JSON.stringify(r));
  assert.equal(k.tar.json(id).allapot, 'draft', 'nothing was approved');
});

test('KU-17 the manual-path functions are wired only to the Studio server actions: neither the MCP route nor the tool answers import them', () => {
  const gyoker = fileURLToPath(new URL('../../..', import.meta.url));
  for (const [fajl, szoveg] of [
    ['the Studio MCP tool sources', studioMcpSources()],
    ['src/lib/studio/social-mcp.ts', readFileSync(join(gyoker, 'src/lib/studio/social-mcp.ts'), 'utf8')],
  ] as const) {
    assert.ok(!szoveg.includes('visszaPiszkozatbaSocialPoszt'), `${fajl} must not import the back-to-draft store function`);
    assert.ok(!szoveg.includes('atirasKerSocialPoszt'), `${fajl} must not import the rework-note store function`);
    assert.ok(!szoveg.includes('kikuldesVisszavonSocialPoszt'), `${fajl} must not import the admin's send undo`);
  }
});

test('KU-18 the plan id of a post without alts is pinned: the hash the code gave before kozossegi-kezi-ut', () => {
  const p = {
    platform: 'instagram',
    nyelv: 'hu',
    cel: '/termekek',
    szoveg: 'Körhinta.',
    hashtagek: ['kave'],
    link: 'https://www.pelda.hu/termekek?utm_source=instagram&utm_medium=social',
    kampany: null,
    kep: `${'a'.repeat(64)}.jpg`,
    kepek: [`${'a'.repeat(64)}.jpg`, `${'b'.repeat(64)}.jpg`],
    grafika: null,
    tervezettIdo: '2026-11-20T08:00:00.000Z',
    youtube: null,
  } as const;
  // computed with social-poszt.ts at 43d5b7b (before this change) on 2026-11-12
  const ELOTTE = '8a76734f2c9dbe421aa8a1eed9e440a170ed50aec126bd5528a86bd0ee41ea71';
  assert.equal(tervAzonosito(p), ELOTTE);
  assert.equal(tervAzonosito({ ...p, altok: {} }), ELOTTE, 'an empty alt map is no alt');
  assert.equal(tervAzonosito({ ...p, altok: { [`${'b'.repeat(64)}.jpg`]: '' } }), ELOTTE, 'an empty alt is no alt');
  assert.notEqual(tervAzonosito({ ...p, altok: { [`${'b'.repeat(64)}.jpg`]: 'Egy bögre' } }), ELOTTE);
});

test('KU-19 the approval of a post with a planned time asks for the reminder question, with the weekday and Budapest time, naming no write tool', async () => {
  const k = kornyezet();
  const v = await csendben(() =>
    letrehozSocialPoszt(k.gep, { platform: 'linkedin', nyelv: 'hu', szoveg: 'Új irodaszer-kínálat.', tervezettIdo: '2026-11-17T09:00:00Z' }),
  );
  if (!v.ok) throw new Error(JSON.stringify(v));
  const terv = await jovahagySocialPoszt(k.ember, { id: v.poszt.id }, '');
  if (!terv.ok) throw new Error(JSON.stringify(terv));
  const r = await csendben(() => jovahagySocialPoszt(k.ember, { id: v.poszt.id, tervAzonosito: terv.tervAzonosito }, ''));
  const ki = jovahagyasValaszKi(r, 'https://studio.pelda.hu') as { fazis: string; kovetkezoLepes?: string };
  assert.equal(ki.fazis, 'alkalmazva');
  const lepes = ki.kovetkezoLepes ?? '';
  assert.match(lepes, /2026\. november 17\., kedd 10:00, budapesti idő/);
  assert.match(lepes, /AskUserQuestion/);
  assert.ok(lepes.includes(`https://studio.pelda.hu/studio?tab=kozossegi`), lepes);
  for (const tool of ['approve_social_post', 'record_social_post_sent', 'meta_send', 'kikuld']) assert.ok(!lepes.includes(tool), tool);

  // no planned time: no reminder step
  const n = await csendben(() => letrehozSocialPoszt(k.gep, { platform: 'linkedin', nyelv: 'hu', szoveg: 'Idő nélkül.' }));
  if (!n.ok) throw new Error(JSON.stringify(n));
  const t2 = await jovahagySocialPoszt(k.ember, { id: n.poszt.id }, '');
  if (!t2.ok) throw new Error(JSON.stringify(t2));
  const r2 = await csendben(() => jovahagySocialPoszt(k.ember, { id: n.poszt.id, tervAzonosito: t2.tervAzonosito }, ''));
  assert.equal((jovahagyasValaszKi(r2, 'https://studio.pelda.hu') as { kovetkezoLepes?: string }).kovetkezoLepes, undefined);
});

test('KU-20 the reminder time names the weekday across a DST change (Budapest)', () => {
  assert.equal(emlekeztetoIdo({ utc: '2026-03-29T08:00:00.000Z', helyi: '2026. március 29. 10:00' }), '2026. március 29., vasárnap 10:00, budapesti idő');
  assert.equal(emlekeztetoIdo({ utc: '2026-11-13T17:00:00.000Z', helyi: '2026. november 13. 18:00' }), '2026. november 13., péntek 18:00, budapesti idő');
});

/** A Facebook post approved and recorded as sent through the gateway. */
async function kikuldott(k: K) {
  const id = await jovahagyott(k);
  const r = await csendben(() =>
    kikuldesRogzit(k.gep, { id, platform: 'facebook', postId: '111_222', permalink: 'https://www.facebook.com/111/posts/222', ido: '2026-11-12T10:05:00Z', idozitve: false }),
  );
  assert.equal(r.ok, true, JSON.stringify(r));
  return id;
}

test('KU-21 meta-kapu 4.4: an admin takes a recorded send back — approved again, the record kept as taken back, audited, nothing deleted', async () => {
  const k = kornyezet({ ido: '2026-11-14T08:00:00Z' });
  const id = await kikuldott(k);
  const r = await csendben(() => kikuldesVisszavonSocialPoszt(k.ember, id));
  assert.equal(r.ok && r.visszavont, 1, JSON.stringify(r));
  const d = k.tar.json(id);
  assert.equal(d.allapot, 'jovahagyva');
  assert.equal(d.kikuldesek, undefined, 'no live send record');
  assert.equal(d.visszavontKikuldesek.length, 1);
  assert.equal(d.visszavontKikuldesek[0].postId, '111_222', 'the record itself is kept');
  assert.equal(d.visszavontKikuldesek[0].visszavonta, 'human-admin');
  assert.equal(d.visszavontKikuldesek[0].visszavonva, '2026-11-14T08:00:00.000Z');
  assert.ok(d.jovahagyta, 'the approval stays');
  assert.ok((await k.audit.list()).some((e) => e.action === 'social.kikuldes-visszavonas' && e.outcome === 'ok' && e.resource === posztKulcs(id)));
  // it reads back through the store's closed shape, and the post can be recorded as sent again
  const olvas = await olvasSocialPoszt(k.gep, id);
  assert.equal(olvas.ok && olvas.poszt.visszavontKikuldesek?.length, 1);
  const ujra = await csendben(() => kikuldesRogzit(k.gep, { id, platform: 'facebook', postId: '111_333', permalink: null, ido: '2026-11-14T08:10:00Z', idozitve: false }));
  assert.equal(ujra.ok, true, JSON.stringify(ujra));
  assert.equal(k.tar.json(id).visszavontKikuldesek.length, 1, 'the history survives a new send');
  const masodik = await csendben(() => kikuldesVisszavonSocialPoszt(k.ember, id));
  assert.equal(masodik.ok, true, JSON.stringify(masodik));
  assert.deepEqual(k.tar.json(id).visszavontKikuldesek.map((x: { postId: string }) => x.postId), ['111_222', '111_333'], 'a second undo appends, oldest first');
});

test('KU-22 meta-kapu 4.4: the undo is refused to a non-admin, to a machine-origin admin, and on a post not recorded as sent; nothing is written', async () => {
  const k = kornyezet();
  const id = await kikuldott(k);
  const elotte = JSON.stringify(k.tar.json(id));
  const publikalo = await csendben(() => kikuldesVisszavonSocialPoszt(k.f(alany('human', 'publikalo')), id));
  assert.equal(publikalo.ok, false);
  const gep = await csendben(() => kikuldesVisszavonSocialPoszt(k.gep, id));
  assert.ok((await k.audit.list()).some((e) => e.action === 'social.kikuldes-visszavonas' && e.origin === 'machine'), 'a refused attempt is audited');
  assert.equal(!gep.ok && gep.error, 'csak_ember', JSON.stringify(gep));
  assert.ok(!gep.ok && /adminisztrátor/.test(gep.nextStep ?? ''), 'the way out names the admin and the button');
  assert.equal(JSON.stringify(k.tar.json(id)), elotte, 'nothing written');
  const jo = await jovahagyott(k);
  const nem = await csendben(() => kikuldesVisszavonSocialPoszt(k.ember, jo));
  assert.equal(!nem.ok && nem.error, 'nincs_kikuldve');
});

test('KU-23 meta-kapu 4.4: a hand-edited taken-back record that is malformed reads as absent; a well-formed one reads back', async () => {
  const k = kornyezet();
  const id = await kikuldott(k);
  await csendben(() => kikuldesVisszavonSocialPoszt(k.ember, id));
  const d = k.tar.json(id);
  const ep = d.visszavontKikuldesek[0];
  k.tar.kulsoIras(posztKulcs(id), { ...d, visszavontKikuldesek: [{ ...ep, megjegyzes: 'kézzel betett mező' }, { ...ep, visszavonta: 7 }, { ...ep, postId: 'nem jo' }] });
  const r = await csendben(() => olvasSocialPoszt(k.gep, id));
  assert.equal(r.ok && r.poszt.visszavontKikuldesek?.length, 1);
  assert.ok(r.ok && !('megjegyzes' in r.poszt.visszavontKikuldesek![0]!), 'a hand-added key does not travel on (closed shape)');
});
