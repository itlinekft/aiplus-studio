import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { checkLocaleContent } from '../../../scripts/check-locale-content.mjs';
import type { ContentStore } from '../content-store/contract.ts';
import { createFileStore } from '../content-store/store-file.ts';
import { createMemoryAuditBackend } from '../studio/audit/index.ts';
import { translatableFields } from '../studio/page-fields.ts';
import { prepareSiteLanguage, type PrepareRequest, type SiteLanguageDeps } from '../studio/site-language.ts';
import type { Subject } from '../studio/types.ts';
import type { PageDocument } from '../blocks/block-model.ts';
import { allowFor } from '../blocks/templates.ts';
import { localeReadiness } from './readiness.ts';

// BUILD SAFETY — `site-second-language-guided` 5.5: the two halves of the change meet. What `prepareSiteLanguage`
// writes is what the locale gate (`check:locale-content`) asks for before a build, by the same readiness core.
// Invented content; the store is a throwaway folder.

const LANDING = {
  path: 'landing',
  template: 'l1-landing',
  allow: [...allowFor('l1-landing')],
  seo: { title: 'Kezdőlap', description: 'Leírás a keresőnek.' },
  blocks: [{ id: 'hero', type: 'landing-hero', props: { h1: 'Üdv', cta: 'Tovább' } }],
} as unknown as PageDocument;
const MENU = { entries: [{ href: '/', label: 'Kezdőlap', order: 1 }] };

const ADMIN: Subject = {
  origin: 'human',
  editor: { id: 'e-1', kind: 'human', email: 'a@pelda.example', displayName: 'Próba', role: 'admin', status: 'active', tokenVersion: 1, secrets: [] },
};

const TWO = { descriptorLocales: ['hu', 'en'], generatedLocales: ['hu', 'en'] };
const read = (store: ContentStore) => async (key: string) => (await store.read(key))?.bytes ?? null;
/** The gate's core on this store, as the build's first step would run it. */
const gate = (store: ContentStore) =>
  checkLocaleContent({ ...TWO, resolveStore: async () => ({ ok: true, choice: 'store-clone', why: 'a test store', describe: 'fixture', read: read(store) }) });
const errors = (r: { lines: { level: string; text: string }[] }) => r.lines.filter((l) => l.level === 'ERROR').map((l) => l.text);

test('PTR-01 what the prepare operation writes is what the locale gate asks for; a later menu edit on the base fails it as out-of-step', async () => {
  const root = mkdtempSync(join(tmpdir(), 'prepare-then-ready-'));
  try {
    mkdirSync(join(root, 'pages'));
    writeFileSync(join(root, 'pages/landing.hu.json'), JSON.stringify(LANDING));
    writeFileSync(join(root, 'nav.hu.json'), JSON.stringify(MENU));
    const store = createFileStore(root);
    const f: SiteLanguageDeps = { store, subject: ADMIN, audit: { backend: createMemoryAuditBackend() }, routedLocales: ['hu'], env: {} };

    // before the apply: a build of the two-language site would be stopped
    const before = await gate(store);
    assert.equal(before.exit, 1);
    assert.equal(errors(before).length, 2, errors(before).join('\n'));

    const request: PrepareRequest = {
      locale: 'en',
      landingFields: Object.fromEntries(translatableFields(LANDING).map((x) => [x.key, `EN ${x.text}`])),
      menuLabels: [{ entry: { href: '/' }, label: 'Home' }],
    };
    const plan = await prepareSiteLanguage(f, request);
    assert.ok(plan.ok && plan.phase === 'plan', JSON.stringify(plan));
    assert.equal((await gate(store)).exit, 1, 'a plan writes nothing, so the gate still refuses');
    const applied = await prepareSiteLanguage(f, { ...request, planId: plan.ok ? plan.planId : '' });
    assert.ok(applied.ok && applied.phase === 'applied', JSON.stringify(applied));

    const ready = await localeReadiness(read(store), 'en', 'hu');
    assert.deepEqual([ready.landing, ready.landingStructure, ready.nav], ['published', 'same', 'ok']);
    const after = await gate(store);
    assert.deepEqual([after.exit, errors(after)], [0, []]);

    // a menu edit on the base while the language is not routed leaves the new menu behind
    writeFileSync(join(root, 'nav.hu.json'), JSON.stringify({ entries: [...MENU.entries, { href: '/arak', label: 'Árak', order: 2 }] }));
    const stepped = await gate(store);
    assert.equal(stepped.exit, 1);
    assert.equal(errors(stepped).length, 1);
    assert.match(errors(stepped)[0]!, /^en: the menu nav\.en\.json is out-of-step/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
