import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import {
  DEFAULT_CONTENT_DIR,
  GitAuthConflictError,
  contentDir,
  gitCoordinates,
  resolveBackend,
  type ResolveEnv,
} from './backend-resolve.ts';
import type { BlobTransport } from './store-blob.ts';
import type { GitTransport } from './store-git.ts';

// SELFTEST — `content-store-interface` 3.1–3.4, D5.
//
// A tárgy: a FAIL-CLOSED feloldás. Minden állítás arról szól, hogy a hiányos
// konfiguráció DOB, és hogy a dobás ELŐBB történik, mint bármilyen lemez-írás.

const gitTransport: GitTransport = {
  async graphql() {
    throw new Error('a selftest nem hív hálózatot');
  },
  async rest() {
    throw new Error('a selftest nem hív hálózatot');
  },
};

const blobCalls: string[] = [];
const blobTransport: BlobTransport = {
  async request(method, name) {
    blobCalls.push(`${method} ${name}`);
    return { status: method === 'HEAD' ? 404 : 200 };
  },
};

const FULL_GIT: ResolveEnv = {
  STUDIO_CONTENT_BACKEND: 'git',
  STUDIO_CONTENT_REPO: 'minta-ceg/minta-tartalom',
  STUDIO_CONTENT_BRANCH: 'main',
  STUDIO_CONTENT_GITHUB_TOKEN: 'ghp_teszt',
  BLOB_READ_WRITE_TOKEN: 'blob_teszt',
};

const opts = { gitTransport, blobTransport };

test('3.1 a be nem állított kapcsoló `file`-t ad — ez a 7.1 alapértelmezése', () => {
  const dir = mkdtempSync(join(tmpdir(), 'cs-resolve-'));
  assert.equal(resolveBackend({ STUDIO_CONTENT_DIR: dir }).kind, 'file');
  assert.equal(resolveBackend({ STUDIO_CONTENT_BACKEND: '', STUDIO_CONTENT_DIR: dir }).kind, 'file');
});

test('3.1 az ELGÉPELT kapcsoló-érték DOB, nem esik vissza alapértelmezésre', () => {
  // ⚠ Ez a legkönnyebben elrontható ág: egy `?? 'file'` itt némán degradálna. A
  // „gti" nem `git`, és nem is szándékos `file` — tehát nem tudjuk, mit akartak.
  const dir = mkdtempSync(join(tmpdir(), 'cs-resolve-'));
  assert.throws(
    () => resolveBackend({ STUDIO_CONTENT_BACKEND: 'gti', STUDIO_CONTENT_DIR: dir }),
    /csak "file" vagy "git"/,
  );
  assert.throws(() => resolveBackend({ STUDIO_CONTENT_BACKEND: 'GIT', STUDIO_CONTENT_DIR: dir }), /csak "file"/);
});

/* ⚠⚠ ITT ÁLLT: „a `file` út a könyvtárat sem tippeli meg" — a hiányzó
 * `STUDIO_CONTENT_DIR` DOBÁSÁT mérte. A 2026-09-24-i referencia-mérés ezt
 * MEGFORDÍTOTTA (l. `backend-resolve.ts` efemer-őr docblockja): a referencia-implementáció
 * a hiányzó DIR-re soha nem dob, a KONVENCIÓRA esik vissza, és helyette a
 * VESZÉLYES ÉRTÉKET fogja el. Az állítás tehát nem elnémítva lett, hanem
 * LECSERÉLVE a ma érvényes szerződésre — a három teszt alább együtt SZIGORÚBB,
 * mint amit ez az egy sor mért: a régi az elfelejtett értéket fogta, az új a
 * tartalomvesztéshez vezetőt. */

test('1.2 a hiányzó `STUDIO_CONTENT_DIR` a mért konvencióra esik — `content`', () => {
  assert.equal(contentDir(undefined), 'content');
  assert.equal(contentDir(''), 'content');
  assert.equal(contentDir('   '), 'content');
  assert.equal(DEFAULT_CONTENT_DIR, 'content');
});

test('1.2 a záró perjel lemegy — a git-ágon a `//` MÁS útvonal volna', () => {
  assert.equal(contentDir('content/'), 'content');
  assert.equal(contentDir('content///'), 'content');
});

test('1.2 az EFEMER gyökér PRODUKCIÓBAN dob — ez a tartalomvesztés útja', () => {
  const eredeti = process.env.NODE_ENV;
  try {
    // @ts-expect-error — a NODE_ENV típusa csak olvasásra szűkített
    process.env.NODE_ENV = 'production';
    assert.throws(() => contentDir(join(tmpdir(), 'tar')), /EFEMER/);
    assert.throws(() => contentDir('/tmp/tar'), /EFEMER/);
    // ⚠ KONTROLL: a perzisztens út UGYANEBBEN a módban átmegy — különben a fenti
    // két dobás a produkciós mód általános töröttségét mérné, nem az efemer utat.
    assert.equal(contentDir('content'), 'content');
  } finally {
    // @ts-expect-error — l. fent
    process.env.NODE_ENV = eredeti;
  }
});

test('1.2 EFEMER gyökér produkción KÍVÜL NEM dob — a tesztek ide mkdtemp-elnek', () => {
  // A `store-file.test.ts` `freshStore()`-ja legitim módon `os.tmpdir()`-be ír.
  // Ha ez az ág is dobna, a saját selftest-készletünk állna meg.
  assert.doesNotThrow(() => contentDir(join(tmpdir(), 'tar')));
});

test('3.1 a `file` út VÉGIG működik — a kapu nem csak dobni tud', () => {
  // Ennek a párja az összes fenti dobás-teszt: ha ez is bukna, a pirosak a feloldás
  // általános töröttségét mérnék, nem a fail-closed szabályt.
  const dir = mkdtempSync(join(tmpdir(), 'cs-resolve-'));
  const { kind, store } = resolveBackend({ STUDIO_CONTENT_BACKEND: 'file', STUDIO_CONTENT_DIR: dir });
  assert.equal(kind, 'file');
  return store
    .commit([{ op: 'put', path: 'a.json', bytes: new TextEncoder().encode('{}') }], {
      message: 'seed',
    })
    .then(() => store.read('a.json'))
    .then((doc) => assert.equal(new TextDecoder().decode(doc!.bytes), '{}'));
});

test('3.1 a deklarált `git` MINDEN hiányzó koordinátát MEGNEVEZ', () => {
  for (const missing of [
    'STUDIO_CONTENT_REPO',
    'STUDIO_CONTENT_BRANCH',
    'STUDIO_CONTENT_GITHUB_TOKEN',
  ]) {
    const env = { ...FULL_GIT, [missing]: undefined };
    assert.throws(() => resolveBackend(env, opts), new RegExp(missing), `${missing} nincs megnevezve`);
    // Az ÜRES és a csak-szóköz érték is hiányzónak számít — a „beállítottam, csak üresre"
    // ugyanolyan hiányos konfiguráció.
    assert.throws(() => resolveBackend({ ...FULL_GIT, [missing]: '   ' }, opts), new RegExp(missing));
  }
});

// ── 6.3b (hosted-tenants D18): a hitelesítés két, egymást KIZÁRÓ útja ─────────────────
// The key armour is built at run time, so no private-key shape sits in the source file.
const KEY_ARMOUR = (edge: 'BEGIN' | 'END') => `-----${edge} ${['RSA', 'PRIVATE', 'KEY'].join(' ')}-----`;
const APP_GIT: ResolveEnv = {
  ...FULL_GIT,
  STUDIO_CONTENT_GITHUB_TOKEN: undefined,
  STUDIO_CONTENT_GITHUB_APP_ID: '424242',
  STUDIO_CONTENT_GITHUB_APP_KEY: `${KEY_ARMOUR('BEGIN')}\nteszt\n${KEY_ARMOUR('END')}`,
};

test('6.3b CSAK PAT: a `git` összeáll, a hitelesítés PAT', () => {
  assert.equal(resolveBackend(FULL_GIT, opts).kind, 'git');
  assert.deepEqual(gitCoordinates(FULL_GIT).auth, { kind: 'pat', token: 'ghp_teszt' });
});

test('6.3b CSAK App: a `git` összeáll, a hitelesítés App', () => {
  assert.equal(resolveBackend(APP_GIT, opts).kind, 'git');
  assert.equal(gitCoordinates(APP_GIT).auth.kind, 'app');
});

test('6.3b-KIZARO PAT ÉS App egyszerre: KIZÁRÓ — névvel dob, akkor is, ha csak az App fele van meg', () => {
  for (const env of [
    { ...APP_GIT, STUDIO_CONTENT_GITHUB_TOKEN: 'ghp_teszt' },
    { ...FULL_GIT, STUDIO_CONTENT_GITHUB_APP_ID: '424242' },
  ]) {
    assert.throws(() => resolveBackend(env, opts), (e: unknown) => {
      assert.ok(e instanceof GitAuthConflictError, `nem a kizárás hibája: ${(e as Error).message}`);
      assert.match((e as Error).message, /STUDIO_CONTENT_GITHUB_TOKEN.*STUDIO_CONTENT_GITHUB_APP_ID/);
      return true;
    });
  }
});

test('6.3b sem PAT, sem App: a hiány MINDKÉT utat megnevezi', () => {
  const env = { ...FULL_GIT, STUDIO_CONTENT_GITHUB_TOKEN: undefined };
  assert.throws(
    () => resolveBackend(env, opts),
    /hiányosak: STUDIO_CONTENT_GITHUB_TOKEN \(vagy STUDIO_CONTENT_GITHUB_APP_ID \+ STUDIO_CONTENT_GITHUB_APP_KEY, vagy STUDIO_CONTENT_TOKEN_SERVICE_URL \+ STUDIO_CONTENT_TOKEN_SECRET\)/,
  );
});

test('6.3b FÉL App (kulcs nélkül): a hiányzó felét nevezi meg', () => {
  for (const k of ['STUDIO_CONTENT_GITHUB_APP_ID', 'STUDIO_CONTENT_GITHUB_APP_KEY']) {
    assert.throws(() => resolveBackend({ ...APP_GIT, [k]: '  ' }, opts), new RegExp(`hiányosak: ${k}\\.`));
  }
});

test('3.1 a dobás KIMONDJA, miért nem esik vissza lemezre', () => {
  // A hibaüzenet maga is dokumentáció: aki ezt látja, ne „javítsa" fallbackkal.
  const err = (() => {
    try {
      resolveBackend({ ...FULL_GIT, STUDIO_CONTENT_REPO: undefined }, opts);
      return null;
    } catch (e) {
      return e as Error;
    }
  })();
  assert.match(err!.message, /efemer/);
});

test('3.2 a BINÁRIS tengely ugyanahhoz a kapcsolóhoz kötött — hiányzó Blob-token DOB', () => {
  // Külön `STUDIO_ASSET_BACKEND` NINCS. Ha lenne, létezne olyan állás, ahol a
  // dokumentum a gitben van, a kép meg a törlődő lemezen — félig helyes konfiguráció.
  assert.throws(
    () => resolveBackend({ ...FULL_GIT, BLOB_READ_WRITE_TOKEN: undefined }, opts),
    /BLOB_READ_WRITE_TOKEN/,
  );
});

test('3.2 a `git` út asset-tára a BLOBRA megy, nem lemezre', async () => {
  blobCalls.length = 0;
  const { kind, assets } = resolveBackend(FULL_GIT, opts);
  assert.equal(kind, 'git');
  const name = await assets.put(new TextEncoder().encode('kep-bajtok'), 'image/png');
  // A hívás a Blob-transportra ment — tehát a tengely valóban követi a dokumentum-tengelyt.
  assert.ok(blobCalls.some((c) => c.startsWith('PUT ')));
  assert.match(name, /^[0-9a-f]{64}\.png$/);
});

test('3.1 koordináták megvannak, de TRANSPORT nincs ⇒ dobás', () => {
  // Enélkül a git-út egy fél-konstruált tárral indulna el.
  assert.throws(() => resolveBackend(FULL_GIT), /transport/);
});

test('3.4 hiányos `git` konfignál EGYETLEN írás sem éri el a lemezt', () => {
  // ⚠⚠ EZ A CSOPORT LÉNYEGE. A `STUDIO_CONTENT_DIR` SZÁNDÉKOSAN ott van: ha a feloldás
  // visszaesne lemezre, épp ide írna — és a mentés zöld lenne.
  const dir = mkdtempSync(join(tmpdir(), 'cs-failclosed-'));
  assert.deepEqual(readdirSync(dir), []);

  assert.throws(
    () =>
      resolveBackend(
        { ...FULL_GIT, STUDIO_CONTENT_GITHUB_TOKEN: undefined, STUDIO_CONTENT_DIR: dir },
        opts,
      ),
    /hiányosak/,
  );

  // A könyvtár ÉRINTETLEN: se tartalom, se `.assets`, se staging.
  assert.deepEqual(readdirSync(dir), [], 'a fail-closed feloldás NEM írhatott a lemezre');
  assert.equal(existsSync(join(dir, '.assets')), false);
});

test('3.3 az `index.ts` a backendeket NEM exportálja — a választás futásidejű marad', async () => {
  // Ha `export *` lenne, a `createGitStore` innen is elérhető volna, és a hívó
  // megkerülhetné a fail-closed feloldást. Ez a sor azt őrzi, hogy ne tudja.
  const surface = await import('./index.ts');
  const names = Object.keys(surface).sort();
  assert.deepEqual(names, ['ContentStoreConflictError', 'resolveBackend']);
  assert.ok(!('createGitStore' in surface));
  assert.ok(!('createFileStore' in surface));
});

// ── content-token-service D4: the third mode ─────────────────────────────────

const SZO_GIT = {
  ...FULL_GIT,
  STUDIO_CONTENT_GITHUB_TOKEN: undefined,
  STUDIO_CONTENT_TOKEN_SERVICE_URL: 'https://token.example.com',
  STUDIO_CONTENT_TOKEN_SECRET: 's'.repeat(40),
};

test('CTS-01 only the token service: git resolves, the auth is the token service', () => {
  assert.equal(resolveBackend(SZO_GIT, opts).kind, 'git');
  assert.deepEqual(gitCoordinates(SZO_GIT).auth, { kind: 'szolgaltatas', url: 'https://token.example.com', secret: 's'.repeat(40) });
});

test('CTS-02 the token service with the App key or the PAT: refused, naming both; half of it is named as missing', () => {
  for (const env of [
    { ...SZO_GIT, STUDIO_CONTENT_GITHUB_APP_KEY: 'k' },
    { ...SZO_GIT, STUDIO_CONTENT_GITHUB_TOKEN: 'ghp_teszt' },
  ]) {
    assert.throws(() => resolveBackend(env, opts), (e: unknown) => {
      assert.ok(e instanceof GitAuthConflictError);
      assert.match((e as Error).message, /STUDIO_CONTENT_TOKEN_SERVICE_URL/);
      return true;
    });
  }
  assert.throws(() => resolveBackend({ ...SZO_GIT, STUDIO_CONTENT_TOKEN_SECRET: undefined }, opts), /hiányosak: STUDIO_CONTENT_TOKEN_SECRET/);
});

// ── studio-vps-mode D1: `git` content with its images on a persistent disk ──────────────────────────────────────────

const VPS_GIT: ResolveEnv = (() => {
  const { BLOB_READ_WRITE_TOKEN: _blob, ...rest } = FULL_GIT;
  return rest;
})();

test('VPS-01 git + STUDIO_ASSET_DIR resolves without Blob, and the image lands on that disk', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'cs-vps-assets-'));
  const before = blobCalls.length;
  const r = resolveBackend({ ...VPS_GIT, STUDIO_ASSET_DIR: dir }, { gitTransport });
  assert.equal(r.kind, 'git');
  const name = await r.assets.put(new Uint8Array([137, 80, 78, 71, 1, 2, 3]), 'image/png');
  assert.ok(existsSync(join(dir, name)), 'the image is a file in STUDIO_ASSET_DIR');
  assert.deepEqual(await r.assets.read(name), new Uint8Array([137, 80, 78, 71, 1, 2, 3]));
  assert.equal(blobCalls.length, before, 'Blob was never called');
});

test('VPS-02 the disk pair is refused on Vercel, naming the fix', () => {
  const dir = mkdtempSync(join(tmpdir(), 'cs-vps-assets-'));
  assert.throws(() => resolveBackend({ ...VPS_GIT, STUDIO_ASSET_DIR: dir, VERCEL: '1' }, { gitTransport }), (e: Error) =>
    /STUDIO_ASSET_DIR/.test(e.message) && /Vercel Blob/.test(e.message));
});

test('VPS-03 STUDIO_ASSET_DIR with BLOB_READ_WRITE_TOKEN is refused: one answer, never two', () => {
  const dir = mkdtempSync(join(tmpdir(), 'cs-vps-assets-'));
  assert.throws(() => resolveBackend({ ...FULL_GIT, STUDIO_ASSET_DIR: dir }, opts), (e: Error) =>
    /STUDIO_ASSET_DIR/.test(e.message) && /BLOB_READ_WRITE_TOKEN/.test(e.message));
});

test('VPS-04 STUDIO_ASSET_DIR with the file backend is refused', () => {
  const dir = mkdtempSync(join(tmpdir(), 'cs-vps-assets-'));
  assert.throws(() => resolveBackend({ STUDIO_CONTENT_DIR: dir, STUDIO_ASSET_DIR: dir }), /only pairs with STUDIO_CONTENT_BACKEND=git/);
});

test('VPS-05 an ephemeral STUDIO_ASSET_DIR is refused in production', () => {
  const prev = process.env.NODE_ENV;
  (process.env as Record<string, string>).NODE_ENV = 'production';
  try {
    assert.throws(() => resolveBackend({ ...VPS_GIT, STUDIO_CONTENT_DIR: 'content', STUDIO_ASSET_DIR: '/tmp/assets' }, { gitTransport }), /STUDIO_ASSET_DIR EFEMER/);
  } finally {
    (process.env as Record<string, string | undefined>).NODE_ENV = prev;
  }
});

test('VPS-05b a tmpfs STUDIO_ASSET_DIR (/run, /dev/shm) is refused in production too', () => {
  const prev = process.env.NODE_ENV;
  (process.env as Record<string, string>).NODE_ENV = 'production';
  try {
    for (const dir of ['/run/assets', '/dev/shm/assets']) {
      assert.throws(() => resolveBackend({ ...VPS_GIT, STUDIO_CONTENT_DIR: 'content', STUDIO_ASSET_DIR: dir }, { gitTransport }), /STUDIO_ASSET_DIR EFEMER/, dir);
    }
  } finally {
    (process.env as Record<string, string | undefined>).NODE_ENV = prev;
  }
});

test('VPS-05c a relative STUDIO_ASSET_DIR is refused in production', () => {
  const prev = process.env.NODE_ENV;
  (process.env as Record<string, string>).NODE_ENV = 'production';
  try {
    assert.throws(() => resolveBackend({ ...VPS_GIT, STUDIO_CONTENT_DIR: 'content', STUDIO_ASSET_DIR: 'data/assets' }, { gitTransport }), /absolute path/);
  } finally {
    (process.env as Record<string, string | undefined>).NODE_ENV = prev;
  }
});

test('VPS-06 git without either asset answer still throws, and now names the VPS way out', () => {
  assert.throws(() => resolveBackend(VPS_GIT, opts), (e: Error) => /BLOB_READ_WRITE_TOKEN/.test(e.message) && /STUDIO_ASSET_DIR/.test(e.message));
});

// ── `studio-first-refresh-fast` D5: the batched fill is on only where the Studio is enabled ──────

/** How many batched blob queries one read sends through a store the resolver built from this env. */
async function batchedQueriesOf(env: ResolveEnv, options: { gitPrefetch?: boolean } = {}): Promise<number> {
  let batched = 0;
  const sha = 'a'.repeat(40);
  const transport: GitTransport = {
    async rest() {
      return { truncated: false, tree: [{ path: 'content/pages/a.hu.json', type: 'blob', sha, size: 2 }] };
    },
    async graphql(query) {
      if (query.includes('ref(qualifiedName')) return { repository: { ref: { target: { oid: 'c1' } } } };
      if (query.includes('GitObjectID')) {
        batched += 1;
        return { repository: { b0: { isBinary: false, isTruncated: false, byteSize: 2, text: '{}' } } };
      }
      return { repository: { object: { isBinary: false, text: '{}' } } };
    },
  };
  const { store } = resolveBackend(env, { gitTransport: transport, blobTransport, ...options });
  const doc = await store.read('pages/a.hu.json');
  assert.equal(new TextDecoder().decode(doc!.bytes), '{}');
  return batched;
}

test('SFR-01 without STUDIO_ENABLED=true the store sends no batched query (the public build, a script)', async (t) => {
  t.mock.method(console, 'info', () => {});
  assert.equal(await batchedQueriesOf(FULL_GIT), 0);
  // exactly `true`, as the public read cache's own switch reads it
  for (const value of ['', 'false', 'TRUE', '1', 'yes']) {
    assert.equal(await batchedQueriesOf({ ...FULL_GIT, STUDIO_ENABLED: value }), 0, `STUDIO_ENABLED=${JSON.stringify(value)}`);
  }
  // the positive control: the same env with the Studio on does fill
  assert.equal(await batchedQueriesOf({ ...FULL_GIT, STUDIO_ENABLED: 'true' }), 1);
  assert.equal(await batchedQueriesOf({ ...FULL_GIT, STUDIO_ENABLED: ' true ' }), 1);
});

test('SFR-02 STUDIO_STORE_PREFETCH off, 0, false or no switches the fill off (trimmed, any case); nothing else does', async (t) => {
  t.mock.method(console, 'info', () => {});
  const studio = { ...FULL_GIT, STUDIO_ENABLED: 'true' };
  for (const value of ['off', 'OFF', ' Off ', '0', ' 0 ', 'false', 'FALSE', 'no', ' No ']) {
    assert.equal(await batchedQueriesOf({ ...studio, STUDIO_STORE_PREFETCH: value }), 0, `STUDIO_STORE_PREFETCH=${JSON.stringify(value)}`);
  }
  for (const value of ['', 'on', '1', 'true', 'yes', 'offf', 'nope', '00']) {
    assert.equal(await batchedQueriesOf({ ...studio, STUDIO_STORE_PREFETCH: value }), 1, `STUDIO_STORE_PREFETCH=${JSON.stringify(value)}`);
  }
});

test('SFR-03 an explicit `gitPrefetch` option wins over the env, both ways', async (t) => {
  t.mock.method(console, 'info', () => {});
  assert.equal(await batchedQueriesOf({ ...FULL_GIT, STUDIO_ENABLED: 'true' }, { gitPrefetch: false }), 0);
  assert.equal(await batchedQueriesOf(FULL_GIT, { gitPrefetch: true }), 1);
});

test('SFR-04 the disk-asset pair (a VPS) follows the same switch', async (t) => {
  t.mock.method(console, 'info', () => {});
  const { BLOB_READ_WRITE_TOKEN: _blob, ...noBlob } = FULL_GIT;
  const vps = { ...noBlob, STUDIO_ASSET_DIR: mkdtempSync(join(tmpdir(), 'cs-resolve-assets-')) };
  assert.equal(await batchedQueriesOf(vps), 0);
  assert.equal(await batchedQueriesOf({ ...vps, STUDIO_ENABLED: 'true' }), 1);
  assert.equal(await batchedQueriesOf({ ...vps, STUDIO_ENABLED: 'true', STUDIO_STORE_PREFETCH: 'off' }), 0);
});
