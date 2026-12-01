import assert from 'node:assert/strict';
import { test } from 'node:test';

import { LEGACY, actorOf, applyActorTrace, describeActor, initialActorTrace } from './actor-trace.ts';
import type { Editor, Subject, SubjectOrigin } from './types.ts';

// SELFTEST — `studio-editor-identity` 6.1, 6.2.
//
// A tárgy: a szereplő-nyom. A legfontosabb állítás: KITALÁLT SZERZŐ SOHA.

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

const subject = (id: string, origin: SubjectOrigin = 'human'): Subject => ({ editor: editor({ id }), origin });

test('a hiányzó mező LEGACY — az üres és a whitespace is', () => {
  assert.deepEqual(actorOf(undefined), LEGACY);
  assert.deepEqual(actorOf(''), LEGACY);
  assert.deepEqual(actorOf('   '), LEGACY);
  assert.deepEqual(actorOf('e1'), { kind: 'known', editorId: 'e1' });
  assert.deepEqual(actorOf('  e1  '), { kind: 'known', editorId: 'e1' });
});

test('⚠⚠ a LEGACY dokumentum createdBy-ja NEM töltődik ki utólag', () => {
  const next = applyActorTrace({}, subject('e2'));
  assert.equal(next.createdBy, undefined, 'kitalált szerzőt írt a legacy dokumentumba');
  assert.equal(next.updatedBy, 'e2');
  assert.deepEqual(actorOf(next.createdBy), LEGACY, 'a createdBy már nem legacy');
});

test('a LÉTREHOZÓ megmarad, a módosító az új szerkesztő', () => {
  const next = applyActorTrace({ createdBy: 'e1', updatedBy: 'e1' }, subject('e2'));
  assert.equal(next.createdBy, 'e1');
  assert.equal(next.updatedBy, 'e2');
});

test('ÚJ dokumentumnál mindkét mező az alkotóé', () => {
  assert.deepEqual(initialActorTrace(subject('e3')), { createdBy: 'e3', updatedBy: 'e3' });
});

test('⚠⚠ az AGENT írása a MEGBÍZÓ EMBERHEZ kötődik, nem az agenthez', () => {
  const viaAgent = applyActorTrace({ createdBy: 'e1' }, subject('e1', 'machine'));
  assert.equal(viaAgent.updatedBy, 'e1', 'az agent írása nem a megbízóhoz kötődött');
});

test('⚠ az EREDET NEM kerül a dokumentumba — az a naplóé', () => {
  const human = applyActorTrace({ createdBy: 'e1' }, subject('e1', 'human'));
  const machine = applyActorTrace({ createdBy: 'e1' }, subject('e1', 'machine'));
  // A két írás a dokumentumban MEGKÜLÖNBÖZTETHETETLEN — és ez helyes: a dokumentum a
  // felelőst hordozza, a napló a módot.
  assert.deepEqual(human, machine);
  assert.ok(!('origin' in human), 'az eredet a dokumentumba szivárgott');
});

test('a legacy KIMONDOTT a felületnek, nem üres string', () => {
  assert.match(describeActor(LEGACY), /legacy/);
  assert.equal(describeActor({ kind: 'known', editorId: 'e1' }), 'e1');
});
