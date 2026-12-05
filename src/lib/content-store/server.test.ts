import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';

import { contentStore, contentStoreSource, invalidateContentHead, resetContentStoreForTests } from './server.ts';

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

// SELFTEST — `content-store-activation` 2.4.
//
// A mérce ugyanaz, mint a többi tár-selftestnél: minden állításnak MUTÁCIÓVAL
// igazolhatónak kell lennie.
//
// ⚠ AMIT EZ A FÁJL MÉR: hogy a belépési pont a FAIL-CLOSED szabályt tartja — a
// hiányos `git`-konfiguráció DOB, és SOHA nem esik vissza lemezre. Ez a D5 központi
// állítása, és a legdrágább hiba, amit elronthatunk: a néma visszaesés a Vercel
// EFEMER lemezére írna, zöld mentéssel és nyomtalan tartalommal.

function withEnv<T>(patch: Record<string, string | undefined>, fn: () => T): T {
  const saved = new Map<string, string | undefined>();
  for (const [k, v] of Object.entries(patch)) {
    saved.set(k, process.env[k]);
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  resetContentStoreForTests();
  try {
    return fn();
  } finally {
    for (const [k, v] of saved) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
    resetContentStoreForTests();
  }
}

const GIT_ENV = {
  STUDIO_CONTENT_BACKEND: 'git',
  STUDIO_CONTENT_REPO: 'minta-ceg/minta-tartalom',
  STUDIO_CONTENT_BRANCH: 'main',
  STUDIO_CONTENT_GITHUB_TOKEN: 'ghp_teszt',
  BLOB_READ_WRITE_TOKEN: 'vercel_blob_teszt',
};

test('2.4 a `file` ág összeáll, és a tár a konvencionális gyökérre mutat', () => {
  const dir = makeTmpDir('cs-server-');
  withEnv({ ...GIT_ENV, STUDIO_CONTENT_BACKEND: undefined, STUDIO_CONTENT_DIR: dir }, () => {
    assert.equal(contentStore().kind, 'file');
  });
});

test('2.4 a `git` ág összeáll, ha MINDEN koordináta és MINDKÉT titok megvan', () => {
  // ⚠ Ennek a párja az összes dobás-teszt alább: ha ez is bukna, a pirosak a
  // belépési pont általános töröttségét mérnék, nem a fail-closed szabályt.
  withEnv(GIT_ENV, () => {
    assert.equal(contentStore().kind, 'git');
  });
});

test('2.4 hiányzó GITHUB-TOKEN mellett DOB — és NEM esik vissza lemezre', () => {
  const dir = makeTmpDir('cs-server-');
  withEnv({ ...GIT_ENV, STUDIO_CONTENT_GITHUB_TOKEN: undefined, STUDIO_CONTENT_DIR: dir }, () => {
    // ⚠ A `STUDIO_CONTENT_DIR` SZÁNDÉKOSAN ÉRVÉNYES itt. Enélkül a teszt akkor is
    // zöld volna, ha a kód CSENDBEN a `file`-ágra esne — hiszen az is dobna, csak
    // épp a könyvtár hiánya miatt. Így viszont a `file`-ág MŰKÖDNE, tehát a dobás
    // csakis a fail-closed szabályból jöhet.
    assert.throws(() => contentStore(), /token kell|STUDIO_CONTENT_GITHUB_TOKEN/);
  });
});

test('6.3b a `git` ág App-hitelesítéssel is összeáll (PAT nélkül)', () => {
  // A transport a kulcsot csak az első hívásnál használja — az összeállás hálózat nélküli.
  withEnv(
    {
      ...GIT_ENV,
      STUDIO_CONTENT_GITHUB_TOKEN: undefined,
      STUDIO_CONTENT_GITHUB_APP_ID: '424242',
      STUDIO_CONTENT_GITHUB_APP_KEY: 'pem-teszt',
    },
    () => {
      assert.equal(contentStore().kind, 'git');
    },
  );
});

test('6.3b PAT ÉS App egyszerre: DOB a transport megépítése előtt — és NEM esik vissza lemezre', () => {
  const dir = makeTmpDir('cs-server-');
  withEnv(
    { ...GIT_ENV, STUDIO_CONTENT_GITHUB_APP_ID: '424242', STUDIO_CONTENT_GITHUB_APP_KEY: 'pem-teszt', STUDIO_CONTENT_DIR: dir },
    () => {
      assert.throws(() => contentStore(), /KIZÁRÓ/);
    },
  );
});

test('2.4 hiányzó BLOB-TOKEN mellett DOB — a bináris tengely ugyanahhoz a kapcsolóhoz kötött', () => {
  const dir = makeTmpDir('cs-server-');
  withEnv({ ...GIT_ENV, BLOB_READ_WRITE_TOKEN: undefined, STUDIO_CONTENT_DIR: dir }, () => {
    assert.throws(() => contentStore(), /token kell|BLOB_READ_WRITE_TOKEN/);
  });
});

test('2.4 FÉL git-koordináta mellett DOB — a fél konfiguráció nem „majdnem jó"', () => {
  const dir = makeTmpDir('cs-server-');
  withEnv({ ...GIT_ENV, STUDIO_CONTENT_BRANCH: undefined, STUDIO_CONTENT_DIR: dir }, () => {
    assert.throws(() => contentStore(), /STUDIO_CONTENT_BRANCH|koordináta/);
  });
});

test('2.4 a tár MEMOIZÁLT — két hívás UGYANAZT a példányt adja', () => {
  // Két példány két külön fej-képet vinne, és a kettő elcsúszása némán régi
  // tartalmat szolgálna ki.
  const dir = makeTmpDir('cs-server-');
  withEnv({ ...GIT_ENV, STUDIO_CONTENT_BACKEND: undefined, STUDIO_CONTENT_DIR: dir }, () => {
    assert.equal(contentStore(), contentStore());
  });
});

test('public-read-cache D1: a NYILVÁNOS deployon (Studio nélkül) a `git`-tár cache-elt; a forrás-tár sosem', () => {
  withEnv({ ...GIT_ENV, STUDIO_ENABLED: undefined }, () => {
    assert.notEqual(contentStore().store, contentStoreSource().store, 'a nyilvános deploy a cache-en át olvas');
    assert.equal(contentStore().assets, contentStoreSource().assets, 'a bináris tengely változatlan');
  });
});

test('public-read-cache D1: a STUDIO deployon (`STUDIO_ENABLED=true`) NINCS cache — a draftok és a szerkesztő-tár frissek', () => {
  withEnv({ ...GIT_ENV, STUDIO_ENABLED: 'true' }, () => {
    assert.equal(contentStore().store, contentStoreSource().store);
  });
  // csak a pontos `true` kapcsolja: a `1` nem Studio, tehát ott cache van (ugyanaz a szabály, mint a gate-ben)
  withEnv({ ...GIT_ENV, STUDIO_ENABLED: '1' }, () => {
    assert.notEqual(contentStore().store, contentStoreSource().store);
  });
});

test('public-read-cache D1: a `file`-ágon nincs cache (lokális fejlesztés)', () => {
  const dir = makeTmpDir('cs-server-');
  withEnv({ ...GIT_ENV, STUDIO_CONTENT_BACKEND: undefined, STUDIO_CONTENT_DIR: dir, STUDIO_ENABLED: undefined }, () => {
    assert.equal(contentStore().store, contentStoreSource().store);
  });
});

test('webhook head drop: the webhook\'s head drop reaches the public deploy\'s cached head — the next read asks GitHub', async () => {
  // Measured on a real VPS (2026-12-02): one long-lived process, the webhook dropped only the Next cache, and a page
  // re-rendered within the 10 s L1 window was built from the OLD commit. The head here moves from A to B between reads.
  const g = globalThis as unknown as { fetch: typeof fetch };
  const savedFetch = g.fetch;
  let oid = 'a'.repeat(40);
  let calls = 0;
  g.fetch = (async () => {
    calls += 1;
    return new Response(JSON.stringify({ data: { repository: { ref: { target: { oid } } } } }), { status: 200 });
  }) as typeof fetch;
  const saved = new Map<string, string | undefined>();
  const patch = { ...GIT_ENV, STUDIO_ENABLED: undefined, STUDIO_TAR_L2: 'off' };
  for (const [k, v] of Object.entries(patch)) {
    saved.set(k, process.env[k]);
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  resetContentStoreForTests();
  try {
    const store = contentStore().store;
    assert.equal((await store.head()).oid, 'a'.repeat(40));
    oid = 'b'.repeat(40); // the push lands
    assert.equal((await store.head()).oid, 'a'.repeat(40), 'within the TTL the cached head answers (no GitHub call)');
    assert.equal(calls, 1);
    invalidateContentHead(); // what POST /api/cms/revalidate does
    assert.equal((await store.head()).oid, 'b'.repeat(40), 'after the drop the head comes from GitHub, past every cache layer');
    assert.equal(calls, 2);
  } finally {
    for (const [k, v] of saved) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
    resetContentStoreForTests();
    g.fetch = savedFetch;
  }
});

test('webhook head drop: invalidateContentHead is a no-op where no cache was built (the Studio deploy)', async () => {
  const g = globalThis as unknown as { fetch: typeof fetch };
  const savedFetch = g.fetch;
  let calls = 0;
  g.fetch = (async () => {
    calls += 1;
    return new Response('{}', { status: 200 });
  }) as typeof fetch;
  try {
    withEnv({ ...GIT_ENV, STUDIO_ENABLED: 'true' }, () => {
      const before = contentStore().store;
      assert.doesNotThrow(() => invalidateContentHead());
      assert.equal(contentStore().store, before);
    });
    assert.equal(calls, 0, 'a drop makes no network call');
  } finally {
    g.fetch = savedFetch;
  }
});

test('webhook head drop: the drop handle lives on globalThis, so a second module copy (the route bundle) still reaches it', () => {
  withEnv({ ...GIT_ENV, STUDIO_ENABLED: undefined, STUDIO_TAR_L2: 'off' }, () => {
    contentStore();
    const holder = globalThis as unknown as Record<symbol, unknown>;
    assert.equal(typeof holder[Symbol.for('content-store.head-drop')], 'function');
  });
});

// selfhost-github-app-setup D7 (merge review C1): on the App branch the public deployment asks GitHub for a READ token
// and the Studio for a write token. Measured at the mint call's body, through the real entry point.
test('App branch: the public deployment mints contents read, the Studio contents write', async () => {
  const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const pem = privateKey.export({ type: 'pkcs1', format: 'pem' }).toString();
  const g = globalThis as unknown as { fetch: typeof fetch };
  const savedFetch = g.fetch;
  const mints: unknown[] = [];
  g.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (url.endsWith('/installation')) return new Response(JSON.stringify({ id: 777 }), { status: 200 });
    if (url.endsWith('/access_tokens')) {
      mints.push(JSON.parse(String(init?.body)));
      return new Response(JSON.stringify({ token: 'ghs_teszt', expires_at: new Date(Date.now() + 3_600_000).toISOString() }), { status: 201 });
    }
    return new Response(JSON.stringify({ data: { repository: { ref: { target: { oid: 'a'.repeat(40), tree: { oid: 'b'.repeat(40) } } } } } }), { status: 200 });
  }) as typeof fetch;
  const APP_ENV = {
    ...GIT_ENV,
    STUDIO_CONTENT_GITHUB_TOKEN: undefined,
    STUDIO_CONTENT_GITHUB_APP_ID: '9001',
    STUDIO_CONTENT_GITHUB_APP_KEY: pem,
    STUDIO_TAR_L2: 'off',
  };
  try {
    for (const [studio, contents] of [[undefined, 'read'], ['true', 'write']] as const) {
      mints.length = 0;
      const saved = new Map<string, string | undefined>();
      for (const [k, v] of Object.entries({ ...APP_ENV, STUDIO_ENABLED: studio })) {
        saved.set(k, process.env[k]);
        if (v === undefined) delete process.env[k];
        else process.env[k] = v;
      }
      resetContentStoreForTests();
      try {
        await contentStore().store.head();
        assert.deepEqual(mints, [{ repositories: ['minta-tartalom'], permissions: { contents, metadata: 'read' } }], `STUDIO_ENABLED=${studio}`);
      } finally {
        for (const [k, v] of saved) {
          if (v === undefined) delete process.env[k];
          else process.env[k] = v;
        }
        resetContentStoreForTests();
      }
    }
  } finally {
    g.fetch = savedFetch;
  }
});
