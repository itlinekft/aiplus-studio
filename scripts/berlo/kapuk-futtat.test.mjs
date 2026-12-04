/** Tests of the tenant-gate runner (`tenant-extension-points` 3.7). */
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { KAPUK, kapuLista, kapukFuttat } from './kapuk-futtat.mjs';

function fa(fajlok) {
  const gy = mkdtempSync(join(tmpdir(), 'kapuk-'));
  for (const [n, t] of Object.entries(fajlok)) {
    mkdirSync(join(gy, KAPUK, n, '..'), { recursive: true });
    writeFileSync(join(gy, KAPUK, n), t);
  }
  return gy;
}

test('KF-01 no home, or an empty one: a green run with nothing to run', () => {
  const gy = mkdtempSync(join(tmpdir(), 'kapuk-'));
  try {
    assert.deepEqual(kapukFuttat(gy, { csend: true }), { ok: true, eredmenyek: [] });
  } finally {
    rmSync(gy, { recursive: true, force: true });
  }
});

test('KF-02 every top-level gate and test runs from the repo root; one red gate makes the run red; subdirectories are not gates', () => {
  const gy = fa({
    'jo.mjs': "import { existsSync } from 'node:fs'; process.exit(existsSync('scripts/tenant-gates/jo.mjs') ? 0 : 3);\n",
    'rossz.mjs': 'process.exit(2);\n',
    'jo.test.mjs': "import { test } from 'node:test'; test('x', () => {});\n",
    'lib/segit.mjs': 'process.exit(9);\n',
  });
  try {
    assert.deepEqual(kapuLista(gy), { kapuk: ['jo.mjs', 'rossz.mjs'], tesztek: ['jo.test.mjs'] });
    const r = kapukFuttat(gy, { csend: true });
    assert.equal(r.ok, false);
    assert.deepEqual(r.eredmenyek.map((e) => [e.nev.split('/').pop(), e.kod]), [['jo.mjs', 0], ['rossz.mjs', 2], ['jo.test.mjs', 0]]);
  } finally {
    rmSync(gy, { recursive: true, force: true });
  }
});

test('KF-03 a failing test file fails the run', () => {
  const gy = fa({ 'a.test.mjs': "import { test } from 'node:test'; import assert from 'node:assert'; test('x', () => assert.fail('piros'));\n" });
  try {
    const r = kapukFuttat(gy, { csend: true });
    assert.equal(r.ok, false);
    assert.equal(r.eredmenyek[0].kod, 1);
  } finally {
    rmSync(gy, { recursive: true, force: true });
  }
});
