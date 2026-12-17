import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { createFileStore } from './store-file.ts';

import { ContentStoreConflictError, ContentStoreOutcomeUnknownError } from './contract.ts';
import {
  COMPARE_FILE_CAP,
  createGitStore,
  isHostInternalError,
  isStaleAnchorError,
  type GitTransport,
} from './store-git.ts';

// SELFTEST — `content-store-interface` 2.1–2.5.
//
// HÁLÓZAT NÉLKÜL, mockolt transporttal. Ez nem tesztelési kényelem: hálózatra kötött
// selftest vagy flakyzik, vagy GitHub-kvótát éget — és ez a modul ÉPP a kvótáról szól.
//
// A három konfliktus-ág (technikai / érdemi / csonkolt) mind itt van mérve, mert
// éles GitHubon egyiket sem lehet megrendelni.

const enc = (s: string) => new TextEncoder().encode(s);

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
      { path: 'pages/b.json', type: 'blob', sha: 'sha-b1' },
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
