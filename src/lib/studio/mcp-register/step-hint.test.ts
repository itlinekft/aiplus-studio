/**
 * `next-step-server-hint` tasks 1.3 and 1.4: which tool answers carry `buttonHandoff` and `nextStepOffer`, the
 * "changed nothing" filter, the switch read, and the wiring in `index.ts` (pinned from its source: `index.ts` cannot be
 * imported by `node --test`).
 *
 * The "changed nothing" answers are built by the tools' own answer builders where one exists, so a shape that drifts
 * fails here. Invented hosts, names and addresses only; an empty temp store where a store is needed, so the suite
 * passes the same in a tenant tree.
 */
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import type { ContentStore } from '../../content-store/contract.ts';
import { createFileStore } from '../../content-store/store-file.ts';
import { setSearchConsoleVerificationValasz } from '../../kereso-konzol/mcp.ts';
import { setBrandKitValasz } from '../../marka/mcp.ts';
import { removeSubscriberAnswer } from '../../newsletter/tools-mcp.ts';
import { createMemoryAuditBackend } from '../audit/index.ts';
import { setCompanyDetailsValasz } from '../ceg-mcp.ts';
import { setSiteFrameFieldValasz } from '../keret-mcp.ts';
import type { MentesFuggosegek } from '../lap-mentes.ts';
import { mcpNext } from '../mcp-copy.ts';
import type { MenuEredmeny } from '../menu-muvelet.ts';
import type { NyelviValtozatEredmeny } from '../nyelvi-valtozat.ts';
import { setPageFieldsAnswer } from '../page-fields-mcp.ts';
import { restoreSiteSnapshotAnswer } from '../site-snapshot-mcp.ts';
import { GUIDE_SWITCH_LINE, nextStepOffersOn, setSkillSupplement } from '../skill-supplements.ts';
import { kikuldesValaszKi } from '../social-mcp.ts';
import { STUDIO_TOOLS } from '../tool-katalogus.ts';
import type { Subject } from '../types.ts';
import { studioToolSource } from './__fixtures__/source.ts';
import {
  BUTTON_HANDOFF_FIELD,
  HANDOFF_READS,
  NEXT_STEP_OFFER_FIELD,
  NO_OFFER_WRITES,
  OFFER_AFTER_DONE_READS,
  changedSomething,
  stepHintRule,
  withStepHint, COMPUTED_STEP_WRITES, STEP_TIMEOUT_MS, type ComputedStep,
  type StepHintTextKey,
  type StepHintTool,
} from './step-hint.ts';

// ── helpers ────────────────────────────────────────────────────────────────────────────────────────────────────────

type Body = Record<string, unknown>;
type Result = { content: { type: string; text?: unknown }[]; isError?: boolean };

/** A reader's answer: the body alone, as `olvasoJson` serialises it. */
const answer = (body: unknown): Result => ({ content: [{ type: 'text', text: JSON.stringify(body, null, 2) }] });
/** A writer's answer: `iroValasz` appends the structural context to the body. */
const written = (body: Body): Result => answer({ ...body, kontextus: { lapok: 4, cikkek: 2 } });
const parsed = (r: Result, part = 0): Body => JSON.parse(String(r.content[part]?.text)) as Body;

const writeTool = (name: string): StepHintTool => ({ name, readOnlyHint: false });
const readTool = (name: string): StepHintTool => ({ name, readOnlyHint: true });

/** Marker sentences: which catalogue key landed in which field. */
const TEXT = (key: StepHintTextKey): string => `<${key}>`;
/** The real Hungarian catalogue sentences. */
const hu = (key: StepHintTextKey): string => mcpNext(`step.${key}`, null, 'hu');

/** A switch reader that counts its calls. */
function offers(value: boolean) {
  const state = { reads: 0 };
  return {
    state,
    read: () => {
      state.reads += 1;
      return value;
    },
  };
}
const ON = () => true;
/** The field of an answer that computes nothing: the rule and the tool to call. */
const call = (rule: string) => ({ rule, call: 'studio_get_next_step' });
const ruleOf = (v: Body): string => (v[NEXT_STEP_OFFER_FIELD] as { rule: string }).rule;
const OFF = () => false;

/** Runs `fn` with `console.warn` captured; returns what it logged. */
async function captureWarnings(fn: () => Promise<void>): Promise<string[]> {
  const warn = console.warn;
  const logged: string[] = [];
  console.warn = (...parts: unknown[]) => void logged.push(parts.map(String).join(' '));
  try {
    await fn();
  } finally {
    console.warn = warn;
  }
  return logged;
}

/** The hint on a writer's answer of `tool`, with marker sentences; returns the parsed body. */
async function hintedWrite(tool: string, body: Body, on = true): Promise<Body> {
  return parsed(await withStepHint(written(body), writeTool(tool), on ? ON : OFF, TEXT));
}

const STUDIO = 'https://pelda-studio.example.test';
const DRAFT_SAVED = setPageFieldsAnswer({ ok: true, path: 'rolunk', locale: 'hu', written: ['hero/title'], unchanged: [], version: 'abc123', languages: ['hu'] } as never);

const catalogue = new Map(STUDIO_TOOLS.map((t) => [t.name, t]));
const WRITE_TOOLS = STUDIO_TOOLS.filter((t) => !t.readOnly).map((t) => t.name);
const READ_TOOLS = STUDIO_TOOLS.filter((t) => t.readOnly).map((t) => t.name);

// ── the closed table (design D2) ───────────────────────────────────────────────────────────────────────────────────

test('STEP-01 every name in the table is a catalogue tool of the class the table means', () => {
  for (const name of [...HANDOFF_READS, ...OFFER_AFTER_DONE_READS, ...NO_OFFER_WRITES]) {
    assert.ok(catalogue.has(name), `${name} is in the table and not in the tool catalogue`);
  }
  for (const name of [...HANDOFF_READS, ...OFFER_AFTER_DONE_READS]) {
    assert.equal(catalogue.get(name)!.annotations.readOnlyHint, true, `${name} is listed as a read and the catalogue says it writes`);
  }
  for (const name of NO_OFFER_WRITES) {
    assert.equal(catalogue.get(name)!.annotations.readOnlyHint, false, `${name} is listed as a write and the catalogue says it reads`);
  }
  for (const list of [HANDOFF_READS, OFFER_AFTER_DONE_READS, NO_OFFER_WRITES]) {
    assert.equal(new Set(list).size, list.length, 'a name is listed twice');
  }
});

test('STEP-02 the table is the one of design D2, name by name', () => {
  assert.deepEqual([...HANDOFF_READS].sort(), ['get_brand_kit', 'get_design_job', 'get_social_post', 'request_go_live', 'studio_list_editors']);
  assert.deepEqual(
    [...NO_OFFER_WRITES].sort(),
    ['create_brand_upload', 'create_design_upload', 'create_image_upload', 'render_social_post_image', 'start_design_job', 'studio_create_site_snapshot', 'studio_set_skill_supplement', 'submit_design_pack'],
  );
  assert.deepEqual(
    [...OFFER_AFTER_DONE_READS].sort(),
    ['get_brand_kit', 'get_company_details', 'get_page_layout', 'get_site_frame', 'get_site_structure', 'get_social_post', 'request_go_live', 'studio_get_page_history'],
  );
});

test('STEP-03 the rule over the whole catalogue: every write tool hands off, a read only when the table lists it', () => {
  assert.ok(WRITE_TOOLS.length > 0 && READ_TOOLS.length > 0);
  for (const name of WRITE_TOOLS) {
    assert.deepEqual(stepHintRule(writeTool(name)), { handoff: true, offer: NO_OFFER_WRITES.includes(name) ? null : 'offerAfterChange' }, name);
  }
  for (const name of READ_TOOLS) {
    assert.deepEqual(
      stepHintRule(readTool(name)),
      { handoff: HANDOFF_READS.includes(name), offer: OFFER_AFTER_DONE_READS.includes(name) ? 'offerAfterDone' : null },
      name,
    );
  }
  // Only an explicit `readOnlyHint: false` is a write tool: a registration without the annotation gets nothing.
  assert.deepEqual(stepHintRule({ name: 'studio_some_future_tool', readOnlyHint: undefined }), { handoff: false, offer: null });
  // A listed write name registered as a read gets no write treatment.
  assert.deepEqual(stepHintRule(readTool('edit_menu')), { handoff: false, offer: null });
});

// ── Requirement: a hand-off to a Studio button ends on the kész sentence ───────────────────────────────────────────

test('STEP-10 a draft write with no skill loaded carries buttonHandoff with the kész sentence, the other fields unchanged', async () => {
  const before = written(DRAFT_SAVED);
  const r = await withStepHint(before, writeTool('studio_set_page_fields'), ON, hu);
  const v = parsed(r);
  assert.equal(v[BUTTON_HANDOFF_FIELD], hu('handoff'));
  assert.ok(String(v[BUTTON_HANDOFF_FIELD]).includes('„Ha megnyomtad, írd: kész.”'));
  const { [BUTTON_HANDOFF_FIELD]: _handoff, [NEXT_STEP_OFFER_FIELD]: _offer, ...rest } = v;
  assert.deepEqual(rest, parsed(before), 'the answer itself is untouched');
  assert.deepEqual(Object.keys(v).slice(-2), [BUTTON_HANDOFF_FIELD, NEXT_STEP_OFFER_FIELD], 'the two fields close the answer');
  assert.equal(r.content[0]!.text, JSON.stringify(v, null, 2), 'serialised like every tool answer');
});

test('STEP-11 offers switched off: the same write still carries buttonHandoff and carries no nextStepOffer', async () => {
  const v = parsed(await withStepHint(written(DRAFT_SAVED), writeTool('studio_set_page_fields'), OFF, hu));
  assert.equal(v[BUTTON_HANDOFF_FIELD], hu('handoff'));
  assert.ok(!(NEXT_STEP_OFFER_FIELD in v));
});

test('STEP-12 a new write tool is covered by its readOnlyHint alone, with no table row and no handler change', async () => {
  assert.ok(!catalogue.has('studio_some_future_write'));
  const v = await hintedWrite('studio_some_future_write', { ok: true, saved: 'x' });
  assert.equal(v[BUTTON_HANDOFF_FIELD], '<handoff>');
  assert.deepEqual(v[NEXT_STEP_OFFER_FIELD], call('<offerAfterChange>'));
  // The same name as a read tool, or with no annotation, is outside the table: the same object comes back.
  for (const readOnlyHint of [true, undefined]) {
    const before = answer({ ok: true });
    assert.equal(await withStepHint(before, { name: 'studio_some_future_read', readOnlyHint }, ON, TEXT), before);
  }
});

test('STEP-13 an answer that is no JSON object comes back unchanged, the same object, and the switch is not read', async () => {
  const sw = offers(true);
  const tool = writeTool('studio_set_page_fields');
  const plain: Result = { content: [{ type: 'text', text: 'Mentve a piszkozatba.' }] };
  const list = answer([{ ok: true }]);
  const image: Result = { content: [{ type: 'image', text: undefined }] };
  const jsonString = answer('ok');
  const jsonNull = answer(null);
  const noContent = { structuredContent: { ok: true } };
  const emptyContent: Result = { content: [] };
  for (const before of [plain, list, image, jsonString, jsonNull, noContent, emptyContent, null, undefined, 'x', 7]) {
    assert.equal(await withStepHint(before, tool, sw.read, TEXT), before, JSON.stringify(before));
  }
  assert.equal(sw.state.reads, 0);
});

test('STEP-14 a mixed answer: only the JSON-object part gets the fields, the other parts are the same objects', async () => {
  const text = { type: 'text', text: 'szöveg' };
  const image = { type: 'image', data: 'AA==', mimeType: 'image/png' };
  const before = { content: [text, { type: 'text', text: JSON.stringify({ ok: true }) }, image] };
  const r = await withStepHint(before, writeTool('set_block_image'), ON, TEXT);
  assert.equal(r.content[0], text);
  assert.equal(r.content[2], image);
  assert.deepEqual(JSON.parse(String((r.content[1] as { text?: unknown }).text)), { ok: true, [BUTTON_HANDOFF_FIELD]: '<handoff>', [NEXT_STEP_OFFER_FIELD]: call('<offerAfterChange>') });
});

test('STEP-15 buttonHandoff is on every outcome of a write tool: a plan, a refusal, an unchanged answer, a tool error', async () => {
  const outcomes: Body[] = [
    { ok: true, fazis: 'terv', tervAzonosito: 't-1' },
    { ok: false, kod: 'nincs-jog', nextStep: 'Kérd meg az admint.' },
    { ok: true, irva: false },
  ];
  for (const body of outcomes) {
    const v = await hintedWrite('set_company_details', body);
    assert.equal(v[BUTTON_HANDOFF_FIELD], '<handoff>', JSON.stringify(body));
    assert.ok(!(NEXT_STEP_OFFER_FIELD in v), JSON.stringify(body));
  }
  const failed = await withStepHint({ isError: true, ...written({ error: 'blocked' }) }, writeTool('set_company_details'), ON, TEXT);
  assert.equal(failed.isError, true);
  assert.equal(parsed(failed)[BUTTON_HANDOFF_FIELD], '<handoff>');
  assert.ok(!(NEXT_STEP_OFFER_FIELD in parsed(failed)), 'a tool error finished nothing');
});

test('STEP-16 the reads that hand the person a button carry buttonHandoff, with the offers on or off', async () => {
  for (const name of HANDOFF_READS) {
    for (const on of [ON, OFF]) {
      const v = parsed(await withStepHint(answer({ ok: true, studioUrl: `${STUDIO}/studio/` }), readTool(name), on, TEXT));
      assert.equal(v[BUTTON_HANDOFF_FIELD], '<handoff>', name);
    }
  }
});

// ── Requirement: a finished change is told to offer one next step ──────────────────────────────────────────────────

const MENU_PLAN = { path: 'menu', muveletek: [{ fajta: 'hozzaad', cimke: 'Árak' }] } as unknown as Extract<MenuEredmeny, { fazis: 'terv' }>['terv'];

test('STEP-20 a change applied on a chat yes: edit_menu applies a plan and the answer carries nextStepOffer', async () => {
  const applied: MenuEredmeny = { ok: true, fazis: 'alkalmazva', terv: MENU_PLAN, tervAzonosito: 't-1', verzio: 'abc123', uzenet: 'A menü mentve.' };
  const v = await hintedWrite('edit_menu', { ...applied, kovetkezoLepes: 'Mondd el, mi változott.' });
  assert.deepEqual(v[NEXT_STEP_OFFER_FIELD], call('<offerAfterChange>'));
  assert.equal(v[BUTTON_HANDOFF_FIELD], '<handoff>');
  assert.ok(!(NEXT_STEP_OFFER_FIELD in (await hintedWrite('edit_menu', { ...applied }, false))), 'offers off');
});

test('STEP-21 a plan, a stale plan or a refusal carries no nextStepOffer, and the switch is not read for it', async () => {
  const plan: MenuEredmeny = { ok: true, fazis: 'terv', terv: MENU_PLAN, tervAzonosito: 't-1' };
  // A stale plan as today's tools answer it: a refusal that carries the new plan.
  const stale = { ok: false, kod: 'elavult-terv', hiba: 'A terv elavult.', terv: MENU_PLAN, tervAzonosito: 't-2' };
  const refusal = { ok: false, kod: 'nincs-jog', hiba: 'Nincs jogod a menühöz.' };
  const variantPlan: NyelviValtozatEredmeny = { ok: true, fazis: 'terv', terv: { sorok: [] } as never, tervAzonosito: 't-3' };
  const sw = offers(true);
  for (const [tool, body] of [
    ['edit_menu', plan],
    ['edit_menu', stale],
    ['edit_menu', refusal],
    ['create_language_variant', variantPlan],
    ['approve_social_post', { ok: true, fazis: 'terv', jovahagyhato: true, tervAzonosito: 't-4' }],
  ] as const) {
    const v = parsed(await withStepHint(written({ ...body }), writeTool(tool), sw.read, TEXT));
    assert.ok(!(NEXT_STEP_OFFER_FIELD in v), `${tool} ${JSON.stringify(body).slice(0, 60)}`);
    assert.equal(v[BUTTON_HANDOFF_FIELD], '<handoff>');
  }
  assert.equal(sw.state.reads, 0, 'no document read for an answer that cannot carry the offer');
});

test('STEP-22 an English-keyed plan (site snapshot restore, newsletter removal) carries no nextStepOffer', async () => {
  const snapshotPlan = restoreSiteSnapshotAnswer({
    ok: true,
    phase: 'plan',
    planId: 'p-1',
    snapshot: { id: 's-1', name: 'Indulás előtt' } as never,
    changes: [],
    counts: { restore: 1, addBack: 0, remove: 0, goesLive: 0, goesHidden: 0, byKind: {} },
    warning: 'A visszaállítás az élő oldalt is átírja.',
    message: 'Egy lap áll vissza.',
  });
  assert.equal(snapshotPlan.phase, 'plan');
  assert.ok(!(NEXT_STEP_OFFER_FIELD in (await hintedWrite('studio_restore_site_snapshot', snapshotPlan))));

  const removalPlan = removeSubscriberAnswer({ ok: true, phase: 'plan', planId: '29000000.0123456789abcdef0123456789abcdef', listId: 3, listName: null, validMinutes: 10 });
  assert.equal(removalPlan.phase, 'plan');
  assert.ok(!(NEXT_STEP_OFFER_FIELD in (await hintedWrite('studio_remove_newsletter_subscriber', removalPlan))));
});

test('STEP-23 a draft that waits for a button: the write answer itself already says to offer after „kész”', async () => {
  const v = parsed(await withStepHint(written(DRAFT_SAVED), writeTool('studio_set_page_fields'), ON, hu));
  assert.equal(DRAFT_SAVED.savedTo, 'draft');
  assert.deepEqual(v[NEXT_STEP_OFFER_FIELD], call(hu('offerAfterChange')));
  assert.ok(ruleOf(v).includes('ha a változtatás nem vár gombra, most, ha vár, akkor, amikor azt írja, hogy kész.'));
});

test('STEP-24 the read after „kész”: get_page_layout carries the offer limited to a „kész” just said or a stuck go-live check', async () => {
  const layout = { ok: true, path: 'rolunk', locale: 'hu', blocks: [{ id: 'hero', type: 'hero' }], saved: false, next: 'Az elemek mezőit külön kérd.' };
  const v = parsed(await withStepHint(answer(layout), readTool('get_page_layout'), ON, hu));
  assert.deepEqual(v[NEXT_STEP_OFFER_FIELD], call(hu('offerAfterDone')));
  assert.ok(ruleOf(v).startsWith('Ha a szerkesztő most írta, hogy kész, vagy az általa kért élesítés-ellenőrzés elakadt,'));
  assert.ok(ruleOf(v).includes('Más olvasás után ne ajánlj.'));
  assert.ok(!(BUTTON_HANDOFF_FIELD in v), 'a layout read hands no button over');
  const off = await withStepHint(answer(layout), readTool('get_page_layout'), OFF, hu);
  assert.deepEqual(parsed(off), layout, 'offers off: the read is as it was');
});

test('STEP-25 each listed read carries the "after kész" text when the offers are on, and none when they are off', async () => {
  const bodies: Record<string, Body> = {
    get_page_layout: { ok: true, pages: [{ path: 'rolunk' }] },
    get_site_structure: { ok: true, menu: [], lapok: [] },
    get_company_details: { ok: true, ceg: { telefon: '+36 1 555 0100' }, studioUrl: `${STUDIO}/studio?tab=ceg` },
    get_site_frame: { ok: true, keret: {}, studioUrl: `${STUDIO}/studio?tab=keret`, nextStep: 'Nincs piszkozat.' },
    get_social_post: { ok: true, poszt: { id: 'p-1', allapot: 'piszkozat' }, studioUrl: `${STUDIO}/studio?tab=kozossegi` },
    get_brand_kit: { ok: true, elo: null, piszkozat: null, munka: null, studioUrl: `${STUDIO}/studio?tab=marka` },
    // The go-live check that got stuck: a blocker, and the person asked for it.
    request_go_live: { allapot: 'epul', mehet: false, blokkolo: [{ kod: 'nincs_adatkezelesi', message: 'Hiányzik az adatkezelési tájékoztató.' }], tanacs: [], studioUrl: `${STUDIO}/studio?tab=indulas&mod=agent`, nextStep: 'Előbb ezt javítsd.' },
    studio_get_page_history: { ok: true, path: 'rolunk', versions: [{ oid: 'abc123', kind: 'published' }] },
  };
  assert.deepEqual(Object.keys(bodies).sort(), [...OFFER_AFTER_DONE_READS].sort(), 'one body per listed read');
  for (const name of OFFER_AFTER_DONE_READS) {
    const on = parsed(await withStepHint(answer(bodies[name]), readTool(name), ON, TEXT));
    assert.deepEqual(on[NEXT_STEP_OFFER_FIELD], call('<offerAfterDone>'), name);
    assert.equal(BUTTON_HANDOFF_FIELD in on, HANDOFF_READS.includes(name), `${name}: buttonHandoff only on a read that hands a button over`);
    const off = parsed(await withStepHint(answer(bodies[name]), readTool(name), OFF, TEXT));
    assert.ok(!(NEXT_STEP_OFFER_FIELD in off), `${name}: offers off`);
  }
});

test('STEP-26 a read that is not about a step: szabalyok, cikk_audit and every read outside the table carry neither field', async () => {
  const sw = offers(true);
  const outside = READ_TOOLS.filter((n) => !HANDOFF_READS.includes(n) && !OFFER_AFTER_DONE_READS.includes(n));
  for (const name of ['szabalyok', 'cikk_audit', 'studio_get_guide', 'studio_get_newsletter_status']) {
    assert.ok(outside.includes(name), `${name} is a read outside the table`);
  }
  for (const name of outside) {
    const before = answer({ ok: true, supplements: { general: 'A javaslat egy mondat legyen.' }, nextStep: 'Olvasd el.' });
    assert.equal(await withStepHint(before, readTool(name), sw.read, TEXT), before, name);
  }
  assert.equal(sw.state.reads, 0);
});

test('STEP-27 each excluded write tool hands off and never offers, and the switch is not read for it', async () => {
  const sw = offers(true);
  for (const name of NO_OFFER_WRITES) {
    const v = parsed(await withStepHint(written({ ok: true, fazis: 'alkalmazva', uploadUrl: `${STUDIO}/api/feltoltes/1` }), writeTool(name), sw.read, TEXT));
    assert.equal(v[BUTTON_HANDOFF_FIELD], '<handoff>', name);
    assert.ok(!(NEXT_STEP_OFFER_FIELD in v), name);
  }
  assert.equal(sw.state.reads, 0);
});

test('STEP-28 every other write tool offers after an applied change', async () => {
  for (const name of WRITE_TOOLS.filter((n) => !NO_OFFER_WRITES.includes(n))) {
    const v = await hintedWrite(name, { ok: true, verzio: 'abc123' });
    assert.deepEqual(v[NEXT_STEP_OFFER_FIELD], call('<offerAfterChange>'), name);
    assert.equal(v[BUTTON_HANDOFF_FIELD], '<handoff>', name);
  }
});

test('STEP-29 the "changed nothing" filter is for write tools: a listed read carries its text whatever its body says', async () => {
  // The sentence limits itself („Más olvasás után ne ajánlj”); a read has no change to measure.
  for (const body of [{ ok: false, error: 'no_such_page' }, { ok: true, changed: false }, { ok: true, irva: false }, { ok: true, savedTo: 'nothing' }]) {
    const v = parsed(await withStepHint(answer(body), readTool('get_page_layout'), ON, TEXT));
    assert.deepEqual(v[NEXT_STEP_OFFER_FIELD], call('<offerAfterDone>'), JSON.stringify(body));
  }
  // A read that failed as a tool error carries none.
  const failed = await withStepHint({ isError: true, ...answer({ error: 'blocked' }) }, readTool('get_page_layout'), ON, TEXT);
  assert.ok(!(NEXT_STEP_OFFER_FIELD in parsed(failed)));
});

// ── the switch read (design D4) ────────────────────────────────────────────────────────────────────────────────────

test('STEP-30 the switch is read once per answer, whatever the number of parts', async () => {
  const sw = offers(true);
  const two = { content: [written({ ok: true }).content[0]!, written({ ok: true, verzio: 'b' }).content[0]!] };
  const r = await withStepHint(two, writeTool('set_block_image'), sw.read, TEXT);
  assert.equal(sw.state.reads, 1);
  assert.deepEqual(parsed(r, 0)[NEXT_STEP_OFFER_FIELD], call('<offerAfterChange>'));
  assert.deepEqual(parsed(r, 1)[NEXT_STEP_OFFER_FIELD], call('<offerAfterChange>'));
  // An applied part beside a plan part: one read, and only the applied part offers.
  const mixed = { content: [written({ ok: true, fazis: 'terv' }).content[0]!, written({ ok: true, fazis: 'alkalmazva' }).content[0]!] };
  const m = await withStepHint(mixed, writeTool('edit_menu'), sw.read, TEXT);
  assert.equal(sw.state.reads, 2);
  assert.ok(!(NEXT_STEP_OFFER_FIELD in parsed(m, 0)));
  assert.deepEqual(parsed(m, 1)[NEXT_STEP_OFFER_FIELD], call('<offerAfterChange>'));
});

test('STEP-31 a switch reader that throws or rejects costs only nextStepOffer; the warning names the error, never a text', async () => {
  const SECRET_TEXT = 'A javaslat rejtett szövege';
  class StoreDownError extends Error {
    override name = 'StoreDownError';
  }
  const throwing = () => {
    throw new StoreDownError(SECRET_TEXT);
  };
  const rejecting = () => Promise.reject(new StoreDownError(SECRET_TEXT));
  for (const read of [throwing, rejecting]) {
    let v: Body = {};
    const logged = await captureWarnings(async () => {
      v = parsed(await withStepHint(written(DRAFT_SAVED), writeTool('studio_set_page_fields'), read, TEXT));
    });
    assert.equal(v[BUTTON_HANDOFF_FIELD], '<handoff>', 'the tool answers as before, with the hand-off');
    assert.ok(!(NEXT_STEP_OFFER_FIELD in v));
    assert.equal(v.savedTo, 'draft');
    assert.equal(logged.length, 1);
    assert.match(logged[0]!, /StoreDownError/);
    assert.ok(!logged[0]!.includes(SECRET_TEXT));
  }
  // A reader that answers anything but `true` is off.
  for (const odd of ['yes', 1, null, undefined]) {
    const v = parsed(await withStepHint(written(DRAFT_SAVED), writeTool('studio_set_page_fields'), () => odd as unknown as boolean, TEXT));
    assert.ok(!(NEXT_STEP_OFFER_FIELD in v), String(odd));
  }
});

test('STEP-32 a store that cannot be read, through the real switch read: the answer goes out without nextStepOffer', async () => {
  const broken = {
    read: async () => {
      throw new Error('boom');
    },
  } as unknown as ContentStore;
  let v: Body = {};
  const logged = await captureWarnings(async () => {
    v = parsed(await withStepHint(written(DRAFT_SAVED), writeTool('studio_set_page_fields'), () => nextStepOffersOn(broken), hu));
  });
  assert.equal(v[BUTTON_HANDOFF_FIELD], hu('handoff'));
  assert.ok(!(NEXT_STEP_OFFER_FIELD in v));
  assert.equal(logged.length, 1, 'one warning, from the switch read');
});

test('STEP-33 any failure inside the hint returns the answer unchanged, the same object', async () => {
  const before = written(DRAFT_SAVED);
  const brokenCopy = (): string => {
    throw new Error('catalogue down');
  };
  let r: Result | undefined;
  const logged = await captureWarnings(async () => {
    r = await withStepHint(before, writeTool('studio_set_page_fields'), ON, brokenCopy);
  });
  assert.equal(r, before);
  assert.equal(logged.length, 1);
  // An empty sentence adds no field.
  assert.equal(await withStepHint(before, writeTool('studio_set_page_fields'), ON, () => ''), before);
});

test('STEP-34 a part that already carries a field keeps it', async () => {
  const v = await hintedWrite('studio_set_page_fields', { ok: true, [BUTTON_HANDOFF_FIELD]: 'saját', [NEXT_STEP_OFFER_FIELD]: 'saját ajánlat' });
  assert.equal(v[BUTTON_HANDOFF_FIELD], 'saját');
  assert.equal(v[NEXT_STEP_OFFER_FIELD], 'saját ajánlat');
});

const subject: Subject = {
  origin: 'machine',
  editor: { id: 'e-1', kind: 'human', email: 'a@pelda.hu', displayName: 'Próba', role: 'admin', status: 'active', tokenVersion: 1, secrets: [] },
};

test('STEP-35 the write that switches the offers off answers without nextStepOffer, and so does the next write', async () => {
  const root = mkdtempSync(join(tmpdir(), 'itstudio-step-hint-'));
  try {
    const store = createFileStore(root);
    const f: MentesFuggosegek = { store, subject, audit: { backend: createMemoryAuditBackend() } };
    const read = () => nextStepOffersOn(store);
    const nextWrite = async () => parsed(await withStepHint(written(DRAFT_SAVED), writeTool('studio_set_page_fields'), read, TEXT));
    assert.deepEqual((await nextWrite())[NEXT_STEP_OFFER_FIELD], call('<offerAfterChange>'), 'no document: the offers are on');

    const plan = await setSkillSupplement(f, { skill: 'site-guide', text: GUIDE_SWITCH_LINE });
    assert.ok(plan.ok && plan.fazis === 'terv', JSON.stringify(plan));
    if (!plan.ok || plan.fazis !== 'terv') return;
    const applied = await setSkillSupplement(f, { skill: 'site-guide', text: GUIDE_SWITCH_LINE, tervAzonosito: plan.tervAzonosito });
    assert.ok(applied.ok && applied.fazis === 'alkalmazva', JSON.stringify(applied));
    // The switch is read after the handler: here the handler has already written the line.
    const own = parsed(await withStepHint(written({ ...applied }), writeTool('studio_set_skill_supplement'), read, TEXT));
    assert.equal(own[BUTTON_HANDOFF_FIELD], '<handoff>');
    assert.ok(!(NEXT_STEP_OFFER_FIELD in own));
    const after = await nextWrite();
    assert.equal(after[BUTTON_HANDOFF_FIELD], '<handoff>');
    assert.ok(!(NEXT_STEP_OFFER_FIELD in after), 'the next write carries none either');
    const afterRead = parsed(await withStepHint(answer({ ok: true, pages: [] }), readTool('get_page_layout'), read, TEXT));
    assert.ok(!(NEXT_STEP_OFFER_FIELD in afterRead), 'nor does the read after „kész”');
    // Nothing of the guide's document reaches an answer: only the two catalogue sentences are added.
    assert.ok(!JSON.stringify(after).includes(GUIDE_SWITCH_LINE));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

// ── task 5: the merge review's shapes ──────────────────────────────────────────────────────────────────────────────

test('STEP-52 a live site\'s company change stored as a proposal offers after „kész”; the same code with nothing written does not', async () => {
  const proposed = setCompanyDetailsValasz({
    ok: false,
    hiba: 'szemely_teszi_elesre',
    uzenet: 'A javaslat elmentve.',
    studioUrl: `${STUDIO}/studio/?tab=ceg`,
    terv: {} as never,
    mezok: ['telefon'],
    javaslat: { id: 'j-1', letrehozva: '2026-12-08T10:00:00Z' },
    felulirt: null,
  } as never);
  assert.equal((await hintedWrite('set_company_details', proposed))[NEXT_STEP_OFFER_FIELD] !== undefined, true);
  assert.equal(NEXT_STEP_OFFER_FIELD in (await hintedWrite('set_company_details', proposed, false)), false, 'offers off');
  const refused = { ok: false, hiba: 'szemely_teszi_elesre', uzenet: 'Ezt a szerkesztő veti el.' };
  assert.equal(NEXT_STEP_OFFER_FIELD in (await hintedWrite('set_company_details', refused)), false);
});

test('STEP-53 a menu plan applied with no difference carries no offer', async () => {
  const same = { ok: true, fazis: 'alkalmazva', tervAzonosito: 't-1', verzio: null };
  assert.equal(NEXT_STEP_OFFER_FIELD in (await hintedWrite('edit_menu', same)), false);
  assert.equal(NEXT_STEP_OFFER_FIELD in (await hintedWrite('edit_menu', { ...same, verzio: 'abc123' })), true);
});

// ── task 1.4: the "changed nothing" filter, one test per shape, each built like the real answer ────────────────────

/** A write answer with the offers on: whether it carries the offer. */
const offered = async (tool: string, body: Body): Promise<boolean> => NEXT_STEP_OFFER_FIELD in (await hintedWrite(tool, body));

test('STEP-40 `ok: false`: a refusal (page fields the page does not hold) carries no offer', async () => {
  const refused = setPageFieldsAnswer({ ok: false, error: 'nem_szerkesztheto_mezo', message: 'Egy mező nem szerkeszthető.', rejected: [{ field: 'hero/nincs', reason: 'nincs ilyen mező' }] } as never);
  assert.equal(refused.ok, false);
  assert.equal(await offered('studio_set_page_fields', refused), false);
  assert.equal(await offered('studio_set_page_fields', DRAFT_SAVED), true, 'the saved draft does');
});

test('STEP-41 `fazis: terv`: a two-phase plan carries no offer; the applied answer does', async () => {
  const plan: NyelviValtozatEredmeny = { ok: true, fazis: 'terv', terv: { sorok: [] } as never, tervAzonosito: 't-1' };
  const applied: NyelviValtozatEredmeny = { ok: true, fazis: 'alkalmazva', terv: { sorok: [] } as never, tervAzonosito: 't-1', verzio: 'abc123', uzenet: 'A változat létrejött.' };
  assert.equal(await offered('create_language_variant', { ...plan, kovetkezoLepes: 'Mutasd meg a tervet.' }), false);
  assert.equal(await offered('create_language_variant', { ...applied, kovetkezoLepes: 'Mondd el.' }), true);
});

test('STEP-42 `fazis: elavult`: a stale plan answered with a new one carries no offer', async () => {
  // The two-phase core's own stale shape (`terv.ts` `ketFazisu`, and the door's `{ fazis, terv, uzenet }`): it has no `ok`.
  assert.equal(await offered('edit_menu', { fazis: 'elavult', terv: MENU_PLAN, uzenet: 'A terv elavult, itt az új.' }), false);
  // Today's MCP writers answer the same case as a refusal with the new plan: covered by `ok: false`.
  assert.equal(await offered('edit_menu', { ok: false, kod: 'elavult-terv', terv: MENU_PLAN, tervAzonosito: 't-2' }), false);
});

test('STEP-43 `phase: plan`: the English-keyed plans carry no offer; the applied restore and the removal do', async () => {
  const applied = restoreSiteSnapshotAnswer({
    ok: true,
    phase: 'applied',
    snapshot: { id: 's-1', name: 'Indulás előtt' } as never,
    counts: { restore: 1, addBack: 0, remove: 0 },
    changes: [],
    beforeRestore: { id: 's-2', name: 'Visszaállítás előtt' } as never,
    message: 'Visszaállítva.',
  });
  assert.equal(applied.phase, 'applied');
  assert.equal(await offered('studio_restore_site_snapshot', applied), true);
  const plan = removeSubscriberAnswer({ ok: true, phase: 'plan', planId: '29000000.0123456789abcdef0123456789abcdef', listId: 3, listName: 'Hírlevél', validMinutes: 10 });
  assert.equal(await offered('studio_remove_newsletter_subscriber', plan), false);
  const removed = removeSubscriberAnswer({ ok: true, phase: 'done', found: true, listId: 3 });
  assert.equal(await offered('studio_remove_newsletter_subscriber', removed), true);
});

test('STEP-44 `phase: unchanged`: a snapshot restore with no difference carries no offer', async () => {
  const unchanged = restoreSiteSnapshotAnswer({ ok: true, phase: 'unchanged', snapshot: { id: 's-1', name: 'Indulás előtt' } as never, message: 'Az oldal már ilyen.' });
  assert.equal(unchanged.phase, 'unchanged');
  assert.equal(await offered('studio_restore_site_snapshot', unchanged), false);
});

test('STEP-45 `irva: false`: the same company details, frame field or Search Console code again carries no offer', async () => {
  const ceg = { nev: 'Példa Kert Kft.', telefon: '+36 1 555 0100' } as never;
  const sameCompany = setCompanyDetailsValasz({ ok: true, irva: false, mezok: ['telefon'], ceg });
  assert.equal(sameCompany.irva, false);
  assert.equal(await offered('set_company_details', sameCompany), false);
  assert.equal(await offered('set_company_details', setCompanyDetailsValasz({ ok: true, irva: true, mezok: ['telefon'], ceg })), true);

  const sameFrame = setSiteFrameFieldValasz({ ok: true, irva: false, uzenet: 'Nincs változás.' }, `${STUDIO}/studio?tab=keret`);
  assert.equal(sameFrame.irva, false);
  assert.equal(await offered('set_site_frame_field', sameFrame), false);
  assert.equal(await offered('set_site_frame_field', setSiteFrameFieldValasz({ ok: true, irva: true, verzio: 'abc123', uzenet: 'Mentve a piszkozatba.' }, `${STUDIO}/studio?tab=keret`)), true);

  const sameCode = setSearchConsoleVerificationValasz({ ok: true, irva: false, ellenorzoKod: 'pelda-kod-0123456789' });
  assert.equal(sameCode.irva, false);
  assert.equal(await offered('set_search_console_verification', sameCode), false);
});

test('STEP-46 `changed: false`: the same tags, article fields or auto-connect setting again carries no offer', async () => {
  // `cikk-mentes.ts` `setArticleTags` and `setArticleFields`, and `auto-connect.ts` `setAutoConnect`, as they return.
  const sameTags = { ok: true, version: null, tags: ['kert'], draft: true, changed: false, message: 'A címkék már ezek voltak.' };
  const sameFields = { ok: true, draft: true, title: 'Téli faültetés', summary: 'Rövid összefoglaló.', summaryLength: 19, version: null, changed: false, message: 'A mezők már ezt tartalmazták.' };
  const sameAutoConnect = { ok: true, changed: false, autoConnect: { enabled: false, issuers: [] }, nextStep: 'Mondd el a szerkesztőnek.' };
  assert.equal(await offered('studio_set_article_tags', sameTags), false);
  assert.equal(await offered('studio_set_article_fields', sameFields), false);
  assert.equal(await offered('studio_set_auto_connect', sameAutoConnect), false);
  assert.equal(await offered('studio_set_article_tags', { ...sameTags, version: 'abc123', changed: true }), true);
  assert.equal(await offered('studio_set_auto_connect', { ...sameAutoConnect, changed: true }), true);
  // The three sources still answer with this key.
  const src = (file: string) => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
  assert.equal(src('cikk-mentes.ts').split('changed: false').length - 1, 2, 'cikk-mentes.ts: the tags and the fields answer');
  assert.match(src('auto-connect.ts'), /return \{ ok: true, changed: false, autoConnect: current,/);
});

test('STEP-47 `found: false`: an address the newsletter provider did not know carries no offer', async () => {
  const unknown = removeSubscriberAnswer({ ok: true, phase: 'done', found: false, listId: 3 });
  assert.equal(unknown.found, false);
  assert.equal(await offered('studio_remove_newsletter_subscriber', unknown), false);
});

/** A sent post as `kikuldesRogzit` returns it (`social-poszt-tar.ts`), with the view cut to what the answer reads. */
const sentPost = (extra: { marRogzitve: boolean; linkPotolva?: true }) =>
  kikuldesValaszKi(
    {
      ok: true,
      ...extra,
      poszt: { id: 'p-1', platform: 'facebook', kikuldesek: [{ kezi: true, permalink: 'https://facebook.example.test/p/1' }] },
      elonezet: {},
      findings: [],
      blokkolo: [],
      tervAzonosito: 't-1',
      lejart: false,
    } as never,
    STUDIO,
  );

test('STEP-48 `marRogzitve: true` without `linkPotolva`: a send already recorded carries no offer; a first record or an added link does', async () => {
  const again = sentPost({ marRogzitve: true });
  assert.equal(again.marRogzitve, true);
  assert.ok(!('linkPotolva' in again));
  assert.equal(await offered('record_social_post_sent', again), false);
  const linkAdded = sentPost({ marRogzitve: true, linkPotolva: true });
  assert.equal(linkAdded.linkPotolva, true);
  assert.equal(await offered('record_social_post_sent', linkAdded), true);
  assert.equal(await offered('record_social_post_sent', sentPost({ marRogzitve: false })), true);
});

test('STEP-49 a further shape, `savedTo: nothing`: page fields that already held the text carry no offer', async () => {
  const same = setPageFieldsAnswer({ ok: true, path: 'rolunk', locale: 'hu', written: [], unchanged: ['hero/title'] } as never);
  assert.equal(same.ok, true);
  assert.equal(same.savedTo, 'nothing');
  assert.equal(await offered('studio_set_page_fields', same), false);
});

test('STEP-50 a further shape, `ellenorzes: true`: a brand kit that was checked and not saved carries no offer', async () => {
  const checked = setBrandKitValasz({ ok: true, ellenorzes: true, keszlet: { szinek: {} } as never, hash: 'h-1', munka: null }, STUDIO);
  assert.equal(checked.ellenorzes, true);
  assert.equal(await offered('set_brand_kit', checked), false);
  const saved = setBrandKitValasz({ ok: true, ellenorzes: false, keszlet: { szinek: {} } as never, hash: 'h-1', munka: null }, STUDIO);
  assert.equal(saved.savedTo, 'draft');
  assert.equal(await offered('set_brand_kit', saved), true);
});

test('STEP-51 only the answer\'s own keys are read: a plan nested under another key is left to the sentence', async () => {
  // `create_page` saved the page and proposes a menu change beside it: the page is a finished step.
  const created = { ok: true, ut: 'arak', nyelvek: ['hu'], menuJavaslat: { fazis: 'terv', tervAzonosito: 't-9' }, nextStep: 'Kérdezd meg, kerüljön-e a menübe.' };
  assert.equal(changedSomething(created), true);
  assert.equal(await offered('create_page', created), true);
  assert.ok(hu('offerAfterChange').includes('Ne ajánlj, amíg gomb, kérdés vagy jóváhagyás vár'));
  // Unrelated values of the same keys do not count as "nothing changed".
  for (const body of [{ ok: true, fazis: 'alkalmazva' }, { phase: 'applied' }, { phase: 'done', found: true }, { irva: true }, { changed: true }, { marRogzitve: false }, { savedTo: 'draft' }, { ellenorzes: false }, {}]) {
    assert.equal(changedSomething(body), true, JSON.stringify(body));
  }
});

// ── the catalogue sentences (task 1.2, design D3) ──────────────────────────────────────────────────────────────────

test('STEP-60 the Hungarian sentences of studio-computed-next-step D3 and D6, byte for byte', () => {
  assert.equal(
    hu('handoff'),
    'Ha a válaszod a Studio egyik gombjához küldi a szerkesztőt, az utolsó mondata szó szerint ez legyen: „Ha megnyomtad, írd: kész.” Amíg a gomb vár, következő lépést ne ajánlj. Amikor azt írja, hogy kész, hívd a studio_get_next_step eszközt: abból látszik, vár-e még gomb. Amíg nem hívtad, ne mondd, hogy semmi nem vár. Amit a gomb változtatott, a Studio eszközeivel olvasd vissza, ne a böngészőből.',
  );
  assert.equal(
    hu('offerAfterChange'),
    'A szerkesztő kért változtatása után a válaszod végén egyetlen következő lépést ajánlj, a Studio mondatával. Ha ebben a mezőben step áll, a step.say az utolsó sorod, változtatás nélkül; a beszélgetés első ajánlatánál elé kerül az optOut mondat. Ha a step.key-t itt már ajánlottad, vagy a gomb az imént elutasította, a then.say jön; ha arra is igaz, nem ajánlasz. Ha call áll benne, a megnevezett eszközt hívd, és annak a válasza szerint ajánlj: ha a változtatás nem vár gombra, most, ha vár, akkor, amikor azt írja, hogy kész. Egy elvégzett lépéshez egy ajánlat tartozik. Ha a szerkesztő megkérdezi, mi jön most, a lépést akkor is mondd, ha már ajánlottad. Ne ajánlj, amíg gomb, kérdés vagy jóváhagyás vár, amíg a kérésében hátravan még valami, ha azt kérte, hogy ne, útmutató lépései között és ütemezett feladatban. A Studio lépése felülírja a skillek saját lépéslistáját.',
  );
  assert.equal(
    hu('offerAfterDone'),
    'Ha a szerkesztő most írta, hogy kész, vagy az általa kért élesítés-ellenőrzés elakadt, hívd a studio_get_next_step eszközt, és a válaszod végén annak a válasza szerint ajánlj egyetlen következő lépést. Más olvasás után ne ajánlj. Egy elvégzett lépéshez egy ajánlat tartozik. Ne ajánlj akkor sem, ha még vár az a gomb, amelyikhez küldted, ha kérdés vagy jóváhagyás nyitott, ha a szerkesztő azt kérte, hogy ne, útmutató lépései között és ütemezett feladatban. A Studio lépése felülírja a skillek saját lépéslistáját.',
  );
});

test('STEP-61 the English pair resolves, keeps the phrase the person writes verbatim, and names the same cases', () => {
  const en = (key: StepHintTextKey): string => mcpNext(`step.${key}`, null, 'en');
  for (const key of ['handoff', 'offerAfterChange', 'offerAfterDone'] as const) {
    for (const s of [hu(key), en(key)]) {
      assert.doesNotMatch(s, /\[mcp\.|\{|\}/, `${key}: the key did not resolve`);
      assert.ok(s.length > 100, key);
    }
    assert.notEqual(en(key), hu(key), `${key}: the English text is its own`);
    assert.ok(en(key).includes('„kész”'), `${key}: „kész” stays verbatim in en`);
  }
  assert.ok(en('handoff').includes('„Ha megnyomtad, írd: kész.”'));
  assert.match(en('handoff'), /offer no next step/);
  assert.match(en('handoff'), /with the Studio's tools, not from the browser/);
  for (const key of ['offerAfterChange', 'offerAfterDone'] as const) {
    assert.match(en(key), /exactly one next step/);
    assert.doesNotMatch(en(key), /site-guide/, `${key}: the step comes from the Studio, not from a skill`);
    assert.match(en(key), /replaces any step list a skill holds/);
    for (const none of ['asked you not to', 'walk-through', 'scheduled task', 'button', 'approval']) assert.ok(en(key).includes(none), `${key}: ${none}`);
  }
  assert.match(en('offerAfterChange'), /One finished step gets one offer/);
  for (const part of ['step.say', 'then.say', 'step.key', 'optOut', 'call the tool it names', 'when they write „kész”']) assert.ok(en('offerAfterChange').includes(part), part);
  assert.match(en('offerAfterDone'), /call studio_get_next_step/);
  assert.match(en('handoff'), /do not say that nothing is waiting/);
  assert.match(en('offerAfterChange'), /a button, a question or an approval is waiting/);
  assert.match(en('offerAfterDone'), /Do not offer after any other read\./);
});

// ── the wiring in `index.ts`, pinned from its source ───────────────────────────────────────────────────────────────

test('STEP-70 the one wrapper applies the hint beside browserHint, after the handler, with the real switch read', () => {
  const src = readFileSync(new URL('./index.ts', import.meta.url), 'utf8');
  assert.match(src, /import \{ hintTextFor, withStepHint, type StepHintTextKey \} from '@\/lib\/studio\/mcp-register\/step-hint';/);
  assert.match(src, /const server = withBrowserHintedTools\(studioServer\);/);
  // The answer passes browserHint, then the step hint, with the tool's name and the registration's own annotation.
  assert.match(src, /const browserHinted = withBrowserHint\(result, /);
  assert.match(src, /const tool = \{ name: String\(name\), readOnlyHint: readOnlyHintOf\(config\) \};/);
  assert.match(src, /return withStepHint\(browserHinted, tool, nextStepOffers, hintTextFor\(canPublish, stepHintText\), readStep\);/);
  // The caller's role is the request's own.
  assert.match(src, /can\(kontextus\(\)\.subject, 'content\.publish'\)/);
  assert.match(src, /\(config as \{ annotations\?: \{ readOnlyHint\?: unknown \} \} \| null \| undefined\)\?\.annotations\?\.readOnlyHint/);
  // The switch: this request's store, read by `nextStepOffersOn`; the sentences: `mcp.next.step.*`.
  assert.match(src, /const nextStepOffers = \(\): Promise<boolean> => nextStepOffersOn\(contentStore\(\)\.store\);/);
  assert.match(src, /const stepHintText = \(key: StepHintTextKey\): string => mcpNext\(`step\.\$\{key\}`\);/);
  // The step reader: this request's store and the Studio's own host.
  assert.match(src, /const readStep = \(tool\?: string\) => readAttachedStep\(contentStore\(\)\.store, studioEredet\(extra\), tool, canPublish\);/);
  // After the handler: the write that switches the offers off already answers without the field.
  const handlerAt = src.indexOf('const result = await handler(...args);');
  const hintAt = src.indexOf('return withStepHint(');
  assert.ok(handlerAt > 0 && hintAt > handlerAt, 'the hint is applied to the handler\'s finished answer');
  // The switch is read nowhere else in the wrapper: `withStepHint` decides whether to read it at all.
  assert.equal(src.split('nextStepOffersOn(').length - 1, 1);
});

test('STEP-71 every registration passes the catalogue\'s own annotations, so the catalogue\'s readOnlyHint is what the wrapper sees', () => {
  for (const t of STUDIO_TOOLS) {
    assert.ok(studioToolSource(t.name).includes(`annotations: leirat('${t.name}').annotations`), `${t.name}: the registration does not pass the catalogue annotations`);
  }
});

// ── studio-computed-next-step 4.1 — the computed form on the three writes that leave no button ──────────────────────

const COMPUTED = { step: { id: 'go_live', key: 'go_live:goLive', say: 'Következő lépés: …' }, then: null, optOut: 'Ha nem kérsz…' };
const APPLIED = { ok: true, fazis: 'alkalmazva', verzio: 'v2' };

/** A step reader that counts its calls. */
function readerOf(result: () => Promise<ComputedStep | null>) {
  const r = { calls: 0, read: (): Promise<ComputedStep | null> => (r.calls++, result()) };
  return r;
}
const hinted = async (tool: StepHintTool, body: Body, reader: () => Promise<ComputedStep | null>, on = ON, ms?: number) =>
  parsed(await withStepHint(written(body), tool, on, TEXT, reader, ms))[NEXT_STEP_OFFER_FIELD];

test('STEP-80 an applied edit_menu, set_integration or Search Console code carries the computed step and optOut', async () => {
  assert.deepEqual([...COMPUTED_STEP_WRITES], ['edit_menu', 'set_integration', 'set_search_console_verification']);
  for (const name of COMPUTED_STEP_WRITES) {
    const reader = readerOf(async () => COMPUTED);
    assert.deepEqual(await hinted(writeTool(name), APPLIED, reader.read), { rule: '<offerAfterChange>', ...COMPUTED }, name);
    assert.equal(reader.calls, 1, name);
  }
});

test('STEP-81 a plan, a refusal or offers switched off: no field, and the state is not read', async () => {
  const reader = readerOf(async () => COMPUTED);
  for (const body of [{ ok: true, fazis: 'terv' }, { ok: false, hiba: 'nincs-jog' }]) {
    assert.equal(await hinted(writeTool('edit_menu'), body, reader.read), undefined, JSON.stringify(body));
  }
  assert.equal(await hinted(writeTool('edit_menu'), APPLIED, reader.read, OFF), undefined);
  assert.equal(reader.calls, 0);
});

test('STEP-82 every other answer carries the call form and computes nothing: a draft, a company proposal, a read', async () => {
  const reader = readerOf(async () => COMPUTED);
  assert.deepEqual(await hinted(writeTool('studio_set_page_fields'), DRAFT_SAVED, reader.read), call('<offerAfterChange>'));
  const proposal = { ok: false, hiba: 'szemely_teszi_elesre', javaslat: { mezok: ['telefon'] } };
  assert.deepEqual(await hinted(writeTool('set_company_details'), proposal, reader.read), call('<offerAfterChange>'));
  assert.deepEqual(await hinted(readTool('get_page_layout'), { ok: true }, reader.read), call('<offerAfterDone>'));
  assert.equal(reader.calls, 0);
});

test('STEP-83 no step applies: the field is absent', async () => {
  const v = parsed(await withStepHint(written(APPLIED), writeTool('edit_menu'), ON, TEXT, async () => null));
  assert.equal(NEXT_STEP_OFFER_FIELD in v, false);
  assert.equal(v[BUTTON_HANDOFF_FIELD], '<handoff>');
});

test('STEP-84 a computation that throws or hangs gives the call form, never a failed answer', async (t) => {
  const warned: string[] = [];
  t.mock.method(console, 'warn', (line: string) => warned.push(line));
  const thrown = async (): Promise<ComputedStep | null> => {
    throw new TypeError('titkos szöveg');
  };
  assert.deepEqual(await hinted(writeTool('edit_menu'), APPLIED, thrown), call('<offerAfterChange>'));
  const started = Date.now();
  assert.deepEqual(await hinted(writeTool('edit_menu'), APPLIED, () => new Promise<never>(() => {}), ON, 20), call('<offerAfterChange>'));
  assert.ok(Date.now() - started < 2000);
  assert.equal(warned.length, 2);
  assert.ok(warned.every((line) => !line.includes('titkos')), warned.join(' | '));
  assert.equal(STEP_TIMEOUT_MS, 5000);
});
