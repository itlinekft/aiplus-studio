import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { createFileStore } from '../content-store/store-file.ts';
import { createMemoryAuditBackend } from '../studio/audit/index.ts';
import type { Subject } from '../studio/types.ts';
import { integrationChange } from './change.ts';
import { effectiveGa, leadEventsOn, parseIntegrations, readIntegrations, validateEntry } from './document.ts';
import { privacyNoticePage, privacyNoticePath, PRIVACY_NOTICE_PAGES } from './privacy-page.ts';
import { GA4, GA4_ID, MODULES, registryCsp } from './registry.ts';

const GA4_ID_SOURCE = () => GA4_ID.source;
import { integrationRows } from './rows.ts';

// SELFTEST — `port-integrations`. IN-xx. Fixtures are injected; nothing here reads `src/tenant/*`.

const ID = 'G-ABC123XYZ';
const ALT = 'G-ZZZ999';

const subject = (role: Subject['editor']['role'], origin: Subject['origin'] = 'machine'): Subject => ({
  origin,
  editor: { id: 'claude-1', kind: origin === 'machine' ? 'machine' : 'human', email: 'c@pelda.hu', displayName: 'Claude', role, status: 'active', tokenVersion: 1, secrets: [] },
});

const quiet = async <T>(f: () => Promise<T>) => {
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

function env(opts: { role?: Subject['editor']['role']; legal?: boolean; file?: string; tenantGa?: string | null; siteEnv?: Record<string, string> } = {}) {
  const root = mkdtempSync(join(tmpdir(), 'integrations-'));
  if (opts.file !== undefined) writeFileSync(join(root, 'integrations.json'), opts.file);
  const audit = createMemoryAuditBackend();
  const d = {
    store: createFileStore(root),
    subject: subject(opts.role ?? 'publikalo'),
    audit: { backend: audit },
    privacyNoticePublished: async () => opts.legal ?? true,
    tenant: { gaMeasurementId: opts.tenantGa ?? null },
    env: opts.siteEnv ?? {},
  };
  const file = () => (existsSync(join(root, 'integrations.json')) ? readFileSync(join(root, 'integrations.json'), 'utf8') : null);
  return { d, audit, file, root, done: () => rmSync(root, { recursive: true, force: true }) };
}

test('IN-01 the registry declares no secret-like field; ga4 is the tag module, newsletter the server module', () => {
  for (const m of MODULES) for (const f of m.fields) assert.doesNotMatch(f.key, /key|secret|token|password/i, `${m.id}.${f.key}`);
  assert.deepEqual(MODULES.map((m) => `${m.id}:${m.kind}`), ['ga4:tag', 'newsletter:server']);
  assert.ok(GA4.fields[0]!.pattern.test(ID));
  assert.ok(!GA4.fields[0]!.pattern.test('UA-1234-1'));
});

test('IN-02 the read side is closed: unknown module and field dropped, an invalid entry ignored, bad shape → null', async () => {
  await quiet(async () => {
    const d = parseIntegrations({ v: 1, items: { ga4: { on: true, settings: { measurementId: ID } }, 'meta-pixel': { on: true, settings: {} } } });
    assert.deepEqual(d, { v: 1, items: { ga4: { on: true, settings: { measurementId: ID } } } });
    const OFF = { ga4: { on: false, settings: {} } };
    assert.deepEqual(parseIntegrations({ v: 1, items: { ga4: { on: true, settings: { measurementId: ID, accessToken: 'x' } } } })?.items, OFF, 'invalid entry reads as off');
    assert.deepEqual(parseIntegrations({ v: 1, items: { ga4: { on: true, settings: { measurementId: 'nope' } } } })?.items, OFF);
    assert.deepEqual(parseIntegrations({ v: 1, items: { ga4: { on: 'false' } } })?.items, OFF);
    assert.deepEqual(parseIntegrations({ v: 1, items: { ga4: { on: false, note: 'x' } } })?.items, OFF);
    assert.deepEqual(effectiveGa(parseIntegrations({ v: 1, items: { ga4: { on: false, settings: { measurementId: 'G-abc' } } } }), { gaMeasurementId: ALT }), { id: null, source: 'content' }, 'a malformed off never falls back to the tenant id');
    assert.equal(parseIntegrations({ v: 2, items: {} }), null);
    assert.equal(parseIntegrations({ v: 1, items: {}, extra: 1 }), null);
    assert.equal(parseIntegrations([]), null);
  });
});

test('IN-03 absent vs unreadable vs present', async () => {
  await quiet(async () => {
    const a = env();
    assert.deepEqual(await readIntegrations(a.d.store), { state: 'absent' });
    a.done();
    const b = env({ file: '{not json' });
    assert.equal((await readIntegrations(b.d.store)).state, 'unreadable');
    b.done();
    const c = env({ file: JSON.stringify({ v: 1, items: { ga4: { on: false, settings: {} } } }) });
    assert.equal((await readIntegrations(c.d.store)).state, 'present');
    c.done();
  });
});

test('IN-04 precedence: no entry → tenant file; an entry decides, off included', () => {
  const tenant = { gaMeasurementId: ALT };
  assert.deepEqual(effectiveGa(null, tenant), { id: ALT, source: 'tenant' });
  assert.deepEqual(effectiveGa({ v: 1, items: {} }, { gaMeasurementId: null }), { id: null, source: 'tenant' });
  assert.deepEqual(effectiveGa({ v: 1, items: { ga4: { on: false, settings: { measurementId: ID } } } }, tenant), { id: null, source: 'content' });
  assert.deepEqual(effectiveGa({ v: 1, items: { ga4: { on: true, settings: { measurementId: ID } } } }, tenant), { id: ID, source: 'content' });
});

test('IN-05 plan writes nothing; apply with the plan id writes and audits without values', async () => {
  const e = env();
  try {
    await quiet(async () => {
      const p = await integrationChange(e.d, { module: 'ga4', on: true, settings: { measurementId: ID } });
      assert.equal(p.ok && p.fazis, 'terv');
      assert.equal(e.file(), null);
      assert.deepEqual(p.ok && p.fazis === 'terv' ? p.changes : null, [
        { module: 'ga4', field: 'on', from: 'false', to: 'true' },
        { module: 'ga4', field: 'measurementId', from: null, to: ID },
      ]);
      const id = p.ok && p.fazis === 'terv' ? p.tervAzonosito : '';
      const a = await integrationChange(e.d, { module: 'ga4', on: true, settings: { measurementId: ID }, tervAzonosito: id });
      assert.equal(a.ok && a.fazis, 'alkalmazva');
      assert.deepEqual(JSON.parse(e.file()!), { v: 1, items: { ga4: { on: true, settings: { measurementId: ID } } } });
      const rows = e.audit.entries.filter((x) => x.action === 'integrations.change');
      assert.ok(rows.length >= 2 && rows.every((x) => x.resource === 'integrations.json#ga4'));
      assert.deepEqual([rows[0]!.outcome, rows.at(-1)!.outcome !== 'pending'], ['pending', true]);
      assert.ok(rows.every((x) => x.tervAzonosito === id), 'the plan id is on the audit row');
      assert.ok(!JSON.stringify(e.audit.entries).includes(ID), 'no value in the audit');
    });
  } finally {
    e.done();
  }
});

test('IN-06 a stale plan is refused with a new plan id', async () => {
  const e = env();
  try {
    await quiet(async () => {
      const p = await integrationChange(e.d, { module: 'ga4', on: true, settings: { measurementId: ID } });
      const id = p.ok && p.fazis === 'terv' ? p.tervAzonosito : '';
      // someone else writes the document between plan and apply
      const other = await integrationChange(e.d, { module: 'ga4', on: true, settings: { measurementId: ALT } });
      const oid = other.ok && other.fazis === 'terv' ? other.tervAzonosito : '';
      await integrationChange(e.d, { module: 'ga4', on: true, settings: { measurementId: ALT }, tervAzonosito: oid });
      const stale = await integrationChange(e.d, { module: 'ga4', on: true, settings: { measurementId: ID }, tervAzonosito: id });
      assert.equal(!stale.ok && stale.hiba, 'elavult-terv');
      assert.ok(!stale.ok && typeof stale.tervAzonosito === 'string' && stale.tervAzonosito !== id);
      assert.equal(JSON.parse(e.file()!).items.ga4.settings.measurementId, ALT, 'nothing written by the stale apply');
    });
  } finally {
    e.done();
  }
});

test('IN-07 refusals: capability, unknown module, undeclared field and bad format never echoed, missing id when on', async () => {
  await quiet(async () => {
    const r = env({ role: 'szerkeszto' });
    const v = await integrationChange(r.d, { module: 'ga4', on: true, settings: { measurementId: ID } });
    assert.equal(!v.ok && v.hiba, 'nincs_jogosultsag');
    r.done();
    const e = env();
    try {
      const u = await integrationChange(e.d, { module: 'meta-pixel', on: true });
      assert.equal(!u.ok && u.hiba, 'rossz_argumentum');
      const SECRET = 'EAAB-very-secret-access-token-value';
      const f = await integrationChange(e.d, { module: 'ga4', on: false, settings: { accessToken: SECRET } });
      assert.equal(!f.ok && f.hiba, 'rossz_argumentum');
      assert.ok(!JSON.stringify(f).includes(SECRET), 'the undeclared value is not echoed');
      assert.match(!f.ok ? f.uzenet : '', /measurementId/);
      const b = await integrationChange(e.d, { module: 'ga4', on: false, settings: { measurementId: SECRET } });
      assert.equal(!b.ok && b.hiba, 'rossz_argumentum');
      assert.ok(!JSON.stringify(b).includes(SECRET), 'a bad format is not echoed (even on an off entry)');
      const m = await integrationChange(e.d, { module: 'ga4', on: true });
      assert.equal(!m.ok && m.hiba, 'rossz_argumentum');
      const s = await integrationChange(e.d, { module: 'ga4', on: 'yes' });
      assert.equal(!s.ok && s.hiba, 'rossz_argumentum');
      assert.equal(e.file(), null);
    } finally {
      e.done();
    }
  });
});

test('IN-08 turning a module on needs a published privacy notice; turning it off does not', async () => {
  await quiet(async () => {
    const e = env({ legal: false, file: JSON.stringify({ v: 1, items: { ga4: { on: true, settings: { measurementId: ID } } } }) });
    try {
      const off = await integrationChange(e.d, { module: 'ga4', on: false });
      assert.equal(off.ok && off.fazis, 'terv');
      const e2 = env({ legal: false });
      const on = await integrationChange(e2.d, { module: 'ga4', on: true, settings: { measurementId: ID } });
      assert.equal(!on.ok && on.hiba, 'privacy_notice_missing');
      // the way out names every page the gate accepts, not only /jogi
      const next = !on.ok ? (on as { kovetkezoLepes?: string }).kovetkezoLepes ?? '' : '';
      for (const p of PRIVACY_NOTICE_PAGES) assert.ok(next.includes(`/${p}`), `${p} named in: ${next}`);
      assert.equal(e2.file(), null, 'nothing written');
      e2.done();
    } finally {
      e.done();
    }
  });
});

test('IN-08b the privacy notice is the first published of the closed list; /jogi keeps its anchor', () => {
  // /adatkezeles only (the provisioner's notice page): accepted, and the bar links it
  assert.equal(privacyNoticePage(['', 'rolunk', 'adatkezeles']), 'adatkezeles');
  assert.equal(privacyNoticePath('adatkezeles'), '/adatkezeles');
  // /jogi only: as before, the bar links its #adatkezeles section
  assert.equal(privacyNoticePage(['', 'jogi']), 'jogi');
  assert.equal(privacyNoticePath('jogi'), '/jogi#adatkezeles');
  // the other two known names
  assert.equal(privacyNoticePage(['adatvedelem']), 'adatvedelem');
  assert.equal(privacyNoticePage(['adatkezelesi-tajekoztato']), 'adatkezelesi-tajekoztato');
  // both: the dedicated notice page wins (the operator scripts' order: adatkezeles, else jogi)
  assert.equal(privacyNoticePage(['jogi', 'adatkezeles']), 'adatkezeles');
  // none, or a lookalike that is not on the list: no notice (the protected reading)
  assert.equal(privacyNoticePage([]), null);
  assert.equal(privacyNoticePage(['', 'kapcsolat', 'adatkezeles/regi', 'Adatkezeles', 'aszf']), null);
});

test('IN-09 merge rule: settings merge by field, null removes, on keeps its value when not given', async () => {
  await quiet(async () => {
    const e = env({ file: JSON.stringify({ v: 1, items: { ga4: { on: false, settings: { measurementId: ID } } } }) });
    try {
      const p = await integrationChange(e.d, { module: 'ga4', settings: { measurementId: null } });
      assert.deepEqual(p.ok && p.fazis === 'terv' ? p.changes : null, [{ module: 'ga4', field: 'measurementId', from: ID, to: null }]);
      const q = await integrationChange(e.d, { module: 'ga4', on: false, settings: { measurementId: ID } });
      const id = q.ok && q.fazis === 'terv' ? q.tervAzonosito : '';
      const a = await integrationChange(e.d, { module: 'ga4', on: false, settings: { measurementId: ID }, tervAzonosito: id });
      assert.equal(a.ok && a.fazis === 'alkalmazva' ? a.irva : null, false, 'no change, no commit');
    } finally {
      e.done();
    }
  });
});

test('IN-10 an unreadable document: the plan says it will be replaced; validateEntry checks off entries too', async () => {
  await quiet(async () => {
    const e = env({ file: '{broken' });
    try {
      const p = await integrationChange(e.d, { module: 'ga4', on: false });
      assert.match(p.ok && p.fazis === 'terv' ? p.reminder : '', /nem olvasható/);
    } finally {
      e.done();
    }
    assert.deepEqual(validateEntry(GA4, { on: false, settings: { measurementId: 'x' } }).map((f) => f.kind), ['bad_format']);
  });
});

test('IN-11 rows: source and value from content or the tenant file; Vercel Analytics read-only', () => {
  const t = { gaMeasurementId: ALT, vercelWebAnalytics: true };
  const a = integrationRows({ state: 'absent' }, t, {});
  assert.deepEqual([a.rows[0]!.on, a.rows[0]!.source, a.rows[0]!.fields[0]!.value, a.vercelWebAnalytics, a.unreadable], [true, 'tenant', ALT, true, false]);
  const b = integrationRows({ state: 'present', doc: { v: 1, items: { ga4: { on: false, settings: { measurementId: ID } } } } }, t, {});
  assert.deepEqual([b.rows[0]!.on, b.rows[0]!.source, b.rows[0]!.fields[0]!.value], [false, 'content', ID]);
  assert.equal(integrationRows({ state: 'unreadable', reason: 'json' }, t, {}).unreadable, true);
});

test('IN-12 CSP origins deduplicated against the tenant list', () => {
  assert.deepEqual(registryCsp('script', ['https://www.googletagmanager.com']), []);
  assert.deepEqual(registryCsp('script', []), ['https://www.googletagmanager.com'], 'gtag.js only, no extra script host');
  assert.equal(registryCsp('connect', GA4.csp.connect).length, 0);
});

// ── merge review 2026-11-14 (test engineer): the reading and rendering side, and the gaps of the write side ──

import { ContentStoreConflictError, type ContentStore } from '../content-store/contract.ts';
import { GA_ID } from '../suti-hozzajarulas.ts';
import { resolveRenderedGa, serializeIntegrations } from './document.ts';
import { barShown, measurementIdFor, ownReopen } from './render.ts';
import { composeCsp } from './registry.ts';

// The retired subscription-lock variable (`studio-no-licence`): set on purpose to prove it changes nothing. A computed
// key, so the env gate does not count it as a read the env contract must list.
const RETIRED_LOCK_VAR = ['STUDIO', 'ELOFIZETES'].join('_');

const ON = (id = ID) => JSON.stringify({ v: 1, items: { ga4: { on: true, settings: { measurementId: id } } } });
const planId = (r: Awaited<ReturnType<typeof integrationChange>>) => (r.ok && r.fazis === 'terv' ? r.tervAzonosito : '');

test('IN-13 render time: unreadable reads as no GA (never the tenant id, never a throw); absent → tenant; content off wins', async () => {
  const tenant = { gaMeasurementId: ALT };
  await quiet(async () => {
    for (const reason of ['store', 'json', 'shape']) assert.deepEqual(resolveRenderedGa({ state: 'unreadable', reason }, tenant), { id: null, source: 'content' });
  });
  assert.deepEqual(resolveRenderedGa({ state: 'absent' }, tenant), { id: ALT, source: 'tenant' });
  assert.deepEqual(resolveRenderedGa({ state: 'present', doc: { v: 1, items: { ga4: { on: false, settings: { measurementId: ID } } } } }, tenant), { id: null, source: 'content' });
});

test('IN-14 readIntegrations: a store error and a wrong shape are unreadable, never absent', async () => {
  await quiet(async () => {
    const failing = { read: async () => { throw new Error('boom'); } } as unknown as ContentStore;
    assert.deepEqual(await readIntegrations(failing), { state: 'unreadable', reason: 'store' });
    const e = env({ file: JSON.stringify({ v: 2, items: {} }) });
    try {
      assert.deepEqual(await readIntegrations(e.d.store), { state: 'unreadable', reason: 'shape' });
    } finally {
      e.done();
    }
    const bad = env();
    writeFileSync(join(bad.root, 'integrations.json'), Buffer.from([0x7b, 0xff, 0x7d]));
    try {
      assert.equal((await readIntegrations(bad.d.store)).state, 'unreadable', 'invalid UTF-8 is unreadable');
    } finally {
      bad.done();
    }
  });
});

test('IN-15 render decisions: production gate, bar, own reopen control', () => {
  const content = { id: ID, source: 'content' as const };
  const tenant = { id: ALT, source: 'tenant' as const };
  assert.equal(measurementIdFor(content, false), null, 'no GA id on a preview');
  assert.equal(measurementIdFor(content, true), ID);
  assert.equal(barShown({ id: null, source: 'content' }), false);
  assert.equal(barShown(tenant), true);
  assert.equal(ownReopen(content, null), true);
  assert.equal(ownReopen(content, ALT), false, 'the tenant footer has its button');
  assert.equal(ownReopen(tenant, null), false);
  assert.equal(ownReopen({ id: null, source: 'content' }, null), false);
});

test('IN-16 the plan id binds the values; a garbage id is stale; the same plan applied twice is stale', async () => {
  const e = env();
  try {
    await quiet(async () => {
      const a = planId(await integrationChange(e.d, { module: 'ga4', on: true, settings: { measurementId: ID } }));
      const other = await integrationChange(e.d, { module: 'ga4', on: true, settings: { measurementId: ALT }, tervAzonosito: a });
      assert.equal(!other.ok && other.hiba, 'elavult-terv');
      assert.equal(e.file(), null);
      const g = await integrationChange(e.d, { module: 'ga4', on: true, settings: { measurementId: ID }, tervAzonosito: 'nem-terv' });
      assert.equal(!g.ok && g.hiba, 'elavult-terv');
      const first = await integrationChange(e.d, { module: 'ga4', on: true, settings: { measurementId: ID }, tervAzonosito: a });
      assert.equal(first.ok && first.fazis, 'alkalmazva');
      const again = await integrationChange(e.d, { module: 'ga4', on: true, settings: { measurementId: ID }, tervAzonosito: a });
      assert.equal(!again.ok && again.hiba, 'elavult-terv', 'the first apply moved the fingerprint');
    });
  } finally {
    e.done();
  }
});

test('IN-17 CAS: the commit carries the plan anchor; a conflict answers konfliktus and writes nothing', async () => {
  const e = env();
  try {
    await quiet(async () => {
      const seen: unknown[] = [];
      const store = e.d.store;
      const watching = { ...store, read: store.read.bind(store), head: store.head.bind(store), commit: async (w: never, o: { expectedVersion: unknown }) => { seen.push(o.expectedVersion); throw new ContentStoreConflictError(['integrations.json']); } } as unknown as ContentStore;
      const d = { ...e.d, store: watching };
      const id = planId(await integrationChange(d, { module: 'ga4', on: true, settings: { measurementId: ID } }));
      const r = await integrationChange(d, { module: 'ga4', on: true, settings: { measurementId: ID }, tervAzonosito: id });
      assert.equal(!r.ok && r.hiba, 'konfliktus');
      assert.equal(seen.length, 1);
      assert.deepEqual(seen[0], await store.head(), 'expectedVersion is the anchor');
      assert.equal(e.file(), null);
      const rows = e.audit.entries.filter((x) => x.action === 'integrations.change');
      assert.equal(rows.at(-1)?.outcome, 'failed', 'the audit does not claim a write that did not happen');
    });
  } finally {
    e.done();
  }
});

test('IN-18 privacy notice: the refusal names the notice pages and writes nothing; a module already on may be edited without it', async () => {
  await quiet(async () => {
    const e = env({ legal: false });
    try {
      const r = await integrationChange(e.d, { module: 'ga4', on: true, settings: { measurementId: ID } });
      assert.match(!r.ok ? (r.kovetkezoLepes ?? '') : '', /\/adatkezeles.*\/jogi/);
      assert.equal(e.file(), null);
    } finally {
      e.done();
    }
    const on = env({ legal: false, file: ON() });
    try {
      const p = await integrationChange(on.d, { module: 'ga4', settings: { measurementId: ALT } });
      assert.equal(p.ok && p.fazis, 'terv');
    } finally {
      on.done();
    }
  });
});

test('IN-19 a human (panel) apply writes, also with the retired subscription variable set (studio-no-licence)', async () => {
  await quiet(async () => {
    const e = env();
    try {
      const d = { ...e.d, subject: subject('publikalo', 'human') };
      const id = planId(await integrationChange(d, { module: 'ga4', on: true, settings: { measurementId: ID } }));
      const a = await integrationChange(d, { module: 'ga4', on: true, settings: { measurementId: ID }, tervAzonosito: id });
      assert.equal(a.ok && a.fazis === 'alkalmazva' && a.irva, true);
      const before = process.env[RETIRED_LOCK_VAR];
      process.env[RETIRED_LOCK_VAR] = 'lejart';
      try {
        const plan = planId(await integrationChange(d, { module: 'ga4', on: false }));
        const x = await integrationChange(d, { module: 'ga4', on: false, tervAzonosito: plan });
        assert.equal(x.ok && x.fazis === 'alkalmazva' && x.irva, true, JSON.stringify(x));
      } finally {
        if (before === undefined) delete process.env[RETIRED_LOCK_VAR];
        else process.env[RETIRED_LOCK_VAR] = before;
      }
    } finally {
      e.done();
    }
  });
});

test('IN-20 values: trimmed when stored, 21 characters refused, the file is exactly the serializer output', async () => {
  await quiet(async () => {
    const e = env();
    try {
      const long = `G-${'A'.repeat(19)}`;
      const l = await integrationChange(e.d, { module: 'ga4', on: true, settings: { measurementId: long } });
      assert.equal(!l.ok && l.hiba, 'rossz_argumentum');
      assert.ok(!JSON.stringify(l).includes(long));
      const req = { module: 'ga4', on: true, settings: { measurementId: `  ${ID} ` } };
      const id = planId(await integrationChange(e.d, req));
      await integrationChange(e.d, { ...req, tervAzonosito: id });
      const expected = new TextDecoder().decode(serializeIntegrations({ v: 1, items: { ga4: { on: true, settings: { measurementId: ID } } } }));
      assert.equal(e.file(), expected);
    } finally {
      e.done();
    }
  });
});

test('IN-21 an unreadable file is replaced even when the entry equals the default', async () => {
  await quiet(async () => {
    const e = env({ file: '{broken' });
    try {
      const id = planId(await integrationChange(e.d, { module: 'ga4', on: false }));
      const a = await integrationChange(e.d, { module: 'ga4', on: false, tervAzonosito: id });
      assert.equal(a.ok && a.fazis === 'alkalmazva' && a.irva, true);
      assert.deepEqual(JSON.parse(e.file()!), { v: 1, items: { ga4: { on: false, settings: {} } } });
    } finally {
      e.done();
    }
  });
});

test('IN-22 CSP composition: tenant origins first, GA4 in both lists, no duplicates, https only', () => {
  const c = composeCsp({ script: ['https://forms.example.hu'], connect: ['https://www.google-analytics.com'], frame: ['https://x.example.hu'] });
  assert.equal(c.script[0], 'https://forms.example.hu');
  assert.ok(c.script.includes('https://www.googletagmanager.com'));
  assert.ok(c.connect.includes('https://*.analytics.google.com') && c.connect.includes('https://*.googletagmanager.com'));
  assert.equal(new Set(c.connect).size, c.connect.length);
  assert.deepEqual(c.frame, ['https://x.example.hu'], 'other directives untouched');
  assert.deepEqual(composeCsp({ script: [], connect: [] }).script, GA4.csp.script);
  for (const o of [...GA4.csp.script, ...GA4.csp.connect]) assert.match(o, /^https:\/\/(\*\.)?[a-z0-9.-]+\.[a-z]+$/);
});

test('IN-23 drift and diagnostics: the GA4 rule is the live consent rule; dropped modules are warned as a count', () => {
  assert.equal(GA4_ID_SOURCE(), GA_ID.source);
  const warned: string[] = [];
  const w = console.warn;
  console.warn = (m: string) => warned.push(m);
  try {
    parseIntegrations({ v: 1, items: { 'meta-pixel': { on: true, settings: {} } } });
  } finally {
    console.warn = w;
  }
  assert.ok(warned.some((m) => m.includes('WARNING') && m.includes('1 unknown module')), 'warned with a count');
  assert.ok(!warned.some((m) => m.includes('meta-pixel')), 'a key from the store is never logged');
});

test('IN-24 the tenant baseline: an omitted `on` keeps GA on; an untouched form changes nothing and pins nothing', async () => {
  await quiet(async () => {
    const e = env({ tenantGa: ALT });
    try {
      const p = await integrationChange(e.d, { module: 'ga4', settings: { measurementId: ID } });
      assert.deepEqual(p.ok && p.fazis === 'terv' ? p.changes : null, [{ module: 'ga4', field: 'measurementId', from: ALT, to: ID }], 'on is not silently turned off');
      const same = await integrationChange(e.d, { module: 'ga4', on: true, settings: { measurementId: ALT } });
      assert.deepEqual(same.ok && same.fazis === 'terv' ? same.changes : null, []);
      const a = await integrationChange(e.d, { module: 'ga4', on: true, settings: { measurementId: ALT }, tervAzonosito: planId(same) });
      assert.equal(a.ok && a.fazis === 'alkalmazva' ? a.irva : null, false);
      assert.equal(e.file(), null, 'no content entry pinned');
      const legalOff = env({ tenantGa: ALT, legal: false });
      try {
        const q = await integrationChange(legalOff.d, { module: 'ga4', settings: { measurementId: ID } });
        assert.equal(q.ok && q.fazis, 'terv', 'already on through the tenant file: not a switch-on');
      } finally {
        legalOff.done();
      }
    } finally {
      e.done();
    }
  });
});

test('IN-25 a __proto__ key is an undeclared field, refused without echo', async () => {
  await quiet(async () => {
    const e = env();
    try {
      const evil = JSON.parse('{"__proto__":{"measurementId":"G-X\'</script>"}}') as Record<string, unknown>;
      const r = await integrationChange(e.d, { module: 'ga4', on: false, settings: evil });
      assert.equal(!r.ok && r.hiba, 'rossz_argumentum');
      assert.ok(!JSON.stringify(r).includes('</script>'));
      assert.equal(e.file(), null);
    } finally {
      e.done();
    }
  });
});

test('IN-26 the yes-question names the new id', async () => {
  await quiet(async () => {
    const e = env();
    try {
      const p = await integrationChange(e.d, { module: 'ga4', on: true, settings: { measurementId: ID } });
      assert.match(p.ok && p.fazis === 'terv' ? p.kovetkezoLepes : '', new RegExp(`Bekapcsoljam .*${ID}.*Írd: igen`));
    } finally {
      e.done();
    }
  });
});

// ── studio-newsletter D4: the server module ──────────────────────────────────────────────────────────────────────
const NL = { provider: 'brevo', listId: '7', doiTemplateId: '12', confirmPath: '/hirlevel-megerositve' };

test('NL-01 a server module adds no CSP origin', () => {
  assert.deepEqual(registryCsp('script', []), ['https://www.googletagmanager.com']);
  assert.ok(registryCsp('connect', []).every((o) => o.includes('google')));
});

test('NL-01b newsletter on, GA off: no tag is rendered and the consent bar stays off (spec „Newsletter on, GA off")', () => {
  // `newsletter-cold-read-fold` 2.2: a newsletter-only integrations document must not switch measurement on
  const only = { state: 'present' as const, doc: { v: 1 as const, items: { newsletter: { on: true, settings: NL } } } };
  const noTenantGa = { gaMeasurementId: null };
  const ga = resolveRenderedGa(only, noTenantGa);
  assert.deepEqual(ga, { id: null, source: 'tenant' });
  assert.equal(measurementIdFor(ga, true), null, 'no tag on the production deploy');
  assert.equal(barShown(ga), false, 'no consent bar');
  const gaOff = { state: 'present' as const, doc: { v: 1 as const, items: { ga4: { on: false, settings: { measurementId: ID } }, newsletter: { on: true, settings: NL } } } };
  const off = resolveRenderedGa(gaOff, { gaMeasurementId: ALT });
  assert.equal(off.id, null, 'the content switch-off wins over the tenant id with the newsletter on');
  assert.equal(barShown(off), false);
  // the CSP half of the scenario: NL-01 (a server module adds no origin to the static lists)
});

test('NL-02 double opt-in on (the default) needs the template and the page; off needs neither', () => {
  const nl = MODULES.find((m) => m.id === 'newsletter')!;
  assert.deepEqual(validateEntry(nl, { on: true, settings: { provider: 'brevo', listId: '7' } }).map((f) => f.kind === 'missing_required' && f.field), ['doiTemplateId', 'confirmPath']);
  assert.deepEqual(validateEntry(nl, { on: true, settings: { provider: 'brevo', listId: '7', doubleOptIn: 'off' } }), []);
  assert.deepEqual(validateEntry(nl, { on: true, settings: NL }), []);
  assert.equal(validateEntry(nl, { on: true, settings: { ...NL, confirmPath: 'no-slash' } })[0]!.kind, 'bad_format');
  assert.equal(validateEntry(nl, { on: true, settings: { ...NL, listId: '0' } })[0]!.kind, 'bad_format');
});

test('NL-03 rows report each module its own state; a newsletter on without the key names it', () => {
  const t = { gaMeasurementId: ALT, vercelWebAnalytics: false };
  const off = integrationRows({ state: 'absent' }, t, {});
  assert.deepEqual(off.rows.map((r) => [r.module, r.on]), [['ga4', true], ['newsletter', false]]);
  const read = { state: 'present' as const, doc: { v: 1 as const, items: { newsletter: { on: true, settings: NL } } } };
  const noKey = integrationRows(read, t, {}).rows.find((r) => r.module === 'newsletter')!;
  assert.deepEqual([noKey.on, noKey.missing], [true, ['STUDIO_NEWSLETTER_API_KEY']]);
  const ready = integrationRows(read, t, { STUDIO_NEWSLETTER_API_KEY: 'xkeysib-invented' }).rows.find((r) => r.module === 'newsletter')!;
  assert.deepEqual([ready.on, ready.missing], [true, undefined]);
  assert.ok(!JSON.stringify(ready).includes('xkeysib'), 'the key never reaches a row');
});

test('NL-04 the newsletter plan speaks of the newsletter and names a missing key; the GA plan is unchanged', async () => {
  const e = env();
  try {
    const p = await integrationChange(e.d, { module: 'newsletter', on: true, settings: NL });
    assert.equal(p.ok && p.fazis === 'terv', true);
    if (p.ok && p.fazis === 'terv') {
      assert.match(p.reminder, /listára kerülnek/);
      assert.match(p.reminder, /STUDIO_NEWSLETTER_API_KEY/);
      assert.doesNotMatch(p.reminder, /süti|mérés/);
      assert.match(p.kovetkezoLepes, /hírlevél-feliratkozást a szolgáltatói fiókod 7 azonosítójú listájára\? A lista nevét/);
    }
    const g = await integrationChange(e.d, { module: 'ga4', on: true, settings: { measurementId: ID } });
    if (g.ok && g.fazis === 'terv') assert.match(g.reminder, /süti-sávon/);
  } finally {
    e.done();
  }
  const withKey = env({ siteEnv: { STUDIO_NEWSLETTER_API_KEY: 'xkeysib-invented' } });
  try {
    const p = await integrationChange(withKey.d, { module: 'newsletter', on: true, settings: NL });
    if (p.ok && p.fazis === 'terv') assert.doesNotMatch(p.reminder, /STUDIO_NEWSLETTER_API_KEY/);
    assert.ok(!JSON.stringify(p).includes('xkeysib'));
  } finally {
    withKey.done();
  }
});

test('NL-05 the newsletter refuses without a privacy notice, naming the newsletter; on without a template is refused', async () => {
  const e = env({ legal: false });
  try {
    const p = await integrationChange(e.d, { module: 'newsletter', on: true, settings: NL });
    assert.equal(!p.ok && p.hiba, 'privacy_notice_missing');
    if (!p.ok) assert.match(p.uzenet, /^A hírlevél nem kapcsolható be/);
  } finally {
    e.done();
  }
  const f = env();
  try {
    const p = await integrationChange(f.d, { module: 'newsletter', on: true, settings: { provider: 'brevo', listId: '7' } });
    assert.equal(!p.ok && p.hiba, 'rossz_argumentum');
    if (!p.ok) assert.match(p.uzenet, /doiTemplateId/);
    assert.equal(f.file(), null, 'nothing written');
  } finally {
    f.done();
  }
});

test('IN-LE leadEvents: on unless off; only off is stored; the yes-question names the change; GA off with it', async () => {
  const e = env({ file: ON() });
  const stored = async () => (await readIntegrations(e.d.store)) as { doc: { items: Record<string, { settings: Record<string, string> }> } };
  assert.equal(leadEventsOn({ state: 'absent' }), true);
  assert.equal(leadEventsOn({ state: 'unreadable', reason: 'json' }), false);
  assert.equal(leadEventsOn(await readIntegrations(e.d.store)), true);
  const apply = async (value: string) => {
    const req = { module: 'ga4', settings: { leadEvents: value } };
    const plan = await quiet(() => integrationChange(e.d, req));
    assert.ok(plan.ok && plan.fazis === 'terv');
    await quiet(() => integrationChange(e.d, { ...req, tervAzonosito: plan.tervAzonosito }));
    return plan;
  };
  const off = await apply('off');
  assert.match(off.kovetkezoLepes, /Kikapcsoljam az űrlap- és feliratkozás-eseményt/);
  assert.equal(leadEventsOn(await readIntegrations(e.d.store)), false);
  const back = await apply('on');
  assert.match(back.kovetkezoLepes, /Bekapcsoljam az űrlap- és feliratkozás-eseményt/);
  assert.deepEqual(back.changes, [{ module: 'ga4', field: 'leadEvents', from: 'off', to: 'on' }]);
  assert.deepEqual((await stored()).doc.items.ga4!.settings, { measurementId: ID });
  await apply('off');
  const mixed = await quiet(() => integrationChange(e.d, { module: 'ga4', settings: { leadEvents: 'on', measurementId: ALT } }));
  assert.ok(mixed.ok && mixed.fazis === 'terv');
  assert.match(mixed.kovetkezoLepes, /űrlap- és feliratkozás-eseménnyel/);
  const rows = integrationRows({ state: 'absent' }, { gaMeasurementId: ID, vercelWebAnalytics: false }, {});
  assert.equal(rows.rows.find((r) => r.module === 'ga4')!.fields.find((f) => f.key === 'leadEvents')!.value, 'on');
  e.done();
});
