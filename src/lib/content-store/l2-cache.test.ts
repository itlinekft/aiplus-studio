import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { ContentStore, ContentVersion } from './contract.ts';
import {
  CACHE_PREFIX,
  FOREIGN_PREFIX,
  L2_OFF,
  createCachedStore,
  resolveL2,
  type L2Cache,
} from './l2-cache.ts';
import { signBody, verifySignature } from './tar-webhook.ts';
import { azonossag } from '../../tenant/identity.ts';

// SELFTEST — `content-store-interface` 4.1–4.6, D6, D7.

const enc = (s: string) => new TextEncoder().encode(s);

/** Számláló tár: minden hívást megjegyez, hogy a cache hatása MÉRHETŐ legyen. */
function countingStore(head = 'oid-1') {
  const calls = { head: 0, read: 0, list: 0, commit: 0 };
  let current = head;
  const store: ContentStore = {
    async head(): Promise<ContentVersion> {
      calls.head += 1;
      return { oid: current };
    },
    async read(path) {
      calls.read += 1;
      return { bytes: enc(`tartalom:${path}`), version: { oid: current } };
    },
    async list(prefix) {
      calls.list += 1;
      return [`${prefix}a.json`];
    },
    async commit() {
      calls.commit += 1;
      current = `oid-${Number(current.split('-')[1]) + 1}`;
      return { oid: current };
    },
  };
  return { store, calls, setHead: (o: string) => (current = o) };
}

/** Map-alapú L2, a Next Data Cache helyén. */
function mapL2() {
  const entries = new Map<string, unknown>();
  const l2: L2Cache = {
    async wrap(key, _ttl, load) {
      if (entries.has(key)) return entries.get(key) as never;
      const value = await load();
      entries.set(key, value);
      return value;
    },
    invalidate(key) {
      entries.delete(key);
    },
  };
  return { l2, entries };
}

test('4.2 SOK olvasás a fej TTL-jén belül NEM ismétli a távoli hívásokat', async () => {
  // A követelmény szó szerint: a hívásszám a FEJ frissítéséhez kötött, nem a kérésszámhoz.
  const inner = countingStore();
  const { l2 } = mapL2();
  const { store } = createCachedStore(inner.store, { l2, headTtlSeconds: 60 });

  for (let i = 0; i < 50; i += 1) await store.read('pages/lap.json');

  assert.equal(inner.calls.head, 1, '50 kérés = EGY fej-olvasás');
  assert.equal(inner.calls.read, 1, '50 kérés = EGY dokumentum-olvasás');
});

test('4.2 a fej TTL LEJÁR, és utána újra kérdez — az idő injektált, nincs várakozás', async () => {
  const inner = countingStore();
  let clock = 1_000_000;
  const { l2 } = mapL2();
  const { store } = createCachedStore(inner.store, {
    l2: L2_OFF, // csak az L1 TTL-jét méri, hogy az L2 ne fedje el
    headTtlSeconds: 10,
    now: () => clock,
  });
  void l2;

  await store.head();
  await store.head();
  assert.equal(inner.calls.head, 1);
  clock += 11_000; // a TTL letelt
  await store.head();
  assert.equal(inner.calls.head, 2);
});

test('4.2 a dokumentum-kulcs a FEJ OID-jával kulcsozott, tehát IMMUTÁBILIS', async () => {
  const inner = countingStore('oid-A');
  const { l2, entries } = mapL2();
  const { store, invalidateHead } = createCachedStore(inner.store, { l2, headTtlSeconds: 60 });

  await store.read('pages/lap.json');
  assert.ok([...entries.keys()].includes(`${CACHE_PREFIX}doc:oid-A:pages/lap.json`));

  // Új fej ⇒ ÚJ kulcs. A régi bejegyzés nem lesz rossz, csak elérhetetlen — ezért nem
  // kell lejáratni, és ezért nincs „elavult tartalom" ág.
  inner.setHead('oid-B');
  invalidateHead();
  await store.read('pages/lap.json');
  assert.ok([...entries.keys()].includes(`${CACHE_PREFIX}doc:oid-B:pages/lap.json`));
  assert.equal(entries.size, 3, 'fej + két oid-kulcsos dokumentum');
});

test('4.1 MINDEN kulcs a bérlő `<id>-tar:` prefixét viszi, és nem egy idegen deployét', async () => {
  // A Vercel Data Cache csapat-szinten osztott; a `bb-tar:` cache már fut ugyanott.
  // Prefix nélkül NEM hasalna el, hanem MÁS OLDAL tartalmát szolgálná ki.
  const inner = countingStore();
  const { l2, entries } = mapL2();
  const { store } = createCachedStore(inner.store, { l2 });
  await store.read('a.json');
  await store.list('pages/');
  assert.ok(entries.size >= 3);
  // ⚠⚠ NEM a `CACHE_PREFIX` konstansra állítunk. Az első változat `key.startsWith(CACHE_PREFIX)`-et
  // írt — és a mutációs próba megmutatta, hogy ez VACUOUS: a konstans kiürítésével (`''`) minden
  // kulcs „prefixes", tehát a teszt a saját bemenetét mérte. A várt prefix ezért a bérlő
  // azonosítójából, a konstanstól FÜGGETLENÜL képződik; a telepített bérlő
  // literálját a bérlő saját tesztje méri.
  const vart = `${azonossag.id}-tar:`;
  assert.ok(azonossag.id.length > 0);
  assert.equal(CACHE_PREFIX, vart);
  for (const key of entries.keys()) {
    assert.ok(key.startsWith(vart), `nem prefixes kulcs: ${key}`);
    assert.ok(!key.startsWith(FOREIGN_PREFIX));
  }
});

test('4.3 `STUDIO_TAR_L2=off` kikapcsolja az L2-t — DEPLOY NÉLKÜL', async () => {
  const { l2, entries } = mapL2();
  // A kikapcsolás után az olvasás TOVÁBBRA IS sikerül, csak nem cache-el L2-ben.
  const off = resolveL2({ STUDIO_TAR_L2: 'off' }, l2);
  const inner = countingStore();
  const { store } = createCachedStore(inner.store, { l2: off, headTtlSeconds: 0 });
  const doc = await store.read('a.json');
  assert.equal(new TextDecoder().decode(doc!.bytes), 'tartalom:a.json');
  assert.equal(entries.size, 0, 'az L2-be semmi nem került');

  // És a nem-`off` érték BEKAPCSOLVA hagyja: a kikapcsolás kimondott lépés.
  assert.notEqual(resolveL2({ STUDIO_TAR_L2: 'on' }, l2), L2_OFF);
  assert.notEqual(resolveL2({}, l2), L2_OFF);
  assert.equal(resolveL2({ STUDIO_TAR_L2: 'OFF' }, l2), L2_OFF);
});

test('D7 a SAJÁT `commit` invalidálja a fejet — a szerkesztő ne a régit lássa vissza', async () => {
  // ⚠ L2-VEL mérve, szándékosan. Az első változatban L2 nélkül futott, és ezért NEM
  // mutatta meg, hogy az invalidálás csak az L1-et törli — a fej az L2-ből jött vissza.
  const inner = countingStore('oid-1');
  const { l2 } = mapL2();
  const { store } = createCachedStore(inner.store, { l2, headTtlSeconds: 600 });
  await store.head();
  assert.equal(inner.calls.head, 1);
  await store.commit([{ op: 'put', path: 'a.json', bytes: enc('x') }], { message: 'mentés' });
  // A hosszú TTL ELLENÉRE újra kérdez, mert a commit MINDKÉT rétegben eldöntötte a fejet.
  await store.head();
  assert.equal(inner.calls.head, 2);
});

// ── 4.4–4.6 — a webhook aláírás-ellenőrzése ────────────────────────────────

test('4.4 a HELYES aláírás átmegy', () => {
  const body = enc('{"ref":"refs/heads/main"}');
  assert.deepEqual(verifySignature(body, signBody(body, 'titok'), 'titok'), { ok: true });
});

test('4.5 aláírás NÉLKÜL és ROSSZ aláírással is 401', () => {
  const body = enc('{"ref":"refs/heads/main"}');
  assert.deepEqual(verifySignature(body, null, 'titok'), {
    ok: false,
    status: 401,
    reason: 'missing-signature',
  });
  assert.deepEqual(verifySignature(body, 'sha256=00', 'titok'), {
    ok: false,
    status: 401,
    reason: 'bad-signature',
  });
  // Helyes alak, HAMIS tartalom — ez a valódi támadási forma, nem a csonka fejléc.
  const wrong = signBody(enc('{"ref":"refs/heads/masik"}'), 'titok');
  assert.deepEqual(verifySignature(body, wrong, 'titok'), {
    ok: false,
    status: 401,
    reason: 'bad-signature',
  });
});

test('4.5 MÁS titokkal képzett aláírás is 401', () => {
  const body = enc('{"a":1}');
  assert.equal(verifySignature(body, signBody(body, 'masik-titok'), 'titok').ok, false);
});

test('4.5 TITOK NÉLKÜL nem engedünk át semmit — 500, nem 200', () => {
  // A „nincs titok, tehát mindenkit beengedünk" pontosan a fail-open, amit a D7 tilt.
  const body = enc('{"a":1}');
  assert.deepEqual(verifySignature(body, signBody(body, 'x'), undefined), {
    ok: false,
    status: 500,
    reason: 'missing-secret',
  });
  assert.equal(verifySignature(body, 'sha256=0', '   ').ok, false);
});

test('4.6 a RE-SZERIALIZÁLT body aláírása BUKIK — a nyers bájt az aláírt anyag', () => {
  // ⚠ EZ A CSOPORT LEGFONTOSABB ÁLLÍTÁSA. A GitHub a NYERS bájtokat írja alá. Aki
  // `await req.json()`-t hív, majd `JSON.stringify`-jal visszaalakítja, más bájtokat
  // ellenőriz — és ha ezt „megjavítja", az ellenőrzés értelmét veszti.
  const rawText = '{"ref":"refs/heads/main",  "after":"abc"}'; // ← két szóköz, szándékosan
  const raw = enc(rawText);
  const signature = signBody(raw, 'titok');

  // A nyers alakkal átmegy…
  assert.equal(verifySignature(raw, signature, 'titok').ok, true);

  // …a parse → stringify körrel viszont NEM: a szóközök eltűntek, a bájtok mások.
  const reserialised = enc(JSON.stringify(JSON.parse(rawText)));
  assert.notEqual(Buffer.compare(Buffer.from(raw), Buffer.from(reserialised)), 0);
  assert.equal(verifySignature(reserialised, signature, 'titok').ok, false);
});

test('4.6 a HOSSZ-ellenőrzés ELŐBB fut, mint a timingSafeEqual', () => {
  // Eltérő hosszon a `timingSafeEqual` DOB. Ha a hossz-ág nem lenne, egy csonka
  // fejléc 500-at adna 401 helyett — a hibás aláírás szerver-hibának látszana.
  const body = enc('{"a":1}');
  assert.doesNotThrow(() => verifySignature(body, 'sha256=abc', 'titok'));
  const verdict = verifySignature(body, 'sha256=abc', 'titok');
  assert.equal(verdict.ok, false);
  // A szűkítés a `ok === false` ágra kell: a `VerifyResult` unió `ok: true` felében
  // szándékosan NINCS `status` — nincs mit visszaadni, ha átment.
  assert.equal(verdict.ok === false ? verdict.status : null, 401);
});

/** JSON-körutas L2 — a Next Data Cache viselkedése: amit tárol, az JSON-ként megy be és jön ki. */
function jsonL2() {
  const entries = new Map<string, string>();
  const l2: L2Cache = {
    async wrap(key, _ttl, load) {
      if (!entries.has(key)) entries.set(key, JSON.stringify(await load()));
      return JSON.parse(entries.get(key)!) as never;
    },
    invalidate(key) {
      entries.delete(key);
    },
  };
  return { l2, entries };
}

test('public-read-cache D2: JSON-körutas L2-n is bájtazonos dokumentum jön vissza (Uint8Array, ugyanaz az oid)', async () => {
  const { store } = countingStore();
  const { l2 } = jsonL2();
  // két külön cachelt tár ugyanazon az L2-n: a második már az L2-ből olvas, L1 nélkül
  const elso = createCachedStore(store, { l2 });
  const masodik = createCachedStore(store, { l2 });
  const forras = await store.read('lapok/a.json');
  await elso.store.read('lapok/a.json');
  const doc = await masodik.store.read('lapok/a.json');
  assert.ok(doc !== null);
  assert.ok(doc.bytes instanceof Uint8Array, 'a JSON-körút után is Uint8Array');
  assert.deepEqual([...doc.bytes], [...forras!.bytes]);
  assert.equal(doc.version.oid, forras!.version.oid);
  assert.equal(masodik.stats.docLoads, 0, 'a második tár az L2-ből olvasott');
  // a hiányzó dokumentum `null` marad
  const ures: ContentStore = { ...store, async read() { return null; } };
  assert.equal(await createCachedStore(ures, { l2 }).store.read('nincs.json'), null);
});

test('public-read-cache D3: az ág a kulcsban — két ág egy L2-n nem kapja a másik fejét', async () => {
  const a = countingStore('oid-a');
  const b = countingStore('oid-b');
  const { l2, entries } = jsonL2();
  const ta = createCachedStore(a.store, { l2, prefix: `${CACHE_PREFIX}main:` });
  const tb = createCachedStore(b.store, { l2, prefix: `${CACHE_PREFIX}dev:` });
  assert.equal((await ta.store.head()).oid, 'oid-a');
  assert.equal((await tb.store.head()).oid, 'oid-b');
  assert.ok([...entries.keys()].every((k) => k.startsWith(CACHE_PREFIX)));
});

test('public-read-cache (review 2026-10-24): ha a forrás feje még a régi, a régi bájtok NEM kerülnek az új oid kulcsa alá', async () => {
  // a burkolt tár a SAJÁT (régi) fejéből olvas, a cache feje már az új — a `store-git` 2 mp-es fej-cache-e
  let forrasFej = 'A';
  const tartalom: Record<string, string> = { A: 'régi', B: 'új' };
  const inner: ContentStore = {
    async head() { return { oid: forrasFej }; },
    async read() { return { bytes: enc(tartalom[forrasFej]), version: { oid: forrasFej } }; },
    async list(p) { return [`${p}${forrasFej}.json`]; },
    async commit() { throw new Error('nem kell'); },
  };
  const { l2, entries } = jsonL2();
  // a cache feje már B (egy másik példány tette az L2-be)
  entries.set(`${CACHE_PREFIX}head`, JSON.stringify({ oid: 'B' }));
  const t = createCachedStore(inner, { l2 });
  const d = await t.store.read('x.json');
  assert.equal(new TextDecoder().decode(d!.bytes), 'régi', 'a hívó megkapja, amit a forrás adott');
  assert.ok(!entries.has(`${CACHE_PREFIX}doc:B:x.json`), 'de a B kulcs alá NEM került');
  assert.deepEqual(await t.store.list('lapok/'), ['lapok/A.json']);
  assert.ok(!entries.has(`${CACHE_PREFIX}list:B:lapok/`));
  // amikor a forrás is B-n áll, a bejegyzés létrejön, és az új bájtokat viszi
  forrasFej = 'B';
  const d2 = await createCachedStore(inner, { l2 }).store.read('x.json');
  assert.equal(new TextDecoder().decode(d2!.bytes), 'új');
  assert.ok(entries.has(`${CACHE_PREFIX}doc:B:x.json`));
});

// Measured 2026-11-29 on a tenant's Vercel build: the prerender of `/llms.txt` got `undefined` from the shared data
// cache and failed on `.oid`; the rebuild of the same commit was green. A bad entry costs a direct read, never the build.
test('L2-BAD-ENTRY: a head or list entry that is not one is dropped and the source is read directly', async () => {
  const inner = countingStore('oid-7');
  const { l2, entries } = mapL2();
  const { store } = createCachedStore(inner.store, { l2, headTtlSeconds: 60, prefix: 't:' });
  entries.set('t:head', undefined);
  assert.deepEqual(await store.head(), { oid: 'oid-7' });
  entries.set('t:list:oid-7:pages/', { nem: 'lista' });
  assert.deepEqual(await store.list('pages/'), ['pages/a.json']);
  assert.equal(entries.has('t:list:oid-7:pages/'), false, 'the bad list entry is not dropped from the cache');
});

test('invalidateHead during an in-flight head read: the older answer is returned but not kept', async () => {
  let release: (() => void) | null = null;
  let oid = 'oid-old';
  let calls = 0;
  const store: ContentStore = {
    async head(): Promise<ContentVersion> {
      calls += 1;
      const answer = oid; // the answer is fixed when the request leaves, as a GitHub round trip would
      if (calls === 1) await new Promise<void>((resolve) => (release = resolve));
      return { oid: answer };
    },
    async read() { return null; },
    async list() { return []; },
    async commit() { return { oid }; },
  };
  const cached = createCachedStore(store, { l2: L2_OFF });
  const inFlight = cached.store.head(); // starts before the push
  oid = 'oid-new'; // the push lands
  cached.invalidateHead(); // the webhook
  release!();
  assert.equal((await inFlight).oid, 'oid-old');
  assert.equal((await cached.store.head()).oid, 'oid-new', 'the stale answer must not have been cached over the drop');
});
