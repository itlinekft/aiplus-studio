import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { createFileStore } from './store-file.ts';

import { ContentStoreConflictError, ContentStoreOutcomeUnknownError } from './contract.ts';
import {
  CACHE_MAX_BYTES,
  COMPARE_FILE_CAP,
  PREFETCH_BATCH,
  PREFETCH_DEADLINE_MS,
  PREFETCH_MAX_BLOB_BYTES,
  PREFETCH_MAX_BLOBS,
  PREFETCH_MAX_BYTES,
  RENDER_READ_PREFIXES,
  createGitStore,
  isHostInternalError,
  isRenderReadKey,
  isStaleAnchorError,
  type GitStoreConfig,
  type GitTransport,
} from './store-git.ts';
import { SECONDARY_LIMIT_DEFAULT_WAIT_MS } from './transport-github.ts';

// SELFTEST — `content-store-interface` 2.1–2.5.
//
// HÁLÓZAT NÉLKÜL, mockolt transporttal. Ez nem tesztelési kényelem: hálózatra kötött
// selftest vagy flakyzik, vagy GitHub-kvótát éget — és ez a modul ÉPP a kvótáról szól.
//
// A három konfliktus-ág (technikai / érdemi / csonkolt) mind itt van mérve, mert
// éles GitHubon egyiket sem lehet megrendelni.

const enc = (s: string) => new TextEncoder().encode(s);
/** The git blob id of a text (SHA-1 of `blob <len>\0<bytes>`): the SHA layer caches only a text that hashes to it. */
const gitBlobSha = (t: string) => {
  const body = Buffer.from(t, 'utf8');
  return createHash('sha1').update(`blob ${body.length}\0`).update(body).digest('hex');
};

type Call = { kind: 'graphql' | 'rest'; body: string; variables?: Record<string, unknown> };

/**
 * Szkriptelt transport. A `graphqlHandler` a lekérdezés SZÖVEGÉRE illeszt, mert a
 * modul három különböző GraphQL-hívást tesz (fej, blob, mutáció).
 *
 * ⚠⚠ A MUTÁCIÓ A VALÓSÁGOT MODELLEZI: csak akkor sikerül, ha az `expectedHeadOid`
 * EGYEZIK a mai fejjel. Az első változatban egy `staleTimes` számláló döntött, tehát
 * a második kísérlet a horgonytól FÜGGETLENÜL sikerült — és így a „friss horgonnyal
 * újrapróbál" állítás vacuous volt: a `anchor = fresh` sor kiszedése NEM pirosított.
 * A mutációs próba mondta meg, nem az éberség. Enélkül élesben a GitHub örökre
 * elutasította volna az újrapróbálást.
 */
function fakeTransport(spec: {
  /** A branch VALÓDI feje. A mutáció ehhez hasonlítja az `expectedHeadOid`-ot. */
  realHead?: string;
  /** Minden `head()` ÚJ oid-ot ad — a folyamatosan mozgó fej modellje. */
  movingHead?: boolean;
  blobText?: string | null;
  isBinary?: boolean;
  commitOid?: string;
  compareFiles?: string[];
  compareCount?: number;
  treeEntries?: { path: string; type: string; sha?: string }[];
  /** Commitonként más fa — a blob-SHA gyorsítótár méréséhez. Elsőbbséget élvez a `treeEntries`-szel szemben. */
  treeFor?: (commitOid: string) => { path: string; type: string; sha?: string }[];
  treeTruncated?: boolean;
  mutationError?: Error;
}) {
  const calls: Call[] = [];
  let realHead = spec.realHead ?? 'head-1';
  let moved = 0;

  const transport: GitTransport = {
    async graphql(query, variables) {
      calls.push({ kind: 'graphql', body: query, variables });
      if (query.includes('createCommitOnBranch')) {
        if (spec.mutationError) throw spec.mutationError;
        const input = (variables as { input: { expectedHeadOid: string } }).input;
        if (input.expectedHeadOid !== realHead) {
          throw new Error(
            `Expected branch head oid ${input.expectedHeadOid} but got ${realHead}`,
          );
        }
        realHead = spec.commitOid ?? 'new-oid';
        return { createCommitOnBranch: { commit: { oid: realHead } } };
      }
      if (query.includes('ref(qualifiedName')) {
        // ⚠ A mozgó fej a MAI értéket adja ki, és CSAK UTÁNA mozdul — mintha közvetlenül
        // az olvasásunk után írt volna valaki. Ha előbb mozdulna és az újat adná, a
        // frissített horgony mindig egyezne, és a „korlátos újrapróbálás" teszt sosem
        // bukna el: ezt is a piros mondta meg, nem az olvasás.
        const out = realHead;
        if (spec.movingHead) {
          moved += 1;
          realHead = `moving-${moved}`;
        }
        return { repository: { ref: { target: { oid: out } } } };
      }
      if (spec.blobText === null) return { repository: { object: null } };
      return {
        repository: {
          object: { isBinary: spec.isBinary ?? false, text: spec.blobText ?? 'tartalom' },
        },
      };
    },
    async rest(path) {
      calls.push({ kind: 'rest', body: path });
      if (path.includes('/compare/')) {
        const n = spec.compareCount ?? (spec.compareFiles ?? []).length;
        const files =
          spec.compareFiles ?? Array.from({ length: n }, (_, i) => `sok/fajl-${i}.json`);
        return { files: files.map((filename) => ({ filename })) };
      }
      const oid = /\/git\/trees\/([^?]+)/.exec(path)?.[1] ?? '';
      return { tree: spec.treeFor?.(oid) ?? spec.treeEntries ?? [], truncated: spec.treeTruncated ?? false };
    },
  };
  return { transport, calls };
}

const store = (spec: Parameters<typeof fakeTransport>[0], maxRetries?: number) => {
  const { transport, calls } = fakeTransport(spec);
  return { s: createGitStore({ repo: 'minta-ceg/minta-tartalom', branch: 'main', transport, maxRetries }), calls };
};

test('2.1 MINDEN put és delete EGY `fileChanges` blokkba megy', () => {
  // D2: nem a hívásszám a cél, hanem hogy a több-fájlos mentés EGY commit legyen.
  const { s, calls } = store({});
  return s
    .commit(
      [
        { op: 'put', path: 'pages/lap.hu.json', bytes: enc('hu') },
        { op: 'put', path: 'pages/lap.en.json', bytes: enc('en') },
        { op: 'delete', path: 'pages/regi.json' },
      ],
      { message: 'egy mentés', expectedVersion: { oid: 'head-1' } },
    )
    .then(() => {
      const mutations = calls.filter((c) => c.body.includes('createCommitOnBranch'));
      assert.equal(mutations.length, 1, 'PONTOSAN egy mutáció');
      const input = (mutations[0].variables as { input: Record<string, never> }).input as unknown as {
        fileChanges: { additions: { path: string }[]; deletions: { path: string }[] };
        expectedHeadOid: string;
      };
      assert.deepEqual(
        input.fileChanges.additions.map((a) => a.path),
        ['pages/lap.hu.json', 'pages/lap.en.json'],
      );
      assert.deepEqual(input.fileChanges.deletions.map((d) => d.path), ['pages/regi.json']);
      assert.equal(input.expectedHeadOid, 'head-1');
    });
});

test('2.1 a tartalom BASE64-ként megy, nem nyers szövegként', async () => {
  const { s, calls } = store({});
  await s.commit([{ op: 'put', path: 'a.json', bytes: enc('árvíztűrő') }], {
    message: 'ékezet',
    expectedVersion: { oid: 'head-1' },
  });
  const input = (
    calls.find((c) => c.body.includes('createCommitOnBranch'))!.variables as {
      input: { fileChanges: { additions: { contents: string }[] } };
    }
  ).input;
  // Ha nyersen mennének a bájtok, a többbájtos karakter romlana el — némán.
  assert.equal(Buffer.from(input.fileChanges.additions[0].contents, 'base64').toString('utf8'), 'árvíztűrő');
});

test('2.2 TECHNIKAI konfliktus: friss horgonnyal ÚJRAPRÓBÁL, a hívó nem is látja', async () => {
  // A közbeeső írás MÁS lapot érintett — a szerkesztőt ez nem érdekli.
  const { s, calls } = store({
    realHead: 'head-2', // közben MÁS írt: a horgonyunk (head-1) elavult
    compareFiles: ['pages/egeszen-mas.json'],
  });
  const v = await s.commit([{ op: 'put', path: 'pages/lap.json', bytes: enc('v2') }], {
    message: 'technikai ütközés',
    expectedVersion: { oid: 'head-1' },
  });
  assert.equal(v.oid, 'new-oid');
  const mutations = calls.filter((c) => c.body.includes('createCommitOnBranch'));
  assert.equal(mutations.length, 2, 'az első elhasalt, a második ment');
  // ⚠ EZ AZ ÁLLÍTÁS LÉNYEGE, és ez hiányzott először: a MÁSODIK kísérlet a FRISS
  // horgonyra megy. Enélkül a teszt csak azt mérte, hogy volt újrapróbálás.
  const anchors = mutations.map(
    (m) => (m.variables as { input: { expectedHeadOid: string } }).input.expectedHeadOid,
  );
  assert.deepEqual(anchors, ['head-1', 'head-2']);
});

test('r2-site-snapshot D5: a `strict` write takes NO technical retry: any head movement is a conflict', async () => {
  // The same foreign write as the technical-conflict case above, but the caller rests on the whole tree it read.
  const { s, calls } = store({ realHead: 'head-2', compareFiles: ['pages/egeszen-mas.json'] });
  await assert.rejects(
    s.commit([{ op: 'put', path: 'pages/lap.json', bytes: enc('v2') }], {
      message: 'szigorú írás',
      expectedVersion: { oid: 'head-1' },
      strict: true,
    }),
    ContentStoreConflictError,
  );
  assert.equal(calls.filter((c) => c.body.includes('createCommitOnBranch')).length, 1, 'no second attempt');
});

test('2.3 ÉRDEMI konfliktus: a védett útvonal mozdult ⇒ a szerkesztő elé', async () => {
  const { s } = store({
    realHead: 'head-2',
    compareFiles: ['pages/lap.json'],
  });
  const err = await s
    .commit([{ op: 'put', path: 'pages/lap.json', bytes: enc('v2') }], {
      message: 'ütközés ugyanazon',
      expectedVersion: { oid: 'head-1' },
    })
    .then(
      () => null,
      (e) => e as ContentStoreConflictError,
    );
  assert.ok(err instanceof ContentStoreConflictError);
  assert.deepEqual(err.contendedPaths, ['pages/lap.json']);
  assert.equal(err.truncated, false);
});

test('2.3 a `dependentPaths` is VÉDETT, pedig nem írjuk', async () => {
  // Egy mentés olyan fájlra is TÁMASZKODHAT, amit nem ír. Ha azt közben módosították,
  // az írásunk elavult feltevésre épül.
  const { s } = store({
    realHead: 'head-2',
    compareFiles: ['menu.json'],
  });
  const err = await s
    .commit([{ op: 'put', path: 'pages/lap.json', bytes: enc('v2') }], {
      message: 'menü mozdult',
      expectedVersion: { oid: 'head-1' },
      dependentPaths: ['menu.json'],
    })
    .then(
      () => null,
      (e) => e as ContentStoreConflictError,
    );
  assert.ok(err instanceof ContentStoreConflictError);
  assert.deepEqual(err.contendedPaths, ['menu.json']);
});

test('2.4 CSONKOLT compare ⇒ ÉRDEMI, és NEM próbál újra', async () => {
  // 300 fájl a GitHub plafonja. A 301. lehet épp a mienk — a nem-tudás fail-closed.
  const { s, calls } = store({
    realHead: 'head-2',
    compareCount: COMPARE_FILE_CAP,
  });
  const err = await s
    .commit([{ op: 'put', path: 'pages/lap.json', bytes: enc('v2') }], {
      message: 'csonkolt',
      expectedVersion: { oid: 'head-1' },
    })
    .then(
      () => null,
      (e) => e as ContentStoreConflictError,
    );
  assert.ok(err instanceof ContentStoreConflictError);
  assert.equal(err.truncated, true);
  assert.match(err.message, /CSONKOLT/);
  // ⚠ EZ A LÉNYEG: EGYETLEN mutáció futott. Ha újrapróbálna, kettő lenne — és a
  // csonkolás-szabály papíron állna, működésben nem.
  assert.equal(calls.filter((c) => c.body.includes('createCommitOnBranch')).length, 1);
});

test('2.2 a NEM elavult-horgony hiba FELSZÁLL, újrapróbálás nélkül', async () => {
  // A „hátha elmúlik" újrapróbálás kvótát éget és elrejti a valódi hibát.
  const { s, calls } = store({ mutationError: new Error('Resource not accessible by integration') });
  await assert.rejects(
    () =>
      s.commit([{ op: 'put', path: 'a.json', bytes: enc('x') }], {
        message: 'jogosultsági hiba',
        expectedVersion: { oid: 'head-1' },
      }),
    /not accessible/,
  );
  assert.equal(calls.filter((c) => c.body.includes('createCommitOnBranch')).length, 1);
});

test('2.2 az újrapróbálás KORLÁTOS — a folyamatosan mozgó fej nem éhezik végtelenül', async () => {
  // A fej MINDEN olvasásra elmozdul: a horgony sosem érhet utol.
  const { s, calls } = store({ movingHead: true, compareFiles: ['mas.json'] }, 2);
  await assert.rejects(
    () =>
      s.commit([{ op: 'put', path: 'a.json', bytes: enc('x') }], {
        message: 'örökmozgó',
        expectedVersion: { oid: 'h1' },
      }),
    /nem ment át|terhelés/,
  );
  // maxRetries=2 ⇒ 3 kísérlet.
  assert.equal(calls.filter((c) => c.body.includes('createCommitOnBranch')).length, 3);
});

test('2.5 `read`: a nem létező blob null, a BINÁRIS viszont DOB', async () => {
  const missing = store({ blobText: null });
  assert.equal(await missing.s.read('nincs.json'), null);

  const binary = store({ isBinary: true });
  await assert.rejects(() => binary.s.read('kep.png'), /bináris/);
});

test('2.5 `read` a bájtokat ÉS a fejet adja — a fej lesz a horgony', async () => {
  const { s } = store({ realHead: 'head-42', blobText: '{"a":1}' });
  const doc = await s.read('pages/a.json');
  assert.equal(new TextDecoder().decode(doc!.bytes), '{"a":1}');
  assert.equal(doc!.version.oid, 'head-42');
});

test('2.5 `list` a blobokat adja, prefixre szűrve, RENDEZVE', async () => {
  const { s } = store({
    treeEntries: [
      { path: 'pages/b.json', type: 'blob' },
      { path: 'pages/a.json', type: 'blob' },
      { path: 'pages', type: 'tree' },
      { path: 'articles/c.json', type: 'blob' },
    ],
  });
  assert.deepEqual(await s.list('pages/'), ['pages/a.json', 'pages/b.json']);
});

test('2.5 a CSONKOLT fa-listázás DOB — a hiányos lista rosszabb, mint a hiba', async () => {
  const { s } = store({ treeEntries: [{ path: 'a.json', type: 'blob' }], treeTruncated: true });
  await assert.rejects(() => s.list(''), /CSONKOLT/);
});

test('a fej nélküli ág DOB — horgony nélkül nincs biztonságos írás', async () => {
  const { transport } = fakeTransport({});
  const s = createGitStore({
    repo: 'minta-ceg/minta-tartalom',
    branch: 'main',
    transport: {
      ...transport,
      async graphql(q, v) {
        if (q.includes('ref(qualifiedName')) return { repository: { ref: null } };
        return transport.graphql(q, v);
      },
    },
  });
  await assert.rejects(() => s.head(), /nem olvasható|seedelt/);
});

test('az elavult-horgony felismerés SZŰKEN illeszt', () => {
  // Ha szélesen illesztene, egy valódi hibán próbálna újra a végtelenségig.
  assert.equal(isStaleAnchorError(new Error('Expected head oid abc')), true);
  assert.equal(isStaleAnchorError(new Error('is not a fast-forward')), true);
  // GitHub's current wording (2026-11-03 & 2026-12-14): without both, a technical conflict reached the editor raw
  assert.equal(isStaleAnchorError(new Error('Expected branch to point to "04c650f06abe2183a93afa4b1de05babce8714cd" but it did not. Pull and try again.')), true);
  assert.equal(isStaleAnchorError(new Error('GraphQL error: Head is at fe32ae0a9c9bf041e3d26061c0a9e4a15e84c774 but expected 0167da3f8e8c387408ffcd7eb618809fe443b348')), true);
  assert.equal(isStaleAnchorError(new Error('Resource not accessible by integration')), false);
  assert.equal(isStaleAnchorError(new Error('Bad credentials')), false);
  assert.equal(isStaleAnchorError(new Error('API rate limit exceeded')), false);
});

test('a rossz alakú repó-név AZONNAL dob, nem az első hívásnál', () => {
  const { transport } = fakeTransport({});
  assert.throws(
    () => createGitStore({ repo: 'pelda-content', branch: 'main', transport }),
    /owner\/repo/,
  );
});

/* ═══════════════════════════════════════════════════════════════════════════
 * `content-store-activation` — A 0.1 DÖNTÉS MÁSIK FELE: A TARTALOM-GYÖKÉR
 * ═══════════════════════════════════════════════════════════════════════════
 * A döntés 2026-09-24-én megszületett (a tár `content/` prefixszel tükröz), a KÓD
 * viszont csak a `file`-ágon valósította meg: a `createFileStore(dir)` alkalmazta a
 * gyökeret, a `createGitStore` NEM ismert ilyet. Vagyis ugyanaz a kulcs
 * (`pages/x.hu.json`) a `file`-ágon `content/pages/x.hu.json`-t, a `git`-ágon a repó
 * gyökerén lévő `pages/x.hu.json`-t jelentette volna — ami nincs ott.
 *
 * ⚠ ÉS EZ NÉMA LETT VOLNA: a hiányzó blob `null`, a `null` pedig „nincs ilyen
 * dokumentum". A lapok 404-et adtak volna egy feltöltött tár mellett.
 */

const rootedStore = (spec: Parameters<typeof fakeTransport>[0], root = 'content') => {
  const { transport, calls } = fakeTransport(spec);
  return {
    s: createGitStore({ repo: 'minta-ceg/minta-tartalom', branch: 'main', transport, root }),
    calls,
  };
};

test('0.1 a `read` a GYÖKÉR ALÁ fordítja a kulcsot', async () => {
  const { s, calls } = rootedStore({ blobText: '{}' });
  await s.read('pages/megoldasok.hu.json');
  const expr = calls.find((c) => c.kind === 'graphql' && c.body.includes('Blob'))?.variables as {
    expr: string;
  };
  assert.equal(expr.expr, 'head-1:content/pages/megoldasok.hu.json');
});

test('0.1 gyökér NÉLKÜL a kulcs változatlan — a prefix nem kötelező', async () => {
  const { s, calls } = rootedStore({ blobText: '{}' }, '');
  await s.read('pages/megoldasok.hu.json');
  const expr = calls.find((c) => c.kind === 'graphql' && c.body.includes('Blob'))?.variables as {
    expr: string;
  };
  assert.equal(expr.expr, 'head-1:pages/megoldasok.hu.json');
});

test('0.1 a `list` a gyökér alatt szűr, de KULCSOT ad vissza', async () => {
  const { s } = rootedStore({
    treeEntries: [
      { path: 'content/pages/a.hu.json', type: 'blob' },
      { path: 'content/pages/b.hu.json', type: 'blob' },
      { path: 'content/nav.hu.json', type: 'blob' },
      // ⚠ Azonos nevű fa a gyökéren: ha a szűrés a gyökér ELŐTT futna, ez beszivárogna.
      { path: 'pages/kamu.hu.json', type: 'blob' },
    ],
  });
  assert.deepEqual(await s.list('pages/'), ['pages/a.hu.json', 'pages/b.hu.json']);
});

test('0.1 a `commit` REPÓ-UTAT ír a drótra, a hívó viszont kulcsot ad', async () => {
  const { s, calls } = rootedStore({});
  await s.commit([{ op: 'put', path: 'pages/lap.hu.json', bytes: enc('hu') }], {
    message: 'm',
    expectedVersion: { oid: 'head-1' },
  });
  const mutation = calls.find((c) => c.kind === 'graphql' && c.body.includes('createCommitOnBranch'));
  const input = (mutation?.variables as { input: { fileChanges: { additions: { path: string }[] } } })
    .input;
  assert.deepEqual(
    input.fileChanges.additions.map((a) => a.path),
    ['content/pages/lap.hu.json'],
  );
});

test('0.1 az ÜTKÖZŐ útvonalak KULCS-térben jönnek vissza', async () => {
  // ⚠ A `compare` REPÓ-utakat ad, és a védett lista is repó-úttá fordul — de amit a
  // HÍVÓ kap, annak kulcsnak kell lennie, különben a hibaüzenet olyan útvonalat
  // nevezne meg, ami a hívó világában nem létezik („content/pages/…", miközben ő
  // „pages/…"-t írt).
  const { s } = rootedStore({
    realHead: 'head-2',
    compareFiles: ['content/pages/lap.hu.json'],
  });
  const err = await s
    .commit([{ op: 'put', path: 'pages/lap.hu.json', bytes: enc('v2') }], {
      message: 'ütközés',
      expectedVersion: { oid: 'head-1' },
    })
    .then(
      () => null,
      (e) => e as ContentStoreConflictError,
    );
  assert.ok(err instanceof ContentStoreConflictError);
  assert.deepEqual(err.contendedPaths, ['pages/lap.hu.json']);
});

/* ═══════════════════════════════════════════════════════════════════════════
 * A SPEC SZCENÁRIÓJA, KÖZVETLENÜL: „A két ág ugyanarra a kulcsra ugyanazt adja"
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠ A VERIFIKÁCIÓ TALÁLTA MEG, hogy ez hiányzik (2026-09-24). Az addigi tesztek a
 * KÉT ÁGAT KÜLÖN mérték: a `file` gyökerét a `store-file.test.ts`, a `git`
 * kulcs-fordítását a fenti öt eset. Abból viszont NEM következik a szcenárió
 * állítása — két külön-külön helyes leképezés is adhat MÁST ugyanarra a kulcsra,
 * és épp ez volt a 0.1 döntés tétje.
 *
 * Ezért itt UGYANAZ a kulcs megy be mindkét backendbe, ugyanazzal a tartalom-gyökérrel,
 * és a KIMENETÜKET vetjük össze.
 */
test('0.1 ugyanaz a KULCS a `file` és a `git` ágon UGYANAZT a dokumentumot adja', async () => {
  const KEY = 'pages/megoldasok__gyartoszoftver.hu.json';
  const BYTES = '{"path":"megoldasok/gyartoszoftver","template":"l2-solution"}';

  // `file`-ág: a gyökér a tartalom-könyvtár, a repó-gyökér alatt.
  const repo = mkdtempSync(join(tmpdir(), 'cs-parity-'));
  mkdirSync(join(repo, 'content', 'pages'), { recursive: true });
  writeFileSync(join(repo, 'content', KEY), BYTES);
  const fileStore = createFileStore(join(repo, 'content'));

  // `git`-ág: UGYANAZ a gyökér-sztring, csak a tár-repóhoz értve. A tár a
  // `content/` prefixszel tükröz (0.1), ezért a blob a `content/<kulcs>`-on ül.
  const { s: gitStore, calls } = rootedStore({ blobText: BYTES }, 'content');

  const fromFile = await fileStore.read(KEY);
  const fromGit = await gitStore.read(KEY);

  assert.ok(fromFile, 'a file-ág nem találta a kulcsot');
  assert.ok(fromGit, 'a git-ág nem találta a kulcsot');
  assert.equal(
    new TextDecoder().decode(fromGit.bytes),
    new TextDecoder().decode(fromFile.bytes),
    'a két backend MÁST ad ugyanarra a kulcsra — ez a 0.1 döntés bukása',
  );

  // ⚠ És a git-ág TÉNYLEG a prefixelt utat kérte — enélkül a fenti egyezés csak
  // annyit bizonyítana, hogy a mock bármire ugyanazt adja vissza.
  const expr = (calls.find((c) => c.kind === 'graphql' && c.body.includes('Blob'))
    ?.variables as { expr: string }).expr;
  assert.equal(expr, `head-1:content/${KEY}`);
});

// ── GYORSÍTÓTÁR — mérve 2026-09-25 (dev: Studio-lap 12,2 s, mentés 17,3 s) ──────────────────

const gyorsito = (spec: Parameters<typeof fakeTransport>[0], ido = { t: 0 }) => {
  const { transport, calls } = fakeTransport(spec);
  const s = createGitStore({ repo: 'minta-ceg/minta-tartalom', branch: 'main', transport, now: () => ido.t });
  const db = (mit: string) => calls.filter((c) => c.body.includes(mit)).length;
  return { s, calls, ido, fej: () => db('ref(qualifiedName'), blob: () => db('Blob'), fa: () => calls.filter((c) => c.body.includes('/git/trees/')).length };
};

test('GY a párhuzamos olvasások EGY fej-kérésen osztoznak', async () => {
  const g = gyorsito({ blobText: '{}' });
  await Promise.all(Array.from({ length: 10 }, (_, i) => g.s.read(`pages/${i}.json`)));
  assert.equal(g.fej(), 1, `${g.fej()} fej-kérés 10 párhuzamos olvasásra`);
});

test('GY ugyanaz az út ugyanabban a commitban EGYSZER megy ki; a nem-létezés is gyorsítótárazott', async () => {
  const g = gyorsito({ blobText: '{"a":1}' });
  for (let i = 0; i < 3; i++) await g.s.read('pages/a.json');
  assert.equal(g.blob(), 1, `${g.blob()} blob-kérés ugyanarra a commit:útra`);
  const hiany = gyorsito({ blobText: null });
  await hiany.s.read('nincs.json');
  assert.equal(await hiany.s.read('nincs.json'), null);
  assert.equal(hiany.blob(), 1);
});

test('GY a fa commitonként egyszer jön le, akármennyi `list` kéri', async () => {
  const g = gyorsito({ treeEntries: [{ path: 'pages/a.json', type: 'blob' }] });
  await g.s.list('pages/');
  await g.s.list('pages-draft/');
  await g.s.list('articles/');
  assert.equal(g.fa(), 1);
});

test('GY a fej a TTL után ÚJRA kérődik — egy idegen írás legfeljebb a TTL-ig láthatatlan', async () => {
  const g = gyorsito({ blobText: '{}' });
  await g.s.head();
  g.ido.t = 1999;
  await g.s.head();
  assert.equal(g.fej(), 1);
  g.ido.t = 2000;
  await g.s.head();
  assert.equal(g.fej(), 2, 'a lejárt fejet nem kérte újra');
});

test('GY ⚠ a SAJÁT commit azonnal a fej: a mentés utáni olvasás az új commitból olvas', async () => {
  const g = gyorsito({ realHead: 'head-1', commitOid: 'sajat-commit', blobText: '{}' });
  await g.s.read('pages/a.json');
  await g.s.commit([{ op: 'put', path: 'pages/a.json', bytes: enc('{}') }], { message: 'm', expectedVersion: { oid: 'head-1' } });
  const doc = await g.s.read('pages/a.json');
  assert.equal(doc!.version.oid, 'sajat-commit', 'a mentés utáni olvasás a régi fejből jött');
  assert.equal(g.blob(), 2, 'az új commit tartalmát nem kérte le');
});

// ── BLOB-SHA gyorsítótár — a commit után csak a VÁLTOZOTT fájl jön le újra ──────────────────

test('SHA a commit után a VÁLTOZATLAN fájl nem jön le újra, a változott igen', async () => {
  // head-1: a.json=sha-a1, b.json=sha-b1 · a commit után (uj): a.json=sha-a2, b.json változatlan.
  const g = gyorsito({
    realHead: 'head-1',
    commitOid: 'uj',
    blobText: '{}',
    treeFor: (oid) => [
      { path: 'pages/a.json', type: 'blob', sha: oid === 'uj' ? 'sha-a2' : 'sha-a1' },
      // b.json carries the real blob id of its text, so the SHA layer may keep it across the commit.
      { path: 'pages/b.json', type: 'blob', sha: gitBlobSha('{}') },
    ],
  });
  await g.s.read('pages/a.json');
  await g.s.read('pages/b.json');
  assert.equal(g.blob(), 2);
  await g.s.commit([{ op: 'put', path: 'pages/a.json', bytes: enc('{"v":2}') }], { message: 'm', expectedVersion: { oid: 'head-1' } });
  const b = await g.s.read('pages/b.json');
  assert.equal(g.blob(), 2, 'a változatlan b.json az új commit után újra lejött');
  assert.equal(b!.version.oid, 'uj', 'a gyorsítótárból jött dokumentum a régi fejet viszi — rossz CAS-horgony');
  await g.s.read('pages/a.json');
  assert.equal(g.blob(), 3, 'a változott a.json nem jött le újra');
});

test('SHA a teljes fában nem szereplő út `null` — blob-hívás NÉLKÜL', async () => {
  const g = gyorsito({ blobText: '{}', treeEntries: [{ path: 'pages/a.json', type: 'blob', sha: 'sha-a' }] });
  assert.equal(await g.s.read('pages-draft/a.hu.json'), null);
  assert.equal(g.blob(), 0, 'a fában nem szereplő útra blob-hívás ment ki');
});

test('SHA ⚠ CSONKOLT fán a hiány NEM nem-létezés: a read a commit:út alakra esik vissza', async () => {
  const g = gyorsito({ blobText: '{"x":1}', treeEntries: [{ path: 'pages/a.json', type: 'blob', sha: 'sha-a' }], treeTruncated: true });
  const doc = await g.s.read('pages/masik.json');
  assert.notEqual(doc, null, 'a csonkolt fa hiánya nem-létezésnek számított');
  assert.equal(g.blob(), 1);
});

// ── `selfhost-design-handover-fixes` D1: one safe retry after a host internal error ─────────

const INTERNAL_TEXT =
  'Something went wrong while executing your query on 2026-12-17T10:11:12Z. Please include `C746:1A2B3C:4D5E6F:7A8B9C:67612345` when reporting this issue.';
const withFields = (message: string, fields: Record<string, unknown>) => Object.assign(new Error(message), fields);

/** A store whose n-th write is answered by `writes[n]` (an error to throw, or `'ok'`), and whose head read by `headAnswer`. */
function internalErrorStore(writes: readonly (Error | 'ok')[], headAnswer: string | Error = 'head-1') {
  const anchors: string[] = [];
  let heads = 0;
  let compares = 0;
  const transport: GitTransport = {
    async graphql(query, variables) {
      if (query.includes('createCommitOnBranch')) {
        const answer = writes[anchors.length];
        anchors.push((variables as { input: { expectedHeadOid: string } }).input.expectedHeadOid);
        if (answer === undefined) throw new Error('unexpected write');
        if (answer !== 'ok') throw answer;
        return { createCommitOnBranch: { commit: { oid: 'new-oid' } } };
      }
      heads += 1;
      if (headAnswer instanceof Error) throw headAnswer;
      return { repository: { ref: { target: { oid: headAnswer } } } };
    },
    async rest() {
      compares += 1;
      return { files: [{ filename: 'pages/lap.json' }] };
    },
  };
  const s = createGitStore({ repo: 'minta-ceg/minta-tartalom', branch: 'main', transport, retryDelayMs: 0 });
  const save = (options: { strict?: boolean } = {}) =>
    s.commit([{ op: 'put', path: 'pages/lap.json', bytes: enc('v2') }], { message: 'm', expectedVersion: { oid: 'head-1' }, ...options });
  return { save, anchors, heads: () => heads, compares: () => compares };
}

test('D1 an internal error with an unmoved head is retried once, with the same anchor', async () => {
  for (const error of [new Error(INTERNAL_TEXT), withFields('not JSON', { status: 502 }), withFields('x', { status: 503 }), withFields('x', { status: 504 })]) {
    const k = internalErrorStore([error, 'ok']);
    assert.deepEqual(await k.save(), { oid: 'new-oid' });
    assert.deepEqual(k.anchors, ['head-1', 'head-1']);
    assert.equal(k.heads(), 1, 'the head is read fresh before the retry');
  }
});

test('D1 a moved head after an internal error is outcome-unknown: no second write, no classification', async () => {
  const k = internalErrorStore([new Error(INTERNAL_TEXT), 'ok'], 'head-2');
  await assert.rejects(k.save(), ContentStoreOutcomeUnknownError);
  assert.equal(k.anchors.length, 1);
  assert.equal(k.compares(), 0, 'our own commit could be read as a foreign change');
});

test('D1 a head that cannot be read after an internal error is outcome-unknown, with no second write', async () => {
  const k = internalErrorStore([new Error(INTERNAL_TEXT), 'ok'], new Error('network'));
  await assert.rejects(k.save(), ContentStoreOutcomeUnknownError);
  assert.equal(k.anchors.length, 1);
});

test('D1 a retry refused as stale is outcome-unknown, never a conflict: the first write may have landed late', async () => {
  for (const strict of [false, true]) {
    const k = internalErrorStore([new Error(INTERNAL_TEXT), new Error('Expected branch to point to "head-1" but it did not. Pull and try again.')]);
    await assert.rejects(k.save({ strict }), ContentStoreOutcomeUnknownError);
    assert.equal(k.anchors.length, 2);
    assert.equal(k.compares(), 0);
  }
});

test('D1 a second internal error is outcome-unknown, not retried again: one retry per commit', async () => {
  const second = withFields('second', { status: 502 });
  const k = internalErrorStore([new Error(INTERNAL_TEXT), second, 'ok']);
  await assert.rejects(k.save(), (e) => e instanceof ContentStoreOutcomeUnknownError);
  assert.equal(k.anchors.length, 2);
});

test('D1 a token, permission or rate-limit answer is not an internal error and is not retried', async () => {
  for (const error of [
    withFields('[content-store] GitHub HTTP 401', { status: 401 }),
    withFields('[content-store] GitHub HTTP 403', { status: 403 }),
    withFields('[content-store] GitHub HTTP 403: secondary rate limit', { status: 403, rateLimited: true }),
    withFields('rate limit', { graphqlType: 'RATE_LIMITED', rateLimited: true }),
  ]) {
    assert.equal(isHostInternalError(error), false);
    const k = internalErrorStore([error, 'ok']);
    await assert.rejects(k.save(), (e) => e === error);
    assert.equal(k.anchors.length, 1);
    assert.equal(k.heads(), 0);
  }
});

test('D1 a `strict` write with an unmoved head is retried too', async () => {
  const k = internalErrorStore([new Error(INTERNAL_TEXT), 'ok']);
  assert.deepEqual(await k.save({ strict: true }), { oid: 'new-oid' });
  assert.equal(k.anchors.length, 2);
});

test('D1 an internal error after a technical conflict is retried with the fresh anchor', async () => {
  let writes = 0;
  const anchors: string[] = [];
  const transport: GitTransport = {
    async graphql(query, variables) {
      if (!query.includes('createCommitOnBranch')) return { repository: { ref: { target: { oid: 'head-2' } } } };
      anchors.push((variables as { input: { expectedHeadOid: string } }).input.expectedHeadOid);
      writes += 1;
      if (writes === 1) throw new Error('Expected branch head oid head-1 but got head-2');
      if (writes === 2) throw new Error(INTERNAL_TEXT);
      return { createCommitOnBranch: { commit: { oid: 'new-oid' } } };
    },
    async rest() {
      return { files: [{ filename: 'pages/mas.json' }] };
    },
  };
  const s = createGitStore({ repo: 'minta-ceg/minta-tartalom', branch: 'main', transport, retryDelayMs: 0 });
  const v = await s.commit([{ op: 'put', path: 'pages/lap.json', bytes: enc('v2') }], { message: 'm', expectedVersion: { oid: 'head-1' } });
  assert.equal(v.oid, 'new-oid');
  assert.deepEqual(anchors, ['head-1', 'head-2', 'head-2']);
});

// ── `studio-first-refresh-fast` D1, D2: the batched, scoped fill of the blob-SHA layer ──────────
//
// Measured 2026-12-22 on a demo tenant: the first Studio render on a new function instance made 61–65 GitHub calls,
// one per file. These tests count what the store sends with the fill on: which queries, with which SHAs, and what a
// read costs when the fill brings nothing (it must cost exactly what it cost before).

type TreeEntry = { path: string; type: string; sha?: string; size?: number };
type FakeBlob = { text: string | null; binary?: boolean; truncated?: boolean; perFileText?: string };
/** What the fake answers a batched query with: `undefined` = the registry's own answer. */
type BatchOverride = (shas: readonly string[], nth: number) => Promise<unknown> | undefined;

const sha40 = (n: number) => n.toString(16).padStart(40, '0');
const tick = () => new Promise<void>((r) => setImmediate(r));

/** A registry of blobs by SHA, and tree entries built from it (the `size` is the text's real byte length). */
function blobRegistry() {
  const blobs = new Map<string, FakeBlob>();
  let serial = 0;
  const add = (path: string, over: Partial<FakeBlob> & { size?: number; sha?: string } = {}): TreeEntry => {
    serial += 1;
    const text = over.text === undefined ? `{"blob":${serial}}` : over.text;
    // A real git blob id of what the store will be handed (the fill and the per-file path check it), unique per entry.
    const hashed = over.perFileText ?? text ?? `binary ${serial}`;
    const sha = over.sha ?? gitBlobSha(hashed);
    blobs.set(sha, { text, binary: over.binary, truncated: over.truncated, perFileText: over.perFileText });
    return { path, type: 'blob', sha, size: over.size ?? Buffer.byteLength(text ?? '', 'utf8') };
  };
  return { blobs, add };
}

/** A counting fake transport that tells the head, the tree, the batched queries and the per-file reads apart. */
function prefetchRig(
  spec: { trees: Record<string, readonly TreeEntry[]>; blobs: Map<string, FakeBlob>; head?: string; batch?: BatchOverride },
  config: Partial<GitStoreConfig> = {},
) {
  const seen = { head: 0, tree: 0, batches: [] as string[][], perFile: [] as string[], queries: [] as string[] };
  const transport: GitTransport = {
    async rest(path) {
      const oid = /\/git\/trees\/([^?]+)/.exec(path)?.[1] ?? '';
      seen.tree += 1;
      await tick();
      return { tree: spec.trees[oid] ?? [], truncated: false };
    },
    async graphql(query, variables) {
      if (query.includes('ref(qualifiedName')) {
        seen.head += 1;
        return { repository: { ref: { target: { oid: spec.head ?? Object.keys(spec.trees)[0] } } } };
      }
      if (query.includes('GitObjectID')) {
        seen.queries.push(query);
        const names = Object.keys(variables).filter((k) => /^o\d+$/.test(k));
        const shas = names.map((k) => variables[k] as string);
        seen.batches.push(shas);
        const over = spec.batch?.(shas, seen.batches.length);
        if (over !== undefined) return over;
        await tick();
        const repository: Record<string, unknown> = {};
        names.forEach((k, i) => {
          const b = spec.blobs.get(shas[i]);
          repository[`b${k.slice(1)}`] =
            b === undefined
              ? null
              : { isBinary: b.binary ?? false, isTruncated: b.truncated ?? false, byteSize: 0, text: b.binary ? null : b.text };
        });
        return { repository };
      }
      const expr = variables.expr as string;
      seen.perFile.push(expr);
      const [oid, ...rest] = expr.split(':');
      const entry = (spec.trees[oid] ?? []).find((e) => e.path === rest.join(':'));
      const b = entry?.sha === undefined ? undefined : spec.blobs.get(entry.sha);
      if (b === undefined) return { repository: { object: null } };
      return { repository: { object: { isBinary: b.binary ?? false, text: b.binary ? null : (b.perFileText ?? b.text) } } };
    },
  };
  const s = createGitStore({ repo: 'minta-ceg/minta-tartalom', branch: 'main', transport, prefetch: true, now: () => 0, ...config });
  return { s, seen };
}

/** Silences the fill's log lines for one test and hands them back. */
function logLines(t: { mock: { method: (o: object, m: string, impl: (...a: unknown[]) => void) => unknown } }) {
  const lines: string[] = [];
  const keep = (...a: unknown[]) => void lines.push(a.map(String).join(' '));
  t.mock.method(console, 'info', keep);
  t.mock.method(console, 'warn', keep);
  return lines;
}

const text = (doc: { bytes: Uint8Array } | null) => (doc === null ? null : new TextDecoder().decode(doc.bytes));

test('PF-01 a cold render reads only the render\'s blobs: 1 head, 1 tree, 2 batched queries, no per-file call', async (t) => {
  const lines = logLines(t);
  const reg = blobRegistry();
  const pages = Array.from({ length: 60 }, (_, i) => reg.add(`pages/p${i}.hu.json`));
  const archive = Array.from({ length: 20 }, (_, i) => reg.add(`design/v1/archivum/f${i}.html`));
  const snapshots = Array.from({ length: 5 }, (_, i) => reg.add(`site-snapshots/s${i}.json`));
  const { s, seen } = prefetchRig({ trees: { c1: [...archive, ...pages, ...snapshots] }, blobs: reg.blobs });

  // one after the other, as the page render awaits them
  for (const e of pages) assert.equal(text(await s.read(e.path)), reg.blobs.get(e.sha!)!.text);

  assert.equal(seen.head, 1);
  assert.equal(seen.tree, 1);
  assert.deepEqual(seen.batches.map((b) => b.length), [PREFETCH_BATCH, 20]);
  assert.deepEqual([...seen.batches.flat()].sort(), pages.map((e) => e.sha!).sort(), 'the queries carry exactly the pages/ SHAs');
  assert.deepEqual(seen.perFile, [], 'a scoped read went per file');

  assert.equal(text(await s.read(archive[0].path)), reg.blobs.get(archive[0].sha!)!.text);
  assert.deepEqual(seen.perFile, [`c1:${archive[0].path}`], 'an archive read is one per-file call');
  assert.equal(seen.batches.length, 2, 'the archive read started another query');

  // one line of counts for the fill, and no path, SHA or text in any line (principle 8)
  assert.deepEqual(lines, ['[content-store/github] prefetch blobs=60 skipped=0 queries=2 ms=0']);
});

test('PF-02 after a commit only the changed blob is fetched: one query with that one SHA', async (t) => {
  logLines(t);
  const reg = blobRegistry();
  const a = Array.from({ length: 50 }, (_, i) => reg.add(`pages/p${i}.hu.json`));
  const changed = reg.add('pages/p7.hu.json');
  const b = a.map((e, i) => (i === 7 ? changed : e));
  const { s, seen } = prefetchRig({ trees: { ca: a, cb: b }, blobs: reg.blobs });

  for (const e of a) await s.readAtVersion!(e.path, { oid: 'ca' });
  assert.equal(seen.batches.length, 2);
  for (const e of b) assert.equal(text(await s.readAtVersion!(e.path, { oid: 'cb' })), reg.blobs.get(e.sha!)!.text);
  assert.deepEqual(seen.batches.slice(2), [[changed.sha]], 'the second commit asked for more than the changed blob');
  assert.deepEqual(seen.perFile, []);
});

test('PF-03 a failed batch keeps the good one: its files go per file, and no read throws', async (t) => {
  const lines = logLines(t);
  const reg = blobRegistry();
  const pages = Array.from({ length: 60 }, (_, i) => reg.add(`pages/p${i}.hu.json`));
  const { s, seen } = prefetchRig({
    trees: { c1: pages },
    blobs: reg.blobs,
    // a network error whose text must never reach a log line
    batch: (_shas, nth) => (nth === 2 ? Promise.reject(new Error('fetch failed: pages/p41.hu.json')) : undefined),
  });

  for (const e of pages) assert.equal(text(await s.read(e.path)), reg.blobs.get(e.sha!)!.text);

  assert.equal(seen.batches.length, 2, 'a failed batch was retried');
  assert.deepEqual(seen.perFile, pages.slice(PREFETCH_BATCH).map((e) => `c1:${e.path}`), 'exactly the failed batch\'s files went per file');
  assert.deepEqual(lines, [
    '[content-store/github] prefetch failed code=error blobs=20',
    '[content-store/github] prefetch blobs=40 skipped=20 queries=2 ms=0',
  ]);
});

test('PF-04 a rate-limit answer stops the fill and pauses fills on the store for a minute', async (t) => {
  const lines = logLines(t);
  const reg = blobRegistry();
  const a = Array.from({ length: PREFETCH_MAX_BLOBS }, (_, i) => reg.add(`pages/a${i}.hu.json`));
  const b = Array.from({ length: 10 }, (_, i) => reg.add(`pages/b${i}.hu.json`));
  const c = Array.from({ length: 10 }, (_, i) => reg.add(`pages/c${i}.hu.json`));
  let clock = 1000;
  const limited = Object.assign(new Error('You have exceeded a secondary rate limit'), { rateLimited: true, status: 403 });
  const { s, seen } = prefetchRig(
    { trees: { ca: a, cb: b, cc: c }, blobs: reg.blobs, batch: (_shas, nth) => (nth === 1 ? Promise.reject(limited) : undefined) },
    { now: () => clock },
  );

  // 10 batches planned; the first is refused. Every read still returns its text, per file.
  assert.equal(text(await s.readAtVersion!(a[0].path, { oid: 'ca' })), reg.blobs.get(a[0].sha!)!.text);
  const sentByFirstFill = seen.batches.length;
  assert.ok(sentByFirstFill < PREFETCH_MAX_BLOBS / PREFETCH_BATCH, `every batch was sent after the rate-limit answer: ${sentByFirstFill}`);
  assert.deepEqual(seen.perFile, [`ca:${a[0].path}`]);
  await tick();
  await tick();
  assert.equal(seen.batches.length, sentByFirstFill, 'a batch was sent after the rate-limit answer');
  assert.ok(lines.includes(`[content-store/github] prefetch failed code=rate-limit blobs=${PREFETCH_BATCH}`), lines.join('\n'));

  // another commit within the pause: no batch, the read goes per file
  clock += SECONDARY_LIMIT_DEFAULT_WAIT_MS - 1;
  assert.equal(text(await s.readAtVersion!(b[0].path, { oid: 'cb' })), reg.blobs.get(b[0].sha!)!.text);
  assert.equal(seen.batches.length, sentByFirstFill, 'a fill ran inside the pause');
  assert.equal(seen.perFile.length, 2);

  // the pause is over: the next commit's read fills again (so the pause above was the pause, not a dead fill)
  clock += 2;
  assert.equal(text(await s.readAtVersion!(c[0].path, { oid: 'cc' })), reg.blobs.get(c[0].sha!)!.text);
  assert.equal(seen.batches.length, sentByFirstFill + 1);
  assert.equal(seen.perFile.length, 2);
  // and the paused commit is not left without a fill for good
  await s.readAtVersion!(b[1].path, { oid: 'cb' });
  assert.equal(seen.batches.length, sentByFirstFill + 2);
  assert.equal(seen.perFile.length, 2);
});

test('PF-05 over 400 scoped blobs, or over 4 MiB: no batched query, reads go per file', async (t) => {
  const lines = logLines(t);
  const many = blobRegistry();
  const tooMany = Array.from({ length: PREFETCH_MAX_BLOBS + 1 }, (_, i) => many.add(`pages/p${i}.hu.json`));
  const r1 = prefetchRig({ trees: { c1: tooMany }, blobs: many.blobs });
  assert.equal(text(await r1.s.read(tooMany[3].path)), many.blobs.get(tooMany[3].sha!)!.text);
  assert.deepEqual(r1.seen.batches, []);
  assert.equal(r1.seen.perFile.length, 1);

  // each blob under the per-blob limit, together over the byte cap
  const heavy = blobRegistry();
  const each = PREFETCH_MAX_BLOB_BYTES - 1;
  const tooHeavy = Array.from({ length: Math.floor(PREFETCH_MAX_BYTES / each) + 1 }, (_, i) => heavy.add(`pages/p${i}.hu.json`, { size: each }));
  const r2 = prefetchRig({ trees: { c1: tooHeavy }, blobs: heavy.blobs });
  assert.notEqual(await r2.s.read(tooHeavy[0].path), null);
  assert.deepEqual(r2.seen.batches, []);
  assert.equal(r2.seen.perFile.length, 1);

  assert.deepEqual(lines, [
    `[content-store/github] prefetch none code=over-blob-cap blobs=${PREFETCH_MAX_BLOBS + 1}`,
    `[content-store/github] prefetch none code=over-byte-cap blobs=${tooHeavy.length}`,
  ]);
});

test('PF-06 one blob over 256 KiB is skipped alone: the others are fetched, it is read per file', async (t) => {
  const lines = logLines(t);
  const reg = blobRegistry();
  const small = [reg.add('pages/a.hu.json'), reg.add('pages/b.hu.json')];
  const big = reg.add('pages/big.hu.json', { size: PREFETCH_MAX_BLOB_BYTES + 1 });
  const atLimit = reg.add('pages/limit.hu.json', { text: 'x'.repeat(PREFETCH_MAX_BLOB_BYTES) });
  const { s, seen } = prefetchRig({ trees: { c1: [small[0], big, small[1], atLimit] }, blobs: reg.blobs });

  await s.read(small[0].path);
  assert.deepEqual(seen.batches.map((b) => [...b].sort()), [[small[0].sha, small[1].sha, atLimit.sha].sort()]);
  await s.read(small[1].path);
  await s.read(atLimit.path);
  assert.deepEqual(seen.perFile, []);
  assert.notEqual(await s.read(big.path), null);
  assert.deepEqual(seen.perFile, [`c1:${big.path}`]);
  assert.deepEqual(lines, ['[content-store/github] prefetch blobs=3 skipped=1 queries=1 ms=0']);
});

test('PF-07 a tree entry with no `size`, or a SHA that is not 40–64 hex: no batched query', async (t) => {
  const lines = logLines(t);
  const reg = blobRegistry();
  const good = reg.add('pages/a.hu.json');
  const noSize: TreeEntry = { ...reg.add('pages/b.hu.json') };
  delete noSize.size;
  const r1 = prefetchRig({ trees: { c1: [good, noSize] }, blobs: reg.blobs });
  assert.notEqual(await r1.s.read(good.path), null);
  assert.deepEqual(r1.seen.batches, []);
  assert.deepEqual(r1.seen.perFile, [`c1:${good.path}`]);

  // the shape every older fake transport of this repo answers with
  const shortSha = reg.add('pages/c.hu.json', { sha: 's0' });
  const r2 = prefetchRig({ trees: { c1: [good, shortSha] }, blobs: reg.blobs });
  assert.notEqual(await r2.s.read(shortSha.path), null);
  assert.deepEqual(r2.seen.batches, []);
  assert.deepEqual(r2.seen.perFile, [`c1:${shortSha.path}`]);

  // 39 and 65 hex digits, and an upper-case one, are not object ids either
  for (const sha of ['a'.repeat(39), 'a'.repeat(65), 'A'.repeat(40)]) {
    const odd = reg.add('pages/d.hu.json', { sha });
    const r = prefetchRig({ trees: { c1: [good, odd] }, blobs: reg.blobs });
    await r.s.read(good.path);
    assert.deepEqual(r.seen.batches, [], `a fill ran with the SHA ${sha.length} long`);
  }
  assert.deepEqual([...new Set(lines)].sort(), [
    '[content-store/github] prefetch none code=bad-sha blobs=0',
    '[content-store/github] prefetch none code=no-size blobs=0',
  ]);
});

test('PF-08 the SHAs travel in `variables`; a SHA with a quote or a brace never reaches a query', async (t) => {
  logLines(t);
  const reg = blobRegistry();
  const pages = Array.from({ length: 3 }, (_, i) => reg.add(`pages/p${i}.hu.json`));
  const r1 = prefetchRig({ trees: { c1: pages }, blobs: reg.blobs });
  await r1.s.read(pages[0].path);
  assert.equal(r1.seen.queries.length, 1);
  const query = r1.seen.queries[0];
  for (const e of pages) assert.ok(!query.includes(e.sha!), 'a SHA was spliced into the query text');
  assert.match(query, /\$o0:GitObjectID!,\$o1:GitObjectID!,\$o2:GitObjectID!/);
  assert.match(query, /b0: object\(oid:\$o0\)\{ \.\.\. on Blob \{ isBinary isTruncated byteSize text \} \}/);
  assert.deepEqual([...r1.seen.batches[0]].sort(), pages.map((e) => e.sha!).sort());

  const hostile = '"){repository(owner:"x"){id}}#';
  const bad = reg.add('pages/x.hu.json', { sha: hostile });
  const r2 = prefetchRig({ trees: { c1: [...pages, bad] }, blobs: reg.blobs });
  assert.notEqual(await r2.s.read(pages[0].path), null);
  assert.notEqual(await r2.s.read(bad.path), null);
  assert.deepEqual(r2.seen.queries, [], 'a tree with a hostile SHA was filled');
  assert.equal(r2.seen.perFile.length, 2);
});

test('PF-09 binary, truncated, text-less and size-mismatched blobs are not cached: the per-file read gives today\'s result', async (t) => {
  const lines = logLines(t);
  const reg = blobRegistry();
  const ok = reg.add('pages/ok.hu.json');
  const binary = reg.add('marka/logo.png', { binary: true, text: null, size: 12 });
  const truncated = reg.add('pages/truncated.hu.json', { truncated: true });
  const textless = reg.add('pages/textless.hu.json', { text: null, perFileText: '{"whole":true}', size: 14 });
  const mismatch = reg.add('pages/mismatch.hu.json', { text: '{"é":1}', size: 7 });
  const { s, seen } = prefetchRig({ trees: { c1: [ok, binary, truncated, textless, mismatch] }, blobs: reg.blobs });

  assert.equal(text(await s.read(ok.path)), reg.blobs.get(ok.sha!)!.text);
  assert.equal(seen.batches.length, 1);
  assert.equal(seen.batches[0].length, 5);
  assert.deepEqual(seen.perFile, []);

  assert.equal(text(await s.read(truncated.path)), reg.blobs.get(truncated.sha!)!.text);
  assert.equal(text(await s.read(textless.path)), '{"whole":true}');
  assert.equal(text(await s.read(mismatch.path)), '{"é":1}');
  await assert.rejects(s.read(binary.path), /bináris/);
  assert.deepEqual(seen.perFile, [truncated, textless, mismatch, binary].map((e) => `c1:${e.path}`));
  assert.equal(seen.batches.length, 1, 'a skipped blob started another fill');
  assert.deepEqual(lines, ['[content-store/github] prefetch blobs=1 skipped=4 queries=1 ms=0']);
});

test('PF-10 a batch held past the deadline: the read returns per file, and the late answer is cached', async (t) => {
  logLines(t);
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const reg = blobRegistry();
  const pages = Array.from({ length: 3 }, (_, i) => reg.add(`pages/p${i}.hu.json`));
  let release: (v: unknown) => void = () => {};
  const held = new Promise<unknown>((r) => (release = r));
  const { s, seen } = prefetchRig({ trees: { c1: pages }, blobs: reg.blobs, batch: () => held });

  let settled = false;
  const first = s.read(pages[0].path).then((d) => {
    settled = true;
    return d;
  });
  for (let i = 0; i < 5; i += 1) await tick();
  assert.equal(seen.batches.length, 1);
  t.mock.timers.tick(PREFETCH_DEADLINE_MS - 1);
  for (let i = 0; i < 5; i += 1) await tick();
  assert.equal(settled, false, 'the read gave up before the deadline');
  assert.deepEqual(seen.perFile, []);

  t.mock.timers.tick(1);
  assert.equal(text(await first), reg.blobs.get(pages[0].sha!)!.text);
  assert.deepEqual(seen.perFile, [`c1:${pages[0].path}`]);

  // past the deadline a read does not wait again
  assert.equal(text(await s.read(pages[1].path)), reg.blobs.get(pages[1].sha!)!.text);
  assert.equal(seen.perFile.length, 2);

  // the late answer still lands in the cache
  release({
    repository: Object.fromEntries(
      seen.batches[0].map((sha, i) => [`b${i}`, { isBinary: false, isTruncated: false, byteSize: 0, text: reg.blobs.get(sha)!.text }]),
    ),
  });
  for (let i = 0; i < 5; i += 1) await tick();
  assert.equal(text(await s.read(pages[2].path)), reg.blobs.get(pages[2].sha!)!.text);
  assert.equal(seen.perFile.length, 2, 'the late answer was not cached');
  assert.equal(seen.batches.length, 1);
});

test('PF-10b after the deadline no lane starts a new batch: the in-flight ones land, the rest go per file', async (t) => {
  const lines = logLines(t);
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const reg = blobRegistry();
  // 400 blobs = 10 batches over 8 lanes: 8 start at once, 2 wait for a free lane
  const pages = Array.from({ length: PREFETCH_MAX_BLOBS }, (_, i) => reg.add(`pages/p${i}.hu.json`));
  const releases: Array<() => void> = [];
  const answer = (shas: readonly string[]) => ({
    repository: Object.fromEntries(shas.map((sha, i) => [`b${i}`, { isBinary: false, isTruncated: false, byteSize: 0, text: reg.blobs.get(sha)!.text }])),
  });
  const { s, seen } = prefetchRig({
    trees: { c1: pages },
    blobs: reg.blobs,
    batch: (shas) => new Promise((r) => releases.push(() => r(answer(shas)))),
  });

  const first = s.read(pages[0].path);
  for (let i = 0; i < 5; i += 1) await tick();
  assert.equal(seen.batches.length, 8);
  t.mock.timers.tick(PREFETCH_DEADLINE_MS);
  await first;
  // the held batches answer after the deadline: their texts are cached, but the freed lanes take no new batch
  for (const release of releases) release();
  for (let i = 0; i < 10; i += 1) await tick();
  assert.equal(seen.batches.length, 8, 'a lane started a batch after the deadline');
  const perFileBefore = seen.perFile.length;
  assert.equal(text(await s.read(pages[PREFETCH_BATCH * 7].path)), reg.blobs.get(pages[PREFETCH_BATCH * 7].sha!)!.text);
  assert.equal(seen.perFile.length, perFileBefore, 'a late in-flight batch was not cached');
  assert.equal(text(await s.read(pages[PREFETCH_BATCH * 9].path)), reg.blobs.get(pages[PREFETCH_BATCH * 9].sha!)!.text);
  assert.equal(seen.perFile.length, perFileBefore + 1, 'a batch never sent was answered from the cache');
  assert.ok(lines.some((l) => l.includes('prefetch blobs=320 ') && l.includes('queries=8 ')), lines.join('\n'));
});

test('PF-09b a text that does not hash to its SHA is never cached under it, in the fill or per file', async (t) => {
  logLines(t);
  const reg = blobRegistry();
  const good = reg.add('pages/good.hu.json', { text: '{"a":1}' });
  const forged = reg.add('pages/forged.hu.json', { text: '{"b":1}' });
  // the fill answers the forged SHA with a text of the same byte length but other bytes
  const { s, seen } = prefetchRig({
    trees: { c1: [good, forged], c2: [good, forged] },
    blobs: reg.blobs,
    batch: (shas) =>
      Promise.resolve({
        repository: Object.fromEntries(
          shas.map((sha, i) => [`b${i}`, { isBinary: false, isTruncated: false, byteSize: 0, text: sha === forged.sha ? '{"b":2}' : reg.blobs.get(sha)!.text }]),
        ),
      }),
  });
  assert.equal(text(await s.readAtVersion!(good.path, { oid: 'c1' })), '{"a":1}');
  assert.equal(seen.batches.length, 1);
  assert.deepEqual(seen.perFile, []);
  assert.equal(text(await s.readAtVersion!(forged.path, { oid: 'c1' })), '{"b":1}', 'the forged fill text was cached');
  assert.deepEqual(seen.perFile, [`c1:${forged.path}`]);

  // per file: a tree SHA whose per-file answer is another text of the same length stays out of the SHA layer
  const reg2 = blobRegistry();
  const wrong = reg2.add('pages/w.hu.json', { text: '{"c":1}', perFileText: '{"c":2}', sha: gitBlobSha('{"c":1}') });
  const ok = reg2.add('pages/ok.hu.json', { text: '{"d":1}' });
  const rig = prefetchRig({ trees: { c1: [wrong, ok], c2: [wrong, ok] }, blobs: reg2.blobs }, { prefetch: false });
  for (const oid of ['c1', 'c1', 'c2']) await rig.s.readAtVersion!(wrong.path, { oid });
  // c1 twice is one call (the commit:path layer holds it); c2 is another call: the SHA layer did not take it
  assert.deepEqual(rig.seen.perFile, [`c1:${wrong.path}`, `c2:${wrong.path}`]);
  for (const oid of ['c1', 'c2']) await rig.s.readAtVersion!(ok.path, { oid });
  assert.equal(rig.seen.perFile.length, 3, 'a text that hashes to its SHA was not shared across commits');
});

test('PF-12b a cache hit refreshes recency: eviction is least recently used, not first in', async (t) => {
  logLines(t);
  const reg = blobRegistry();
  const MIB = 1024 * 1024;
  // four 7.5 MiB texts fill 30 MiB of the 32 MiB bound; a fifth forces one eviction
  const big = Array.from({ length: 5 }, (_, i) => reg.add(`pages/big${i}.hu.json`, { text: String(i).repeat(7.5 * MIB) }));
  // c2 holds big0 again under another commit: its per-file read re-inserts the same SHA
  const { s, seen } = prefetchRig({ trees: { ca: big.slice(0, 4), cb: [big[4]], cc: [big[0]] }, blobs: reg.blobs }, { prefetch: false });
  for (const e of big.slice(0, 4)) await s.readAtVersion!(e.path, { oid: 'ca' });
  await s.readAtVersion!(big[0].path, { oid: 'cc' });
  assert.equal(seen.perFile.length, 4, 'big0 was not a SHA hit');
  await s.readAtVersion!(big[4].path, { oid: 'cb' });
  assert.equal(seen.perFile.length, 5);
  // big1 (least recently used) went, big0 stayed
  await s.readAtVersion!(big[0].path, { oid: 'cc' });
  assert.equal(seen.perFile.length, 5);
});

test('PF-11 a full cache is not cleared by a fill: the current tree\'s SHAs stay, the oldest absent ones go', async (t) => {
  logLines(t);
  const reg = blobRegistry();
  // commit A: 900 scoped blobs, over the fill's cap, so they enter the cache one per-file read at a time, p0 first
  const a = Array.from({ length: 900 }, (_, i) => reg.add(`pages/a${i}.hu.json`));
  // commit B keeps the 100 OLDEST of them (a plain oldest-first eviction would drop exactly these) and adds 200
  const fresh = Array.from({ length: 200 }, (_, i) => reg.add(`pages/b${i}.hu.json`));
  const b = [...a.slice(0, 100), ...fresh];
  const { s, seen } = prefetchRig({ trees: { ca: a, cb: b }, blobs: reg.blobs });

  for (const e of a) await s.readAtVersion!(e.path, { oid: 'ca' });
  assert.equal(seen.perFile.length, 900);
  assert.deepEqual(seen.batches, []);

  for (const e of b) assert.equal(text(await s.readAtVersion!(e.path, { oid: 'cb' })), reg.blobs.get(e.sha!)!.text);
  assert.equal(seen.batches.length, 200 / PREFETCH_BATCH);
  assert.deepEqual([...seen.batches.flat()].sort(), fresh.map((e) => e.sha!).sort());
  assert.equal(seen.perFile.length, 900, 'a blob of the tree being filled was evicted, or the cache was cleared');

  // 100 kept + 200 filled leave room for 700 of the 800 absent ones: the newest 700 are still held …
  for (const e of a.slice(200)) await s.readAtVersion!(e.path, { oid: 'ca' });
  assert.equal(seen.perFile.length, 900, 'the cache was cleared, or more was evicted than the fill needed');
  // … and the oldest 100 absent ones went: the cache did not grow past its 1000 entries
  for (const e of a.slice(100, 200)) await s.readAtVersion!(e.path, { oid: 'ca' });
  assert.equal(seen.perFile.length, 1000, 'the cache held more than its entry bound');
});

test('PF-12 the cache is bounded in bytes: a read, and a fill, evict least recently used first until it fits', async (t) => {
  logLines(t);
  const reg = blobRegistry();
  const MIB = 1024 * 1024;
  // four texts of 7.5 MiB (30 MiB), read per file (each is over the fill's per-blob limit)
  const big = Array.from({ length: 4 }, (_, i) => reg.add(`pages/big${i}.hu.json`, { text: String(i).repeat(7.5 * MIB) }));
  // a fill of 3 MiB: with the 30 MiB held it is over the 32 MiB bound by 1 MiB
  const fill = Array.from({ length: 12 }, (_, i) => reg.add(`pages/f${i}.hu.json`, { text: String.fromCharCode(97 + i).repeat(MIB / 4) }));
  assert.ok(4 * 7.5 * MIB <= CACHE_MAX_BYTES && 4 * 7.5 * MIB + 3 * MIB > CACHE_MAX_BYTES);
  const { s, seen } = prefetchRig({ trees: { ca: big, cb: fill }, blobs: reg.blobs });

  for (const e of big) await s.readAtVersion!(e.path, { oid: 'ca' });
  assert.equal(seen.perFile.length, 4);
  for (const e of fill) await s.readAtVersion!(e.path, { oid: 'cb' });
  assert.equal(seen.batches.length, 1);
  assert.equal(seen.perFile.length, 4, 'the fill did not fit, though evicting one absent text makes room');

  // the three newest big texts are still held, the oldest one went
  for (const e of big.slice(1)) await s.readAtVersion!(e.path, { oid: 'ca' });
  assert.equal(seen.perFile.length, 4, 'more was evicted than the bound asked');
  await s.readAtVersion!(big[0].path, { oid: 'ca' });
  assert.equal(seen.perFile.length, 5, 'the cache held more than its byte bound');
  // that per-file insert (7.5 MiB onto 25.5 MiB) pushed out the least recently used: the first four fill texts
  // (1 MiB), not the big ones read just before it, and never the whole cache
  await s.readAtVersion!(big[3].path, { oid: 'ca' });
  await s.readAtVersion!(fill[11].path, { oid: 'cb' });
  assert.equal(seen.perFile.length, 5, 'a per-file insert cleared the cache');
  await s.readAtVersion!(fill[0].path, { oid: 'cb' });
  assert.equal(seen.perFile.length, 6, 'the least recently used text was not the one evicted');
  await s.readAtVersion!(big[1].path, { oid: 'ca' });
  assert.equal(seen.perFile.length, 6, 'a recently read text was evicted');
});

test('PF-13 `list()` and `treeAt()` alone start no fill', async (t) => {
  logLines(t);
  const reg = blobRegistry();
  const pages = Array.from({ length: 5 }, (_, i) => reg.add(`pages/p${i}.hu.json`));
  const oid = 'c'.repeat(40);
  const { s, seen } = prefetchRig({ trees: { [oid]: pages }, blobs: reg.blobs });
  assert.equal((await s.list('pages/')).length, 5);
  assert.equal((await s.listAtVersion!('pages/', { oid })).length, 5);
  assert.equal((await s.history!.treeAt(oid)).size, 5);
  for (let i = 0; i < 3; i += 1) await tick();
  assert.deepEqual(seen.batches, []);
  assert.deepEqual(seen.perFile, []);
  // the positive control: a read of the same tree does fill
  await s.read(pages[0].path);
  assert.equal(seen.batches.length, 1);
});

test('PF-14 concurrent reads of one commit share one fill', async (t) => {
  logLines(t);
  const reg = blobRegistry();
  const pages = Array.from({ length: 60 }, (_, i) => reg.add(`pages/p${i}.hu.json`));
  const { s, seen } = prefetchRig({ trees: { c1: pages }, blobs: reg.blobs });
  const docs = await Promise.all(pages.map((e) => s.read(e.path)));
  assert.deepEqual(docs.map(text), pages.map((e) => reg.blobs.get(e.sha!)!.text));
  assert.equal(seen.head, 1);
  assert.equal(seen.tree, 1);
  assert.equal(seen.batches.length, 2);
  assert.equal(new Set(seen.batches.flat()).size, 60, 'a blob was asked for twice');
  assert.deepEqual(seen.perFile, []);
});

test('PF-15 a store built without `prefetch` sends no batched query', async (t) => {
  const lines = logLines(t);
  const reg = blobRegistry();
  const pages = Array.from({ length: 5 }, (_, i) => reg.add(`pages/p${i}.hu.json`));
  for (const config of [{ prefetch: undefined }, { prefetch: false }]) {
    const { s, seen } = prefetchRig({ trees: { c1: pages }, blobs: reg.blobs }, config);
    for (const e of pages) await s.read(e.path);
    assert.deepEqual(seen.batches, []);
    assert.equal(seen.perFile.length, 5);
  }
  assert.deepEqual(lines, []);
});

test('PF-16 under a content root only the root\'s scoped blobs are fetched', async (t) => {
  logLines(t);
  const reg = blobRegistry();
  const inside = [reg.add('content/pages/a.hu.json'), reg.add('content/nav.hu.json'), reg.add('content/design/munkak/m1.json')];
  const outside = [
    reg.add('pages/b.hu.json'),
    reg.add('README.json'),
    reg.add('content/design/v2/archivum/a.html'),
    reg.add('content/design/munkak/m1/lelet.json'),
    reg.add('content/media/kep.json'),
  ];
  const { s, seen } = prefetchRig({ trees: { c1: [...outside, ...inside] }, blobs: reg.blobs }, { root: 'content' });
  assert.equal(text(await s.read('pages/a.hu.json')), reg.blobs.get(inside[0].sha!)!.text);
  assert.deepEqual(seen.batches.map((b) => [...b].sort()), [inside.map((e) => e.sha!).sort()]);
});

test('PF-17 the render prefixes: what the Studio render reads is in, the archives and the job folders are out', () => {
  const inScope = [
    'pages/kapcsolat.hu.json',
    'pages-draft/kapcsolat.hu.json',
    'pages-archive/regi.hu.json',
    'articles/cikk.json',
    'articles-draft/cikk.json',
    'articles-archive/cikk.json',
    'social-posztok/p1.json',
    'szabalyok/irany.json',
    'studio/beallitas.json',
    'marka/marka.json',
    'nav.hu.json',
    'oldal.json',
    'ceg.json',
    'kereso.json',
    'editors.json',
    'integrations.json',
    'design/munkak/m1.json',
    'design/v12/manifest.json',
    'design/elo.json',
    'design/menu-javaslat.hu.json',
    'design/munkak/m1/findings.json',
  ];
  const outOfScope = [
    'design/v1/archivum/index.html',
    'design/v1/archivum/manifest.json',
    'design/v1/tokens.css',
    'design/munkak/m1/lelet.json',
    'design/munkak/m1/kepek/findings.json',
    'design/munkak-archiv/m0.json',
    'design/munkak-archiv/m0/findings.json',
    'design/menu-javaslat.hu.json.bak',
    'site-snapshots/2026-12-01.json',
    'media/kep.json',
    'README.md',
    'design/elo.json.bak',
  ];
  for (const key of inScope) assert.equal(isRenderReadKey(key), true, key);
  for (const key of outOfScope) assert.equal(isRenderReadKey(key), false, key);
  assert.ok(RENDER_READ_PREFIXES.every((p) => (typeof p === 'string' ? p.endsWith('/') : p.source.startsWith('^') && p.source.endsWith('$'))));
});
