import assert from 'node:assert/strict';
import { test } from 'node:test';

import { signPayload } from './session.ts';
import { UPLOAD_TICKET_TTL_MS, createUploadTicket, feltoltesEredet, readUploadTicket, spendUploadTicket } from './upload-ticket.ts';

// SELFTEST — `studio-images` 2.1.

const TITOK = 'jegy-teszt-titok-0123456789abcdef0123';

test('JEGY-KIAD a jegy az eredet `/api/studio/assets` útjára szól, 15 percig él, és visszaolvasható', async () => {
  const most = Date.parse('2026-09-29T02:00:00Z');
  const j = await createUploadTicket(TITOK, 'https://dev.pelda.hu', most);
  assert.ok(j);
  assert.equal(j.uploadUrl, 'https://dev.pelda.hu/api/studio/assets/', 'perjel nélkül a POST 308-at kap');
  assert.equal(Date.parse(j.expiresAt) - most, UPLOAD_TICKET_TTL_MS);
  assert.equal(UPLOAD_TICKET_TTL_MS, 15 * 60_000, 'a spec 15 percet mond');
  assert.ok(await readUploadTicket(j.ticket, TITOK, most + 1000));
});

test('JEGY-TITOK titok nélkül NINCS jegy — aláíratlan belépő soha', async () => {
  assert.equal(await createUploadTicket(undefined, 'https://x'), null);
  assert.equal(await createUploadTicket('  ', 'https://x'), null);
});

test('JEGY-ELUTASIT lejárt, más titokkal aláírt, más típusú (OAuth) és hamisított bearer nem jegy', async () => {
  const most = Date.now();
  const j = (await createUploadTicket(TITOK, 'https://x', most))!;
  assert.equal(await readUploadTicket(j.ticket, TITOK, most + UPLOAD_TICKET_TTL_MS + 1), null, 'lejárt');
  assert.equal(await readUploadTicket(j.ticket, 'masik-titok-0123456789abcdef0123456', most), null, 'más titok');
  const oauth = await signPayload({ typ: 'access', jti: 'x', exp: most + 60_000 }, TITOK);
  assert.equal(await readUploadTicket(oauth, TITOK, most), null, 'OAuth-token feltöltő-jegyként');
  assert.equal(await readUploadTicket(`${j.ticket.slice(0, -2)}AA`, TITOK, most), null, 'hamisított aláírás');
  assert.equal(await readUploadTicket(j.ticket, undefined, most), null, 'titok nélkül');
});

test('JEGY-KOLT az ellenőrzés NEM költ; az elköltés után ugyanaz a jegy nem használható', async () => {
  const j = (await createUploadTicket(TITOK, 'https://x'))!;
  const c = await readUploadTicket(j.ticket, TITOK);
  assert.ok(c);
  assert.ok(await readUploadTicket(j.ticket, TITOK), 'az ellenőrzés elköltötte a jegyet');
  spendUploadTicket(c);
  assert.equal(await readUploadTicket(j.ticket, TITOK), null);
});

test('JEGY-EREDET kifejezett beállítás > továbbított hoszt > hoszt > tartalék; helyi hoszt http', () => {
  assert.equal(feltoltesEredet({ host: 'a.hu' }, 'https://t', { STUDIO_PUBLIC_ORIGIN: 'https://k.hu/' }), 'https://k.hu');
  assert.equal(feltoltesEredet({ 'x-forwarded-host': 'b.hu', host: 'a.hu' }, 'https://t', {}), 'https://b.hu');
  assert.equal(feltoltesEredet({ host: 'localhost:3105' }, 'https://t', {}), 'http://localhost:3105');
  assert.equal(feltoltesEredet(undefined, 'https://t/', {}), 'https://t');
});
