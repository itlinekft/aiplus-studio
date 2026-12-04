import assert from 'node:assert/strict';
import { test } from 'node:test';

import { MAX_ASSET_BYTES, MAX_ASSET_MB } from './assets.ts';
import { createImageUploadValasz, setBlockImageValasz } from './kep-mcp.ts';
import { resolveCopy } from '../copy-resolver.ts';
import { lapSzerkezetOlvas } from './lap-olvasas.ts';
import { createFileStore } from '../content-store/store-file.ts';
import { TEST_STORE_SKIP } from '../../../tests/fixtures/teszt-tar.ts';
import { studioToolSource } from './mcp-register/__fixtures__/source.ts';

// SELFTEST — `studio-images` 2.4, 3.4.

const szakasz = (nev: string) => studioToolSource(nev);

test('KEPMCP-JEGY a válasz a referencia mezőit adja; a `next` kimondja, hogy a feltöltés CSAK tárol; titok nélkül not_configured', () => {
  const v = createImageUploadValasz({ uploadUrl: 'https://x/api/studio/assets/', ticket: 't', expiresAt: '2026-09-29T02:15:00.000Z' });
  assert.equal(v.ok, true);
  assert.equal(v.maxBytes, MAX_ASSET_BYTES);
  assert.deepEqual(v.accepts, ['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'image/avif']);
  assert.match(String(v.next), /CSAK tárol/);
  assert.match(String(v.next), /set_block_image/);
  assert.equal(createImageUploadValasz(null).error, 'not_configured');
});

test('KEPMCP-REG a create_image_upload regisztrálva, a jegyet a titokkal adja, és a KÖZÖS sorosítón megy ki', () => {
  const s = szakasz('create_image_upload');
  assert.ok(s.includes('createUploadTicket(process.env.STUDIO_OAUTH_SIGNING_SECRET'), 'nem a jegy-titokkal ad jegyet');
  assert.ok(s.includes('iroValasz({ kep: createImageUploadValasz('), 'nem a közös sorosítón megy ki');
});

test('KEPMCP-SET a set_block_image a KÖZÖS magot hívja, a közös sorosítón; a siker a draftot és a függő közzétételt mondja ki', () => {
  const s = szakasz('set_block_image');
  assert.ok(s.includes('kepElhelyez('), 'nem a közös magot hívja');
  assert.ok(s.includes('iroValasz({ kep: { ...setBlockImageValasz('), 'nem a közös sorosítón megy ki');
  assert.ok(s.includes('berloGuidelineResz(') && s.includes('kepSlotSzukites('), 'a slot mező-keretei (hosted-tenants 3.3) nem mennek ki');
  const ok = setBlockImageValasz({ ok: true, path: 'a', locale: 'hu', field: 'b.kep', assetUrl: '/api/assets/x', width: 1, height: 1, replaced: false });
  assert.deepEqual([ok.savedTo, ok.pendingPublish, ok.live], ['draft', true, false]);
  assert.match(String(ok.nextStep), /MÁSIK nyelvre külön/);
  const rossz = setBlockImageValasz({ ok: false, error: 'draft_conflict', message: 'm', assetUrl: '/api/assets/x' });
  assert.equal(rossz.assetUrl, '/api/assets/x');
  assert.match(String(rossz.nextStep), /assetUrl/);
});

test('KEPMCP-SLOTOK a get_page_layout a lap kép-slotjait `imageSlots` néven adja (csak olvas)', { skip: TEST_STORE_SKIP }, async () => {
  const lap = await lapSzerkezetOlvas(createFileStore('tests/fixtures/tar'), { ut: 'megoldasok/tartalom-agentekkel' });
  assert.ok(lap.ok);
  if (!lap.ok) return;
  assert.ok(lap.lap.imageSlots.some((x) => x.blokkTipus === 'solution-prose' && x.ut.endsWith('.kep')), JSON.stringify(lap.lap.imageSlots));
  assert.ok(lap.lap.imageSlots.every((x) => !('mezoUt' in x)), 'belső mező szivárog az MCP-válaszba');
});

test('IMAGE-UPLOAD-EN: data only, no shell command and no URL in `next`; English, and the Hungarian is pinned byte for byte', () => {
  const jegy = { uploadUrl: 'https://x.hu/api/assets', ticket: 't', expiresAt: '2026-01-01T00:00:00Z' };
  const hu = createImageUploadValasz(jegy as never, 'hu');
  const en = createImageUploadValasz(jegy as never, 'en');
  assert.equal(hu.uploadUrl, 'https://x.hu/api/assets');
  assert.equal(hu.ticket, 't');
  assert.equal(
    hu.next,
    `Legfeljebb ${MAX_ASSET_MB} MB, a típust a bájtok döntik el (SVG nem). Az uploadUrl-re a jegyet Bearer fejlécben küldd, a képet a multipart kérés \`file\` mezőjében. Ez a \`kep\` skill rögzített lépése. A válasz \`asset.url\`-je a \`/api/assets/<név>\` cím; ezzel hívd a \`set_block_image\`-et (a kép a lap DRAFT-jába kerül). A jegy EGY sikeres feltöltésre szól, és 15 percig él. A feltöltés CSAK tárol — semmi nem jelenik meg tőle.`,
  );
  for (const v of [hu, en]) {
    assert.doesNotMatch(String(v.next), /curl|-F |https?:\/\//, 'the answer carries no command and no URL in its text');
    assert.ok(!JSON.stringify(v).includes('curl'), 'no curl anywhere in the answer');
    assert.ok(String(v.next).includes('`file`'), 'next names the file field');
  }
  assert.match(String(en.next), /^At most \d+ MB/);
  assert.doesNotMatch(String(en.next), /[áéíóöőúüűÁÉÍÓÖŐÚÜŰ]/);
  const nincs = createImageUploadValasz(null, 'en');
  assert.doesNotMatch(String(nincs.message), /[áéíóöőúüűÁÉÍÓÖŐÚÜŰ]/);
  assert.equal(createImageUploadValasz(null, 'hu').message, 'A feltöltő-jegy ezen a telepítésen nem adható ki (nincs aláíró titok).');
  assert.equal(resolveCopy('mcp.imageUpload.notConfiguredNext', {}, 'hu'), 'Szólj a szerkesztőnek: ez üzemeltetési beállítás, nem újrapróbálással oldható meg.');
});
