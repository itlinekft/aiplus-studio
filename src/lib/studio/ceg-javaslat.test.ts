import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { createFileStore } from '../content-store/store-file.ts';
import { readCeg } from '../oldal/read.ts';
import { cegBeallit, studioCegUrl } from './ceg-beallitas.ts';
import { CEG_JAVASLAT_KULCS, cegJavaslatElvet, cegJavaslatHibai, cegJavaslatNezet, readCegJavaslat } from './ceg-javaslat.ts';
import { setCompanyDetailsValasz } from './ceg-mcp.ts';
import type { Subject } from './types.ts';

// SELFTEST — `ceg-javaslat`: Claude's company-details proposal on a live site, its save, discard and staleness.
// ⚠ Tenant-tree safe (STB-407): every test builds its own throwaway file store; nothing reads `src/tenant/**`.

const alany = (role: Subject['editor']['role'], origin: Subject['origin']): Subject => ({
  origin,
  editor: { id: `${origin}-1`, kind: origin, email: 'x@pelda.hu', displayName: 'X', role, status: 'active', tokenVersion: 1, secrets: [] },
});

const EREDET = 'https://pelda.studio.example';
// Phone-shaped values are built at run time, so no phone number sits in the source file.
const TELEFON = ['+36', '1', '234', '5678'].join(' ');
const MASIK = ['+36', '30', '999', '8877'].join(' ');
const NYITVA = [{ napok: ['hetfo', 'kedd', 'szerda', 'csutortok', 'pentek'], nyit: '08:00', zar: '17:00' }];

function kornyezet(oldal: 'epul' | 'elo', ceg?: Record<string, unknown>) {
  const gyoker = mkdtempSync(join(tmpdir(), 'ceg-javaslat-'));
  writeFileSync(join(gyoker, 'oldal.json'), JSON.stringify({ v: 1, allapot: oldal }));
  if (ceg) writeFileSync(join(gyoker, 'ceg.json'), JSON.stringify({ v: 1, ...ceg }));
  const store = createFileStore(gyoker);
  const olvas = (k: string) => (existsSync(join(gyoker, k)) ? JSON.parse(readFileSync(join(gyoker, k), 'utf8')) : null);
  return {
    gyoker,
    store,
    gep: { store, subject: alany('szerkeszto', 'machine') },
    gepPublikalo: { store, subject: alany('admin', 'machine') },
    szemely: { store, subject: alany('publikalo', 'human') },
    ceg: () => olvas('ceg.json'),
    javaslat: () => olvas(CEG_JAVASLAT_KULCS),
    done: () => rmSync(gyoker, { recursive: true, force: true }),
  };
}

/** Runs `f` silently and returns what it logged, so a test can assert that no value reached a log line. */
async function naplo<T>(f: () => Promise<T>): Promise<{ v: T; sorok: string[] }> {
  const sorok: string[] = [];
  const [i, w] = [console.info, console.warn];
  console.info = (...a: unknown[]) => void sorok.push(a.join(' '));
  console.warn = (...a: unknown[]) => void sorok.push(a.join(' '));
  try {
    return { v: await f(), sorok };
  } finally {
    console.info = i;
    console.warn = w;
  }
}
const csendben = async <T>(f: () => Promise<T>) => (await naplo(f)).v;

test('CJ-01 on a live site the machine call stores a proposal, ceg.json is untouched, and the log names fields only', async () => {
  const k = kornyezet('elo', { email: 'info@kavezo.example' });
  try {
    const { v: e, sorok } = await naplo(() => cegBeallit(k.gep, { telefon: TELEFON, nyitvatartas: NYITVA }, EREDET, { most: new Date('2026-11-06T12:00:00Z') }));
    assert.equal(!e.ok && e.hiba, 'szemely_teszi_elesre');
    if (e.ok || e.hiba !== 'szemely_teszi_elesre') return;
    assert.equal(e.studioUrl, studioCegUrl(EREDET));
    assert.equal(e.felulirt, null);
    assert.deepEqual(k.ceg(), { v: 1, email: 'info@kavezo.example' });
    const j = k.javaslat();
    assert.deepEqual(Object.keys(j).sort(), ['alap', 'id', 'letrehozva', 'mezok', 'v', 'valtozas']);
    assert.deepEqual([j.id, j.letrehozva, j.mezok], [e.javaslat.id, '2026-11-06T12:00:00.000Z', ['telefon', 'nyitvatartas']]);
    assert.deepEqual(j.valtozas, { telefon: TELEFON, nyitvatartas: NYITVA });
    assert.deepEqual(j.alap, { telefon: null, nyitvatartas: null });
    assert.deepEqual(cegJavaslatHibai(j), []);
    const naploSzoveg = sorok.join('\n');
    assert.match(naploSzoveg, /telefon, nyitvatartas/);
    for (const ertek of [TELEFON, '08:00', 'info@kavezo']) assert.ok(!naploSzoveg.includes(ertek), `value in a log line: ${naploSzoveg}`);
    const valasz = setCompanyDetailsValasz(e);
    assert.match(String(valasz.nextStep), /kitöltve várnak a Studio Cégadatok fülén/);
    assert.match(String(valasz.nextStep), /studioUrl/);
  } finally {
    k.done();
  }
});

test('CJ-02 under construction the call writes ceg.json directly and stores no proposal', async () => {
  const k = kornyezet('epul');
  try {
    const e = await csendben(() => cegBeallit(k.gep, { telefon: TELEFON }, EREDET));
    assert.deepEqual(e.ok && e.irva, true);
    assert.equal(k.ceg().telefon, TELEFON);
    assert.equal(k.javaslat(), null);
  } finally {
    k.done();
  }
});

test('CJ-03 a newer proposal replaces the older whole, and the answer names what it replaced', async () => {
  const k = kornyezet('elo');
  try {
    const e1 = await csendben(() => cegBeallit(k.gep, { telefon: TELEFON }, EREDET, { most: new Date('2026-11-06T10:00:00Z') }));
    const e2 = await csendben(() => cegBeallit(k.gep, { nyitvatartas: NYITVA }, EREDET, { most: new Date('2026-11-06T11:00:00Z') }));
    assert.ok(!e1.ok && e1.hiba === 'szemely_teszi_elesre' && !e2.ok && e2.hiba === 'szemely_teszi_elesre');
    if (e2.ok || e2.hiba !== 'szemely_teszi_elesre' || e1.ok || e1.hiba !== 'szemely_teszi_elesre') return;
    assert.deepEqual(e2.felulirt, { letrehozva: '2026-11-06T10:00:00.000Z', mezok: ['telefon'] });
    assert.notEqual(e2.javaslat.id, e1.javaslat.id);
    assert.deepEqual(k.javaslat().valtozas, { nyitvatartas: NYITVA });
    assert.match(e2.uzenet, /felülírta a korábbit, amelyben ezek a mezők voltak: telefon\./);
    assert.match(String(setCompanyDetailsValasz(e2).nextStep), /felülírta a korábbit/);
  } finally {
    k.done();
  }
});

test('CJ-04 a change equal to the live values stores no proposal', async () => {
  const k = kornyezet('elo', { telefon: TELEFON });
  try {
    const e = await csendben(() => cegBeallit(k.gep, { telefon: ` ${TELEFON} ` }, EREDET));
    assert.deepEqual(e.ok && e.irva, false);
    assert.equal(k.javaslat(), null);
  } finally {
    k.done();
  }
});

test('CJ-05 the person’s save of the pre-filled form writes ceg.json and removes the proposal in the same commit', async () => {
  const k = kornyezet('elo', { email: 'info@kavezo.example' });
  try {
    const e = await csendben(() => cegBeallit(k.gep, { telefon: TELEFON }, EREDET));
    assert.ok(!e.ok && e.hiba === 'szemely_teszi_elesre');
    const id = k.javaslat().id;
    const n = cegJavaslatNezet(await csendben(() => readCegJavaslat(k.store)), await csendben(() => readCeg(k.store)));
    assert.ok(n);
    assert.deepEqual([n.valtozott, n.elavult], [['telefon'], []]);
    assert.deepEqual(n.ertekek, { v: 1, email: 'info@kavezo.example', telefon: TELEFON });
    const elotte = await k.store.head();
    const ment = await csendben(() => cegBeallit(k.szemely, { telefon: n.ertekek.telefon, email: n.ertekek.email }, '', { szemelyMenti: true, javaslatId: id }));
    assert.deepEqual(ment.ok && [ment.irva, ment.javaslatTorolve], [true, true]);
    assert.deepEqual(k.ceg(), { v: 1, telefon: TELEFON, email: 'info@kavezo.example' });
    assert.equal(k.javaslat(), null);
    assert.notEqual(await k.store.head(), elotte);
  } finally {
    k.done();
  }
});

test('CJ-06 a save without changes but with the shown proposal removes only the proposal', async () => {
  const k = kornyezet('elo', { telefon: TELEFON });
  try {
    await csendben(() => cegBeallit(k.gep, { email: 'info@kavezo.example' }, EREDET));
    const id = k.javaslat().id;
    const ment = await csendben(() => cegBeallit(k.szemely, { telefon: TELEFON }, '', { szemelyMenti: true, javaslatId: id }));
    assert.deepEqual(ment.ok && [ment.irva, ment.javaslatTorolve], [false, true]);
    assert.deepEqual(k.ceg(), { v: 1, telefon: TELEFON });
    assert.equal(k.javaslat(), null);
  } finally {
    k.done();
  }
});

test('CJ-07 a proposal that arrived after the form was opened survives the save', async () => {
  const k = kornyezet('elo');
  try {
    await csendben(() => cegBeallit(k.gep, { telefon: TELEFON }, EREDET));
    const regiId = k.javaslat().id;
    await csendben(() => cegBeallit(k.gep, { telefon: MASIK }, EREDET));
    const ment = await csendben(() => cegBeallit(k.szemely, { telefon: TELEFON }, '', { szemelyMenti: true, javaslatId: regiId }));
    assert.deepEqual(ment.ok && [ment.irva, ment.javaslatTorolve], [true, undefined]);
    assert.equal(k.javaslat().valtozas.telefon, MASIK);
  } finally {
    k.done();
  }
});

test('CJ-08 discard removes the shown proposal only, for a human-origin caller only', async () => {
  const k = kornyezet('elo', { email: 'info@kavezo.example' });
  try {
    await csendben(() => cegBeallit(k.gep, { telefon: TELEFON }, EREDET));
    const id = k.javaslat().id;
    const gep = await csendben(() => cegJavaslatElvet(k.gepPublikalo, id));
    assert.equal(!gep.ok && gep.hiba, 'szemely_teszi_elesre');
    assert.notEqual(k.javaslat(), null);
    const rossz = await csendben(() => cegJavaslatElvet(k.szemely, '0123456789abcdef'));
    assert.equal(!rossz.ok && rossz.hiba, 'javaslat_valtozott');
    assert.match(!rossz.ok ? rossz.uzenet : '', /^Közben Claude új javaslatot készített/);
    const rosszEn = await csendben(() => cegJavaslatElvet({ ...k.szemely, lang: 'en' }, '0123456789abcdef'));
    assert.match(!rosszEn.ok ? rosszEn.uzenet : '', /^Claude prepared a new suggestion meanwhile/);
    const gepEn = await csendben(() => cegJavaslatElvet({ ...k.gepPublikalo, lang: 'en' }, id));
    assert.match(!gepEn.ok ? gepEn.uzenet : '', /on the Company details tab/);
    assert.notEqual(k.javaslat(), null);
    const jo = await csendben(() => cegJavaslatElvet(k.szemely, id));
    assert.deepEqual(jo, { ok: true, torolve: true });
    assert.equal(k.javaslat(), null);
    assert.deepEqual(k.ceg(), { v: 1, email: 'info@kavezo.example' });
    assert.deepEqual(await csendben(() => cegJavaslatElvet(k.szemely, id)), { ok: true, torolve: false });
  } finally {
    k.done();
  }
});

test('CJ-09 a proposal whose touched field changed since is stale, and the view keeps the live value', async () => {
  const k = kornyezet('elo', { email: 'info@kavezo.example' });
  try {
    await csendben(() => cegBeallit(k.gep, { telefon: TELEFON }, EREDET));
    // the person saves another phone on the tab without loading the proposal (no proposal id: it stays)
    const ment = await csendben(() => cegBeallit(k.szemely, { telefon: MASIK }, '', { szemelyMenti: true }));
    assert.deepEqual(ment.ok && [ment.irva, ment.javaslatTorolve], [true, undefined]);
    const n = cegJavaslatNezet(await csendben(() => readCegJavaslat(k.store)), await csendben(() => readCeg(k.store)));
    assert.ok(n);
    assert.deepEqual(n.elavult, ['telefon']);
    assert.equal(k.ceg().telefon, MASIK);
    // a change to a field the proposal does not touch makes nothing stale
    await csendben(() => cegBeallit(k.szemely, { telefon: MASIK, email: 'uj@kavezo.example' }, '', { szemelyMenti: true }));
    await csendben(() => cegBeallit(k.gep, { adoszam: '12345678-1-42' }, EREDET));
    const n2 = cegJavaslatNezet(await csendben(() => readCegJavaslat(k.store)), await csendben(() => readCeg(k.store)));
    await csendben(() => cegBeallit(k.szemely, { email: 'harmadik@kavezo.example' }, '', { szemelyMenti: true }));
    const n3 = cegJavaslatNezet(await csendben(() => readCegJavaslat(k.store)), await csendben(() => readCeg(k.store)));
    assert.deepEqual([n2?.elavult, n3?.elavult, n3?.ertekek.email], [[], [], 'harmadik@kavezo.example']);
  } finally {
    k.done();
  }
});

test('CJ-10 a machine-origin caller never saves on a live site, whatever flag it passes', async () => {
  const k = kornyezet('elo', { email: 'info@kavezo.example' });
  try {
    await csendben(() => cegBeallit(k.gep, { telefon: TELEFON }, EREDET));
    const id = k.javaslat().id;
    const e = await csendben(() => cegBeallit(k.gepPublikalo, { telefon: MASIK }, EREDET, { szemelyMenti: true, javaslatId: id }));
    assert.equal(!e.ok && e.hiba, 'szemely_teszi_elesre');
    assert.deepEqual(k.ceg(), { v: 1, email: 'info@kavezo.example' });
    // it became the (new) proposal, never the live value
    assert.equal(k.javaslat().valtozas.telefon, MASIK);
  } finally {
    k.done();
  }
});

test('CJ-11 the closed shape: an unknown key, a foreign field or a bad value makes the file unusable, named without the value', async () => {
  const k = kornyezet('elo');
  try {
    await csendben(() => cegBeallit(k.gep, { telefon: TELEFON }, EREDET));
    const jo = k.javaslat();
    const esetek: [Record<string, unknown>, RegExp][] = [
      [{ ...jo, szerzo: 'claude' }, /ismeretlen-kulcs/],
      [{ ...jo, mezok: ['telefon', 'nev'] }, /mezok/],
      [{ ...jo, valtozas: { telefon: 'MINTA: 06 1 111 2222' } }, /valtozas\.telefon/],
      [{ ...jo, alap: { telefon: 'abc' } }, /alap\.telefon/],
      [{ ...jo, valtozas: { telefon: TELEFON, email: 'a@b.hu' } }, /valtozas:mezok/],
      [{ ...jo, id: '../ceg' }, /^id$/],
    ];
    for (const [doc, kod] of esetek) {
      writeFileSync(join(k.gyoker, CEG_JAVASLAT_KULCS), JSON.stringify(doc));
      const { v, sorok } = await naplo(() => readCegJavaslat(k.store));
      assert.equal(v, null, JSON.stringify(doc));
      assert.match(cegJavaslatHibai(doc).join(','), kod);
      assert.ok(sorok.some((s) => s.includes('WARNING') && s.includes('használhatatlan')));
      assert.ok(!sorok.join('\n').includes('06 1 111') && !sorok.join('\n').includes(TELEFON), sorok.join('\n'));
    }
  } finally {
    k.done();
  }
});
