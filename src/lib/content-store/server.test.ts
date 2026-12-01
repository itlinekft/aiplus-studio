import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { contentStore, contentStoreSource, resetContentStoreForTests } from './server.ts';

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
  const dir = mkdtempSync(join(tmpdir(), 'cs-server-'));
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
  const dir = mkdtempSync(join(tmpdir(), 'cs-server-'));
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
  const dir = mkdtempSync(join(tmpdir(), 'cs-server-'));
  withEnv(
    { ...GIT_ENV, STUDIO_CONTENT_GITHUB_APP_ID: '424242', STUDIO_CONTENT_GITHUB_APP_KEY: 'pem-teszt', STUDIO_CONTENT_DIR: dir },
    () => {
      assert.throws(() => contentStore(), /KIZÁRÓ/);
    },
  );
});

test('2.4 hiányzó BLOB-TOKEN mellett DOB — a bináris tengely ugyanahhoz a kapcsolóhoz kötött', () => {
  const dir = mkdtempSync(join(tmpdir(), 'cs-server-'));
  withEnv({ ...GIT_ENV, BLOB_READ_WRITE_TOKEN: undefined, STUDIO_CONTENT_DIR: dir }, () => {
    assert.throws(() => contentStore(), /token kell|BLOB_READ_WRITE_TOKEN/);
  });
});

test('2.4 FÉL git-koordináta mellett DOB — a fél konfiguráció nem „majdnem jó"', () => {
  const dir = mkdtempSync(join(tmpdir(), 'cs-server-'));
  withEnv({ ...GIT_ENV, STUDIO_CONTENT_BRANCH: undefined, STUDIO_CONTENT_DIR: dir }, () => {
    assert.throws(() => contentStore(), /STUDIO_CONTENT_BRANCH|koordináta/);
  });
});

test('2.4 a tár MEMOIZÁLT — két hívás UGYANAZT a példányt adja', () => {
  // Két példány két külön fej-képet vinne, és a kettő elcsúszása némán régi
  // tartalmat szolgálna ki.
  const dir = mkdtempSync(join(tmpdir(), 'cs-server-'));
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
  const dir = mkdtempSync(join(tmpdir(), 'cs-server-'));
  withEnv({ ...GIT_ENV, STUDIO_CONTENT_BACKEND: undefined, STUDIO_CONTENT_DIR: dir, STUDIO_ENABLED: undefined }, () => {
    assert.equal(contentStore().store, contentStoreSource().store);
  });
});
