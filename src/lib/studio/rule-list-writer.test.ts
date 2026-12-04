import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import type { ContentStore } from '../content-store/contract.ts';
import { createFileStore } from '../content-store/store-file.ts';
import { createMemoryAuditBackend } from './audit/index.ts';
import type { MentesFuggosegek } from './lap-mentes.ts';
import { RULE_ENTRY_MAX_CHARS, addRuleEntry } from './rule-list-writer.ts';
import { RULE_LIST_KINDS, readRuleLists, ruleListKey } from './rule-lists.ts';
import type { EditorRole, Subject } from './types.ts';

// SELFTEST — `shared-studio-plugin` task 5.2. An empty temp store per test, invented lists only: no tenant file is read.

const subject = (role: EditorRole = 'admin'): Subject => ({
  origin: 'machine',
  editor: { id: 'e-1', kind: 'human', email: 'a@pelda.hu', displayName: 'Próba Elek', role, status: 'active', tokenVersion: 1, secrets: [] },
});

async function env(role: EditorRole = 'admin', seedLists = true) {
  const root = mkdtempSync(join(tmpdir(), 'itstudio-lista-'));
  const store = createFileStore(root);
  if (seedLists) {
    await store.commit(
      RULE_LIST_KINDS.map((kind) => ({
        op: 'put' as const,
        path: ruleListKey(kind),
        bytes: new TextEncoder().encode(
          JSON.stringify({ lista: kind, bejegyzesek: kind === 'nevesitett-ugyfelek' ? [{ szoveg: 'Árvíztűrő Kft.', hozzaadta: 'Admin', mikor: '2026-01-01' }] : [] }),
        ),
      })),
      { message: 'seed' },
    );
  }
  const audit = createMemoryAuditBackend();
  const f: MentesFuggosegek = { store, subject: subject(role), audit: { backend: audit } };
  return { store, f, audit, cleanup: () => rmSync(root, { recursive: true, force: true }) };
}

const raw = async (s: ContentStore, kind: (typeof RULE_LIST_KINDS)[number]) =>
  JSON.parse(new TextDecoder().decode((await s.read(ruleListKey(kind)))!.bytes));

test('LISTA-01 plan first: a plan with the entry, nothing written', async () => {
  const k = await env();
  try {
    const head = (await k.store.head()).oid;
    const r = await addRuleEntry(k.f, { list: 'jovahagyott-referenciak', text: 'Minta Bt.', reason: 'a jóváhagyott' });
    assert.ok(r.ok && r.fazis === 'terv', JSON.stringify(r));
    if (!r.ok || r.fazis !== 'terv') return;
    assert.equal(r.terv.entry.szoveg, 'Minta Bt.');
    assert.equal(r.terv.entry.indok, 'a jóváhagyott');
    assert.match(r.nextStep, /tervAzonosito/);
    assert.equal((await k.store.head()).oid, head);
  } finally {
    k.cleanup();
  }
});

test('LISTA-02 the yes appends {szoveg, hozzaadta, mikor, indok} and the reader sees it', async () => {
  const k = await env();
  try {
    const plan = await addRuleEntry(k.f, { list: 'jovahagyott-referenciak', text: 'Minta Bt.', reason: 'a jóváhagyott' });
    assert.ok(plan.ok && plan.fazis === 'terv');
    if (!plan.ok) return;
    const r = await addRuleEntry(k.f, { list: 'jovahagyott-referenciak', text: 'Minta Bt.', reason: 'a jóváhagyott', tervAzonosito: plan.tervAzonosito });
    assert.ok(r.ok && r.fazis === 'alkalmazva', JSON.stringify(r));
    const doc = await raw(k.store, 'jovahagyott-referenciak');
    assert.equal(doc.lista, 'jovahagyott-referenciak');
    assert.equal(doc.bejegyzesek.length, 1);
    assert.equal(doc.bejegyzesek[0].szoveg, 'Minta Bt.');
    assert.equal(doc.bejegyzesek[0].hozzaadta, 'Próba Elek');
    assert.equal(doc.bejegyzesek[0].indok, 'a jóváhagyott');
    assert.match(doc.bejegyzesek[0].mikor, /^\d{4}-\d{2}-\d{2}T/);
    const lists = (await readRuleLists(k.store)).lists;
    assert.deepEqual(lists?.jovahagyottReferenciak, ['Minta Bt.']);
    const audit = await k.audit.list({ resource: 'jovahagyott-referenciak' });
    assert.ok(audit.some((a) => a.action === 'rules.entry.add'), 'the apply wrote no audit entry');
    assert.ok(!JSON.stringify(audit).includes('Minta Bt.'), 'the audit never carries the entry');
    // The other lists are untouched.
    assert.equal((await raw(k.store, 'nevesitett-ugyfelek')).bejegyzesek.length, 1);
  } finally {
    k.cleanup();
  }
});

test('LISTA-03 content.write without content.publish is refused, nothing written', async () => {
  const k = await env('szerkeszto');
  try {
    const head = (await k.store.head()).oid;
    const r = await addRuleEntry(k.f, { list: 'nevesitett-ugyfelek', text: 'Új Kft.' });
    assert.ok(!r.ok && r.kod === 'nincs-jog', JSON.stringify(r));
    if (!r.ok) assert.ok(r.nextStep.length > 0 && !r.nextStep.includes('Új Kft.'));
    assert.equal((await k.store.head()).oid, head);
  } finally {
    k.cleanup();
  }
});

test('LISTA-04 a duplicate (NFC, whitespace collapsed, lower case) is refused, at the plan too', async () => {
  const k = await env();
  try {
    const r = await addRuleEntry(k.f, { list: 'nevesitett-ugyfelek', text: '  árvíztűrő kft.  ' });
    assert.ok(!r.ok && r.kod === 'duplikalt-bejegyzes', JSON.stringify(r));
    if (!r.ok) assert.ok(!r.nextStep.toLowerCase().includes('árvíztűrő'), 'a refusal never echoes the entry');
    const d = await addRuleEntry(k.f, { list: 'nevesitett-ugyfelek', text: 'Árvíztűrő Kft.' });
    assert.ok(!d.ok && d.kod === 'duplikalt-bejegyzes', 'decomposed accents match the composed spelling');
    // Merge review 4.6: the key collapses whitespace like the gate's match patterns.
    const w = await addRuleEntry(k.f, { list: 'nevesitett-ugyfelek', text: 'Árvíztűrő \t  Kft.' });
    assert.ok(!w.ok && w.kod === 'duplikalt-bejegyzes', 'a whitespace run matches one space');
  } finally {
    k.cleanup();
  }
});

test('LISTA-05 empty, too long, hidden character, bad list', async () => {
  const k = await env();
  try {
    const e = await addRuleEntry(k.f, { list: 'tiltott-fordulatok', text: '   ' });
    assert.ok(!e.ok && e.kod === 'ures-szoveg');
    const l = await addRuleEntry(k.f, { list: 'tiltott-fordulatok', text: 'x'.repeat(RULE_ENTRY_MAX_CHARS + 1) });
    assert.ok(!l.ok && l.kod === 'tul-hosszu');
    const ok = await addRuleEntry(k.f, { list: 'tiltott-fordulatok', text: 'x'.repeat(RULE_ENTRY_MAX_CHARS) });
    assert.ok(ok.ok);
    const lr = await addRuleEntry(k.f, { list: 'tiltott-fordulatok', text: 'jó', reason: 'y'.repeat(RULE_ENTRY_MAX_CHARS + 1) });
    assert.ok(!lr.ok && lr.kod === 'tul-hosszu');
    const h = await addRuleEntry(k.f, { list: 'tiltott-fordulatok', text: 'rejtett​szó' });
    assert.ok(!h.ok && h.kod === 'tiltott-karakter');
    // The gate's class, not a narrower one: a soft hyphen or an invisible operator the gate refuses.
    for (const ch of ['­', '⁡', '⁤']) {
      const g = await addRuleEntry(k.f, { list: 'nevesitett-ugyfelek', text: `Éjféli${ch}Bagoly` });
      assert.ok(!g.ok && g.kod === 'tiltott-karakter', `U+${ch.codePointAt(0)!.toString(16)}: ${JSON.stringify(g)}`);
    }
    const b = await addRuleEntry(k.f, { list: 'masik-lista', text: 'valami' });
    assert.ok(!b.ok && b.kod === 'ervenytelen-lista');
  } finally {
    k.cleanup();
  }
});

test('LISTA-06 an unknown or expired plan id is refused with the fresh plan; a changed list expires the plan', async () => {
  const k = await env();
  try {
    const bad = await addRuleEntry(k.f, { list: 'tiltott-fordulatok', text: 'valami', tervAzonosito: 'nincs-ilyen' });
    assert.ok(!bad.ok && bad.kod === 'elavult-terv' && bad.tervAzonosito, JSON.stringify(bad));
    const plan = await addRuleEntry(k.f, { list: 'tiltott-fordulatok', text: 'első' });
    assert.ok(plan.ok);
    if (!plan.ok) return;
    const other = await addRuleEntry(k.f, { list: 'tiltott-fordulatok', text: 'második' });
    assert.ok(other.ok);
    if (!other.ok) return;
    const w = await addRuleEntry(k.f, { list: 'tiltott-fordulatok', text: 'második', tervAzonosito: other.tervAzonosito });
    assert.ok(w.ok && w.fazis === 'alkalmazva');
    const late = await addRuleEntry(k.f, { list: 'tiltott-fordulatok', text: 'első', tervAzonosito: plan.tervAzonosito });
    assert.ok(!late.ok && late.kod === 'elavult-terv', JSON.stringify(late));
    assert.equal((await raw(k.store, 'tiltott-fordulatok')).bejegyzesek.length, 1);
  } finally {
    k.cleanup();
  }
});

test('LISTA-07 a missing or malformed list document is refused, never created', async () => {
  const k = await env('admin', false);
  try {
    const head = (await k.store.head()).oid;
    const m = await addRuleEntry(k.f, { list: 'nevesitett-ugyfelek', text: 'Új Kft.' });
    assert.ok(!m.ok && m.kod === 'lista-olvashatatlan', JSON.stringify(m));
    await k.store.commit([{ op: 'put', path: ruleListKey('nevesitett-ugyfelek'), bytes: new TextEncoder().encode('{"lista":"mas"}') }], { message: 'bad' });
    const bad = await addRuleEntry(k.f, { list: 'nevesitett-ugyfelek', text: 'Új Kft.' });
    assert.ok(!bad.ok && bad.kod === 'lista-olvashatatlan');
    assert.notEqual((await k.store.head()).oid, head);
    assert.equal(await k.store.read(ruleListKey('jovahagyott-referenciak')), null);
  } finally {
    k.cleanup();
  }
});

test('LISTA-08 a publisher may add; a reader may not', async () => {
  const p = await env('publikalo');
  const o = await env('olvaso');
  try {
    const plan = await addRuleEntry(p.f, { list: 'nevesitett-ugyfelek', text: 'Publikálói Kft.' });
    assert.ok(plan.ok);
    const r = await addRuleEntry(o.f, { list: 'nevesitett-ugyfelek', text: 'Publikálói Kft.' });
    assert.ok(!r.ok && r.kod === 'nincs-jog');
  } finally {
    p.cleanup();
    o.cleanup();
  }
});

// ── merge-review findings of group 5 (task 5.3) ──────────────────────────────────────────────────────────────────────

const enc = (o: unknown) => new TextEncoder().encode(JSON.stringify(o));

test('LISTA-09 the plan warning and note resolve from the catalogue, not a raw key', async () => {
  const k = await env();
  try {
    for (const kind of RULE_LIST_KINDS) {
      const r = await addRuleEntry(k.f, { list: kind, text: `terv ${kind}` });
      assert.ok(r.ok && r.fazis === 'terv');
      if (!r.ok || r.fazis !== 'terv') return;
      for (const s of [r.terv.warning, r.terv.note]) {
        assert.ok(s.trim().length > 0 && !s.startsWith('ruleEntry.') && !s.includes('mcp.next'), `unresolved: ${s}`);
      }
    }
  } finally {
    k.cleanup();
  }
});

test('LISTA-10 hozzaadta is the display name, else the editor id, never the sign-in address', async () => {
  const k = await env();
  try {
    const noName: Subject = { ...k.f.subject, editor: { ...k.f.subject.editor, displayName: '' } };
    const f = { ...k.f, subject: noName };
    const plan = await addRuleEntry(f, { list: 'tiltott-fordulatok', text: 'névtelen' });
    assert.ok(plan.ok);
    if (!plan.ok) return;
    const w = await addRuleEntry(f, { list: 'tiltott-fordulatok', text: 'névtelen', tervAzonosito: plan.tervAzonosito });
    assert.ok(w.ok && w.fazis === 'alkalmazva');
    const doc = await raw(k.store, 'tiltott-fordulatok');
    assert.equal(doc.bejegyzesek[0].hozzaadta, 'e-1');
    assert.ok(!JSON.stringify(doc).includes('@'), 'the sign-in address never reaches the store');
  } finally {
    k.cleanup();
  }
});

test('LISTA-11 a line break in text or reason, and a hidden character in reason, are refused', async () => {
  const k = await env();
  try {
    const nl = await addRuleEntry(k.f, { list: 'tiltott-fordulatok', text: 'két\nsor' });
    assert.ok(!nl.ok && nl.kod === 'tiltott-karakter', JSON.stringify(nl));
    const nlr = await addRuleEntry(k.f, { list: 'tiltott-fordulatok', text: 'jó', reason: 'két\nsor' });
    assert.ok(!nlr.ok && nlr.kod === 'tiltott-karakter', JSON.stringify(nlr));
    const hr = await addRuleEntry(k.f, { list: 'tiltott-fordulatok', text: 'jó', reason: 'rejtett​ok' });
    assert.ok(!hr.ok && hr.kod === 'tiltott-karakter', JSON.stringify(hr));
  } finally {
    k.cleanup();
  }
});

test('LISTA-12 the head moving inside the apply is `utkozes`, audited as failed, nothing appended', async () => {
  const k = await env();
  try {
    const plan = await addRuleEntry(k.f, { list: 'tiltott-fordulatok', text: 'ütköző' });
    assert.ok(plan.ok);
    if (!plan.ok) return;
    const path = ruleListKey('tiltott-fordulatok');
    // The apply anchors on the head it saw; an unrelated commit right before its own re-read of the list moves the head
    // but leaves the list's fingerprint, so only the commit's CAS can catch it.
    let reads = 0;
    const real = k.store;
    const store = {
      ...real,
      read: async (p: string, ...rest: unknown[]) => {
        if (p === path && ++reads === 3) await real.commit([{ op: 'put', path: 'masik/fajl.json', bytes: enc({ x: 1 }) }], { message: 'unrelated' });
        return (real.read as (...a: unknown[]) => Promise<unknown>)(p, ...rest);
      },
    } as unknown as ContentStore;
    const r = await addRuleEntry({ ...k.f, store }, { list: 'tiltott-fordulatok', text: 'ütköző', tervAzonosito: plan.tervAzonosito });
    assert.ok(!r.ok && r.kod === 'utkozes', JSON.stringify(r));
    assert.equal((await raw(real, 'tiltott-fordulatok')).bejegyzesek.length, 0);
    const audit = await k.audit.list({ resource: 'tiltott-fordulatok' });
    assert.ok(audit.some((a) => a.outcome === 'failed'), 'a refusal inside the apply records a failed outcome');
    assert.ok(!audit.some((a) => a.outcome === 'ok'));
  } finally {
    k.cleanup();
  }
});

test('LISTA-13 a duplicate that lands after the plan is refused inside the apply, audited as failed', async () => {
  const k = await env();
  try {
    const plan = await addRuleEntry(k.f, { list: 'tiltott-fordulatok', text: 'kettős' });
    assert.ok(plan.ok);
    if (!plan.ok) return;
    const path = ruleListKey('tiltott-fordulatok');
    // The same text lands right before the apply's own re-read of the list (the last of its reads).
    let reads = 0;
    let armed = true;
    const real = k.store;
    const store: ContentStore = {
      ...real,
      read: async (p, ...rest) => {
        if (p === path && armed && ++reads === 3) {
          armed = false;
          await real.commit([{ op: 'put', path, bytes: enc({ lista: 'tiltott-fordulatok', bejegyzesek: [{ szoveg: 'kettős', hozzaadta: 'x', mikor: '2026-01-01' }] }) }], { message: 'race' });
        }
        return real.read(p, ...rest);
      },
    } as ContentStore;
    const r = await addRuleEntry({ ...k.f, store }, { list: 'tiltott-fordulatok', text: 'kettős', tervAzonosito: plan.tervAzonosito });
    assert.ok(!r.ok && r.kod === 'duplikalt-bejegyzes', JSON.stringify(r));
    assert.equal((await raw(real, 'tiltott-fordulatok')).bejegyzesek.length, 1, 'no second copy was appended');
    if (!r.ok && r.kod === 'duplikalt-bejegyzes') {
      assert.ok((await k.audit.list({ resource: 'tiltott-fordulatok' })).some((a) => a.outcome === 'failed'));
    }
  } finally {
    k.cleanup();
  }
});

test('LISTA-14 a store outage rethrows; `lista-olvashatatlan` stays for a missing or malformed document', async () => {
  const k = await env();
  try {
    const store = { ...k.store, read: async () => { throw new Error('store down'); } } as unknown as ContentStore;
    await assert.rejects(() => addRuleEntry({ ...k.f, store }, { list: 'tiltott-fordulatok', text: 'kimaradás' }), /store down/);
  } finally {
    k.cleanup();
  }
});
