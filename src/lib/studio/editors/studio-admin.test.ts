import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { verifyPassword } from '../password.ts';

// Every temp dir this file makes is removed when its tests end; they used to pile up in /tmp (2026-12-05).
const madeTmpDirs: string[] = [];
const makeTmpDir = (prefix: string): string => {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  madeTmpDirs.push(dir);
  return dir;
};
after(() => {
  for (const dir of madeTmpDirs) rmSync(dir, { recursive: true, force: true });
});

// KAPU — `studio-password-login` 2.2, 2.3, 2.5.
//
// ⚠⚠ A SCRIPTET FUTTATJUK, nem a forrását olvassuk. A „nem ír ki jelszót" állítás egy
// forrás-grep-pel csak annyit mondana, hogy egy bizonyos SZÖVEG nincs benne; a kimenet
// mérése azt, hogy a futás nem hagyott nyomot. Ugyanígy a „nem generál": üres bemenetre a
// tárnak VÁLTOZATLANNAK kell maradnia — egy generáló ág ott írna.

const ROOT = fileURLToPath(new URL('../../../../', import.meta.url));
const SCRIPT = join(ROOT, 'scripts', 'studio-admin.mjs');
const EMAIL = 'admin@pelda.hu';
const JELSZO = 'Egy-hosszu-es-egyedi-mondat-42';

const KEZDO = `${JSON.stringify(
  {
    schema: 1,
    editors: [
      { id: 'e1', kind: 'human', email: EMAIL, displayName: 'Admin', role: 'admin', status: 'active', tokenVersion: 3, secrets: [] },
    ],
  },
  null,
  2,
)}\n`;

function tar(): { dir: string; fajl: string } {
  const dir = makeTmpDir('studio-admin-');
  const fajl = join(dir, 'editors.json');
  writeFileSync(fajl, KEZDO);
  return { dir, fajl };
}

/**
 * The store's access goes in an env file (studio-self-host-mode D8, C6 rules 5 and 8): `env` is written
 * into a 0600 file passed as `--env-file`; an empty `env` passes no file. The child's own environment
 * carries no store variable.
 */
function futtat(args: string[], input: string, env: Record<string, string | undefined>) {
  const extra: string[] = [];
  if (Object.keys(env).length > 0) {
    const f = join(makeTmpDir('studio-admin-env-'), 'store.env');
    writeFileSync(f, Object.entries(env).map(([k, v]) => `${k}=${v ?? ''}`).join('\n') + '\n', { mode: 0o600 });
    extra.push('--env-file', f);
  }
  const r = spawnSync(process.execPath, ['--experimental-strip-types', SCRIPT, ...args, ...extra], {
    cwd: ROOT,
    input,
    encoding: 'utf8',
    env: { PATH: process.env.PATH, HOME: process.env.HOME, NODE_ENV: 'test' } as NodeJS.ProcessEnv,
  });
  return { status: r.status, kimenet: `${r.stdout ?? ''}${r.stderr ?? ''}` };
}

const fileEnv = (dir: string) => ({ STUDIO_CONTENT_BACKEND: 'file', STUDIO_CONTENT_DIR: dir });

test('⚠⚠ 2.3 — a beállított jelszó a tárban hash, és a kimenetben SEM a jelszó, SEM a hash nem áll', async () => {
  const { dir, fajl } = tar();
  const r = futtat(['jelszo', '--email', EMAIL], `${JELSZO}\n`, fileEnv(dir));
  assert.equal(r.status, 0, r.kimenet);

  const e = JSON.parse(readFileSync(fajl, 'utf8')).editors[0];
  assert.equal(await verifyPassword(JELSZO, e.passwordHash), true, 'a tárolt hash a beírt jelszóé');
  assert.equal(e.tokenVersion, 4, 'a csere léptet (D6)');
  assert.equal(typeof e.passwordSetAt, 'string');

  assert.equal(r.kimenet.includes(JELSZO), false, 'a JELSZÓ megjelent a kimeneten');
  assert.equal(r.kimenet.includes(e.passwordHash), false, 'a HASH megjelent a kimeneten');
});

test('⚠⚠ 2.3 — üres bemenetre MEGÁLL, és a tár bájtra változatlan (nem generál)', () => {
  const { dir, fajl } = tar();
  const r = futtat(['jelszo', '--email', EMAIL], '', fileEnv(dir));
  assert.notEqual(r.status, 0);
  assert.match(r.kimenet, /Nem kaptam jelszót a bemeneten/);
  assert.equal(readFileSync(fajl, 'utf8'), KEZDO);
});

test('⚠ 2.2 — parancssori jelszóra megáll, a tár változatlan, és az értéket nem ismétli vissza', () => {
  const { dir, fajl } = tar();
  const r = futtat(['jelszo', '--email', EMAIL, `--jelszo=${JELSZO}`], '', fileEnv(dir));
  assert.notEqual(r.status, 0);
  assert.match(r.kimenet, /A\(z\) --jelszo értéke nem adható meg parancssorban/);
  assert.equal(r.kimenet.includes(JELSZO), false);
  assert.equal(readFileSync(fajl, 'utf8'), KEZDO);
});

test('gyenge jelszóra megáll, a kifogásokat sorolja, a jelszót nem', () => {
  const { dir, fajl } = tar();
  const r = futtat(['jelszo', '--email', EMAIL], 'rovid-123\n', fileEnv(dir));
  assert.notEqual(r.status, 0);
  assert.match(r.kimenet, /Legalább 12 karakter/);
  assert.equal(r.kimenet.includes('rovid-123'), false);
  assert.equal(readFileSync(fajl, 'utf8'), KEZDO);
});

test('⚠ 2.5 — ismeretlen címre NEVESÍTETT hiba, a tár változatlan', () => {
  const { dir, fajl } = tar();
  const r = futtat(['jelszo', '--email', 'nincs@pelda.hu'], `${JELSZO}\n`, fileEnv(dir));
  assert.notEqual(r.status, 0);
  assert.match(r.kimenet, /nincs szerkesztő a megadott e-mail-címmel/);
  assert.equal(r.kimenet.includes('nincs@pelda.hu'), false, 'the refusal never echoes the address typed');
  assert.equal(readFileSync(fajl, 'utf8'), KEZDO);
});

test('⚠ kimondatlan tár-backendre NEM fut — a content/ itt a generált tükör', () => {
  const nincsFajl = futtat(['jelszo', '--email', EMAIL], `${JELSZO}\n`, {});
  assert.equal(nincsFajl.status, 2, 'a usage error is 2 (C11 rule 1)');
  assert.match(nincsFajl.kimenet, /--env-file <fájl>/);
  const r = futtat(['jelszo', '--email', EMAIL], `${JELSZO}\n`, { STUDIO_CONTENT_DIR: 'x' });
  assert.equal(r.status, 2);
  assert.match(r.kimenet, /STUDIO_CONTENT_BACKEND must be git or file/);
});

test('⚠ a repó content/ tükrére mutató file-tárat elutasítja', () => {
  const r = futtat(['jelszo', '--email', EMAIL], `${JELSZO}\n`, { STUDIO_CONTENT_BACKEND: 'file', STUDIO_CONTENT_DIR: 'content' });
  assert.equal(r.status, 2);
  assert.match(r.kimenet, /generált tükör/);
});

// ── first-tenant-fixes 5.4, D10 — the agent key from the command line ─────────

const GEP = 'studio-import@pelda.hu';
const KULCSOS = `${JSON.stringify(
  {
    schema: 1,
    editors: [
      { id: 'e1', kind: 'human', email: EMAIL, displayName: 'Admin', role: 'admin', status: 'active', tokenVersion: 3, secrets: [] },
      { id: 'g1', kind: 'machine', email: GEP, displayName: 'Import (gép)', role: 'szerkeszto', status: 'active', tokenVersion: 1, secrets: [] },
      { id: 'v1', kind: 'human', email: 'volt@pelda.hu', displayName: 'Volt', role: 'szerkeszto', status: 'revoked', tokenVersion: 2, secrets: [] },
    ],
  },
  null,
  2,
)}\n`;

function kulcsTar() {
  const dir = makeTmpDir('studio-admin-kulcs-');
  const fajl = join(dir, 'editors.json');
  writeFileSync(fajl, KULCSOS);
  return { dir, fajl, gep: () => JSON.parse(readFileSync(fajl, 'utf8')).editors.find((e: { id: string }) => e.id === 'g1') };
}

test('SK-01 kulcs: printed once, only its hash stored with the expiry, an audit entry without the value', async () => {
  const { createHash } = await import('node:crypto');
  const { dir, gep } = kulcsTar();
  const r = futtat(['kulcs', '--email', GEP, '--nap', '1'], '', fileEnv(dir));
  assert.equal(r.status, 0, r.kimenet);
  const ertek = /A kulcs csak most látszik[^\n]*\n\s+(\S+)/.exec(r.kimenet)?.[1];
  assert.ok(ertek && ertek.length >= 32, r.kimenet);
  assert.equal(r.kimenet.split(ertek).length - 1, 1, 'the value appears exactly once');
  const s = gep().secrets;
  assert.equal(s.length, 1);
  assert.equal(JSON.stringify(s).includes(ertek), false, 'the value is not in the store');
  assert.match(s[0].hash, /^[0-9a-f]{64}$/);
  assert.equal(s[0].hash, createHash('sha256').update(ertek).digest('hex'));
  assert.ok(Date.parse(s[0].expiresAt) - Date.now() <= 86_400_000 + 60_000);
  const audit = r.kimenet.split('\n').find((l) => l.startsWith('[studio.audit]'))!;
  assert.match(audit, /secret\.issue editor\/g1/);
  assert.equal(audit.includes(ertek), false);
});

test('SK-02 kulcs: a revoked editor, an unknown address, a lifetime over 30 days — refused, the store unchanged', () => {
  for (const [args, minta] of [
    [['kulcs', '--email', 'volt@pelda.hu', '--nap', '1'], /hozzáférése vissza van vonva/],
    [['kulcs', '--email', 'nincs@pelda.hu', '--nap', '1'], /nincs szerkesztő a megadott/],
    [['kulcs', '--email', GEP, '--nap', '31'], /1 és 30 közötti/],
  ] as const) {
    const { dir, fajl } = kulcsTar();
    const r = futtat([...args], '', fileEnv(dir));
    assert.notEqual(r.status, 0);
    assert.match(r.kimenet, minta);
    assert.equal(readFileSync(fajl, 'utf8'), KULCSOS);
  }
});

test('SK-03 kulcs-vissza: every live key gets its revocation time, the editor stays active; the mirror is refused', () => {
  const { dir, gep } = kulcsTar();
  assert.equal(futtat(['kulcs', '--email', GEP, '--nap', '1'], '', fileEnv(dir)).status, 0);
  assert.equal(futtat(['kulcs', '--email', GEP, '--nap', '2'], '', fileEnv(dir)).status, 0);
  const r = futtat(['kulcs-vissza', '--email', GEP], '', fileEnv(dir));
  assert.equal(r.status, 0, r.kimenet);
  assert.match(r.kimenet, /2 kulcs visszavonva/);
  const e = gep();
  assert.equal(e.status, 'active');
  assert.ok(e.secrets.every((s: { revokedAt?: string }) => typeof s.revokedAt === 'string'));
  const tukor = futtat(['kulcs', '--email', GEP, '--nap', '1'], '', { STUDIO_CONTENT_BACKEND: 'file', STUDIO_CONTENT_DIR: join(ROOT, 'content') });
  assert.notEqual(tukor.status, 0);
  assert.match(tukor.kimenet, /generált tükör/);
});
