import assert from 'node:assert/strict';
import { cpSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { createFileStore } from '../content-store/store-file.ts';
import type { ContentStore } from '../content-store/contract.ts';
import type { PageDocument } from '../blocks/block-model.ts';
import { createMemoryAuditBackend } from './audit/index.ts';
import type { EditorRole, Subject, SubjectOrigin } from './types.ts';
import { kotegesAlkalmaz, type MentesFuggosegek } from './lap-mentes.ts';
import { KOTEG_PLAFON, kotegUtakHibaja, kotegesMuvelet } from './ajto-terv.ts';
import { resolveCopy } from '../copy-resolver.ts';
import { NEXT_STEP_OFFERS_SETTING } from './settings-registry.ts';
import { locales } from '../../tenant/nyelvek.ts';
import { TEST_STORE_SKIP } from '../../../tests/fixtures/teszt-tar.ts';

// ── Nyelv-követő állítások (hosted-tenants 1.6a) ────────────────────────────────────────
// A „minden nyelven" a bérlő `locales`-e — csak-magyar bérlőn (D12) is fut, kihagyás nélkül.
const NYELVEK: string[] = [...locales].sort();
/** A bérlő utolsó nyelve: kétnyelvűn `en` (a nem-alap nyelv), csak-magyaron `hu`. */
const UTOLSO: string = locales[locales.length - 1];

// SELFTEST — `batch-lifecycle-mezomutat` 2.4. A valódi tár-lapok egy eldobható tárban; a commitok számolva.

const A = 'megoldasok/gyartoszoftver';
const B = 'megoldasok/becsles';
const kulcs = (ut: string, l: string) => `pages/${ut.replaceAll('/', '__')}.${l}.json`;
const draftKulcs = (ut: string, l: string) => `pages-draft/${ut.replaceAll('/', '__')}.${l}.json`;

const alany = (origin: SubjectOrigin = 'human', role: EditorRole = 'admin'): Subject => ({
  origin,
  editor: { id: `${origin}-1`, kind: 'human', email: 'a@pelda.hu', displayName: 'Próba', role, status: 'active', tokenVersion: 1, secrets: [] },
});

function kornyezet(subject: Subject = alany()) {
  const gyoker = mkdtempSync(join(tmpdir(), 'itstudio-koteg-'));
  cpSync('tests/fixtures/tar/pages', join(gyoker, 'pages'), { recursive: true });
  for (const l of NYELVEK) cpSync(`tests/fixtures/tar/nav.${l}.json`, join(gyoker, `nav.${l}.json`));
  mkdirSync(join(gyoker, 'pages-draft'));
  const valodi = createFileStore(gyoker);
  let commitok = 0;
  const store: ContentStore = {
    ...valodi,
    commit: async (...a: Parameters<ContentStore['commit']>) => {
      commitok += 1;
      return valodi.commit(...a);
    },
  };
  const audit = createMemoryAuditBackend();
  const f: MentesFuggosegek = { store, subject, audit: { backend: audit } };
  return { store, f, audit, commitok: () => commitok, takarit: () => rmSync(gyoker, { recursive: true, force: true }) };
}

const olvas = async (s: ContentStore, k: string): Promise<PageDocument | null> => {
  const d = await s.read(k);
  return d === null ? null : (JSON.parse(new TextDecoder().decode(d.bytes)) as PageDocument);
};

test('KOTEG-TERV a terv NEM ír; a hatókör lapokra bontva, EGY szerver-szöveg mindkét lapot megnevezi', { skip: TEST_STORE_SKIP }, async () => {
  const k = kornyezet();
  try {
    const fej = (await k.store.head()).oid;
    const e = await kotegesMuvelet(k.f, { fajta: 'visszavonas', utak: [A, `/${B}/`] }, undefined);
    assert.equal(e.fazis, 'terv', JSON.stringify(e));
    if (e.fazis !== 'terv') return;
    assert.equal((await k.store.head()).oid, fej, 'a terv írt');
    assert.equal(k.commitok(), 0);
    assert.deepEqual(e.terv.lapok.map((l) => l.ut), [A, B]);
    assert.match(e.terv.figyelmeztetes, /^2 lap, EGY lépésben/);
    assert.ok(e.terv.figyelmeztetes.includes(`/${A}`) && e.terv.figyelmeztetes.includes(`/${B}`), 'a szöveg nem nevez meg minden lapot');
    for (const ut of [A, B]) assert.ok(e.terv.erintettUtak.includes(kulcs(ut, 'hu')), `${ut} nincs a hatókörben`);
  } finally {
    k.takarit();
  }
});

test('KOTEG-EGY-COMMIT az alkalmazás EGY commitban viszi mindkét lapot, mindkét nyelven; a napló lapnként egy sort kap', { skip: TEST_STORE_SKIP }, async () => {
  const k = kornyezet(alany('machine'));
  try {
    const t = await kotegesMuvelet(k.f, { fajta: 'visszavonas', utak: [A, B] }, undefined);
    assert.equal(t.fazis, 'terv');
    if (t.fazis !== 'terv') return;
    const a = await kotegesMuvelet(k.f, { fajta: 'visszavonas', utak: [A, B] }, t.terv.tervAzonosito);
    assert.equal(a.fazis, 'alkalmazva', JSON.stringify(a));
    assert.equal(k.commitok(), 1, 'nem EGY commit');
    for (const ut of [A, B]) for (const l of NYELVEK) assert.equal((await olvas(k.store, kulcs(ut, l)))?.publishAt, null, `${ut} ${l} nem rejtett`);
    const sorok = k.audit.entries.filter((x) => x.outcome === 'ok' && x.action === 'lap.visszavonas');
    assert.deepEqual(sorok.map((x) => x.resource).sort(), [B, A].sort());
    assert.ok(sorok.every((x) => x.tervAzonosito === t.terv.tervAzonosito), 'a napló nem a közös terv-azonosítót viszi');
  } finally {
    k.takarit();
  }
});

test('KOTEG-KOZZETETEL két lap draftja egy commitban lép a publikált helyére, és a draftok megszűnnek', { skip: TEST_STORE_SKIP }, async () => {
  const k = kornyezet();
  try {
    const irasok = [];
    for (const ut of [A, B]) {
      const d = (await olvas(k.store, kulcs(ut, 'hu')))!;
      irasok.push({ op: 'put' as const, path: draftKulcs(ut, 'hu'), bytes: new TextEncoder().encode(JSON.stringify({ ...d, templateLabel: `draft ${ut}` })) });
    }
    await k.store.commit(irasok, { message: 'seed draftok' });
    const elotte = k.commitok();
    const t = await kotegesMuvelet(k.f, { fajta: 'kozzetetel', utak: [A, B] }, undefined);
    assert.equal(t.fazis, 'terv', JSON.stringify(t));
    if (t.fazis !== 'terv') return;
    const a = await kotegesMuvelet(k.f, { fajta: 'kozzetetel', utak: [A, B] }, t.terv.tervAzonosito);
    assert.equal(a.fazis, 'alkalmazva', JSON.stringify(a));
    assert.equal(k.commitok() - elotte, 1);
    for (const ut of [A, B]) {
      assert.equal((await olvas(k.store, kulcs(ut, 'hu')))?.templateLabel, `draft ${ut}`);
      assert.equal(await k.store.read(draftKulcs(ut, 'hu')), null, `${ut} draftja megmaradt`);
    }
  } finally {
    k.takarit();
  }
});

test('KOTEG-SEMMI egy nem alkalmazható lap az EGÉSZ köteget viszi — a tervben is, az alkalmazáskor is', { skip: TEST_STORE_SKIP }, async () => {
  const k = kornyezet();
  try {
    const fej = (await k.store.head()).oid;
    const terv = await kotegesMuvelet(k.f, { fajta: 'visszavonas', utak: [A, 'nincs/ilyen'] }, undefined);
    assert.equal(terv.fazis, 'hiba');
    assert.match(terv.fazis === 'hiba' && !terv.valasz.ok ? terv.valasz.uzenet : '', /\/nincs\/ilyen/);
    // Az alkalmazás-oldal ugyanígy: a végrehajtó a második lapnál nemet mond → az első sem íródik.
    const v = await kotegesAlkalmaz(k.f, { fajta: 'visszavonas', lapok: [A, 'nincs/ilyen'], horgony: fej });
    assert.ok(!v.ok);
    assert.match(!v.ok ? v.uzenet : '', /\/nincs\/ilyen: .*semmi nem íródott/);
    assert.equal((await k.store.head()).oid, fej, 'részleges írás történt');
    assert.equal((await olvas(k.store, kulcs(A, 'hu')))?.publishAt, undefined, 'az első lap mégis rejtve lett');
  } finally {
    k.takarit();
  }
});

test('KOTEG-ELAVULT a terv után változott lap: elavult ÚJ tervvel, semmi nem íródik', { skip: TEST_STORE_SKIP }, async () => {
  const k = kornyezet();
  try {
    const t = await kotegesMuvelet(k.f, { fajta: 'visszavonas', utak: [A, B] }, undefined);
    assert.equal(t.fazis, 'terv');
    if (t.fazis !== 'terv') return;
    const b = (await olvas(k.store, kulcs(B, UTOLSO)))!;
    await k.store.commit([{ op: 'put', path: kulcs(B, UTOLSO), bytes: new TextEncoder().encode(JSON.stringify({ ...b, templateLabel: 'közben' })) }], { message: 'közben' });
    const elotte = k.commitok();
    const a = await kotegesMuvelet(k.f, { fajta: 'visszavonas', utak: [A, B] }, t.terv.tervAzonosito);
    assert.equal(a.fazis, 'elavult');
    assert.ok(a.fazis === 'elavult' && a.ujTerv.tervAzonosito !== t.terv.tervAzonosito);
    assert.equal(k.commitok(), elotte);
  } finally {
    k.takarit();
  }
});

test('KOTEG-GEP gép-alany terv-azonosító NÉLKÜL a végrehajtón nem jut át; szerkesztő szerep sem', { skip: TEST_STORE_SKIP }, async () => {
  const gep = kornyezet(alany('machine'));
  try {
    const fej = (await gep.store.head()).oid;
    const v = await kotegesAlkalmaz(gep.f, { fajta: 'archivalas', lapok: [A], horgony: fej });
    assert.equal(!v.ok && v.hiba, 'nem_tamogatott');
    assert.equal((await gep.store.head()).oid, fej);
  } finally {
    gep.takarit();
  }
  const sz = kornyezet(alany('human', 'szerkeszto'));
  try {
    const fej = (await sz.store.head()).oid;
    const v = await kotegesAlkalmaz(sz.f, { fajta: 'lathatova', lapok: [A], horgony: fej });
    assert.equal(!v.ok && v.hiba, 'nincs_jogosultsag');
  } finally {
    sz.takarit();
  }
});

test('KOTEG-ARG az út-lista őre: üres, plafon fölött, glob, ismétlés, cikk — nevesítve', () => {
  assert.match(kotegUtakHibaja([]) ?? '', /nem üres/);
  assert.match(kotegUtakHibaja('x') ?? '', /nem üres/);
  assert.match(kotegUtakHibaja(Array.from({ length: KOTEG_PLAFON + 1 }, (_, i) => `a/${i}`)) ?? '', /Legfeljebb/);
  assert.match(kotegUtakHibaja(['megoldasok/*']) ?? '', /Glob/);
  assert.match(kotegUtakHibaja([A, `/${A}/`]) ?? '', /kétszer/);
  assert.match(kotegUtakHibaja(['articles/x']) ?? '', /LAPOKRA/);
  assert.equal(kotegUtakHibaja([A, B]), null);
});

// `next-step-server-hint` 2.1: the batch's applied result carries the offer like the single one.
for (const offers of ['on', 'off', 'failed'] as const) {
  const title = {
    on: 'the applied batch carries the next-step offer, its plan does not',
    off: 'with the offers switched off the applied batch has no such field',
    failed: 'a confirmed batch that fails carries no offer',
  }[offers];
  test(`KOTEG-OFFER ${title}`, { skip: TEST_STORE_SKIP }, async () => {
    const k = kornyezet(offers === 'failed' ? alany('human', 'szerkeszto') : alany());
    // With the offers on, the batch is given a step reader, as the action does.
    const computed = { step: { id: 'menu', key: 'menu' }, then: null, optOut: 'o' };
    const readStep = offers === 'on' ? async () => computed : undefined;
    try {
      if (offers === 'off') {
        const bytes = new TextEncoder().encode('next-step-offers: off\n');
        await k.store.commit([{ op: 'put', path: NEXT_STEP_OFFERS_SETTING.storagePath, bytes }], { message: 'switch off' });
      }
      const planned = await kotegesMuvelet(k.f, { fajta: 'visszavonas', utak: [A, B] }, undefined);
      assert.equal(planned.fazis, 'terv', JSON.stringify(planned));
      if (planned.fazis !== 'terv') return;
      assert.equal('nextStepOffer' in planned, false);
      const applied = await kotegesMuvelet(k.f, { fajta: 'visszavonas', utak: [A, B] }, planned.terv.tervAzonosito, 'hu', readStep);
      assert.equal(applied.fazis, offers === 'failed' ? 'hiba' : 'alkalmazva', JSON.stringify(applied));
      assert.deepEqual(
        'nextStepOffer' in applied ? applied.nextStepOffer : undefined,
        offers === 'on' ? { rule: resolveCopy('mcp.next.step.offerAfterChange', null, 'hu'), ...computed } : undefined,
      );
    } finally {
      k.takarit();
    }
  });
}
