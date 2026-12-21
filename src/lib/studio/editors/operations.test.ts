import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  EditorOperationError,
  issueSecret,
  resolveAdminMode,
  revokeEditorAccess,
  revokeSecret,
  scriptModeInstruction,
  setOwnUiLang,
  type OperationDeps,
} from './operations.ts';
import { createEditorStore, serializeEditorsDoc } from './store.ts';
import { createMemoryAuditBackend } from '../audit/index.ts';
import { MissingCapabilityError } from '../authz.ts';
import { UnauthenticatedError, resolveSubject } from '../api-auth.ts';
import type { ContentStore, ContentVersion } from '../../content-store/contract.ts';
import type { Editor, EditorRole, Subject } from '../types.ts';

// SELFTEST — `studio-editor-identity` 7.1–7.7.
//
// A tárgy: a meghívás, a titkok és a visszavonás. A legfontosabb állítások: nincs
// önregisztráció, a titok teljes értéke csak egyszer látszik, és a visszavonás a
// KÖVETKEZŐ kéréstől hat — deploy nélkül.

const NOW = new Date('2026-09-24T12:00:00Z');

const editor = (over: Partial<Editor> = {}): Editor => ({
  id: 'admin-1',
  kind: 'human',
  email: 'admin@pelda.hu',
  displayName: 'Admin',
  role: 'admin',
  status: 'active',
  tokenVersion: 1,
  secrets: [],
  ...over,
});

/** Egy ÍRHATÓ memória-tár a content-store szerződésén. */
function memoryContentStore(initial: readonly Editor[]): ContentStore & { reads: number } {
  let bytes = serializeEditorsDoc({ schema: 1, editors: initial });
  let n = 0;
  let reads = 0;
  const store = {
    get reads() {
      return reads;
    },
    async read() {
      reads += 1;
      return { bytes, version: { oid: `h${n}` } as ContentVersion };
    },
    async list() {
      return [];
    },
    async head() {
      return { oid: `h${n}` };
    },
    async commit(writes: readonly { op: string; bytes?: Uint8Array }[]) {
      const put = writes.find((w) => w.op === 'put');
      if (put?.bytes !== undefined) bytes = put.bytes;
      n += 1;
      return { oid: `h${n}` };
    },
  };
  return store as unknown as ContentStore & { reads: number };
}

function setup(initial: readonly Editor[] = [editor()]) {
  const content = memoryContentStore(initial);
  const editors = createEditorStore(content);
  const backend = createMemoryAuditBackend();
  let seq = 0;
  const deps: OperationDeps = {
    editors,
    audit: { backend, now: () => NOW, newId: () => `corr-${(seq += 1)}` },
    now: () => NOW,
    newId: () => 'new-id',
    newSecret: () => 'TITOK-ERTEK',
  };
  const admin: Subject = { editor: editor(), origin: 'human' };
  return { content, editors, backend, deps, admin };
}

const as = (role: EditorRole): Subject => ({ editor: editor({ role }), origin: 'human' });

// ── 7.1 meghívás ─────────────────────────────────────────────────────────────
// The invitation moved to `editor-access.ts` + `colleague-invite.ts` (`invite-colleague` D1); its tests live there.

// ── 7.2 titkok ───────────────────────────────────────────────────────────────

test('⚠⚠ a titok TELJES ÉRTÉKE csak a kiadáskor létezik — a tárban csak a hash', async () => {
  const { deps, editors, admin } = setup();
  const issued = await issueSecret(admin, 'admin-1', 3600, deps);
  assert.equal(issued.value, 'TITOK-ERTEK');

  const stored = (await editors.get('admin-1'))!.secrets[0]!;
  assert.notEqual(stored.hash, 'TITOK-ERTEK', 'a titok nyersen került a tárba');
  const serialized = JSON.stringify(await editors.list());
  assert.ok(!serialized.includes('TITOK-ERTEK'), 'a titok teljes értéke megtalálható a tárban');
});

test('a kiadott titoknak van LEJÁRATA', async () => {
  const { deps, admin } = setup();
  const issued = await issueSecret(admin, 'admin-1', 3600, deps);
  assert.equal(issued.expiresAt, new Date(NOW.getTime() + 3_600_000).toISOString());
});

test('visszavont szerkesztőnek nem adunk titkot', async () => {
  const { deps, admin } = setup([editor(), editor({ id: 'e2', email: 'e2@pelda.hu', status: 'revoked' })]);
  await assert.rejects(() => issueSecret(admin, 'e2', 3600, deps), EditorOperationError);
});

test('⚠ EGY titok visszavonása a TÖBBIT nem érinti', async () => {
  const { deps, editors, admin } = setup();
  const first = await issueSecret(admin, 'admin-1', 3600, { ...deps, newId: () => 's1' });
  await issueSecret(admin, 'admin-1', 3600, { ...deps, newId: () => 's2', newSecret: () => 'MASIK' });
  await revokeSecret(admin, 'admin-1', first.id, deps);

  const secrets = (await editors.get('admin-1'))!.secrets;
  assert.equal(secrets.find((s) => s.id === 's1')?.revokedAt !== undefined, true);
  assert.equal(secrets.find((s) => s.id === 's2')?.revokedAt, undefined, 'a másik titok is visszavonódott');
});

// ── 7.4, 7.6, 7.7 visszavonás ────────────────────────────────────────────────

test('⚠⚠ a visszavonás LÉPTETI a tokenVersion-t, és MINDEN titkot lezár', async () => {
  const { deps, editors, admin } = setup();
  await issueSecret(admin, 'admin-1', 3600, { ...deps, newId: () => 's1' });
  await revokeEditorAccess(admin, 'admin-1', deps);

  const after = (await editors.get('admin-1'))!;
  assert.equal(after.tokenVersion, 2);
  assert.equal(after.status, 'revoked');
  assert.ok(after.secrets.every((s) => s.revokedAt !== undefined), 'maradt élő titok');
});

test('⚠ a visszavonás MÁS szerkesztőt nem érint', async () => {
  const other = editor({ id: 'e2', email: 'e2@pelda.hu', role: 'szerkeszto' });
  const { deps, editors, admin } = setup([editor(), other]);
  await revokeEditorAccess(admin, 'admin-1', deps);
  const untouched = (await editors.get('e2'))!;
  assert.equal(untouched.status, 'active');
  assert.equal(untouched.tokenVersion, 1);
});

test('⚠⚠ 7.6 — a visszavonás a KÖVETKEZŐ KÉRÉSTŐL hat, DEPLOY NÉLKÜL', async () => {
  const { deps, editors, admin } = setup();
  const issued = await issueSecret(admin, 'admin-1', 3600, deps);

  const request = new Request('https://pelda.hu/api/studio/x', {
    headers: { authorization: `Bearer ${issued.value}` },
  });
  const authDeps = { editors, readSession: async () => null, now: () => NOW };

  // Előtte: a titok működik.
  assert.equal((await resolveSubject(request, authDeps)).editor.id, 'admin-1');

  // Visszavonás — semmilyen újraindítás, semmilyen deploy.
  await revokeEditorAccess(admin, 'admin-1', deps);

  // Utána: ugyanaz a kérés elutasítva.
  await assert.rejects(() => resolveSubject(request, authDeps), UnauthenticatedError);
});

test('⚠ 7.7 — a visszavonás nem ír át TÖRTÉNETET: a rekord és a napló megmarad', async () => {
  const { deps, editors, backend, admin } = setup();
  await issueSecret(admin, 'admin-1', 3600, deps);
  const before = backend.entries.length;
  await revokeEditorAccess(admin, 'admin-1', deps);

  // A rekord nem törlődött, csak a státusza változott.
  assert.notEqual(await editors.get('admin-1'), null);
  assert.equal((await editors.get('admin-1'))!.email, 'admin@pelda.hu');
  // A korábbi naplóbejegyzések megvannak.
  assert.ok(backend.entries.length > before);
  assert.ok(backend.entries.some((e) => e.action === 'secret.issue'), 'a korábbi művelet naplója eltűnt');
});

// ── Naplózás ─────────────────────────────────────────────────────────────────

test('⚠ MINDEN művelet naplózva fut, az érintett erőforrással', async () => {
  const { deps, backend, admin } = setup();
  await issueSecret(admin, 'admin-1', 3600, deps);
  await revokeEditorAccess(admin, 'admin-1', deps);

  const actions = backend.entries.filter((e) => e.outcome === 'ok').map((e) => e.action);
  assert.deepEqual(actions, ['secret.issue', 'editor.revoke']);
  assert.ok(backend.entries.some((e) => e.resource === 'admin-1'));
});

// ── 7.3 üzemmód ──────────────────────────────────────────────────────────────

test('⚠ az alapértelmezés a SZIGORÚBB `script`, és az elgépelt érték DOB', () => {
  assert.equal(resolveAdminMode({}), 'script');
  assert.equal(resolveAdminMode({ STUDIO_EDITORS_ADMIN: '' }), 'script');
  assert.equal(resolveAdminMode({ STUDIO_EDITORS_ADMIN: 'ui' }), 'ui');
  assert.throws(() => resolveAdminMode({ STUDIO_EDITORS_ADMIN: 'UI' }), /STUDIO_EDITORS_ADMIN/);
});

test('⚠⚠ a script-mód szövege NEM állít deploy-ablakot — nálunk nincs olyan', () => {
  const text = scriptModeInstruction('issue', 'gep@pelda.hu');
  assert.match(text, /npm run studio:admin -- kulcs --email gep@pelda\.hu --nap/);
  assert.match(scriptModeInstruction('revoke', 'gep@pelda.hu'), /npm run studio:admin -- kulcs-vissza --email gep@pelda\.hu/);
  assert.match(text, /KÖVETKEZŐ kéréstől/);
  assert.ok(!/a hatás a deploy után/i.test(text), 'a referencia deploy-ablaka átszivárgott');
});

// ── 7.5 a jogosultság-olvasás nem cache-elhető ───────────────────────────────

test('⚠⚠ 7.5 — a szerkesztő-tár MINDEN olvasásnál a tárhoz fordul, nem memoizál', async () => {
  const { content, editors } = setup();
  const before = content.reads;
  await editors.get('admin-1');
  await editors.get('admin-1');
  await editors.list();
  // Három hívás, három olvasás: a tár-réteg nem tart belső másolatot, amiből egy
  // visszavonás után is a RÉGI rekordot adná.
  assert.equal(content.reads - before, 3, 'a szerkesztő-tár memoizál — egy visszavonás nem hatna azonnal');
});

test('first-tenant-fixes D10 — the command the script-mode sentence names EXISTS: the package script and the subcommands', async () => {
  const { readFileSync } = await import('node:fs');
  const pkg = JSON.parse(readFileSync(new URL('../../../../package.json', import.meta.url), 'utf8')) as { scripts: Record<string, string> };
  for (const a of ['issue', 'revoke'] as const) {
    const nev = /npm run ([a-z:-]+) -- ([a-z-]+)/.exec(scriptModeInstruction(a, 'x@y.hu'));
    assert.ok(nev, a);
    assert.ok(pkg.scripts[nev[1]!], `a package.json nem ismeri: ${nev[1]}`);
    const script = /scripts\/[^\s]+\.mjs/.exec(pkg.scripts[nev[1]!]!)![0];
    assert.match(readFileSync(new URL(`../../../../${script}`, import.meta.url), 'utf8'), new RegExp(`'${nev[2]}'`), `a ${script} nem ismeri a(z) ${nev[2]} parancsot`);
  }
});

// ── studio-editor-ui-lang 2.1 ────────────────────────────────────────────────

test('setOwnUiLang: only the own record changes, tokenVersion stays', async () => {
  const other = editor({ id: 'other-1', email: 'masik@pelda.hu', role: 'szerkeszto', tokenVersion: 4 });
  const { deps, editors, admin } = setup([editor({ tokenVersion: 3 }), other]);
  await setOwnUiLang({ editor: editor({ tokenVersion: 3 }), origin: 'human' }, 'en', deps);
  const own = await editors.get('admin-1');
  assert.equal(own?.uiLang, 'en');
  assert.equal(own?.tokenVersion, 3);
  assert.equal(own?.status, 'active');
  assert.deepEqual(await editors.get('other-1'), other);
  void admin;
});

test('setOwnUiLang: an agent origin is refused, and so is a missing record', async () => {
  const { deps, editors } = setup();
  await assert.rejects(() => setOwnUiLang({ editor: editor(), origin: 'machine' }, 'en', deps), EditorOperationError);
  assert.equal((await editors.get('admin-1'))?.uiLang, undefined);
  await assert.rejects(
    () => setOwnUiLang({ editor: editor({ id: 'ghost' }), origin: 'human' }, 'en', deps),
    EditorOperationError,
  );
});

test('setOwnUiLang: an inactive editor is refused and nothing is written', async () => {
  const { deps, editors } = setup([editor({ status: 'invited' })]);
  await assert.rejects(() => setOwnUiLang({ editor: editor({ status: 'invited' }), origin: 'human' }, 'en', deps), EditorOperationError);
  assert.equal((await editors.get('admin-1'))?.uiLang, undefined);
});

test('setOwnUiLang: audited as editor.uiLang, and invite and passwordHash stay', async () => {
  const kept = editor({ passwordHash: 'scrypt$x', invite: { hash: 'a'.repeat(64), expiresAt: '2026-12-01T00:00:00.000Z' } });
  const { deps, editors, backend } = setup([kept]);
  await setOwnUiLang({ editor: kept, origin: 'human' }, 'en', deps);
  const own = await editors.get('admin-1');
  assert.equal(own?.passwordHash, 'scrypt$x');
  assert.deepEqual(own?.invite, kept.invite);
  assert.ok(backend.entries.some((e) => e.action === 'editor.uiLang' && e.resource === 'admin-1'));
});

test('setOwnUiLang: the stored value again writes nothing and audits nothing', async () => {
  const { deps, content, backend } = setup([editor({ uiLang: 'en' })]);
  const before = backend.entries.length;
  const head = await content.head();
  await setOwnUiLang({ editor: editor({ uiLang: 'en' }), origin: 'human' }, 'en', deps);
  assert.equal(backend.entries.length, before);
  assert.deepEqual(await content.head(), head);
});

/** The audit entries of the language pick. */
const langAudits = (backend: ReturnType<typeof createMemoryAuditBackend>) => backend.entries.filter((e) => e.action === 'editor.uiLang').length;

test('setOwnUiLang: a record with no uiLang picks English, then Magyar: two commits, "hu" stored, a further Magyar none', async () => {
  const start = editor({ passwordHash: 'scrypt$x', tokenVersion: 3 });
  const { deps, content, editors, admin } = setup([start]);
  await setOwnUiLang(admin, 'en', deps);
  assert.deepEqual(await content.head(), { oid: 'h1' });
  await setOwnUiLang(admin, 'hu', deps);
  assert.deepEqual(await content.head(), { oid: 'h2' });
  assert.deepEqual(await editors.get('admin-1'), { ...start, uiLang: 'hu' });
  await setOwnUiLang(admin, 'hu', deps);
  assert.deepEqual(await content.head(), { oid: 'h2' });
});

test('setOwnUiLang: Magyar on a record with no uiLang writes nothing and audits nothing', async () => {
  const { deps, content, editors, backend, admin } = setup();
  await setOwnUiLang(admin, 'hu', deps);
  assert.deepEqual(await content.head(), { oid: 'h0' });
  assert.equal(langAudits(backend), 0);
  assert.equal((await editors.get('admin-1'))?.uiLang, undefined);
});

test('setOwnUiLang: a stored "hu" picked again writes nothing and audits nothing', async () => {
  const { deps, content, backend, admin } = setup([editor({ uiLang: 'hu' })]);
  await setOwnUiLang(admin, 'hu', deps);
  assert.deepEqual(await content.head(), { oid: 'h0' });
  assert.equal(langAudits(backend), 0);
});

// The effective-value check above covers every pick only while `setOwnUiLang` is the one writer of the field.
const SRC = fileURLToPath(new URL('../../../', import.meta.url));
/** A source file without its comments. */
const code = (path: string): string =>
  readFileSync(join(SRC, path), 'utf8').replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|[^:])\/\/[^\n]*/g, '$1 ');

test('the language switch writes the cookie before it calls the action', () => {
  const source = code('components/studio/ui-language-switch.tsx');
  const cookie = source.indexOf('document.cookie = uiLangCookieLine(next)');
  const action = source.indexOf('storeOwnUiLangAction(next)');
  assert.ok(cookie >= 0 && action > cookie, `cookie at ${cookie}, action at ${action}`);
});

test('no source file but editors/operations.ts writes uiLang into an editor record', () => {
  // A value under the key, an assignment to the field, or the shorthand after a spread.
  const writes = /\buiLang\s*:|\.uiLang\s*=(?!=)|\.\.\.[\w.]+\s*,\s*uiLang\b/g;
  // The record parser copies the stored value onto the record it reads: not a new choice.
  const parserCopy = 'lang.uiLang = r.uiLang as StudioUiLang;';
  const writers = readdirSync(SRC, { recursive: true, encoding: 'utf8' })
    .map((p) => p.replaceAll('\\', '/'))
    .filter((p) => /\.tsx?$/.test(p) && !/\.(test\.tsx?|spec\.ts)$/.test(p))
    .filter((p) => code(p).replace(parserCopy, '').match(writes) !== null);
  assert.deepEqual(writers, ['lib/studio/editors/operations.ts']);
});

test('EO-EN scriptModeInstruction speaks EN when lang is "en" (studio-i18n-en 5.1)', () => {
  const HU_ACCENT = /[áéíóöőúüűÁÉÍÓÖŐÚÜŰ]/;
  const text = scriptModeInstruction('issue', 'e@test.com', 'en');
  assert.doesNotMatch(text, HU_ACCENT, 'scriptModeInstruction not EN');
  assert.match(text, /npm run studio:admin -- kulcs --email e@test\.com/, 'cmd still included');
});
