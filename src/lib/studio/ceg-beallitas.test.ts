import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { createFileStore } from '../content-store/store-file.ts';
import { cegBeallit, cegVersion, studioCegUrl } from './ceg-beallitas.ts';
import { readCeg } from '../oldal/read.ts';
import { descriptionFromForm } from '../oldal/ceg-description.ts';
import type { Subject } from './types.ts';

// SELFTEST — `first-run-in-desktop` 3.2: the shared core of `set_company_details`.

const alany = (role: Subject['editor']['role'], origin: Subject['origin'] = 'machine'): Subject => ({
  origin,
  editor: { id: 'claude-1', kind: 'machine', email: 'c@pelda.hu', displayName: 'Claude', role, status: 'active', tokenVersion: 1, secrets: [] },
});

const EREDET = 'https://pelda.studio.example';

function kornyezet(oldal?: 'epul' | 'elo', role: Subject['editor']['role'] = 'szerkeszto', origin: Subject['origin'] = 'machine') {
  const gyoker = mkdtempSync(join(tmpdir(), 'ceg-beallit-'));
  if (oldal) writeFileSync(join(gyoker, 'oldal.json'), JSON.stringify({ v: 1, allapot: oldal }));
  const f = { store: createFileStore(gyoker), subject: alany(role, origin) };
  const ceg = () => (existsSync(join(gyoker, 'ceg.json')) ? JSON.parse(readFileSync(join(gyoker, 'ceg.json'), 'utf8')) : null);
  return { f, ceg, done: () => rmSync(gyoker, { recursive: true, force: true }) };
}

const csendben = async <T>(f: () => Promise<T>) => {
  const [i, w] = [console.info, console.warn];
  console.info = () => {};
  console.warn = () => {};
  try {
    return await f();
  } finally {
    console.info = i;
    console.warn = w;
  }
};

test('while epul it writes directly, and a later call adds to it', async () => {
  const k = kornyezet('epul');
  try {
    const e1 = await csendben(() => cegBeallit(k.f, { telefon: '+36 1 234 5678', email: 'info@kavezo.example' }, EREDET));
    assert.deepEqual(e1.ok && [e1.irva, e1.mezok], [true, ['telefon', 'email']]);
    const e2 = await csendben(() => cegBeallit(k.f, { terulet: ['Budapest'] }, EREDET));
    assert.equal(e2.ok, true);
    assert.deepEqual(k.ceg(), { v: 1, telefon: '+36 1 234 5678', email: 'info@kavezo.example', terulet: ['Budapest'] });
  } finally {
    k.done();
  }
});

test('a missing oldal.json reads as epul: the write goes through', async () => {
  const k = kornyezet();
  try {
    const e = await csendben(() => cegBeallit(k.f, { email: 'info@kavezo.example' }, EREDET));
    assert.equal(e.ok, true);
    assert.equal(k.ceg().email, 'info@kavezo.example');
  } finally {
    k.done();
  }
});

test('after elo nothing is written: the plan and the Studio link come back', async () => {
  const k = kornyezet('elo');
  try {
    const e = await csendben(() => cegBeallit(k.f, { telefon: '+36 1 234 5678' }, EREDET));
    assert.equal(e.ok, false);
    assert.equal(!e.ok && e.hiba, 'szemely_teszi_elesre');
    if (!e.ok && e.hiba === 'szemely_teszi_elesre') {
      assert.equal(e.studioUrl, studioCegUrl(EREDET));
      assert.match(e.studioUrl, /\/studio\?.*tab=ceg&mod=agent$/);
      assert.deepEqual(e.terv, { v: 1, telefon: '+36 1 234 5678' });
    }
    assert.equal(k.ceg(), null);
  } finally {
    k.done();
  }
});

test('a malformed or sample value: nothing written, the field named, the value never echoed', async () => {
  const k = kornyezet('epul');
  try {
    const e = await csendben(() => cegBeallit(k.f, { email: 'szemelyes-nem-email', telefon: 'MINTA: 06 1 234 5678' }, EREDET));
    assert.equal(!e.ok && e.hiba, 'rossz_argumentum');
    if (!e.ok && e.hiba === 'rossz_argumentum') {
      assert.deepEqual([...new Set(e.hibak.map((h) => h.mezo))].sort(), ['email', 'telefon']);
      assert.ok(!e.uzenet.includes('szemelyes-nem-email') && !e.uzenet.includes('06 1 234'), e.uzenet);
    }
    assert.equal(k.ceg(), null);
  } finally {
    k.done();
  }
});

test('null removes a field; an empty request is refused; the same value again writes nothing', async () => {
  const k = kornyezet('epul');
  try {
    await csendben(() => cegBeallit(k.f, { telefon: '+36 1 234 5678', adoszam: '12345678-1-42' }, EREDET));
    await csendben(() => cegBeallit(k.f, { adoszam: null }, EREDET));
    assert.deepEqual(k.ceg(), { v: 1, telefon: '+36 1 234 5678' });
    const ures = await csendben(() => cegBeallit(k.f, {}, EREDET));
    assert.equal(!ures.ok && ures.hiba, 'rossz_argumentum');
    const ujra = await csendben(() => cegBeallit(k.f, { telefon: ' +36 1 234 5678 ' }, EREDET));
    assert.deepEqual(ujra.ok && ujra.irva, false);
  } finally {
    k.done();
  }
});

test('„no tax number” is saved as "" and a later null removes it', async () => {
  const k = kornyezet('epul');
  try {
    const e = await csendben(() => cegBeallit(k.f, { adoszam: '' }, EREDET));
    assert.deepEqual(e.ok && [e.irva, e.mezok], [true, ['adoszam']]);
    assert.deepEqual(k.ceg(), { v: 1, adoszam: '' });
    await csendben(() => cegBeallit(k.f, { adoszam: null }, EREDET));
    assert.deepEqual(k.ceg(), { v: 1 });
  } finally {
    k.done();
  }
});

test('a reader may not write', async () => {
  const k = kornyezet('epul', 'olvaso');
  try {
    await assert.rejects(() => csendben(() => cegBeallit(k.f, { email: 'info@kavezo.example' }, EREDET)), /content\.write/);
    assert.equal(k.ceg(), null);
  } finally {
    k.done();
  }
});

test('the Studio panel — the person saving it — writes on a live site too', async () => {
  const k = kornyezet('elo', 'publikalo', 'human');
  try {
    const e = await csendben(() => cegBeallit(k.f, { telefon: '+36 1 234 5678' }, EREDET, { szemelyMenti: true }));
    assert.deepEqual(e.ok && e.irva, true);
    assert.equal(k.ceg().telefon, '+36 1 234 5678');
  } finally {
    k.done();
  }
});

test('on a live site the person’s save needs the publishing right', async () => {
  const k = kornyezet('elo', 'szerkeszto', 'human');
  try {
    await assert.rejects(() => csendben(() => cegBeallit(k.f, { telefon: '+36 1 234 5678' }, EREDET, { szemelyMenti: true })), /content\.publish/);
    assert.equal(k.ceg(), null);
  } finally {
    k.done();
  }
});

test('KM-40 profiles and opening hours follow the same rule: written while epul, a plan on a live site', async () => {
  const valtozas = {
    profilok: ['https://maps.app.goo.gl/AbCdEf123'],
    nyitvatartas: [{ napok: ['hetfo', 'kedd'], nyit: '08:00', zar: '17:00' }],
  };
  const epul = kornyezet('epul');
  try {
    const e = await csendben(() => cegBeallit(epul.f, valtozas, EREDET));
    assert.deepEqual(e.ok && e.mezok, ['profilok', 'nyitvatartas']);
    assert.deepEqual(epul.ceg(), { v: 1, ...valtozas });
    const torol = await csendben(() => cegBeallit(epul.f, { profilok: null }, EREDET));
    assert.equal(torol.ok, true);
    assert.deepEqual(epul.ceg(), { v: 1, nyitvatartas: valtozas.nyitvatartas });
  } finally {
    epul.done();
  }
  const elo = kornyezet('elo');
  try {
    const e = await csendben(() => cegBeallit(elo.f, valtozas, EREDET));
    assert.equal(!e.ok && e.hiba, 'szemely_teszi_elesre');
    assert.equal(elo.ceg(), null);
  } finally {
    elo.done();
  }
});

test('CB-EN company-settings messages speak EN when lang is "en" (studio-i18n-en 5.1)', async () => {
  const k = kornyezet();
  try {
    // noFieldProvided in EN
    const v = await csendben(() => cegBeallit({ ...k.f, lang: 'en' as const }, {}, EREDET));
    assert.equal(!v.ok && v.hiba, 'rossz_argumentum');
    if (!v.ok) assert.doesNotMatch(v.uzenet, /[áéíóöőúüűÁÉÍÓÖŐÚÜŰ]/, `noFieldProvided not EN: ${v.uzenet}`);
    // validationFailed wrapper in EN (the {errors} slot carries HU validation detail — data, not prose)
    const w = await csendben(() => cegBeallit({ ...k.f, lang: 'en' as const }, { email: 'nem-email' }, EREDET));
    assert.equal(!w.ok && w.hiba, 'rossz_argumentum');
    if (!w.ok) assert.ok(w.uzenet.startsWith('Nothing was written'), `validationFailed wrapper not EN: ${w.uzenet.slice(0, 60)}`);
  } finally {
    k.done();
  }
});

test('two editors: a save from a form opened before the colleague saved is refused, their value stays', async () => {
  const k = kornyezet('epul', 'szerkeszto', 'human');
  try {
    await csendben(() => cegBeallit(k.f, { telefon: '+36 1 111 1111', email: 'regi@kavezo.example' }, EREDET, { szemelyMenti: true }));
    // both open the form on the same document
    const opened = cegVersion(await readCeg(k.f.store));
    const a = await csendben(() => cegBeallit(k.f, { telefon: '+36 1 222 2222', email: 'regi@kavezo.example' }, EREDET, { szemelyMenti: true, openedVersion: opened }));
    assert.equal(a.ok, true);
    const b = await csendben(() => cegBeallit(k.f, { telefon: '+36 1 111 1111', email: 'uj@kavezo.example' }, EREDET, { szemelyMenti: true, openedVersion: opened }));
    assert.equal(b.ok, false);
    assert.equal(!b.ok && b.hiba, 'konfliktus');
    assert.equal(k.ceg().telefon, '+36 1 222 2222');
    assert.equal(k.ceg().email, 'regi@kavezo.example');
    // the successful save hands back the version of what it stored, so the same form can save again
    const again = await csendben(() => cegBeallit(k.f, { email: 'harmadik@kavezo.example' }, EREDET, { szemelyMenti: true, openedVersion: a.ok ? a.version : '' }));
    assert.equal(again.ok, true);
  } finally {
    k.done();
  }
});

test('emptying the Hungarian description in the form keeps the English one', async () => {
  const k = kornyezet('epul', 'szerkeszto', 'human');
  try {
    await csendben(() => cegBeallit(k.f, { leiras: { hu: 'Kávépörkölő.', en: 'A coffee roaster.' } }, EREDET, { szemelyMenti: true }));
    const e = await csendben(() => cegBeallit(k.f, { leiras: descriptionFromForm('  ', 'A coffee roaster.') }, EREDET, { szemelyMenti: true }));
    assert.equal(e.ok, true);
    assert.deepEqual(k.ceg().leiras, { en: 'A coffee roaster.' });
  } finally {
    k.done();
  }
});

test('the form description: both boxes empty removes it, one empty box sends only the other', () => {
  assert.equal(descriptionFromForm('', ' '), null);
  assert.deepEqual(descriptionFromForm('Leírás.', ''), { hu: 'Leírás.' });
  assert.deepEqual(descriptionFromForm('Leírás.', 'Text.'), { hu: 'Leírás.', en: 'Text.' });
});
