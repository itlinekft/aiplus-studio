import assert from 'node:assert/strict';
import { test } from 'node:test';

import { ContentStoreConflictError, type ContentStore, type ContentWrite } from '../content-store/contract.ts';
import { createMemoryAuditBackend } from '../studio/audit/index.ts';
import type { EditorRole, Subject } from '../studio/types.ts';
import { hatraPerc, inditasValaszKi, munkaValaszKi } from './mcp.ts';
import { atmenet, atmenetEngedett, munkaJson, munkaKulcs, munkaOlvas, ujMunka, ujMunkaId, type DesignMunka } from './munka.ts';
import {
  MUTATO_KULCS,
  designElesitesKeres,
  designElvetesKeres,
  designMunkaIndit,
  designMunkaOlvas,
  designMunkak,
  elesitesTervAzonosito,
  elvetesTervAzonosito,
  type MunkaInditoFuggosegek,
} from './tar.ts';

// SELFTEST — `design-onallo` D4, D5, D7: the closed record, the start's refusals in order, and the one trap:
// a MACHINE-origin subject never requests the go-live, whatever its role and whatever plan id it holds.

function memoriaTar() {
  const fajlok = new Map<string, Uint8Array>();
  const valtozott = new Map<string, number>();
  let fej = 0;
  const alkalmaz = (writes: readonly ContentWrite[]) => {
    fej += 1;
    for (const w of writes) {
      if (w.op === 'put') fajlok.set(w.path, w.bytes);
      else fajlok.delete(w.path);
      valtozott.set(w.path, fej);
    }
    return { oid: String(fej) };
  };
  const store: ContentStore = {
    async read(path) {
      const bytes = fajlok.get(path);
      return bytes ? { bytes, version: { oid: String(fej) } } : null;
    },
    async list(prefix) {
      return [...fajlok.keys()].filter((k) => k.startsWith(prefix)).sort();
    },
    async head() {
      return { oid: String(fej) };
    },
    async commit(writes, o) {
      if (o.expectedVersion) {
        const horgony = Number(o.expectedVersion.oid);
        const utkozo = writes.map((w) => w.path).filter((p) => (valtozott.get(p) ?? -1) > horgony);
        if (utkozo.length > 0) throw new ContentStoreConflictError(utkozo);
      }
      return alkalmaz(writes);
    },
  };
  const ir = (path: string, szoveg: string) => alkalmaz([{ op: 'put', path, bytes: new TextEncoder().encode(szoveg) }]);
  const json = (path: string) => {
    const b = fajlok.get(path);
    return b ? JSON.parse(new TextDecoder().decode(b)) : null;
  };
  return { store, ir, json, fajlok };
}

const alany = (origin: Subject['origin'], role: EditorRole = 'admin'): Subject => ({
  origin,
  editor: { id: `${origin}-${role}`, kind: 'human', email: 'x@pelda.hu', displayName: 'X', role, status: 'active', tokenVersion: 1, secrets: [] },
});

const MOST = new Date('2026-11-06T10:00:00.000Z');
let szamlalo = 0;
function fuggosegek(store: ContentStore, felul: Partial<MunkaInditoFuggosegek> = {}): MunkaInditoFuggosegek {
  return {
    store,
    subject: alany('machine', 'szerkeszto'),
    audit: { backend: createMemoryAuditBackend() },
    most: () => MOST,
    elemez: async () => ({ itelet: 'epitheto' }),
    veletlen: () => (szamlalo++).toString(16).padStart(6, '0'),
    ...felul,
  };
}

function tarVerzioval() {
  const t = memoriaTar();
  t.ir('design/v1/manifest.json', '{}');
  t.ir('design/v2/manifest.json', '{}');
  return t;
}

test('DM-01 the record: the id, the closed reader, the transition table', () => {
  const id = ujMunkaId(MOST, () => 'AB12cd99');
  assert.equal(id, 'dm-20261106-ab12cd');
  const m = ujMunka({ id, verzio: 2, kerte: 'e1', most: MOST });
  assert.deepEqual(munkaOlvas(id, JSON.parse(munkaJson(m))), m);
  assert.equal(munkaOlvas(id, { ...m, extra: 1 }), null, 'an unknown field');
  assert.equal(munkaOlvas(id, { ...m, allapot: 'kesz' }), null, 'an unknown state');
  assert.equal(munkaOlvas('dm-20261106-000000', m), null, 'the id must match the file');
  assert.equal(munkaOlvas(id, { ...m, hiba: { kod: 'valami' } }), null, 'an error is a known code, never free text');
  assert.equal(munkaOlvas(id, { ...m, elonezet: 'http://x' }), null, 'a preview is https');
  assert.ok(atmenetEngedett('fut', 'javit') && atmenetEngedett('elonezeten', 'elesites-kerve') && !atmenetEngedett('varakozik', 'elesitve'));
  const f = atmenet(m, 'fut', new Date('2026-11-06T10:05:00.000Z'), { futas: 'teszt-2026' });
  assert.deepEqual([f.allapot, f.futas, f.lepesek.length, f.frissitve], ['fut', 'teszt-2026', 2, '2026-11-06T10:05:00.000Z']);
  assert.throws(() => atmenet(m, 'elesitve', MOST), /not an allowed move/);
});

test('DM-02 start: the newest version by default, the record and the pointer in one commit; the answer names the ETA', async () => {
  const t = tarVerzioval();
  const v = await designMunkaIndit(fuggosegek(t.store), {});
  assert.ok(v.ok);
  assert.equal(v.munka.verzio, 2);
  assert.equal(v.munka.allapot, 'varakozik');
  assert.equal(t.json(munkaKulcs(v.munka.id)).allapot, 'varakozik');
  assert.deepEqual(t.json(MUTATO_KULCS), { id: v.munka.id });
  const ki = inditasValaszKi(v.munka, 'https://x-studio.pelda.hu');
  assert.deepEqual(ki.eta, { minPerc: 6, maxPerc: 15, alap: (ki.eta as { alap: string }).alap });
  assert.equal(ki.studioUrl, 'https://x-studio.pelda.hu/studio?tab=indulas&mod=agent');
  assert.match(String(ki.nextStep), /munkás veszi fel/);
});

test('DM-03 start refusals, in order, each writing nothing: no version, a busy job, a non-buildable design, no analysis; no job cap', async () => {
  const ures = memoriaTar();
  assert.equal(((await designMunkaIndit(fuggosegek(ures.store), {})) as { error: string }).error, 'no_such_version');
  const t = tarVerzioval();
  assert.equal(((await designMunkaIndit(fuggosegek(t.store), { version: 9 })) as { error: string }).error, 'no_such_version');

  const elso = await designMunkaIndit(fuggosegek(t.store), {});
  assert.ok(elso.ok);
  const meret = t.fajlok.size;
  const masodik = await designMunkaIndit(fuggosegek(t.store), {});
  assert.equal((masodik as { error: string }).error, 'job_running');
  assert.equal((masodik as { munka: { id: string } }).munka.id, elso.munka.id);
  assert.equal(t.fajlok.size, meret, 'nothing written');

  // no job cap any more (owner 2026-11-07): five finished jobs in the last 30 days do not stop a new one
  const k = memoriaTar();
  k.ir('design/v1/manifest.json', '{}');
  for (const [i, nap] of [1, 3, 5, 10, 20].entries()) {
    const id = `dm-2026110${i}-00000${i}`;
    const m = { ...ujMunka({ id, verzio: 1, kerte: 'e', most: new Date(MOST.getTime() - nap * 86400_000) }), allapot: 'hiba' as const, hiba: { kod: 'kapu_piros' as const } };
    k.ir(munkaKulcs(id), munkaJson(m));
  }
  const nincsKeret = await designMunkaIndit(fuggosegek(k.store), {});
  assert.equal((nincsKeret as { error?: string }).error, undefined, JSON.stringify(nincsKeret));

  const n = tarVerzioval();
  assert.equal(((await designMunkaIndit(fuggosegek(n.store, { elemez: async () => ({ itelet: 'kritikus' }) }), {})) as { error: string }).error, 'design_not_buildable');
  const nc = await designMunkaIndit(fuggosegek(n.store, { elemez: async () => ({ ok: false, error: 'not_configured', message: 'Nincs.', nextStep: 'Szólj.' }) }), {});
  assert.deepEqual([(nc as { error: string }).error, (nc as { nextStep: string }).nextStep], ['not_configured', 'Szólj.']);
  assert.equal([...n.fajlok.keys()].filter((p) => p.startsWith('design/munkak/')).length, 0);
});

test('DM-04 start: a reader cannot start; two starts racing on the same anchor — the second conflicts on the pointer', async () => {
  const t = tarVerzioval();
  assert.equal(((await designMunkaIndit(fuggosegek(t.store, { subject: alany('machine', 'olvaso') }), {})) as { error: string }).error, 'nincs_jogosultsag');
  // the race: both read the same head; the stub analysis lets the other commit in between
  let masik: Promise<unknown> | null = null;
  const lassu = fuggosegek(t.store, {
    elemez: async () => {
      masik ??= designMunkaIndit(fuggosegek(t.store), {});
      await masik;
      return { itelet: 'epitheto' };
    },
  });
  const v = await designMunkaIndit(lassu, {});
  assert.equal((v as { error: string }).error, 'konfliktus');
  assert.equal((await designMunkak(t.store)).length, 1);
});

test('DM-05 read: the newest by default; a bad id and an unknown id are named; a foreign file in the folder is ignored', async () => {
  const t = tarVerzioval();
  assert.equal(((await designMunkaOlvas({ store: t.store })) as { error: string }).error, 'no_job');
  const a = ujMunka({ id: 'dm-20261101-aaaaaa', verzio: 1, kerte: 'e', most: new Date('2026-11-01T00:00:00Z') });
  const b = ujMunka({ id: 'dm-20261105-bbbbbb', verzio: 2, kerte: 'e', most: new Date('2026-11-05T00:00:00Z') });
  t.ir(munkaKulcs(a.id), munkaJson(a));
  t.ir(munkaKulcs(b.id), munkaJson(b));
  t.ir('design/munkak/jegyzet.json', '{}');
  t.ir(MUTATO_KULCS, '{"id":"x"}');
  const v = await designMunkaOlvas({ store: t.store });
  assert.ok(v.ok && v.munka.id === b.id);
  assert.equal(((await designMunkaOlvas({ store: t.store }, { id: 'rossz' })) as { error: string }).error, 'ervenytelen_id');
  assert.equal(((await designMunkaOlvas({ store: t.store }, { id: 'dm-20261106-cccccc' })) as { error: string }).error, 'not_found');
});

function elonezetes(t: ReturnType<typeof memoriaTar>): DesignMunka {
  let m = ujMunka({ id: 'dm-20261106-eeeeee', verzio: 2, kerte: 'e', most: MOST });
  m = atmenet(m, 'fut', MOST, { futas: 'teszt-1' });
  m = atmenet(m, 'elonezeten', MOST, {
    elonezet: 'https://minta-studio.pelda.hu/',
    atvetel: { lapok: 1, szovegek: 3, seo: 1, beallitas: 0, nemAtvitt: [{ lap: 'landing.hu.json', blokk: 'gyik', mezo: 'title', fajta: 'szoveg', eleje: 'Kérdések' }] },
  });
  t.ir(munkaKulcs(m.id), munkaJson(m));
  return m;
}

test('DM-06 the go-live: the plan for anybody; a MACHINE with the plan id gets szemely_teszi_elesre and nothing changes', async () => {
  const t = memoriaTar();
  const m = elonezetes(t);
  const f = fuggosegek(t.store);
  const terv = await designElesitesKeres(f, {}, 'https://minta-studio.pelda.hu');
  assert.ok(terv.ok && terv.fazis === 'terv');
  assert.equal(terv.terv.nemAtvitt, 1);
  assert.equal(terv.studioUrl, 'https://minta-studio.pelda.hu/studio?tab=indulas&mod=agent');
  for (const role of ['admin', 'publikalo'] as const) {
    const v = await designElesitesKeres({ ...f, subject: alany('machine', role) }, { tervAzonosito: terv.terv.tervAzonosito }, 'https://minta-studio.pelda.hu');
    assert.equal((v as { error: string }).error, 'szemely_teszi_elesre');
    assert.equal((v as { studioUrl: string }).studioUrl, 'https://minta-studio.pelda.hu/studio?tab=indulas&mod=agent');
  }
  assert.equal(t.json(munkaKulcs(m.id)).allapot, 'elonezeten');
});

test('DM-07 the go-live: a human publisher confirms the shown plan → elesites-kerve; a stale plan and an editor without publish are refused', async () => {
  const t = memoriaTar();
  const m = elonezetes(t);
  const ember = fuggosegek(t.store, { subject: alany('human', 'szerkeszto') });
  assert.equal(((await designElesitesKeres(ember, { tervAzonosito: elesitesTervAzonosito(m) }, '')) as { error: string }).error, 'nincs_jogosultsag');
  const pub = fuggosegek(t.store, { subject: alany('human', 'publikalo') });
  assert.equal(((await designElesitesKeres(pub, { tervAzonosito: 'regi' }, '')) as { error: string }).error, 'terv_elavult');
  const v = await designElesitesKeres(pub, { tervAzonosito: elesitesTervAzonosito(m) }, '');
  assert.ok(v.ok && v.fazis === 'kerve');
  const tarolt = t.json(munkaKulcs(m.id));
  assert.equal(tarolt.allapot, 'elesites-kerve');
  assert.deepEqual(tarolt.elesites, { kerte: 'human-publikalo', kerve: MOST.toISOString() });
  // a second confirm: the job is no longer on the preview
  assert.equal(((await designElesitesKeres(pub, { tervAzonosito: elesitesTervAzonosito(m) }, '')) as { error: string }).error, 'nincs_elonezeten');
});

test('DM-08 get_design_job answers: waiting minutes and the 30-minute warning, the ETA left, the plan on a preview, the error sentence', () => {
  const m = ujMunka({ id: 'dm-20261106-111111', verzio: 1, kerte: 'e', most: MOST });
  const korai = munkaValaszKi(m, 'https://s.pelda.hu', new Date(MOST.getTime() + 5 * 60_000));
  assert.equal(korai.varakozikPerce, 5);
  assert.match(String(korai.nextStep), /sorban áll/);
  assert.match(String(munkaValaszKi(m, 'https://s.pelda.hu', new Date(MOST.getTime() + 40 * 60_000)).nextStep), /40 perce sorban áll/);
  const fut = atmenet(m, 'fut', MOST);
  assert.deepEqual(hatraPerc(fut, new Date(MOST.getTime() + 5 * 60_000)), { min: 1, max: 10 });
  assert.deepEqual(hatraPerc(fut, new Date(MOST.getTime() + 30 * 60_000)), { min: 0, max: 5 });
  const t = memoriaTar();
  const e = munkaValaszKi(elonezetes(t), 'https://s.pelda.hu', MOST);
  assert.ok(e.elesitesTerv);
  assert.match(String(e.nextStep), /Élesítem az új kinézetet.*Elvetem az új kinézetet.*MCP-n át sem az élesítés, sem az elvetés nem indítható/);
  assert.ok(e.elvetesTerv, 'the discard plan beside the go-live plan');
  const h = munkaValaszKi(atmenet(fut, 'hiba', MOST, { hiba: { kod: 'kapu_piros', leletek: 3 } }), 'https://s.pelda.hu', MOST);
  assert.equal((h.hiba as { leletek: number }).leletek, 3);
  assert.match(String(h.nextStep), /egy új munkában.*Új munkát csak a szerkesztő igenje után indíts/);
});

test('DM-09 the record: the discard moves — elonezeten → elvetes-kerve → elvetve | elonezeten | hiba (discard_stuck); elvetve is terminal; elvetes-kerve blocks a start, a stuck one does not', async () => {
  const t = memoriaTar();
  const m = elonezetes(t);
  assert.ok(atmenetEngedett('elonezeten', 'elvetes-kerve') && atmenetEngedett('elvetes-kerve', 'elvetve') && atmenetEngedett('elvetes-kerve', 'elonezeten'));
  // task 7.1: hiba only for a discard stuck off dev (the worker decides when); a refused one goes back to the preview
  assert.ok(atmenetEngedett('elvetes-kerve', 'hiba'));
  const elakadt = atmenet(atmenet(m, 'elvetes-kerve', MOST), 'hiba', MOST, { hiba: { kod: 'discard_stuck' } });
  assert.deepEqual(munkaOlvas(elakadt.id, JSON.parse(munkaJson(elakadt))), elakadt, 'the closed reader takes the new code');
  assert.ok(!atmenetEngedett('fut', 'elvetes-kerve') && !atmenetEngedett('elesites-kerve', 'elvetes-kerve'), 'only a preview is discarded');
  const v = atmenet(atmenet(m, 'elvetes-kerve', MOST), 'elvetve', MOST);
  assert.deepEqual(munkaOlvas(v.id, JSON.parse(munkaJson(v))), v, 'the closed reader takes the new states, no new field');
  for (const hova of ['varakozik', 'fut', 'elonezeten', 'elesitve', 'hiba', 'lecserelve'] as const) assert.ok(!atmenetEngedett('elvetve', hova), `elvetve → ${hova}`);
  // a pending discard is busy: a new install on dev before the reset would be reset away with it
  t.ir('design/v2/manifest.json', '{}');
  t.ir(munkaKulcs(m.id), munkaJson(atmenet(m, 'elvetes-kerve', MOST)));
  const start = await designMunkaIndit(fuggosegek(t.store), {});
  assert.equal((start as { error: string }).error, 'job_running');
  // a discarded job is not busy
  t.ir(munkaKulcs(m.id), munkaJson(v));
  assert.ok((await designMunkaIndit(fuggosegek(t.store), {})).ok);
  // a stuck discard is not busy either: the tenant may start a new job
  const t2 = memoriaTar();
  const m2 = elonezetes(t2);
  t2.ir('design/v2/manifest.json', '{}');
  t2.ir(munkaKulcs(m2.id), munkaJson(atmenet(atmenet(m2, 'elvetes-kerve', MOST), 'hiba', MOST, { hiba: { kod: 'discard_stuck' } })));
  assert.ok((await designMunkaIndit(fuggosegek(t2.store), {})).ok);
});

test('DM-10 the discard: the plan for anybody; a MACHINE with the plan id gets szemely_veti_el and nothing changes', async () => {
  const t = memoriaTar();
  const m = elonezetes(t);
  const f = fuggosegek(t.store);
  const terv = await designElvetesKeres(f, {}, 'https://minta-studio.pelda.hu');
  assert.ok(terv.ok && terv.fazis === 'terv');
  assert.equal(terv.terv.lepesek.length, 4);
  assert.match(terv.terv.lepesek.join(' '), /élő oldal és a publikált tartalom nem változik/);
  assert.equal(terv.studioUrl, 'https://minta-studio.pelda.hu/studio?tab=indulas&mod=agent');
  for (const role of ['admin', 'publikalo'] as const) {
    const v = await designElvetesKeres({ ...f, subject: alany('machine', role) }, { tervAzonosito: terv.terv.tervAzonosito }, 'https://minta-studio.pelda.hu');
    assert.equal((v as { error: string }).error, 'szemely_veti_el');
    assert.equal((v as { studioUrl: string }).studioUrl, 'https://minta-studio.pelda.hu/studio?tab=indulas&mod=agent');
  }
  assert.equal(t.json(munkaKulcs(m.id)).allapot, 'elonezeten');
});

test('DM-11 the discard: a human publisher confirms → elvetes-kerve; a go-live plan id, a stale plan and an editor without publish are refused', async () => {
  const t = memoriaTar();
  const m = elonezetes(t);
  assert.notEqual(elvetesTervAzonosito(m), elesitesTervAzonosito(m), 'the purpose tag');
  const ember = fuggosegek(t.store, { subject: alany('human', 'szerkeszto') });
  assert.equal(((await designElvetesKeres(ember, { tervAzonosito: elvetesTervAzonosito(m) }, '')) as { error: string }).error, 'nincs_jogosultsag');
  const pub = fuggosegek(t.store, { subject: alany('human', 'publikalo') });
  assert.equal(((await designElvetesKeres(pub, { tervAzonosito: elesitesTervAzonosito(m) }, '')) as { error: string }).error, 'terv_elavult', 'a go-live plan id never confirms a discard');
  assert.equal(((await designElesitesKeres(pub, { tervAzonosito: elvetesTervAzonosito(m) }, '')) as { error: string }).error, 'terv_elavult', 'nor the other way round');
  assert.equal(t.json(munkaKulcs(m.id)).allapot, 'elonezeten');
  const v = await designElvetesKeres(pub, { tervAzonosito: elvetesTervAzonosito(m) }, '');
  assert.ok(v.ok && v.fazis === 'kerve');
  const tarolt = t.json(munkaKulcs(m.id));
  assert.equal(tarolt.allapot, 'elvetes-kerve');
  assert.equal(tarolt.elesites, null, 'no go-live recorded');
  assert.equal(((await designElvetesKeres(pub, { tervAzonosito: elvetesTervAzonosito(m) }, '')) as { error: string }).error, 'nincs_elonezeten');
  // the go-live of a job whose discard is pending is refused too
  assert.equal(((await designElesitesKeres(pub, {}, '')) as { error: string }).error, 'nincs_elonezeten');
});

test('DM-13 a refused discard: back on the preview with the note; the answer says it; a new request clears the note', async () => {
  const t = memoriaTar();
  const m = elonezetes(t);
  const vissza = atmenet(atmenet(m, 'elvetes-kerve', MOST), 'elonezeten', MOST, { hiba: { kod: 'elvetes_bukott' } });
  t.ir(munkaKulcs(m.id), munkaJson(vissza));
  const a = munkaValaszKi(vissza, 'https://s.pelda.hu', MOST);
  assert.match(String(a.nextStep), /^Az új kinézet elvetése nem sikerült.*újra kérheted.*Az előnézet kész/);
  assert.ok(a.elvetesTerv && a.elesitesTerv, 'both choices stay open');
  const pub = fuggosegek(t.store, { subject: alany('human', 'publikalo') });
  const v = await designElvetesKeres(pub, { tervAzonosito: elvetesTervAzonosito(vissza) }, '');
  assert.ok(v.ok && v.fazis === 'kerve');
  assert.equal(t.json(munkaKulcs(m.id)).hiba, null);
  // the go-live clears the note too
  t.ir(munkaKulcs(m.id), munkaJson(vissza));
  const g = await designElesitesKeres(pub, { tervAzonosito: elesitesTervAzonosito(vissza) }, '');
  assert.ok(g.ok && g.fazis === 'kerve');
  assert.equal(t.json(munkaKulcs(m.id)).hiba, null);
});

test('DM-13b a discard the guard refused: no discard plan, no retry offered, the request refused; the sentence says what blocks', async () => {
  const t = memoriaTar();
  const m = elonezetes(t);
  const blocked = atmenet(atmenet(m, 'elvetes-kerve', MOST), 'elonezeten', MOST, { hiba: { kod: 'elvetes_bukott', leletek: 2 } });
  t.ir(munkaKulcs(m.id), munkaJson(blocked));
  const a = munkaValaszKi(blocked, 'https://s.pelda.hu', MOST) as { nextStep: string; hiba: { message: string; nextStep: string }; elvetesTerv?: unknown; elesitesTerv?: unknown };
  assert.equal(a.elvetesTerv, undefined);
  assert.ok(a.elesitesTerv, 'the go-live stays open');
  assert.match(a.hiba.message, /nem tud biztonságosan/);
  assert.match(a.hiba.nextStep, /újrakérése most nem segít/);
  assert.match(a.hiba.nextStep, /minden kimegy, ami az előnézeten van/);
  assert.match(a.nextStep, /újrakérése most nem segít/);
  assert.doesNotMatch(a.nextStep, /újra kérheted|Elvetem az új kinézetet/);
  const pub = fuggosegek(t.store, { subject: alany('human', 'publikalo') });
  const v = await designElvetesKeres(pub, { tervAzonosito: elvetesTervAzonosito(blocked) }, '');
  assert.equal(v.ok, false);
  assert.match((v as { message: string }).message, /nem tud biztonságosan/);
  assert.equal(t.json(munkaKulcs(m.id)).allapot, 'elonezeten', 'nothing written');
});

test('DM-12 get_design_job on the discard states: the sentences, no plan, the live site unchanged', () => {
  const t = memoriaTar();
  const k = atmenet(elonezetes(t), 'elvetes-kerve', MOST);
  const a = munkaValaszKi(k, 'https://s.pelda.hu', MOST);
  assert.equal(a.elvetesTerv, undefined);
  assert.match(String(a.nextStep), /elvetést.*élő oldal nem változik/);
  const v = munkaValaszKi(atmenet(k, 'elvetve', MOST), 'https://s.pelda.hu', MOST);
  assert.match(String(v.allapotSzoveg), /Elvetve/);
  assert.match(String(v.nextStep), /start_design_job/);
});

test('DM-14 the discard is refused while a sibling job is queued or running: it would install onto dev beside the reset', async () => {
  const t = memoriaTar();
  const m = elonezetes(t);
  const masik = ujMunka({ id: 'dm-20261106-abcdef', verzio: 2, kerte: 'e', most: MOST });
  t.ir(munkaKulcs(masik.id), munkaJson(masik));
  const pub = fuggosegek(t.store, { subject: alany('human', 'publikalo') });
  const v = await designElvetesKeres(pub, { id: m.id }, '');
  assert.equal((v as { error: string }).error, 'job_running');
  assert.equal((v as { munka: { id: string } }).munka.id, masik.id);
  assert.equal(t.json(munkaKulcs(m.id)).allapot, 'elonezeten');
});

test('DM-15 a site still being built (no carry-over): no discard plan, no button sentence, the request refused with the way out', async () => {
  const t = memoriaTar();
  const m = { ...elonezetes(t), atvetel: null };
  t.ir(munkaKulcs(m.id), munkaJson(m));
  const a = munkaValaszKi(m, 'https://s.pelda.hu', MOST);
  assert.equal(a.elvetesTerv, undefined);
  assert.doesNotMatch(String(a.nextStep), /Elvetem/);
  const pub = fuggosegek(t.store, { subject: alany('human', 'publikalo') });
  const v = await designElvetesKeres(pub, {}, '');
  assert.equal((v as { error: string }).error, 'nincs_elonezeten');
  assert.match((v as { nextStep: string }).nextStep, /új munkát/);
});
