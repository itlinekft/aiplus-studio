/**
 * The child of `tenant-names.test.ts`: installs a manifest that declares one tenant block type
 * (`tenant-showcase`, allowed on `l2-solution`) in place of the tenant entry point (`mock.module`), stores a page
 * written BEFORE v0.14 (the type and the `allow` entry spelled `berlo-showcase`), and runs the real read, list, history
 * restore and save paths on a throwaway file store. Prints one JSON line.
 */
import { mock } from 'node:test';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const integrations = { gaMeasurementId: null, siteVerification: { google: [] }, csp: { script: [], connect: [], frame: [], formAction: [] } };
mock.module(new URL('../../../tenant/extensions.ts', import.meta.url).href, {
  namedExports: {
    extensions: {
      integrations,
      hosts: [],
      blockTypes: [{ type: 'tenant-showcase', label: 'Vitrin', templates: ['l2-solution'] }],
    },
  },
});

const root = mkdtempSync(join(tmpdir(), 'tenant-names-'));
process.env.STUDIO_CONTENT_BACKEND = 'file';
process.env.STUDIO_CONTENT_DIR = root;

const { createFileStore } = await import('../../content-store/store-file.ts');
const { resetContentStoreForTests } = await import('../../content-store/server.ts');
const { readDocument } = await import('../read.ts');
const { allowFor } = await import('../templates.ts');
const { osszesBlokkTipus, berloTipusCimkek } = await import('../berlo-tipusok.ts');
const { createMemoryAuditBackend } = await import('../../studio/audit/index.ts');
const { mentLapot, draftKulcs, lapKulcs } = await import('../../studio/lap-mentes.ts');
const { restorePageVersion } = await import('../../studio/page-history.ts');

const PATH = 'megoldasok/proba';
const enc = (d: unknown) => new TextEncoder().encode(`${JSON.stringify(d, null, 2)}\n`);
const dec = (b: Uint8Array) => new TextDecoder().decode(b);
const legacy = () => ({
  path: PATH,
  template: 'l2-solution',
  allow: [...allowFor('l2-solution'), 'berlo-showcase'],
  seo: { title: 'Próba', description: 'Próba lap.' },
  blocks: [
    { id: 'faq', type: 'solution-faq', props: { items: [{ q: 'K?', a: 'V.', key: 'k' }] } },
    { id: 'vitrin', type: 'berlo-showcase', props: { title: 'Régi' } },
  ],
});

const subject = {
  origin: 'human',
  editor: { id: 'e-1', kind: 'human', email: 'a@pelda.hu', displayName: 'Próba', role: 'admin', status: 'active', tokenVersion: 1, secrets: [] },
} as never;

const out: Record<string, unknown> = {};
try {
  for (const l of ['hu', 'en']) writeFileSync(join(root, `nav.${l}.json`), enc({ entries: [{ href: `/${PATH}`, label: 'Próba', order: 1 }] }));
  const file = createFileStore(root);
  // The seed is written straight to the store folder (the child is not a content write path of the product).
  mkdirSync(join(root, 'pages'), { recursive: true });
  writeFileSync(join(root, lapKulcs(PATH, 'hu')), enc(legacy()));
  const stored = dec((await file.read(lapKulcs(PATH, 'hu')))!.bytes);
  out.storedHasLegacy = stored.includes('berlo-showcase');

  // read + list
  resetContentStoreForTests();
  const doc = (await readDocument(PATH, 'hu'))!;
  out.read = { types: doc.blocks.map((b) => b.type), allow: doc.allow.filter((a) => a.includes('showcase')) };
  out.list = { has: osszesBlokkTipus().includes('tenant-showcase'), legacy: osszesBlokkTipus().includes('berlo-showcase'), labels: berloTipusCimkek() };

  // history restore: the version in the history is the legacy document
  const blobs = new Map<string, Uint8Array>([[`aaaaaaa1:${lapKulcs(PATH, 'hu')}`, enc(legacy())]]);
  const history = {
    async versionsOf() {
      return { entries: [{ oid: 'aaaaaaa1', at: '2026-11-01T10:00:00Z', message: 'm', touched: [lapKulcs(PATH, 'hu')], present: [lapKulcs(PATH, 'hu')] }], more: false };
    },
    async readAt(key: string, oid: string) {
      return blobs.get(`${oid}:${key}`) ?? null;
    },
    async treeAt() {
      throw new Error('not used');
    },
  };
  const store = { ...file, history } as never;
  const backend = createMemoryAuditBackend();
  const restored = await restorePageVersion({ store, subject, audit: { backend } } as never, { path: PATH, oid: 'aaaaaaa1', kind: 'published' });
  const draftAfterRestore = await file.read(draftKulcs(PATH, 'hu'));
  out.restore = { ok: restored.ok, error: restored.ok ? null : restored.error, draft: draftAfterRestore ? dec(draftAfterRestore.bytes) : null };

  // a save of a document that still says `berlo-` (an older skill text, an old editor tab)
  rmSync(join(root, draftKulcs(PATH, 'hu')), { force: true });
  const saved = await mentLapot({ store: file, subject, audit: { backend } } as never, { lap: legacy() as never, locale: 'hu', expectedVersion: await file.head() });
  const draftAfterSave = await file.read(draftKulcs(PATH, 'hu'));
  out.save = { ok: (saved as { ok: boolean }).ok, message: (saved as { message?: string }).message ?? null, draft: draftAfterSave ? dec(draftAfterSave.bytes) : null };
} finally {
  rmSync(root, { recursive: true, force: true });
}
console.log(JSON.stringify(out));
