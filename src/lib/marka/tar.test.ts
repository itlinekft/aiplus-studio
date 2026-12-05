import assert from 'node:assert/strict';
import { test } from 'node:test';

import { ContentStoreConflictError, type ContentStore, type ContentWrite } from '../content-store/contract.ts';
import { createMemoryAuditBackend } from '../studio/audit/index.ts';
import type { EditorRole, Subject } from '../studio/types.ts';
import { MARKA_ELO_KULCS, MARKA_PISZKOZAT_KULCS, keszletJson } from './keszlet.ts';
import { createBrandUploadValasz, getBrandKitValasz, setBrandKitValasz } from './mcp.ts';
import { MUNKA_KULCS, atmenet, munkaJson, ujMunka } from './munka.ts';
import { logoTarol, markaAllas, markaElesitesKeres, markaFeltoltes, markaJegyKiad, markaMentes, markaTervAzonosito, type MarkaIroFuggosegek } from './tar.ts';

// SELFTEST — `marka-keszlet` D3, D4, D8: upload, save (merge, tokens, dry run, busy refusal), read, and the one trap:
// a MACHINE-origin subject never requests the go-live, whatever plan id it holds.

function memoriaTar() {
  const fajlok = new Map<string, Uint8Array>();
  const valtozott = new Map<string, number>();
  let fej = 0;
  let commitok = 0;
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
      commitok++;
      return alkalmaz(writes);
    },
  };
  const ir = (path: string, szoveg: string) => alkalmaz([{ op: 'put', path, bytes: new TextEncoder().encode(szoveg) }]);
  const json = (path: string) => {
    const b = fajlok.get(path);
    return b ? JSON.parse(new TextDecoder().decode(b)) : null;
  };
  return { store, ir, json, fajlok, commitok: () => commitok };
}

const alany = (origin: Subject['origin'], role: EditorRole = 'admin'): Subject => ({
  origin,
  editor: { id: `${origin}-${role}`, kind: 'human', email: 'x@pelda.hu', displayName: 'X', role, status: 'active', tokenVersion: 1, secrets: [] },
});

const MOST = new Date('2026-11-06T10:00:00.000Z');
const fugg = (store: ContentStore, subject = alany('machine', 'szerkeszto')): MarkaIroFuggosegek => ({ store, subject, audit: { backend: createMemoryAuditBackend() }, most: () => MOST });

const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 40"><rect width="120" height="40" fill="#1f5fbf"/></svg>';
const TELJES = {
  szinek: { accent: '#1f5fbf', accentOnDark: '#79b8ff', hatter: '#ffffff', tinta: '#1a1a1a' },
  betuk: { cim: 'Fraunces', torzs: 'Inter', mono: null },
  hang: { leiras: 'Közvetlen, nyugodt, szakmai.', szabalyok: ['Tegezünk.'], tilos: [], mintak: [] },
};

async function logoval() {
  const t = memoriaTar();
  const e = await logoTarol(t.store, new TextEncoder().encode(`<?xml version="1.0"?>${SVG}`), 'x');
  assert.ok(e.ok);
  return { t, logo: e.ok ? e.logo : '' };
}

test('upload: the cleaned SVG is stored under its hash; a re-upload is a no-op; a script is refused', async () => {
  const { t, logo } = await logoval();
  assert.match(logo, /^[a-f0-9]{64}\.svg$/);
  assert.equal(new TextDecoder().decode(t.fajlok.get(`marka/logok/${logo}`)!), `${SVG}\n`);
  const n = t.commitok();
  const ujra = await logoTarol(t.store, new TextEncoder().encode(SVG), 'x');
  assert.ok(ujra.ok && ujra.logo === logo);
  assert.equal(t.commitok(), n);
  const rossz = await logoTarol(t.store, new TextEncoder().encode('<svg viewBox="0 0 1 1"><script>x</script></svg>'), 'x');
  assert.equal(rossz.ok, false);
  if (!rossz.ok) assert.equal(rossz.error, 'svg_tiltott');
});

test('upload route: a ticket stores, the same ticket again is refused, no ticket falls to the gate', async () => {
  const t = memoriaTar();
  const titok = 'x'.repeat(40);
  const jegy = (await markaJegyKiad(titok, 'https://studio.pelda.hu/', 'ed-1'))!;
  assert.equal(jegy.uploadUrl, 'https://studio.pelda.hu/api/studio/marka-upload/');
  const keres = () => {
    const fd = new FormData();
    fd.set('file', new Blob([SVG], { type: 'image/svg+xml' }), 'logo.svg');
    return new Request(jegy.uploadUrl, { method: 'POST', headers: { authorization: `Bearer ${jegy.ticket}` }, body: fd });
  };
  const deps = { store: t.store, titok, kapu: async () => { throw new Error('no session'); }, kapuHiba: () => new Response('gate', { status: 401 }) };
  const r1 = await markaFeltoltes(keres(), deps);
  assert.equal(r1.status, 200);
  const b1 = (await r1.json()) as { logo: string; nextStep: string };
  assert.match(b1.logo, /\.svg$/);
  assert.match(b1.nextStep, /set_brand_kit/);
  const r2 = await markaFeltoltes(keres(), deps);
  assert.equal(r2.status, 401);
  const fd = new FormData();
  fd.set('file', new Blob([SVG]));
  const r3 = await markaFeltoltes(new Request(jegy.uploadUrl, { method: 'POST', body: fd }), deps);
  assert.equal(r3.status, 401);
  assert.equal(await r3.text(), 'gate');
});

test('read: no kit at all', async () => {
  const t = memoriaTar();
  const a = await markaAllas(t.store);
  assert.equal(a.aktualis, null);
  const v = getBrandKitValasz(a, 'https://studio.pelda.hu');
  assert.equal(v.piszkozat, null);
  assert.match(String(v.nextStep), /create_brand_upload/);
});

test('save: a first full kit writes the draft and a varakozik record in one commit', async () => {
  const { t, logo } = await logoval();
  const n = t.commitok();
  const v = await markaMentes(fugg(t.store), { bemenet: { ...TELJES, logo: { svg: logo } } });
  assert.ok(v.ok && !v.ellenorzes);
  assert.equal(t.commitok(), n + 1);
  assert.equal(t.json(MARKA_PISZKOZAT_KULCS).logo.svg, logo);
  const m = t.json(MUNKA_KULCS);
  assert.equal(m.allapot, 'varakozik');
  assert.equal(m.hash, v.ok ? v.hash : '');
  assert.equal(t.json(MARKA_ELO_KULCS), null, 'a save never writes the live kit');
  const ki = setBrandKitValasz(v, 'https://studio.pelda.hu');
  assert.equal(ki.live, false);
  assert.match(String(ki.nextStep), /élő oldal nem változott/);
});

test('save: invalid kit and unknown logo are refused with findings, nothing written', async () => {
  const t = memoriaTar();
  const n = t.commitok();
  const v = await markaMentes(fugg(t.store), { bemenet: { ...TELJES, szinek: { ...TELJES.szinek, tinta: '#999999' }, logo: { svg: `${'b'.repeat(64)}.svg` } } });
  assert.equal(v.ok, false);
  if (!v.ok) {
    assert.equal(v.error, 'ervenytelen_keszlet');
    assert.deepEqual(v.hibak?.map((h) => h.mezo).sort(), ['logo.svg', 'szinek.tinta']);
  }
  assert.equal(t.commitok(), n);
});

test('save: a dry run checks without writing; a partial save merges onto the draft', async () => {
  const { t, logo } = await logoval();
  await markaMentes(fugg(t.store), { bemenet: { ...TELJES, logo: { svg: logo } } });
  const n = t.commitok();
  const p = await markaMentes(fugg(t.store), { bemenet: { szinek: { accent: '#174a99' } }, ellenorzes: true });
  assert.ok(p.ok && p.ellenorzes && p.keszlet.szinek.accent === '#174a99' && p.keszlet.logo?.svg === logo);
  assert.equal(t.commitok(), n);
  const r = await markaMentes(fugg(t.store), { bemenet: { hang: { tilos: ['forradalmi'] } } });
  assert.ok(r.ok);
  assert.deepEqual(t.json(MARKA_PISZKOZAT_KULCS).hang.tilos, ['forradalmi']);
  assert.equal(t.json(MARKA_PISZKOZAT_KULCS).hang.leiras, TELJES.hang.leiras);
});

test('save: Design System tokens — an ambiguous role refuses with candidates; settled, it saves', async () => {
  const t = memoriaTar();
  const tokens = {
    color: { tokens: [{ name: 'primary', value: '#1f5fbf' }, { name: 'brand', value: '#174a99' }, { name: 'background', value: '#ffffff' }, { name: 'text', value: '#1a1a1a' }, { name: 'accent-on-dark', value: '#79b8ff' }] },
    type: { families: { body: 'Inter', heading: 'Fraunces' } },
  };
  const v = await markaMentes(fugg(t.store), { bemenet: { hang: TELJES.hang }, tokens });
  assert.equal(v.ok, false);
  if (!v.ok) {
    assert.equal(v.error, 'lekepezes_ketseges');
    assert.equal(v.lekepezes?.ketseges[0]?.mezo, 'szinek.accent');
  }
  const ok = await markaMentes(fugg(t.store), { bemenet: { hang: TELJES.hang, szinek: { accent: '#174a99' } }, tokens });
  assert.ok(ok.ok);
  assert.deepEqual(t.json(MARKA_PISZKOZAT_KULCS).szinek, { accent: '#174a99', accentOnDark: '#79b8ff', hatter: '#ffffff', tinta: '#1a1a1a' });
  assert.equal(t.json(MARKA_PISZKOZAT_KULCS).betuk.cim, 'Fraunces');
});

test('save: refused while the worker uses the draft', async () => {
  const { t, logo } = await logoval();
  t.ir(MUNKA_KULCS, munkaJson(atmenet(ujMunka({ hash: 'ab12cd34ef56ab12', kerte: 'x', most: MOST }), 'fut', MOST)));
  const v = await markaMentes(fugg(t.store), { bemenet: { ...TELJES, logo: { svg: logo } } });
  assert.equal(v.ok, false);
  if (!v.ok) assert.equal(v.error, 'marka_munka_fut');
});

function elonezeten(t: ReturnType<typeof memoriaTar>) {
  const m = atmenet(atmenet(ujMunka({ hash: 'ab12cd34ef56ab12', kerte: 'x', most: MOST }), 'fut', MOST), 'elonezeten', MOST, { elonezet: 'https://studio.pelda.hu/' });
  t.ir(MUNKA_KULCS, munkaJson(m));
  t.ir(MARKA_PISZKOZAT_KULCS, keszletJson({ v: 1, logo: null, ...TELJES, kepStilus: null }));
  return m;
}

test('go-live: phase 1 gives the plan to anybody; a machine with the plan id is refused and nothing is written', async () => {
  const t = memoriaTar();
  const m = elonezeten(t);
  const p = await markaElesitesKeres(fugg(t.store), {}, 'https://studio.pelda.hu');
  assert.ok(p.ok && p.fazis === 'terv');
  const n = t.commitok();
  const g = await markaElesitesKeres(fugg(t.store, alany('machine', 'admin')), { tervAzonosito: markaTervAzonosito(m) }, 'https://studio.pelda.hu');
  assert.equal(g.ok, false);
  if (!g.ok) {
    assert.equal(g.error, 'szemely_teszi_elesre');
    assert.match(String(g.studioUrl), /indulas/);
  }
  assert.equal(t.commitok(), n);
});

test('go-live: a human with the plan id requests it; a stale plan id is refused', async () => {
  const t = memoriaTar();
  const m = elonezeten(t);
  const rossz = await markaElesitesKeres(fugg(t.store, alany('human', 'admin')), { tervAzonosito: 'x'.repeat(32) }, '');
  assert.equal(rossz.ok, false);
  if (!rossz.ok) assert.equal(rossz.error, 'terv_elavult');
  const jo = await markaElesitesKeres(fugg(t.store, alany('human', 'admin')), { tervAzonosito: markaTervAzonosito(m) }, '');
  assert.ok(jo.ok && jo.fazis === 'kerve');
  assert.equal(t.json(MUNKA_KULCS).allapot, 'elesites-kerve');
});

test('go-live: refused while a design preview waits or a design job runs', async () => {
  const t = memoriaTar();
  const m = elonezeten(t);
  const munka = (allapot: string) =>
    JSON.stringify({ v: 1, id: 'dm-20261106-aaaaaa', verzio: 1, allapot, kerte: 'x', kerve: MOST.toISOString(), frissitve: MOST.toISOString(), lepesek: [{ allapot, ido: MOST.toISOString() }], elonezet: null, futas: null, hiba: null, atvetel: null, elesites: null, elesitve: null });
  t.ir('design/munkak/dm-20261106-aaaaaa.json', munka('elonezeten'));
  const a = await markaElesitesKeres(fugg(t.store, alany('human', 'admin')), { tervAzonosito: markaTervAzonosito(m) }, '');
  assert.equal(a.ok, false);
  if (!a.ok) {
    assert.equal(a.error, 'kinezet_elonezeten');
    assert.match(a.message, /kinézet/);
  }
  t.ir('design/munkak/dm-20261106-aaaaaa.json', munka('fut'));
  const b = await markaElesitesKeres(fugg(t.store, alany('human', 'admin')), {}, '');
  assert.equal(b.ok, false);
  if (!b.ok) assert.equal(b.error, 'kinezet_fut');
  assert.equal(t.json(MUNKA_KULCS).allapot, 'elonezeten');
});

// studio-self-host-mode D8 — the own line (the git store on the personal-access-token branch): no worker takes a job.
const SAJAT_ENV = {
  STUDIO_CONTENT_BACKEND: 'git',
  STUDIO_CONTENT_REPO: 'minta-ceg/minta-tartalom',
  STUDIO_CONTENT_BRANCH: 'main',
  STUDIO_CONTENT_GITHUB_TOKEN: 'ghp_teszt',
} as const;

async function envvel<T>(env: Readonly<Record<string, string>>, fn: () => Promise<T>): Promise<T> {
  const regi = Object.fromEntries(Object.keys(env).map((k) => [k, process.env[k]]));
  Object.assign(process.env, env);
  try {
    return await fn();
  } finally {
    for (const [k, v] of Object.entries(regi)) if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
}

test('REQ own line: a brand-kit save stores the draft, queues no go-live job, and names no operator', async () => {
  const { t, logo } = await logoval();
  const n = t.commitok();
  await envvel(SAJAT_ENV, async () => {
    const v = await markaMentes(fugg(t.store), { bemenet: { ...TELJES, logo: { svg: logo } } });
    assert.ok(v.ok && !v.ellenorzes);
    assert.equal(v.ok ? v.munka : 'x', null);
    assert.equal(t.commitok(), n + 1);
    assert.equal(t.json(MARKA_PISZKOZAT_KULCS).logo.svg, logo);
    assert.equal(t.json(MUNKA_KULCS), null, 'no go-live job on the own line');
    const ki = setBrandKitValasz(v, 'https://studio.pelda.hu');
    const vissza = getBrandKitValasz(await markaAllas(t.store), 'https://studio.pelda.hu');
    const go = await markaElesitesKeres(fugg(t.store, alany('machine', 'admin')), {}, 'https://studio.pelda.hu');
    assert.equal(go.ok, false);
    for (const s of [ki.nextStep, vissza.nextStep, go.ok ? '' : go.nextStep]) {
      assert.match(String(s), /nincs beállítva/);
      assert.doesNotMatch(String(s), /Studio csapat|aki meghívott|szólj az üzemeltető/);
    }
  });
});

// selfhost-github-app-setup 2.7: the person's own App, marked with STUDIO_OWN_LINE, is the own line too; the same App
// without the marker is the hosted line's and keeps the operator path.
const APP_ENV = {
  STUDIO_CONTENT_BACKEND: 'git',
  STUDIO_CONTENT_REPO: 'minta-ceg/minta-tartalom',
  STUDIO_CONTENT_BRANCH: 'main',
  STUDIO_CONTENT_GITHUB_APP_ID: '1',
  STUDIO_CONTENT_GITHUB_APP_KEY: 'k',
} as const;

test('REQ own line: with a marked App a brand-kit save queues no go-live job; an unmarked App still queues it', async () => {
  {
    const { t, logo } = await logoval();
    await envvel({ ...APP_ENV, STUDIO_OWN_LINE: 'true' }, async () => {
      const v = await markaMentes(fugg(t.store), { bemenet: { ...TELJES, logo: { svg: logo } } });
      assert.ok(v.ok && !v.ellenorzes);
      assert.equal(t.json(MUNKA_KULCS), null, 'no go-live job on the own line');
      const go = await markaElesitesKeres(fugg(t.store, alany('machine', 'admin')), {}, 'https://studio.pelda.hu');
      assert.equal(go.ok, false);
      assert.match(String(go.ok ? '' : go.nextStep), /nincs beállítva/);
    });
  }
  {
    const { t, logo } = await logoval();
    await envvel({ ...APP_ENV, STUDIO_OWN_LINE: '' }, async () => {
      const v = await markaMentes(fugg(t.store), { bemenet: { ...TELJES, logo: { svg: logo } } });
      assert.ok(v.ok);
      assert.equal(t.json(MUNKA_KULCS).allapot, 'varakozik', 'the hosted line queues the job');
    });
  }
});

test('REQ own line: the explicit flag wins over the env, and the operator line still queues the job', async () => {
  const { t, logo } = await logoval();
  await envvel(SAJAT_ENV, async () => {
    const v = await markaMentes({ ...fugg(t.store), sajatVonal: false }, { bemenet: { ...TELJES, logo: { svg: logo } } });
    assert.ok(v.ok);
    assert.equal(t.json(MUNKA_KULCS).allapot, 'varakozik');
  });
  // without the own-line env the default is the operator line: the first save test above sees the varakozik record
});

test('save: a waiting design preview is named before and after the save (it takes the new brand too)', async () => {
  const { t, logo } = await logoval();
  const munka = JSON.stringify({ v: 1, id: 'dm-20261106-bbbbbb', verzio: 1, allapot: 'elonezeten', kerte: 'x', kerve: MOST.toISOString(), frissitve: MOST.toISOString(), lepesek: [{ allapot: 'elonezeten', ido: MOST.toISOString() }], elonezet: null, futas: null, hiba: null, atvetel: null, elesites: null, elesitve: null });
  t.ir('design/munkak/dm-20261106-bbbbbb.json', munka);
  const elotte = await markaMentes(fugg(t.store), { bemenet: { ...TELJES, logo: { svg: logo } }, ellenorzes: true });
  const e = setBrandKitValasz(elotte, 'https://studio.pelda.hu');
  assert.equal(e.waitingDesignPreview, true);
  assert.match(String(e.nextStep), /kinézet-előnézet vár.*mentés előtt/);
  const v = await markaMentes(fugg(t.store), { bemenet: { ...TELJES, logo: { svg: logo } } });
  const ki = setBrandKitValasz(v, 'https://studio.pelda.hu');
  assert.equal(ki.waitingDesignPreview, true);
  assert.match(String(ki.nextStep), /élő oldal nem változott.*kinézet élesítése a márkát is élesíti/);
});

test('save: no waiting design preview, no warning', async () => {
  const { t, logo } = await logoval();
  const ki = setBrandKitValasz(await markaMentes(fugg(t.store), { bemenet: { ...TELJES, logo: { svg: logo } } }), 'https://studio.pelda.hu');
  assert.equal(ki.waitingDesignPreview, undefined);
  assert.doesNotMatch(String(ki.nextStep), /kinézet-előnézet/);
});

test('upload ticket answer: data only, no shell command', async () => {
  const j = await markaJegyKiad('secret-secret-secret-secret', 'https://studio.pelda.hu', 'ed-1');
  const v = createBrandUploadValasz(j);
  assert.equal(v.ok, true);
  assert.match(String(v.uploadUrl), /^https:\/\/studio\.pelda\.hu\/api\/studio\/marka-upload\/$/);
  assert.equal(typeof v.ticket, 'string');
  assert.doesNotMatch(JSON.stringify(v), /curl|-H "|-F "|\$\(/);
});
