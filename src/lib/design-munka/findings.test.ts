/**
 * The findings of a red design job: the mapper from a gate's line, the closed reader, the job answer, and the copy
 * rule that no design-job sentence sends the person to somebody else. Id: `DF-xx`. Invented data only.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

import type { ContentStore } from '../content-store/contract.ts';
import { resolveCopy } from '../copy-resolver.ts';
import { endedOnGates, findingOut, findingTextKey, jobFindings, withFindings } from './findings-answer.ts';
import {
  FINDING_DETAIL_LINES,
  FINDING_MESSAGE_MAX,
  FINDINGS_MAX,
  findingFromGate,
  findingsDocument,
  findingsJson,
  findingsKey,
  readFindings,
  RUN_MERGE_FILES,
  withoutMachinePaths,
  type JobFinding,
} from './findings.ts';
import { inditasValaszKi, munkaValaszKi } from './mcp.ts';
import { ALLAPOT_SZOVEG, MUNKA_ALLAPOTOK, MUNKA_HIBAK, MUNKA_HIBA_KODOK, munkaOlvas, ujMunka, type DesignMunka, type MunkaAllapot } from './munka.ts';

const NOW = new Date('2026-12-06T14:00:00.000Z');
const JOB = 'dm-20261206-abc123';
const RUN = '/home/worker/.cache/theme-runs/munkak/pekseg/dm-20261206-abc123/futas/pekseg-2026-12-06T13-00-00-000Z';
const ROOTS = [RUN, '/home/worker/.cache/theme-runs/munkak/pekseg/dm-20261206-abc123', '/home/worker'];

const job = (over: Partial<DesignMunka> = {}): DesignMunka => ({ ...ujMunka({ id: JOB, verzio: 2, kerte: 'e1', most: NOW }), ...over });
const red = (n = 2): DesignMunka => job({ allapot: 'hiba', hiba: { kod: 'kapu_piros', leletek: n } });

function storeWith(files: Record<string, string>): ContentStore {
  const bytes = new Map(Object.entries(files).map(([k, v]) => [k, new TextEncoder().encode(v)] as const));
  return {
    async read(path) {
      const b = bytes.get(path);
      return b ? { bytes: b, version: { oid: '1' } } : null;
    },
    async list(prefix) {
      return [...bytes.keys()].filter((k) => k.startsWith(prefix)).sort();
    },
    async head() {
      return { oid: '1' };
    },
    async commit() {
      throw new Error('read-only in this test');
    },
  };
}

/** Words that send the person to somebody else, in either language. */
const SEND_OFF_RE = /csapat|üzemeltet|fejlesztő|meghívott|szólj annak|\boperator\b|\bteam\b|\bdeveloper\b|invited you/i;

test('DF-01 a comparison finding names the design page, the section and the file, and is the design\'s to clear', () => {
  const f = findingFromGate({ kapu: 'T6', uzenet: 'Fooldal.dc.html 1. kartyak: magasság 1476 px a terv 911 px-éhez (× 1.62, sáv 0.6–1.6)' });
  assert.deepEqual(f, {
    gate: 'T6',
    message: 'Fooldal.dc.html 1. kartyak: magasság 1476 px a terv 911 px-éhez (× 1.62, sáv 0.6–1.6)',
    page: 'Fooldal.dc.html',
    section: '1. kartyak',
    file: 'Fooldal.dc.html',
    cause: 'design',
    detail: [],
  });
  // the render gate's page is a route of the site; a contract finding names the theme file and is the steps' to clear
  const render = findingFromGate({ kapu: 'T5', uzenet: '/kapcsolat @390: vízszintes túlcsordulás (412 px)' });
  assert.deepEqual([render.page, render.section, render.file, render.cause], ['/kapcsolat', null, null, 'steps']);
  const logo = findingFromGate({ kapu: 'T15', uzenet: 'src/tenant/layout/components/HeaderClient.tsx: saját logót rajzol (<img src=…logo…>) — a logót a <Logo> adja' });
  assert.deepEqual([logo.page, logo.file, logo.cause], [null, 'src/tenant/layout/components/HeaderClient.tsx', 'steps']);
  for (const gate of ['T7', 'T9', 'T10', 'T11', 'T17']) assert.equal(findingFromGate({ kapu: gate, uzenet: 'x' }).cause, 'design', gate);
  // T17's broken picture travels in the render gate's form: the page is the route, the cause is the design's
  const picture = findingFromGate({ kapu: 'T17', uzenet: '/szolgaltatasok @1440: a kép nem töltődik be (/api/assets/kert.jpg) — a fájl hiányzik vagy sérült, vagy a címe hibás' });
  assert.deepEqual([picture.page, picture.section, picture.file, picture.cause], ['/szolgaltatasok', null, null, 'design']);
  assert.match(picture.message, /\/api\/assets\/kert\.jpg/, 'the picture\'s address on the site is no machine path and stays readable');
});

test('DF-02 a core check that fails on the Studio\'s own code: the log lines travel, the cause is the Studio, no machine path', () => {
  const f = findingFromGate(
    { kapu: 'T3', uzenet: 'a mag kapui (npm run check) bukottak — .tema/naplo/check.log' },
    {
      roots: ROOTS,
      detail: [
        '[check:authz] ERROR a selftest BUKOTT — 1 állítás.',
        'not ok 687 - the README carries the install section',
        `location: '${RUN}/src/lib/studio/install-guide.test.ts:16:1'`,
        "error: 'README.md lacks the install-guide markers'",
      ],
    },
  );
  assert.equal(f.message, 'a mag kapui (npm run check) bukottak', 'the pointer to a log the reader cannot open is dropped');
  assert.equal(f.cause, 'studio');
  assert.equal(f.file, 'src/lib/studio/install-guide.test.ts');
  assert.equal(f.detail[2], "location: 'src/lib/studio/install-guide.test.ts:16:1'");
  assert.doesNotMatch(JSON.stringify(f), /\/home\/|\.cache|worker/);
});

test('DF-03 a build gate whose failing line names a file of the steps is the steps\' to clear; with no log line it is the Studio\'s', () => {
  const tsc = findingFromGate(
    { kapu: 'T2', uzenet: 'tsc bukott — .tema/naplo/tsc.log' },
    { roots: ROOTS, detail: ["src/tenant/layout/components/blocks/keptArlista.tsx(12,5): error TS2322: Type 'number' is not assignable to type 'string'."] },
  );
  assert.deepEqual([tsc.cause, tsc.file], ['steps', 'src/tenant/layout/components/blocks/keptArlista.tsx']);
  const content = findingFromGate({ kapu: 'T4', uzenet: 'build bukott — .tema/naplo/build.log' }, { detail: ['Error: content/pages/landing.hu.json is not valid'] });
  assert.deepEqual([content.cause, content.file], ['steps', 'content/pages/landing.hu.json']);
  const bare = findingFromGate({ kapu: 'T2', uzenet: 'tsc bukott — .tema/naplo/tsc.log' });
  assert.deepEqual([bare.cause, bare.file, bare.message], ['studio', null, 'tsc bukott']);
  // a core file in the log: not written by the steps
  assert.equal(findingFromGate({ kapu: 'T4', uzenet: 'build bukott' }, { detail: ['./src/lib/seo.ts:4:1 Type error: x'] }).cause, 'studio');
});

test('DF-04 no path of a machine survives; a path inside the theme and a web address stay whole', () => {
  assert.equal(withoutMachinePaths(`${RUN}/src/tenant/tema.ts: x`, ROOTS), 'src/tenant/tema.ts: x');
  assert.equal(withoutMachinePaths('read /Users/anna/Library/x.json and C:\\Users\\anna\\x.json and ~/.cache/runs/y.log'), 'read …/x.json and …/x.json and …/y.log');
  assert.equal(withoutMachinePaths('/tmp/build-1/a.ts failed; /var/folders/zz/T/b.ts too'), '…/a.ts failed; …/b.ts too');
  assert.equal(withoutMachinePaths('see src/data/arak.ts and https://pelda.hu/home/akcio'), 'see src/data/arak.ts and https://pelda.hu/home/akcio');
  // a mount, a container or a build folder, and a machine folder reached by `../` steps
  assert.equal(withoutMachinePaths('/Volumes/disk/run-1/a.ts, /workspace/job/b.ts, /app/dist/c.js and ../../home/worker/d.log'), '…/a.ts, …/b.ts, …/c.js and …/d.log');
  assert.equal(withoutMachinePaths('see src/app/page.tsx, content/media/x.json and ../lib/y.ts'), 'see src/app/page.tsx, content/media/x.json and ../lib/y.ts', 'a path inside the theme keeps its folders');
  // an unknown root that was not passed still loses everything but its last segment
  const f = findingFromGate({ kapu: 'T14', uzenet: `.tema/megtartando.json hibás: ENOENT: no such file, open '/home/masik/.cache/x/megtartando.json'` });
  assert.doesNotMatch(f.message, /\/home\/|masik/);
  // a long line is cut, never refused; an unknown gate code still gives a record the reader accepts
  const long = findingFromGate({ kapu: 'T9', uzenet: 'x'.repeat(2000) });
  assert.equal(long.message.length, FINDING_MESSAGE_MAX);
  assert.equal(findingFromGate({ kapu: 'weird', uzenet: '' }).gate, 'T0');
  assert.equal(findingFromGate({ kapu: 'T2', uzenet: 'x' }, { detail: Array.from({ length: 12 }, (_, i) => `error TS1: ${i}`) }).detail.length, FINDING_DETAIL_LINES);
});

test('DF-05 the stored document is closed: it round-trips, and another field, a longer list, a machine path or another job reads as absent', () => {
  const list: JobFinding[] = [
    findingFromGate({ kapu: 'T6', uzenet: 'Fooldal.dc.html 1. kartyak: magasság 1476 px a terv 911 px-éhez (× 1.62, sáv 0.6–1.6)' }),
    findingFromGate({ kapu: 'T3', uzenet: 'a mag kapui (npm run check) bukottak — .tema/naplo/check.log' }, { detail: ['not ok 687 - x'] }),
  ];
  const doc = findingsDocument(JOB, list, NOW);
  assert.deepEqual(readFindings(JOB, JSON.parse(findingsJson(doc))), doc);
  const raw = () => JSON.parse(findingsJson(doc)) as Record<string, unknown> & { findings: Record<string, unknown>[] };
  const warn = console.warn;
  const warned: string[] = [];
  console.warn = (s: string) => void warned.push(s);
  try {
    assert.equal(readFindings(JOB, { ...raw(), extra: 1 }), null, 'an unknown top-level field');
    assert.equal(readFindings('dm-20261206-ffffff', raw()), null, 'another job');
    const extraField = raw();
    extraField.findings[0]!.note = 'x';
    assert.equal(readFindings(JOB, extraField), null, 'an unknown field of a finding');
    const path = raw();
    path.findings[0]!.message = 'see /home/worker/.cache/run/x.log';
    assert.equal(readFindings(JOB, path), null, 'a machine path in a stored text');
    const mount = raw();
    mount.findings[0]!.detail = ['at /Volumes/disk/run-1/x.ts'];
    assert.equal(readFindings(JOB, mount), null, 'a mount path in a stored detail line');
    const cause = raw();
    cause.findings[0]!.cause = 'operator';
    assert.equal(readFindings(JOB, cause), null, 'an unknown cause');
    const many = raw();
    many.findings = Array.from({ length: FINDINGS_MAX + 1 }, () => ({ ...raw().findings[0]! }));
    many.total = FINDINGS_MAX + 1;
    assert.equal(readFindings(JOB, many), null, 'more findings than the cap');
    assert.equal(readFindings(JOB, { ...raw(), total: 1 }), null, 'fewer in total than listed');
  } finally {
    console.warn = warn;
  }
  assert.equal(warned.length, 8);
  assert.ok(warned.every((w) => w.includes(JOB) || w.includes('dm-20261206-ffffff')));
  assert.ok(warned.every((w) => !w.includes('kartyak')), 'a warning never carries a finding\'s text');
  // more findings than the cap: the first FINDINGS_MAX travel, the total says how many there were
  const capped = findingsDocument(JOB, Array.from({ length: 25 }, () => list[0]!), NOW);
  assert.deepEqual([capped.findings.length, capped.total], [FINDINGS_MAX, 25]);
  assert.ok(readFindings(JOB, JSON.parse(findingsJson(capped))));
});

test('DF-06 get_design_job on a red end: the findings with what to do, in Hungarian and in English, beside the fields an older plugin reads', async () => {
  const list = [
    findingFromGate({ kapu: 'T6', uzenet: 'Fooldal.dc.html 1. kartyak: magasság 1476 px a terv 911 px-éhez (× 1.62, sáv 0.6–1.6)' }),
    findingFromGate({ kapu: 'T3', uzenet: 'a mag kapui (npm run check) bukottak — .tema/naplo/check.log' }, { detail: ['not ok 687 - x'] }),
    findingFromGate({ kapu: 'T2', uzenet: 'tsc bukott' }, { detail: ['src/tenant/layout/components/Footer.tsx(3,1): error TS1005: x'] }),
  ];
  const m = red(3);
  const store = storeWith({ [findingsKey(JOB)]: findingsJson(findingsDocument(JOB, list, NOW)) });
  const doc = await jobFindings(store, m);
  assert.equal(doc?.findings.length, 3);
  const base = munkaValaszKi(m, 'https://pelda-studio.example', NOW);
  for (const lang of ['hu', 'en'] as const) {
    const a = withFindings(base, m, doc, lang) as { hiba: { kod: string; leletek: number; message: string; nextStep: string; findings: (JobFinding & { whatToDo: string })[] }; nextStep: string; allapot: string };
    // what an older plugin reads is still there
    assert.deepEqual([a.allapot, a.hiba.kod, a.hiba.leletek, a.hiba.message], ['hiba', 'kapu_piros', 3, MUNKA_HIBAK.kapu_piros.message]);
    assert.deepEqual(a.hiba.findings.map((f) => [f.gate, f.cause, f.page, f.section, f.file]), [
      ['T6', 'design', 'Fooldal.dc.html', '1. kartyak', 'Fooldal.dc.html'],
      ['T3', 'studio', null, null, null],
      ['T2', 'steps', null, null, 'src/tenant/layout/components/Footer.tsx'],
    ]);
    for (const f of a.hiba.findings) {
      assert.equal(f.whatToDo, resolveCopy(`mcp.next.designJob.finding.${findingTextKey(f)}`, null, lang));
      assert.ok(f.whatToDo.length > 40);
    }
    assert.match(a.nextStep, /hiba\.findings/);
    assert.match(a.nextStep, /start_design_job/);
    assert.doesNotMatch(JSON.stringify(a), SEND_OFF_RE, `${lang}: nothing sends the person to somebody else`);
    assert.doesNotMatch(JSON.stringify(a), /\/home\/|\.tema\/naplo/, 'no machine path and no log pointer in the answer');
  }
  assert.match(String(withFindings(base, m, doc, 'hu').nextStep), /3 ellenőrzésen akadt el/);
  assert.match(String(withFindings(base, m, doc, 'en').nextStep), /stopped on 3 checks/);
  // the Studio's own check says so and asks for no change of the design
  assert.match(resolveCopy('mcp.next.designJob.finding.studio', null, 'hu'), /Studio következő frissítése/);
  assert.match(resolveCopy('mcp.next.designJob.finding.design', null, 'en'), /upload it as a new version/);
});

test('DF-07 no findings parked, a capped list, and every job that did not end on the gates', async () => {
  const m = red(25);
  const base = munkaValaszKi(m, 'https://pelda-studio.example', NOW);
  // an older worker parked nothing: the answer keeps the count and names the step that still works
  const none = withFindings(base, m, await jobFindings(storeWith({}), m), 'hu') as { hiba: Record<string, unknown>; nextStep: string };
  assert.equal(none.hiba.findings, undefined);
  assert.equal(none.hiba.leletek, 25);
  assert.match(none.nextStep, /nincs tárolt leletlista/);
  assert.doesNotMatch(none.nextStep, SEND_OFF_RE);
  // not JSON, or not the closed shape: absent, never a throw
  const warn = console.warn;
  console.warn = () => undefined;
  try {
    assert.equal(await jobFindings(storeWith({ [findingsKey(JOB)]: '{not json' }), m), null);
    assert.equal(await jobFindings(storeWith({ [findingsKey(JOB)]: '{"v":2}' }), m), null);
  } finally {
    console.warn = warn;
  }
  // more than the cap: the next step says how many of how many are listed
  const one = findingFromGate({ kapu: 'T9', uzenet: 'Fooldal.dc.html: „Nyitva hétfőtől" — sehol' });
  const capped = findingsDocument(JOB, Array.from({ length: 25 }, () => one), NOW);
  const part = withFindings(base, m, capped, 'hu') as { hiba: { findings: unknown[] }; nextStep: string };
  assert.equal(part.hiba.findings.length, FINDINGS_MAX);
  assert.match(part.nextStep, /az első 20 lelet áll a\(z\) 25 közül/);
  // any other end, and any other state, is untouched and never reads the findings document
  const reads: string[] = [];
  const spy: ContentStore = { ...storeWith({}), read: async (p) => (reads.push(p), null) };
  for (const other of [job(), job({ allapot: 'fut' }), job({ allapot: 'hiba', hiba: { kod: 'futtato_hiba' } }), job({ allapot: 'hiba', hiba: { kod: 'telepites_bukott' } })]) {
    assert.equal(endedOnGates(other), false);
    assert.equal(await jobFindings(spy, other), null);
    const a = munkaValaszKi(other, 'https://pelda-studio.example', NOW);
    assert.equal(withFindings(a, other, capped, 'hu'), a);
  }
  assert.deepEqual(reads, []);
});

test('DF-08 the job record keeps its closed shape: a record with a findings field still reads as absent, so the findings live beside it', () => {
  const m = red(2);
  const warn = console.warn;
  console.warn = () => undefined;
  try {
    assert.ok(munkaOlvas(JOB, JSON.parse(JSON.stringify(m))));
    assert.equal(munkaOlvas(JOB, { ...JSON.parse(JSON.stringify(m)), hiba: { kod: 'kapu_piros', leletek: 2, findings: [] } }), null);
  } finally {
    console.warn = warn;
  }
  assert.match(findingsKey(JOB), /^design\/munkak\/dm-20261206-abc123\/findings\.json$/);
});

test('DF-08b a red job is not retried unasked: every text for Claude asks the person first and says it is a full run', () => {
  const asks = { hu: [/kérdezd meg/i, /teljes újabb futás/, /igen/], en: [/ask the editor/i, /full new run/, /yes/] } as const;
  for (const lang of ['hu', 'en'] as const) {
    const cat = JSON.parse(readFileSync(join(import.meta.dirname, '..', '..', '..', 'messages', 'mag', `${lang}.json`), 'utf8')) as { mcp: { tools: { get_design_job: { next: string } }; next: { designJob: Record<string, string> } } };
    // the per-finding advice is read with redEnd: it says what to do IN the new job, never to start one
    const findingTexts = (cat.mcp.next.designJob as unknown as { finding: Record<string, string> }).finding;
    for (const [key, text] of Object.entries(findingTexts)) assert.doesNotMatch(text, lang === 'hu' ? /(?<!hogy )\b[Ii]ndíts(d)? (újra|új munkát)|, és indíts|aztán indíts/ : /(^|\. |, |and )[Ss]tart a new job/, `${lang} finding.${key}`);
    for (const [where, text] of [['redEnd', cat.mcp.next.designJob.redEnd!], ['redEndNoFindings', cat.mcp.next.designJob.redEndNoFindings!], ['get_design_job.next', cat.mcp.tools.get_design_job.next]] as const) {
      for (const re of asks[lang]) assert.match(text, re, `${lang} ${where}`);
    }
  }
  for (const kod of MUNKA_HIBA_KODOK) {
    const answer = munkaValaszKi(job({ allapot: 'hiba', hiba: { kod } }), 'https://pelda-studio.example', NOW) as { nextStep: string; hiba: { nextStep: string } };
    const step = String(answer.nextStep);
    assert.match(answer.hiba.nextStep, /csak a szerkesztő igenje után/, `hiba.nextStep ${kod}`);
    assert.match(step, /Új munkát csak a szerkesztő igenje után indíts: az egy teljes újabb futás\./, kod);
  }
  assert.doesNotMatch(MUNKA_HIBAK.kapu_piros.nextStep, /aztán új munkát indít/);
});

test('DF-09 no design-job sentence sends the person to a team, an operator or a developer (states, errors, next steps, tool descriptions; hu and en)', () => {
  const texts: [string, string][] = [];
  for (const s of MUNKA_ALLAPOTOK) texts.push([`state ${s}`, ALLAPOT_SZOVEG[s]]);
  for (const k of MUNKA_HIBA_KODOK) texts.push([`error ${k}`, `${MUNKA_HIBAK[k].message} ${MUNKA_HIBAK[k].nextStep}`]);
  // every next step the job answer can give: each state, a long wait, each error, an error state with no code
  const preview = { elonezet: 'https://pelda-preview.example', atvetel: { lapok: 1, szovegek: 1, seo: 0, beallitas: 0, nemAtvitt: [] } };
  const variants: DesignMunka[] = [
    ...MUNKA_ALLAPOTOK.map((allapot: MunkaAllapot) => job({ allapot, ...(allapot === 'elonezeten' ? preview : {}) })),
    job({ kerve: new Date(NOW.getTime() - 45 * 60_000).toISOString() }),
    ...MUNKA_HIBA_KODOK.map((kod) => job({ allapot: 'hiba' as const, hiba: { kod } })),
    job({ allapot: 'elonezeten', ...preview, hiba: { kod: 'elvetes_bukott' } }),
    job({ allapot: 'elonezeten', ...preview, hiba: { kod: 'elvetes_bukott', leletek: 1 } }),
  ];
  for (const v of variants) texts.push([`answer ${v.allapot}/${v.hiba?.kod ?? '-'}`, JSON.stringify(munkaValaszKi(v, 'https://pelda-studio.example', NOW))]);
  texts.push(['start answer', JSON.stringify(inditasValaszKi(job(), 'https://pelda-studio.example'))]);
  // the catalogue: the design job's tool descriptions and next steps, in both languages
  for (const lang of ['hu', 'en'] as const) {
    const cat = JSON.parse(readFileSync(join(import.meta.dirname, '..', '..', '..', 'messages', 'mag', `${lang}.json`), 'utf8')) as { mcp: { tools: Record<string, unknown>; next: Record<string, Record<string, unknown>> } };
    for (const tool of ['analyze_design', 'start_design_job', 'get_design_job', 'get_design_pack', 'submit_design_pack']) texts.push([`${lang} ${tool}`, JSON.stringify(cat.mcp.tools[tool])]);
    texts.push([`${lang} designJob`, JSON.stringify(cat.mcp.next.designJob)]);
    texts.push([`${lang} designAnalysis.ready`, String(cat.mcp.next.designAnalysis!.ready)]);
  }
  assert.ok(texts.length > 40, 'the sweep reads the copy');
  for (const [where, t] of texts) assert.doesNotMatch(t, SEND_OFF_RE, where);
  // the long wait says what happens, not whom to ask
  const waiting = munkaValaszKi(job({ kerve: new Date(NOW.getTime() - 45 * 60_000).toISOString() }), 'https://pelda-studio.example', NOW) as { nextStep: string };
  assert.match(waiting.nextStep, /45 perce sorban áll/);
  assert.match(waiting.nextStep, /a munka nem vész el/);
});

/* ── T1: the finding names its file and says whose write it was (the branches of the boundary finding) ── */

test('DF-T1 a boundary finding on a file only the steps can write names it and is the steps\' to clear; no new job that ends the same', () => {
  const f = findingFromGate({ kapu: 'T1', uzenet: 'határon kívüli módosítás: src/lib/ceg.ts' });
  assert.deepEqual([f.gate, f.file, f.page, f.cause], ['T1', 'src/lib/ceg.ts', null, 'steps']);
  for (const lang of ['hu', 'en'] as const) {
    const t = findingOut(f, lang).whatToDo;
    assert.equal(t, resolveCopy('mcp.next.designJob.finding.boundary', null, lang));
    assert.doesNotMatch(t, SEND_OFF_RE);
  }
  assert.match(findingOut(f, 'en').whatToDo, /In the new job, take the change to the named file out of the output of the steps/);
});

test('DF-T1b a boundary finding on a label file the run merges into says the gate cannot tell, and names the way out for both cases', () => {
  for (const file of RUN_MERGE_FILES) {
    const f = findingFromGate({ kapu: 'T1', uzenet: `határon kívüli módosítás: ${file}` });
    assert.deepEqual([f.file, f.cause], [file, 'unknown']);
    assert.equal(findingTextKey(f), 'boundaryUnclear');
  }
  const en = findingOut(findingFromGate({ kapu: 'T1', uzenet: 'határon kívüli módosítás: messages/tenant/en.json' }), 'en').whatToDo;
  assert.match(en, /cannot tell who wrote/);
  assert.match(en, /If it did not, the Studio caused it/);
  assert.match(en, /a new job would end the same/);
  assert.doesNotMatch(en, SEND_OFF_RE);
  const hu = findingOut(findingFromGate({ kapu: 'T1', uzenet: 'határon kívüli módosítás: messages/tenant/hu.json' }), 'hu').whatToDo;
  assert.match(hu, /nem tudja megmondani, ki írt bele/);
  assert.match(hu, /egy új munka ugyanígy végződne/);
});

test('DF-T1c the T1 file is read as the gate wrote it: another file of the catalogue is the steps\', a path of the machine is cut, an odd line keeps the old reading', () => {
  assert.equal(findingFromGate({ kapu: 'T1', uzenet: 'határon kívüli módosítás: messages/mag/hu.json' }).cause, 'steps');
  assert.equal(findingFromGate({ kapu: 'T1', uzenet: 'határon kívüli módosítás: messages/tenant/de.json' }).cause, 'steps');
  const odd = findingFromGate({ kapu: 'T1', uzenet: 'valami más' });
  assert.deepEqual([odd.file, odd.cause], [null, 'steps']);
  // a finding on the label file stays inside the closed shape
  const doc = findingsDocument(JOB, [findingFromGate({ kapu: 'T1', uzenet: 'határon kívüli módosítás: messages/tenant/hu.json' })], NOW);
  assert.equal(readFindings(JOB, JSON.parse(findingsJson(doc)))?.findings[0]?.cause, 'unknown');
});

test('DF-T6L the pair-ratio finding gets its own advice (hu + en) and keeps the per-section lines as detail', () => {
  const lines = ['terv 2. proza (s2), 700 px, 2/8. hely: a téma 2. szakasza áll a helyén, más szereppel (kartyak, 710 px)', 'terv 4. galeria (s4), 350 px, 4/8. hely: a témában nincs ilyen szerepű szakasz'];
  const f = findingFromGate({ kapu: 'T6', uzenet: 'Fooldal.dc.html: a terv 9 szakaszából 7 talál párt (78% < 80%), legalább 8 kell' }, { detail: lines });
  assert.equal(f.cause, 'design');
  assert.deepEqual(f.detail, lines);
  assert.equal(findingTextKey(f), 'layoutMatch');
  for (const lang of ['hu', 'en'] as const) {
    const t = findingOut(f, lang).whatToDo;
    assert.equal(t, resolveCopy('mcp.next.designJob.finding.layoutMatch', null, lang));
    assert.doesNotMatch(t, SEND_OFF_RE);
  }
  // the height finding of the same gate keeps the general advice
  assert.equal(findingTextKey(findingFromGate({ kapu: 'T6', uzenet: 'Fooldal.dc.html 1. kartyak: magasság 1476 px a terv 911 px-éhez (× 1.62, sáv 0.6–1.6)' })), 'design');
});

test('DF-T6La an accented design page name still gets the layout-match advice', () => {
  const f = findingFromGate({ kapu: 'T6', uzenet: 'Főoldal.dc.html: a terv 9 szakaszából 7 talál párt (78% < 80%), legalább 8 kell' });
  assert.equal(findingTextKey(f), 'layoutMatch');
});
