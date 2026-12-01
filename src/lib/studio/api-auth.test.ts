import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  UnauthenticatedError,
  hashSecret,
  requireStudioGate,
  resolveSubject,
  type AuthDeps,
  type SessionClaims,
} from './api-auth.ts';
import { MissingCapabilityError } from './authz.ts';
import type { Editor, EditorSecret } from './types.ts';
import type { EditorStore } from './editors/store.ts';

// SELFTEST — `studio-editor-identity` 3.1–3.5, D3.
//
// A tárgy: az EREDET SZÁRMAZTATÁSA. A legfontosabb állítás az, hogy a hívó semmilyen
// módon nem tudja magát embernek mondani, ha bearer tokennel jött.

const NOW = new Date('2026-09-24T12:00:00Z');
const later = (ms: number) => new Date(NOW.getTime() + ms).toISOString();

const secret = (over: Partial<EditorSecret> = {}): EditorSecret => ({
  id: 's1',
  hash: hashSecret('titok-abc'),
  createdAt: NOW.toISOString(),
  expiresAt: later(86_400_000),
  ...over,
});

const editor = (over: Partial<Editor> = {}): Editor => ({
  id: 'e1',
  kind: 'human',
  email: 'a@b.hu',
  displayName: 'A',
  role: 'admin',
  status: 'active',
  tokenVersion: 1,
  secrets: [],
  ...over,
});

function deps(editors: readonly Editor[], over: Partial<AuthDeps> = {}): AuthDeps {
  const store: EditorStore = {
    async list() {
      return editors;
    },
    async get(id) {
      return editors.find((e) => e.id === id) ?? null;
    },
    async mutate() {
      throw new Error('a selftest nem mutál');
    },
  };
  return { editors: store, readSession: async () => null, now: () => NOW, ...over };
}

const req = (init: { bearer?: string; body?: unknown; headers?: Record<string, string> } = {}) =>
  new Request('https://pelda.hu/api/studio/x', {
    method: 'POST',
    headers: {
      ...(init.bearer !== undefined ? { authorization: `Bearer ${init.bearer}` } : {}),
      ...(init.headers ?? {}),
    },
    ...(init.body !== undefined ? { body: JSON.stringify(init.body) } : {}),
  });

const session = (claims: SessionClaims) => async () => claims;

test('⚠⚠ a GÉP nem mondhatja magát embernek — sem törzsből, sem fejlécből, sem paraméterből', async () => {
  const e = editor({ secrets: [secret()] });
  const request = new Request('https://pelda.hu/api/studio/x?origin=human', {
    method: 'POST',
    headers: {
      authorization: 'Bearer titok-abc',
      'x-origin': 'human',
      'x-studio-origin': 'human',
    },
    body: JSON.stringify({ origin: 'human', subject: { origin: 'human' } }),
  });
  const subject = await resolveSubject(request, deps([e]));
  assert.equal(subject.origin, 'machine', 'a kérésben állított eredet átment');
  assert.equal(subject.editor.id, 'e1');
});

test('⚠ a BEARER nyer a session felett — a fordított sorrend volna a lyuk', async () => {
  const e = editor({ secrets: [secret()] });
  const d = deps([e], { readSession: session({ editorId: 'e1', tokenVersion: 1 }) });
  const subject = await resolveSubject(req({ bearer: 'titok-abc' }), d);
  // Egy gép, ami egy session cookie-t a saját bearerje mellé tesz, NEM szerez human
  // eredetet — és így content.publish-t sem.
  assert.equal(subject.origin, 'machine');
});

test('a session cookie ⇒ human', async () => {
  const d = deps([editor()], { readSession: session({ editorId: 'e1', tokenVersion: 1 }) });
  const subject = await resolveSubject(req(), d);
  assert.equal(subject.origin, 'human');
});

test('⚠ a három belépő UGYANARRA az alakra oldódik — a lánc nem tudja, melyik hozta', async () => {
  const e = editor({ secrets: [secret()] });
  const shapes = [
    await resolveSubject(req({ bearer: 'gep-token' }), deps([e], { machineToken: 'gep-token', machineEditorId: 'e1' })),
    await resolveSubject(req({ bearer: 'titok-abc' }), deps([e])),
    await resolveSubject(
      req({ bearer: 'oauth-jwt' }),
      deps([e], { verifyOAuth: async () => ({ editorId: 'e1', tokenVersion: 1, expiresAt: NOW.getTime() / 1000 + 600 }) }),
    ),
  ];
  for (const s of shapes) {
    assert.deepEqual(Object.keys(s).sort(), ['editor', 'origin']);
    assert.equal(s.origin, 'machine');
    assert.equal(s.editor.id, 'e1');
  }
});

test('3.3 — alany nélküli kérés elutasítva, MÉG az írás előtt', async () => {
  await assert.rejects(() => resolveSubject(req(), deps([editor()])), UnauthenticatedError);
  await assert.rejects(() => resolveSubject(req({ bearer: 'nem-letezo' }), deps([editor()])), UnauthenticatedError);
});

test('⚠ ismeretlen alanyú session elutasítva', async () => {
  const d = deps([editor()], { readSession: session({ editorId: 'nincs-ilyen', tokenVersion: 1 }) });
  await assert.rejects(() => resolveSubject(req(), d), UnauthenticatedError);
});

test('⚠ a VISSZAVONÁS hat: elavult tokenVersion ⇒ 401', async () => {
  const e = editor({ tokenVersion: 2 }); // a tárban léptetve
  const d = deps([e], { readSession: session({ editorId: 'e1', tokenVersion: 1 }) }); // a token régi
  await assert.rejects(() => resolveSubject(req(), d), (err: unknown) => {
    assert.ok(err instanceof UnauthenticatedError);
    assert.match(err.reason, /tokenVersion/);
    return true;
  });
});

test('⚠ a nem AKTÍV szerkesztő elutasítva a hitelesítésnél is, nem csak a jogosultságnál', async () => {
  for (const status of ['invited', 'revoked'] as const) {
    const d = deps([editor({ status })], { readSession: session({ editorId: 'e1', tokenVersion: 1 }) });
    await assert.rejects(() => resolveSubject(req(), d), UnauthenticatedError, status);
  }
});

test('⚠ a LEJÁRT agent-titok nem ír', async () => {
  const e = editor({ secrets: [secret({ expiresAt: later(-1000) })] });
  await assert.rejects(() => resolveSubject(req({ bearer: 'titok-abc' }), deps([e])), (err: unknown) => {
    assert.ok(err instanceof UnauthenticatedError);
    assert.match(err.reason, /expired/);
    return true;
  });
});

test('⚠ a VISSZAVONT titok nem is illeszkedik — a többi titok viszont működik', async () => {
  const e = editor({
    secrets: [
      secret({ id: 's-revoked', hash: hashSecret('regi'), revokedAt: NOW.toISOString() }),
      secret({ id: 's-live', hash: hashSecret('uj') }),
    ],
  });
  await assert.rejects(() => resolveSubject(req({ bearer: 'regi' }), deps([e])), UnauthenticatedError);
  assert.equal((await resolveSubject(req({ bearer: 'uj' }), deps([e]))).editor.id, 'e1');
});

test('a lejárt OAuth token elutasítva', async () => {
  const d = deps([editor()], {
    verifyOAuth: async () => ({ editorId: 'e1', tokenVersion: 1, expiresAt: NOW.getTime() / 1000 - 1 }),
  });
  await assert.rejects(() => resolveSubject(req({ bearer: 'x' }), d), /unauthenticated request/);
});

test('⚠ a 401 üzenete NEM árulja el, eltalált-e létező titkot', async () => {
  const e = editor({ secrets: [secret()] });
  const wrong = await resolveSubject(req({ bearer: 'titok-abc' }), deps([e])).then(() => null, (err) => err);
  assert.equal(wrong, null, 'a helyes titok nem ment át');

  const errors = await Promise.all(
    ['teljesen-mas', 'titok-abd'].map((t) =>
      resolveSubject(req({ bearer: t }), deps([e])).then(() => null, (err: UnauthenticatedError) => err.message),
    ),
  );
  assert.equal(errors[0], errors[1], 'a két hibaüzenet különbözik — ez oracle');
});

test('3.4 — 401 = nincs alany, 403 = alany képesség nélkül, és a kettő NEM mosódik össze', async () => {
  // Nincs alany ⇒ 401
  await assert.rejects(
    () => requireStudioGate(req(), deps([editor()]), 'content.write'),
    UnauthenticatedError,
  );

  // Van alany, nincs képessége ⇒ 403
  const olvaso = editor({ role: 'olvaso' });
  const d = deps([olvaso], { readSession: session({ editorId: 'e1', tokenVersion: 1 }) });
  await assert.rejects(() => requireStudioGate(req(), d, 'content.write'), MissingCapabilityError);

  // Van alany, van képessége ⇒ átmegy
  const admin = deps([editor()], { readSession: session({ editorId: 'e1', tokenVersion: 1 }) });
  assert.equal((await requireStudioGate(req(), admin, 'content.write')).origin, 'human');
});

// ⚠⚠ ÁTÍRVA 2026-09-26 (`studio-destructive-ops` D1), NEM TÖRÖLVE. A KAPU szintjén a
// `content.publish` a gép-alanynak MA ÁTMEGY — a korlát a MŰVELETRE költözött
// (`requireConfirmedDestructive`). Amit itt mérni kell, az ezért az, hogy a kapu az EREDETET
// helyesen `machine`-nak állapítja meg: erre épül a művelet-kapu, és ha ez elcsúszna, a
// destruktív őr egy gépet embernek látna, és terv nélkül engedné át.
test('⚠⚠ a kapu a GÉP-alanyt publikálásra ÁTENGEDI, de `machine` EREDETTEL — erre épül a művelet-kapu', async () => {
  const e = editor({ role: 'admin', secrets: [secret()] });
  const gep = await requireStudioGate(req({ bearer: 'titok-abc' }), deps([e]), 'content.publish');
  assert.equal(gep.origin, 'machine', 'a bearer-rel érkező hívó nem machine eredetű — a művelet-kapu vak lenne rá');

  // Ugyanaz az ember a FELÜLETRŐL: human eredet, és a művelet-kapu terv nélkül is átengedi.
  const human = deps([e], { readSession: session({ editorId: 'e1', tokenVersion: 1 }) });
  assert.equal((await requireStudioGate(req(), human, 'content.publish')).origin, 'human');
});

test('⚠ a kapu a SZERKESZTŐ szerepet továbbra is elutasítja publikálásra — a tábla dönt', async () => {
  const e = editor({ role: 'szerkeszto', secrets: [secret()] });
  await assert.rejects(
    () => requireStudioGate(req({ bearer: 'titok-abc' }), deps([e]), 'content.publish'),
    MissingCapabilityError,
    'a szerep-korlát is eltűnt a MACHINE_DENIED kiürítésével',
  );
});

test('a hibás hash-alakú titok nem borít, csak nem illeszkedik', async () => {
  const e = editor({ secrets: [secret({ hash: 'nem-hex-zzz' })] });
  await assert.rejects(() => resolveSubject(req({ bearer: 'barmi' }), deps([e])), UnauthenticatedError);
});
