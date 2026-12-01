import { test } from 'node:test';
import assert from 'node:assert/strict';

import { describeOAuthClients, parseOAuthClients, resolveOAuthClient } from './oauth-clients.ts';

test('⚠ az üres jegyzék MINDENT elutasít — zárt alapértelmezés', () => {
  const clients = parseOAuthClients(undefined);
  assert.equal(clients.length, 0);
  assert.equal(resolveOAuthClient(clients, 'barmi', 'https://a.hu/cb'), null);
  assert.match(describeOAuthClients(clients), /NO registered client/);
});

test('egy kliens több callbackkel', () => {
  const c = parseOAuthClients('cowork=https://a.hu/cb|https://a.hu/cb2');
  assert.equal(c.length, 1);
  assert.deepEqual([...c[0]!.redirectUris], ['https://a.hu/cb', 'https://a.hu/cb2']);
});

test('⚠⚠ a redirect_uri egyezése PONTOS — a prefix nyitott átirányítás volna', () => {
  const c = parseOAuthClients('x=https://app.pelda.hu/cb');
  assert.ok(resolveOAuthClient(c, 'x', 'https://app.pelda.hu/cb') !== null);
  // A klasszikus vektorok, mind elutasítva:
  assert.equal(resolveOAuthClient(c, 'x', 'https://app.pelda.hu/cb.tamado.hu'), null);
  assert.equal(resolveOAuthClient(c, 'x', 'https://app.pelda.hu/cb/../evil'), null);
  assert.equal(resolveOAuthClient(c, 'x', 'https://app.pelda.hu/cb?next=https://evil.hu'), null);
  assert.equal(resolveOAuthClient(c, 'x', 'https://app.pelda.hu/cb#@evil.hu'), null);
  assert.equal(resolveOAuthClient(c, 'x', 'https://tamado.hu/https://app.pelda.hu/cb'), null);
});

test('ismeretlen kliens és rossz URI EGYFORMÁN null — nem felderíthető', () => {
  const c = parseOAuthClients('x=https://a.hu/cb');
  assert.equal(resolveOAuthClient(c, 'ismeretlen', 'https://a.hu/cb'), null);
  assert.equal(resolveOAuthClient(c, 'x', 'https://mas.hu/cb'), null);
});

test('⚠ http TILOS, localhost KIVÉTEL (RFC 8252 hurok-visszahívás)', () => {
  assert.throws(() => parseOAuthClients('x=http://app.pelda.hu/cb'), /must be https/);
  assert.doesNotThrow(() => parseOAuthClients('x=http://127.0.0.1:1234/cb'));
  assert.doesNotThrow(() => parseOAuthClients('x=http://localhost:1234/cb'));
});

test('⚠⚠ az elgépelt alak DOB, nem nyeli el a sort', () => {
  // Egy elnyelt sor azt jelentené, hogy egy kliens csendben kimarad, és a hibát a
  // felhasználó találja meg — „nem tudok belépni", ok nélkül.
  assert.throws(() => parseOAuthClients('nincs-egyenlojel'), /clientId=url/);
  assert.throws(() => parseOAuthClients('=https://a.hu/cb'), /clientId=url/);
  assert.throws(() => parseOAuthClients('x='), /incomplete client entry/);
  assert.throws(() => parseOAuthClients('x=nem-url'), /not a valid absolute URL/);
});

test('a leírás megnevezi a klienseket, de NEM a redirect_uri-kat', () => {
  const s = describeOAuthClients(parseOAuthClients('cowork=https://titkos.belso.hu/cb'));
  assert.match(s, /cowork/);
  assert.ok(!s.includes('titkos.belso.hu'), 'a belső callback-hoszt a naplóba került');
});
