import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { azonossag } from '../../tenant/identity.ts';
import { validatePage, type PageDocument } from '../blocks/block-model.ts';
import { planLanding } from '../blocks/landing-plan.ts';
import { ellenorizKepMintakat } from '../blocks/berlo-tipusok.ts';
import { deriveBlocks, placeImageLine } from '../cms/blocks.ts';
import { renderMarkdown } from '../cms/markdown.ts';
import type { ArticleDocument } from '../cms/article-document.ts';
import { articleDraftKey, articleKey } from '../cms/article-read.ts';
import { createFileStore } from '../content-store/store-file.ts';
import { createDiskAssetStore } from '../content-store/store-disk-assets.ts';
import { createMemoryAuditBackend } from './audit/index.ts';
import { saveAsset } from './assets.ts';
import { addArticleImage } from './cikk-mentes.ts';
import { irKepAtLapba, kepSlotok } from './lap-kep.ts';
import { warnedImagePatterns } from './lap-mentes.ts';
import { setImageAlt } from './media-list.ts';
import { PLUGIN_VERZIO_UT } from './plugin-marker.ts';
import { ruleListKey } from './rule-lists.ts';
import { startingRuleDocuments } from './rules-seed.ts';
import type { Subject } from './types.ts';

/**
 * SELFTEST — self-install image slot: an uploaded image can be placed on a self-installed site, in an article
 * (`add_article_image`) and on the seeded front page (`set_block_image` into the contact section's slot, which the base
 * theme, the preset every self-installed site runs, declares).
 */

const PNG = new Uint8Array(readFileSync(new URL('./__fixtures__/kepek/13x7.png', import.meta.url)));
const AGENT: Subject = {
  origin: 'machine',
  editor: { id: 'g-1', kind: 'human', email: 'a@pelda.hu', displayName: 'Próba', role: 'szerkeszto', status: 'active', tokenVersion: 1, secrets: [] },
};
const READER: Subject = { ...AGENT, editor: { ...AGENT.editor, role: 'olvaso' } };
const NOW = new Date('2026-12-04T10:00:00.000Z');
const BODY = ['## Első szakasz', '', 'Egy bekezdés.', '', '## Második', '', 'A vége.'].join('\n');
const enc = (s: string) => new TextEncoder().encode(s);

/** A store as the self-install seed leaves it: the rule set, the shared-plugin marker and one draft-born article. */
async function ownLineSite(article: Partial<ArticleDocument> = {}) {
  const root = mkdtempSync(join(tmpdir(), 'itstudio-selfhost-img-'));
  const store = createFileStore(root);
  const assetDir = join(root, '.assets');
  const assets = createDiskAssetStore(assetDir);
  const doc: ArticleDocument = { slug: 'kezdo-tanfolyam', title: 'Kezdő tanfolyam', summary: 'Egy mondat.', body: BODY, publishAt: null, updatedAt: null, type: 'article', lang: 'hu', ...article };
  await store.commit(
    [
      ...[...startingRuleDocuments()].map(([path, text]) => ({ op: 'put' as const, path, bytes: enc(text) })),
      { op: 'put', path: PLUGIN_VERZIO_UT, bytes: enc(`${JSON.stringify({ path: 'shared' })}\n`) },
      { op: 'put', path: articleKey(doc.slug), bytes: enc(`${JSON.stringify(doc, null, 2)}\n`) },
    ],
    { message: 'seed' },
  );
  const f = { store, assets, subject: AGENT, audit: { backend: createMemoryAuditBackend() }, most: () => NOW, selfHosted: true };
  const read = async (key: string) => {
    const d = await store.read(key);
    return d === null ? null : (JSON.parse(new TextDecoder().decode(d.bytes)) as ArticleDocument);
  };
  const assetCount = () => (existsSync(assetDir) ? readdirSync(assetDir).length : 0);
  return { store, assets, f, read, assetCount, done: () => rmSync(root, { recursive: true, force: true }) };
}

// ── the pure placement ─────────────────────────────────────────────────────────────────────────────────────────────

const LINE = '<img src="/api/assets/x.png" alt="Egy kép" width="13" height="7" loading="lazy">';

test('SH-IMG-01 placeImageLine: no target puts the image first, every other block byte-identical', () => {
  const r = placeImageLine(BODY, LINE, {});
  assert.ok(r.ok);
  if (!r.ok) return;
  assert.equal(r.body, `${LINE}\n\n${BODY}`);
  assert.equal(r.blockId, 'p1');
  assert.deepEqual(r.blocks.map((b) => b.type), ['image', 'heading', 'paragraph', 'heading', 'paragraph']);
});

test('SH-IMG-02 placeImageLine: after a heading, after the last block, and on an empty body', () => {
  const afterHeading = placeImageLine(BODY, LINE, { after: 'elso-szakasz' });
  assert.ok(afterHeading.ok);
  if (afterHeading.ok) assert.equal(afterHeading.body, BODY.replace('## Első szakasz', `## Első szakasz\n\n${LINE}`));
  const last = deriveBlocks(BODY).at(-1)!.id;
  const atEnd = placeImageLine(`${BODY}\n`, LINE, { after: last });
  assert.ok(atEnd.ok);
  if (atEnd.ok) assert.equal(atEnd.body, `${BODY}\n\n${LINE}\n`);
  const empty = placeImageLine('', LINE, {});
  assert.ok(empty.ok);
  if (empty.ok) assert.deepEqual([empty.body, empty.blockId], [`${LINE}\n`, 'p1']);
});

test('SH-IMG-03 placeImageLine: replace swaps an image block only; an unknown id names the existing ones', () => {
  const placed = placeImageLine(BODY, LINE, {});
  assert.ok(placed.ok);
  if (!placed.ok) return;
  const other = LINE.replace('x.png', 'y.png');
  const swapped = placeImageLine(placed.body, other, { replace: placed.blockId });
  assert.ok(swapped.ok && swapped.replaced);
  if (swapped.ok) assert.equal(swapped.body, `${other}\n\n${BODY}`);
  const notImage = placeImageLine(BODY, LINE, { replace: 'elso-szakasz' });
  assert.deepEqual(notImage.ok ? null : notImage.fault, 'not_an_image');
  const unknown = placeImageLine(BODY, LINE, { after: 'p99' });
  assert.ok(!unknown.ok && unknown.fault === 'unknown_block' && unknown.blockIds.includes('masodik'));
});

// ── the door: add_article_image on an own-line store ────────────────────────────────────────────────────────────────

test('SH-IMG-04 an uploaded image goes into the article DRAFT with its measured size; the live article is unchanged', async () => {
  const k = await ownLineSite({ publishAt: '2026-12-01T00:00:00.000Z' });
  try {
    const a = await saveAsset(k.assets, PNG);
    assert.ok(a.ok);
    if (!a.ok) return;
    const liveBefore = JSON.stringify(await k.read(articleKey('kezdo-tanfolyam')));
    const r = await addArticleImage(k.f, { slug: 'kezdo-tanfolyam', imageUrl: a.asset.url, alt: 'Agyagedény a korongon', after: 'elso-szakasz' });
    assert.ok(r.ok, JSON.stringify(r));
    if (!r.ok) return;
    assert.deepEqual([r.width, r.height, r.replaced, r.savedTo, r.live, r.block], [13, 7, false, 'draft', false, 'p2']);
    const draft = await k.read(articleDraftKey('kezdo-tanfolyam'));
    assert.ok(draft?.body.includes(`<img src="${a.asset.url}" alt="Agyagedény a korongon" width="13" height="7" loading="lazy">`));
    assert.equal(JSON.stringify(await k.read(articleKey('kezdo-tanfolyam'))), liveBefore, 'the live article changed');
    // the article page and the Studio preview render it as an image
    const nodes = JSON.stringify(renderMarkdown(draft!.body, { slug: 'kezdo-tanfolyam' }));
    assert.ok(nodes.includes(a.asset.url) && nodes.includes('Agyagedény a korongon'), nodes.slice(0, 400));
  } finally {
    k.done();
  }
});

test('SH-IMG-05 without an alt the image own alt is used; without either it is refused and nothing is written', async () => {
  const k = await ownLineSite();
  try {
    const a = await saveAsset(k.assets, PNG);
    assert.ok(a.ok);
    if (!a.ok) return;
    const none = await addArticleImage(k.f, { slug: 'kezdo-tanfolyam', imageUrl: a.asset.url });
    assert.ok(!none.ok && none.error === 'bad_request');
    assert.equal(await k.read(articleDraftKey('kezdo-tanfolyam')), null);
    const name = a.asset.url.slice('/api/assets/'.length);
    const saved = await setImageAlt({ store: k.store, assets: k.assets, subject: AGENT, audit: k.f.audit }, { image: name, alt: 'Mázas bögrék a polcon' });
    assert.ok(saved.ok, JSON.stringify(saved));
    const r = await addArticleImage(k.f, { slug: 'kezdo-tanfolyam', imageUrl: a.asset.url });
    assert.ok(r.ok, JSON.stringify(r));
    assert.ok((await k.read(articleDraftKey('kezdo-tanfolyam')))?.body.includes('alt="Mázas bögrék a polcon"'));
  } finally {
    k.done();
  }
});

test('SH-IMG-06 refusals: an outside address, a missing asset, a line-breaking alt, both targets, a reader, an unknown article', async () => {
  const k = await ownLineSite();
  try {
    const a = await saveAsset(k.assets, PNG);
    assert.ok(a.ok);
    if (!a.ok) return;
    const base = { slug: 'kezdo-tanfolyam', alt: 'Agyagedény' };
    const cases: [Parameters<typeof addArticleImage>[1], string][] = [
      [{ ...base, imageUrl: 'https://example.com/a.png' }, 'bad_url'],
      [{ ...base, imageUrl: `/api/assets/${'0'.repeat(64)}.png` }, 'bad_url'],
      [{ ...base, imageUrl: a.asset.url, alt: 'Egy "idézett" kép' }, 'bad_request'],
      [{ ...base, imageUrl: a.asset.url, after: 'p2', replace: 'p2' }, 'bad_request'],
      [{ ...base, imageUrl: a.asset.url, slug: 'nincs-ilyen' }, 'unknown_article'],
      [{ ...base, imageUrl: a.asset.url, after: 'p99' }, 'unknown_block'],
      [{ ...base, imageUrl: a.asset.url, replace: 'masodik' }, 'image_block'],
    ];
    for (const [input, code] of cases) {
      const r = await addArticleImage(k.f, input);
      assert.ok(!r.ok && r.error === code, `${JSON.stringify(input)} → ${JSON.stringify(r)}`);
      if (!r.ok) assert.ok(r.nextStep.length > 0, 'every refusal names the way out');
    }
    const reader = await addArticleImage({ ...k.f, subject: READER }, { ...base, imageUrl: a.asset.url });
    assert.ok(!reader.ok && reader.error === 'nincs_jogosultsag');
    assert.equal(await k.read(articleDraftKey('kezdo-tanfolyam')), null, 'a refusal wrote a draft');
  } finally {
    k.done();
  }
});

// ── the seeded front page: an image slot the base theme declares and the existing doors fill ─────────────────────────

// The seed and the preset are the core's: a tenant tree keeps its own copies (`core-tests-run-in-tenant-trees`).
const CORE_TREE = (azonossag.id as string) === 'pelda';
const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const IN_CORE = CORE_TREE && existsSync(join(ROOT, 'preset', 'tenant', 'tema.ts')) && existsSync(join(ROOT, 'seed', 'pages'));
const SKIP_OUTSIDE_CORE = IN_CORE ? false : "in a tenant tree the seed and the theme are the site's own";
/** What the preset's `tema.ts` declares (SH-IMG-07 reads the file for it; the file is not compiled here). */
const PRESET_PATTERNS = { 'landing-contact': ['kep'] } as const;

test('SH-IMG-07 the base theme declares the front-page contact image slot, and its renderer draws it', { skip: SKIP_OUTSIDE_CORE }, () => {
  const tema = readFileSync(join(ROOT, 'preset', 'tenant', 'tema.ts'), 'utf8');
  assert.match(tema, /kepMintak: \{ 'landing-contact': \['kep'\] \}/);
  assert.deepEqual(ellenorizKepMintakat(PRESET_PATTERNS, []), PRESET_PATTERNS);
  // the claim behind the row: the preset's adapter passes the image and its Contact draws it
  assert.match(readFileSync(join(ROOT, 'preset', 'layout', 'components', 'blocks', 'landingBlocks.tsx'), 'utf8'), /<Contact [^>]*\{\.\.\.\(props\.kep \? \{ kep: props\.kep \} : \{\}\)\}/);
  assert.match(readFileSync(join(ROOT, 'preset', 'layout', 'components', 'Contact.tsx'), 'utf8'), /<TartalomKepAbra kep=\{kep\} b=\{blockId\} \/>/);
});

test('SH-IMG-08 the self-install seed front page offers that slot, empty, and an image written into it validates', { skip: SKIP_OUTSIDE_CORE }, () => {
  for (const lang of ['hu', 'en']) {
    const page = JSON.parse(readFileSync(join(ROOT, 'seed', 'pages', `landing.${lang}.json`), 'utf8')) as PageDocument;
    const slots = kepSlotok(page, PRESET_PATTERNS);
    assert.equal(slots.length, 1, lang);
    const [slot] = slots;
    assert.deepEqual([slot.blokkTipus, slot.mezoUt, slot.van], ['landing-contact', 'kep', false], lang);
    const written = irKepAtLapba(page, slot.ut, { url: `/api/assets/${'a'.repeat(64)}.png`, szelesseg: 13, magassag: 7, alt: 'A műhely bejárata', forras: 'feltoltes' }, PRESET_PATTERNS);
    assert.ok(written.ok, lang);
    if (written.ok) {
      validatePage(written.lap);
      assert.equal(kepSlotok(written.lap, PRESET_PATTERNS)[0].van, true);
      assert.doesNotThrow(() => planLanding(written.lap.blocks, written.lap.path));
    }
  }
  // without the theme's row the core offers nothing on this page: the slot is the theme's claim, not the core's
  const hu = JSON.parse(readFileSync(join(ROOT, 'seed', 'pages', 'landing.hu.json'), 'utf8')) as PageDocument;
  assert.deepEqual(kepSlotok(hu), []);
});

// ── merge-review follow-ups (q214 review findings 1, 2, 4, 5) ────────────────────────────────────────────────────────

test('SH-IMG-09 placeImageLine: after a heading with its text right below, the image stays its own block; a marker is not replaced', () => {
  const tight = ['## Első szakasz', 'Egy bekezdés.', '', '## Lista', '- egy', '- kettő'].join('\n');
  for (const after of ['elso-szakasz', 'lista']) {
    const r = placeImageLine(tight, LINE, { after });
    assert.ok(r.ok, `${after}: ${JSON.stringify(r)}`);
    if (!r.ok) continue;
    const before = deriveBlocks(tight).map((b) => b.text);
    const now = r.blocks.filter((b) => b.id !== r.blockId).map((b) => b.text);
    assert.deepEqual(now, before, `${after}: another block changed`);
  }
  const hero = ['<!-- HERO -->', '', 'Egy bekezdés.'].join('\n');
  const marker = deriveBlocks(hero).find((b) => b.type === 'image');
  assert.ok(marker, 'the HERO marker is an image block');
  const replaced = placeImageLine(hero, LINE, { replace: marker!.id });
  assert.deepEqual(replaced.ok ? null : replaced.fault, 'not_an_image');
});

test('SH-IMG-10 an article that already has a draft: the image goes onto the DRAFT, keeping its unpublished edits', async () => {
  const k = await ownLineSite({ publishAt: '2026-12-01T00:00:00.000Z' });
  try {
    const live = (await k.read(articleKey('kezdo-tanfolyam')))!;
    const draftBody = BODY.replace('Egy bekezdés.', 'Egy átírt, még nem publikált bekezdés.');
    await k.store.commit(
      [{ op: 'put', path: articleDraftKey('kezdo-tanfolyam'), bytes: enc(`${JSON.stringify({ ...live, body: draftBody }, null, 2)}\n`) }],
      { message: 'draft' },
    );
    const a = await saveAsset(k.assets, PNG);
    assert.ok(a.ok);
    if (!a.ok) return;
    const liveBefore = JSON.stringify(await k.read(articleKey('kezdo-tanfolyam')));
    const r = await addArticleImage(k.f, { slug: 'kezdo-tanfolyam', imageUrl: a.asset.url, alt: 'Agyagedény a korongon', after: 'elso-szakasz' });
    assert.ok(r.ok, JSON.stringify(r));
    const draft = (await k.read(articleDraftKey('kezdo-tanfolyam')))!;
    assert.ok(draft.body.includes('Egy átírt, még nem publikált bekezdés.'), 'the draft edit was lost');
    assert.ok(draft.body.includes(a.asset.url));
    assert.equal(JSON.stringify(await k.read(articleKey('kezdo-tanfolyam'))), liveBefore, 'the live article changed');
  } finally {
    k.done();
  }
});

test('SH-IMG-11 the alt checks: a hidden character and a named client are refused, nothing is written', async () => {
  const k = await ownLineSite();
  try {
    const client = 'Éjféli Bagoly Kft.';
    await k.store.commit(
      [
        {
          op: 'put',
          path: ruleListKey('nevesitett-ugyfelek'),
          bytes: enc(JSON.stringify({ lista: 'nevesitett-ugyfelek', bejegyzesek: [{ szoveg: client, hozzaadta: 'Admin', mikor: '2026-01-01' }] })),
        },
      ],
      { message: 'lists' },
    );
    const a = await saveAsset(k.assets, PNG);
    assert.ok(a.ok);
    if (!a.ok) return;
    const head = (await k.store.head()).oid;
    for (const [alt, code] of [
      ['Agyag​edény', 'hidden_character'],
      [`Az ${client} műhelye`, 'named_client'],
    ] as const) {
      const r = await addArticleImage(k.f, { slug: 'kezdo-tanfolyam', imageUrl: a.asset.url, alt });
      assert.ok(!r.ok && r.error === code, `${code}: ${JSON.stringify(r)}`);
      if (!r.ok) {
        assert.ok(r.nextStep.length > 0, 'the refusal names the way out');
        assert.ok(!JSON.stringify(r).includes('Bagoly'), 'the refusal echoes the name');
      }
    }
    assert.equal((await k.store.head()).oid, head, 'a refusal wrote');
  } finally {
    k.done();
  }
});

test('SH-IMG-12 the empty-slot warning skips a theme slot on a core type (drawn as nothing), keeps a tenant type', () => {
  assert.deepEqual(warnedImagePatterns({ 'landing-contact': ['kep'], 'tenant-galeria': ['items/*/kep'] }), { 'tenant-galeria': ['items/*/kep'] });
  assert.deepEqual(warnedImagePatterns({}), {});
});
