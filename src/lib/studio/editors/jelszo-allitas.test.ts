import assert from 'node:assert/strict';
import { test } from 'node:test';

import { resolveSubject, UnauthenticatedError } from '../api-auth.ts';
import { hashNewPassword, passwordProblems, verifyPassword, WeakPasswordError } from '../password.ts';
import { readSessionCookie, SESSION_COOKIE, signSession } from '../session.ts';
import type { Editor } from '../types.ts';
import { JelszoAllitasError, jelszotAllit } from './jelszo-allitas.ts';
import { azonossag } from '../../../tenant/identity.ts';
import type { EditorStore } from './store.ts';

// SELFTEST — `studio-password-login` 0.2, 2.4, 2.5.
//
// A legfontosabb állítás a 2.4-é: a jelszó-csere után egy KORÁBBAN aláírt munkamenet NEM él
// tovább. Nem a `tokenVersion` számát nézzük, hanem a VALÓDI láncot — aláírt süti →
// `readSessionCookie` → `resolveSubject` —, mert a szám léptetése önmagában csak annyit
// bizonyítana, hogy egy mező megváltozott.

const SECRET = 'selftest-session-secret';
const NOW = new Date('2026-09-25T10:00:00.000Z');

const editor = (over: Partial<Editor> = {}): Editor => ({
  id: 'e1',
  kind: 'human',
  email: 'Admin@Pelda.hu',
  displayName: 'Admin',
  role: 'admin',
  status: 'active',
  tokenVersion: 1,
  secrets: [],
  ...over,
});

function memStore(list: readonly Editor[]): EditorStore {
  return {
    async list() {
      return list;
    },
    async get(id) {
      return list.find((e) => e.id === id) ?? null;
    },
    async mutate() {
      throw new Error('a selftest nem ír');
    },
  };
}

async function sutisKeres(e: Editor): Promise<Request> {
  const token = await signSession(
    { purpose: 'session', editorId: e.id, tokenVersion: e.tokenVersion, expiresAt: Math.floor(NOW.getTime() / 1000) + 3600 },
    SECRET,
  );
  return new Request('https://dev.example/api/studio/mcp/', { headers: { cookie: `${SESSION_COOKIE}=${token}` } });
}

const alany = (list: readonly Editor[], req: Request) =>
  resolveSubject(req, {
    editors: memStore(list),
    readSession: (r) => readSessionCookie(r, SECRET, NOW),
    now: () => NOW,
  });

test('⚠⚠ 2.4 — a jelszó-csere ELŐTT aláírt munkamenet a csere UTÁN nem él', async () => {
  const elotte = [editor()];
  const req = await sutisKeres(elotte[0]!);

  // Kontroll: a süti a csere ELŐTT érvényes — különben a lenti piros semmit nem mérne.
  assert.equal((await alany(elotte, req)).editor.id, 'e1');

  const utana = jelszotAllit(elotte, 'admin@pelda.hu', 'scrypt$x', NOW);
  await assert.rejects(alany(utana, req), (err: unknown) => {
    assert.ok(err instanceof UnauthenticatedError);
    assert.match(err.reason, /stale tokenVersion/, 'a LÉPTETÉS miatt kell bukjon, nem más okból');
    return true;
  });
});

test('a csere EGY rekordot ír: hash, időbélyeg, léptetés — a többi szerkesztő érintetlen', () => {
  const masik = editor({ id: 'e2', email: 'masik@pelda.hu', tokenVersion: 7 });
  const [a, b] = jelszotAllit([editor(), masik], ' ADMIN@pelda.hu ', 'scrypt$h', NOW);
  assert.equal(a?.passwordHash, 'scrypt$h');
  assert.equal(a?.passwordSetAt, NOW.toISOString());
  assert.equal(a?.tokenVersion, 2);
  assert.deepEqual(b, masik);
});

test('⚠ 2.5 — hiányzó szerkesztőre NEVESÍTETT hiba, nem néma siker', () => {
  assert.throws(
    () => jelszotAllit([editor()], 'nincs@pelda.hu', 'scrypt$h', NOW),
    (err: unknown) => err instanceof JelszoAllitasError && /nincs szerkesztő ezzel a címmel: nincs@pelda\.hu/.test(err.message),
  );
});

test('⚠ visszavont szerkesztő nem kap jelszót — a látszat-visszaállítás ellen', () => {
  assert.throws(() => jelszotAllit([editor({ status: 'revoked' })], 'admin@pelda.hu', 'scrypt$h', NOW), /VISSZAVONT/);
});

// ── 0.2 — az erősségi szabály, a referencia küszöbeivel ────────────────────────

test('0.2 — a 12 karakteres minimum', () => {
  assert.equal(passwordProblems('rovid-jelsz').length, 1, '11 karakter bukik');
  assert.deepEqual(passwordProblems('hosszu-jelszo'), [], '13 karakter átmegy');
});

test('0.2 — szóköz a szélen, kevés különböző karakter, saját adat, cégnév', () => {
  assert.equal(passwordProblems(' ezjoleszmajd ').some((p) => /szóköz/.test(p)), true);
  assert.equal(passwordProblems('abababababababab').some((p) => /különböző/.test(p)), true);
  const ctx = { email: 'kovacs.bela@pelda.hu', displayName: 'Kovács Béla' };
  assert.equal(passwordProblems('xx-kovacs.bela-xx', ctx).some((p) => /nevet/.test(p)), true);
  assert.equal(passwordProblems(`szeretem-az-${azonossag.id.toUpperCase()}-t`).some((p) => /cégnevet/.test(p)), true);
});

test('⚠ a gyenge jelszó a hash ELŐTT dob, és a hiba nem idézi a jelszót', async () => {
  await assert.rejects(hashNewPassword('titok-123'), (err: unknown) => {
    assert.ok(err instanceof WeakPasswordError);
    assert.equal(err.message.includes('titok-123'), false);
    return true;
  });
});

test('az elfogadott új jelszó hash-e ellenőrizhető', async () => {
  const h = await hashNewPassword('egy-eleg-hosszu-mondat');
  assert.equal(await verifyPassword('egy-eleg-hosszu-mondat', h), true);
});
