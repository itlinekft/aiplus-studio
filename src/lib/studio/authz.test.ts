import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  MissingCapabilityError,
  ROLE_CAPABILITIES,
  UnconfirmedDestructiveError,
  can,
  capabilitiesOf,
  requireCapability,
  requireConfirmedDestructive,
} from './authz.ts';
import type { Capability, Editor, EditorRole, Subject, SubjectOrigin } from './types.ts';

// SELFTEST — `studio-editor-identity` 2.1–2.3, D4, D5.
//
// A tárgy: a szerep→képesség tábla és a GÉP-EREDET tiltása. Minden állítás arról szól,
// hogy a jogosultság a TÁBLÁBÓL jön, és hogy a gép-eredetű alany publikálni SOHA nem tud.

const editor = (over: Partial<Editor> = {}): Editor => ({
  id: 'e1',
  kind: 'human',
  email: 'a@b.hu',
  displayName: 'A',
  role: 'szerkeszto',
  status: 'active',
  tokenVersion: 1,
  secrets: [],
  ...over,
});

const subject = (role: EditorRole, origin: SubjectOrigin, over: Partial<Editor> = {}): Subject => ({
  editor: editor({ role, ...over }),
  origin,
});

const ALL_ROLES: readonly EditorRole[] = ['admin', 'publikalo', 'szerkeszto', 'olvaso'];

test('a tábla mind a négy szerepet lefedi, és csak ismert képességeket ad', () => {
  const known: readonly Capability[] = [
    'content.read',
    'content.write',
    'content.publish',
    'editors.manage',
    'audit.read',
  ];
  for (const role of ALL_ROLES) {
    const caps = ROLE_CAPABILITIES[role];
    assert.ok(caps !== undefined, `hiányzó sor a táblában: ${role}`);
    for (const c of caps) assert.ok(known.includes(c), `ismeretlen képesség a ${role} sorában: ${c}`);
  }
});

// ⚠⚠ EZ A HÁROM ÁLLÍTÁS 2026-09-26-án ÁTÍRÓDOTT, NEM TÖRLŐDÖTT (`studio-destructive-ops` D1).
//
// Korábban azt mérték, hogy a gép-alany SOHA nem kap `content.publish`-t. A tulajdonosi
// döntés ezt megfordította (a megbízók Coworkből dolgoznak, ahol az ajtó az elsődleges
// felület), DE a korlát nem szűnt meg: a KÉPESSÉG szintjéről a MŰVELET szintjére költözött.
// Amit tehát mérni kell, az nem eltűnt, hanem áthelyeződött — és a mérésnek is oda kell
// mennie. Egy törölt állítás itt a legrosszabb: zöld maradna arra, ami épp a kockázat.

test('⚠⚠ a gép-eredet MEGKAPJA a content.publish-t — a korlát a MŰVELETEN van, nem a táblán', () => {
  for (const role of ['admin', 'publikalo'] as const) {
    const s = subject(role, 'machine');
    assert.equal(can(s, 'content.publish'), true, `a gép-eredet NEM kapta meg mint ${role}`);
    assert.ok(capabilitiesOf(s).has('content.publish'), `a képesség nem oldódott fel mint ${role}`);
  }
  // ⚠ A szerep továbbra is dönt: amit a tábla nem ad, azt az eredet sem hozza meg.
  assert.equal(can(subject('szerkeszto', 'machine'), 'content.publish'), false);
});

test('⚠⚠ a gép-eredet TERV NÉLKÜL nem hajthat végre destruktív műveletet — a korlát új helye', () => {
  const gep = subject('admin', 'machine');
  assert.throws(
    () => requireConfirmedDestructive(gep, 'lap.lathatova', undefined),
    (e: unknown) => e instanceof UnconfirmedDestructiveError,
    'a gép-alany terv NÉLKÜL végrehajthatott destruktív műveletet',
  );
  assert.throws(() => requireConfirmedDestructive(gep, 'lap.lathatova', ''), UnconfirmedDestructiveError);
  // Érvényes terv-azonosítóval átmegy.
  assert.doesNotThrow(() => requireConfirmedDestructive(gep, 'lap.lathatova', 'sha256:abc'));
});

test('⚠ a művelet-kapu az EREDETHEZ kötött — az ADMIN EMBER agentje sem megy át terv nélkül', () => {
  // A rekord ember, a szerep admin — a kérés mégis gépen érkezett.
  const agentOfAdmin = subject('admin', 'machine', { kind: 'human' });
  assert.throws(
    () => requireConfirmedDestructive(agentOfAdmin, 'lap.lathatova', undefined),
    UnconfirmedDestructiveError,
    'a delegálás tágított: az admin agentje terv nélkül publikálhatott',
  );
  // Ugyanaz az ember a FELÜLETRŐL viszont terv-azonosító nélkül is átmegy: a gomb a saját
  // megerősítését hozza, és a párbeszéd ugyanazt a szerver-szöveget mutatja.
  assert.doesNotThrow(() =>
    requireConfirmedDestructive(subject('admin', 'human', { kind: 'human' }), 'lap.lathatova', undefined),
  );
});

test('a gép-eredet MINDEN táblabeli képességet megtart — a MACHINE_DENIED ma üres', () => {
  const s = subject('admin', 'machine');
  assert.equal(can(s, 'content.write'), true);
  assert.equal(can(s, 'editors.manage'), true);
  assert.equal(can(s, 'audit.read'), true);
});

test('a szerkesztő nem publikál, az olvasó nem ír — emberi eredettel sem', () => {
  assert.equal(can(subject('szerkeszto', 'human'), 'content.publish'), false);
  assert.equal(can(subject('olvaso', 'human'), 'content.write'), false);
  assert.equal(can(subject('olvaso', 'human'), 'content.read'), true);
});

test('csak az admin kezel szerkesztőt', () => {
  assert.equal(can(subject('admin', 'human'), 'editors.manage'), true);
  for (const role of ['publikalo', 'szerkeszto', 'olvaso'] as const) {
    assert.equal(can(subject(role, 'human'), 'editors.manage'), false, `${role} kezelhetne szerkesztőt`);
  }
});

test('⚠ a nem AKTÍV státusz ÜRES halmaz — a meghívott és a visszavont egyaránt', () => {
  for (const status of ['invited', 'revoked'] as const) {
    const s: Subject = { editor: editor({ role: 'admin', status }), origin: 'human' };
    assert.equal(capabilitiesOf(s).size, 0, `${status} státusz jogot kapott`);
    assert.equal(can(s, 'content.read'), false);
  }
});

test('⚠ ismeretlen szerep ÜRES halmaz — nem dob és nem esik alapértelmezésre', () => {
  const s: Subject = { editor: editor({ role: 'fonok' as EditorRole }), origin: 'human' };
  assert.doesNotThrow(() => capabilitiesOf(s));
  assert.equal(capabilitiesOf(s).size, 0);
});

test('requireCapability megnevezi a képességet, és NEM szivárogtat alany-adatot', () => {
  const s = subject('olvaso', 'human', { email: 'titok@pelda.hu', id: 'titkos-id' });
  assert.throws(
    () => requireCapability(s, 'content.write'),
    (err: unknown) => {
      assert.ok(err instanceof MissingCapabilityError);
      assert.equal(err.capability, 'content.write');
      assert.match(err.message, /content\.write/);
      assert.ok(!err.message.includes('titok@pelda.hu'), 'az e-mail kiszivárgott a hibaüzenetbe');
      assert.ok(!err.message.includes('titkos-id'), 'az azonosító kiszivárgott a hibaüzenetbe');
      return true;
    },
  );
  assert.doesNotThrow(() => requireCapability(subject('szerkeszto', 'human'), 'content.write'));
});
