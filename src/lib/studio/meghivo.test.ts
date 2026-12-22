import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { readFileSync } from 'node:fs';
import { mock, test } from 'node:test';

import { parseEditorsDoc, serializeEditorsDoc, type EditorStore } from './editors/store.ts';
import { MEGHIVO_FEJLECEK, isStudioMeghivoPath } from './gate.ts';
import { createThrottle } from './login-throttle.ts';
import {
  MEGHIVO_HIBAK,
  azonosHash,
  meghivoHash,
  meghivoHibaKod,
  meghivotBevalt,
  meghivotKeres,
  type MeghivoDeps,
} from './meghivo.ts';
import { meghivoActionValasz } from './meghivo-hiba.ts';
import { verifyPassword } from './password.ts';
import type { Editor } from './types.ts';

// SELFTEST — `hosted-tenants` D20, 6.4b: a meghívó beváltása.

const MOST = new Date('2026-10-05T12:00:00.000Z');
const HOLNAP = '2026-10-06T12:00:00.000Z';
const TEGNAP = '2026-10-04T12:00:00.000Z';
const JO_JELSZO = 'hosszu-es-eros-jelszo-77';

/** Úgy, ahogy a felállító veri: 32 bájt base64url. */
const ujToken = () => crypto.randomBytes(32).toString('base64url');

const ed = (over: Partial<Editor>): Editor => ({
  id: 'admin',
  kind: 'human',
  email: 'admin@pelda.hu',
  displayName: 'Első Admin',
  role: 'admin',
  status: 'invited',
  tokenVersion: 1,
  secrets: [],
  ...over,
});

/**
 * Memóriabeli szerkesztő-tár: az állapot BÁJTKÉNT él, a betöltő és a szerializáló útján — így a
 * teszt azt méri, ami a tárba ténylegesen kerülne. `kozbeIr`: az első commit ELŐTT egy „másik
 * kérés" ír (ütközés), és a `mutate` friss olvasással újrafut — ahogy a valódi CAS-os tár.
 */
function memTar(kezdo: readonly Editor[], kozbeIr?: (l: readonly Editor[]) => readonly Editor[]) {
  let bytes = serializeEditorsDoc({ schema: 1, editors: kezdo });
  let irasok = 0;
  let kozbe = kozbeIr;
  const list = async () => parseEditorsDoc(bytes).editors;
  const store: EditorStore = {
    list,
    async get(id) {
      return (await list()).find((e) => e.id === id) ?? null;
    },
    async mutate(_message, fn) {
      for (let i = 0; i < 3; i += 1) {
        const uj = fn(await list());
        if (kozbe !== undefined) {
          bytes = serializeEditorsDoc({ schema: 1, editors: kozbe(await list()) });
          kozbe = undefined;
          continue;
        }
        bytes = serializeEditorsDoc({ schema: 1, editors: uj });
        irasok += 1;
        return { oid: `c${irasok}` };
      }
      throw new Error('ütközés');
    },
  };
  return { store, irasok: () => irasok, rekord: async (id = 'admin') => (await list()).find((e) => e.id === id) };
}

const deps = (store: EditorStore, over: Partial<MeghivoDeps> = {}): MeghivoDeps => ({
  editors: store,
  throttle: createThrottle({ mode: 'off', limit: 1, windowSeconds: 1 }),
  now: () => MOST,
  ...over,
});

const meghivott = (token: string, over: Partial<Editor> = {}) =>
  ed({ invite: { hash: meghivoHash(token), expiresAt: HOLNAP }, ...over });

test('a hash a felállítóéval azonos: sha256(token) hex', () => {
  const t = ujToken();
  assert.equal(meghivoHash(t), crypto.createHash('sha256').update(t).digest('hex'));
  assert.match(meghivoHash(t), /^[0-9a-f]{64}$/);
});

test('⚠ MH-allando-ido: a hash-összevetés a crypto.timingSafeEqual-on megy, egyenlő hosszú puffereken', (t) => {
  const kem = mock.method(crypto, 'timingSafeEqual');
  t.after(() => kem.mock.restore());
  const token = ujToken();
  const r = meghivotKeres([ed({ id: 'masik', invite: { hash: 'b'.repeat(64), expiresAt: HOLNAP } }), meghivott(token)], token, MOST);
  assert.equal(r.ok, true);
  assert.ok(kem.mock.callCount() >= 2, 'MINDEN meghívón végigmegy, korai kilépés nélkül');
  for (const c of kem.mock.calls) {
    const [a, b] = c.arguments as [Buffer, Buffer];
    assert.equal(a.length, 32);
    assert.equal(b.length, 32);
  }
  // Eltérő hossz: nem dob, hamis.
  assert.equal(azonosHash('ab', 'a'.repeat(64)), false);
});

test('MH-ervenyes: helyes hash + nem lejárt + invited ⇒ a szerkesztő (a lap űrlapot ad)', () => {
  const token = ujToken();
  const r = meghivotKeres([ed({ id: 'mas' }), meghivott(token)], token, MOST);
  assert.equal(r.ok, true);
  if (r.ok) assert.equal(r.editor.id, 'admin');
});

// ⭐ A MUTÁCIÓ (1) ITT ÉL: a lejárat-próba kihagyásával ez bukik.
test('MH-lejarat: a lejárt meghívó elutasítva — a lapon és a beváltásnál is', async () => {
  const token = ujToken();
  const lejart = meghivott(token, { invite: { hash: meghivoHash(token), expiresAt: TEGNAP } });
  const k = meghivotKeres([lejart], token, MOST);
  assert.equal(k.ok, false);
  const t = memTar([lejart]);
  const r = await meghivotBevalt({ token, jelszo: JO_JELSZO, jelszoUjra: JO_JELSZO }, deps(t.store));
  assert.equal(r.ok, false);
  if (!r.ok) assert.equal(r.hiba, 'ervenytelen');
  assert.equal(t.irasok(), 0);
  // ⚠ A lejárat PONTJA is lejárt (≤).
  const pont = meghivott(token, { invite: { hash: meghivoHash(token), expiresAt: MOST.toISOString() } });
  assert.equal(meghivotKeres([pont], token, MOST).ok, false);
});

test('⚠⚠ MH-egy-valasz: ismeretlen / lejárt / felhasznált / rossz állapot / hibás alak / hiányzó ⇒ UGYANAZ a kód, csak a napló más', async () => {
  const token = ujToken();
  const esetek: { nev: string; lista: Editor[]; token: unknown; naplo: RegExp }[] = [
    { nev: 'ismeretlen', lista: [meghivott(token)], token: ujToken(), naplo: /unknown token/ },
    {
      nev: 'lejárt',
      lista: [meghivott(token, { invite: { hash: meghivoHash(token), expiresAt: TEGNAP } })],
      token,
      naplo: /expired/,
    },
    { nev: 'felhasznált', lista: [ed({ status: 'active' })], token, naplo: /unknown token/ },
    { nev: 'aktív, maradék meghívóval', lista: [meghivott(token, { status: 'active' })], token, naplo: /status is active/ },
    { nev: 'visszavont', lista: [meghivott(token, { status: 'revoked' })], token, naplo: /status is revoked/ },
    { nev: 'rövid', lista: [meghivott(token)], token: token.slice(1), naplo: /malformed token/ },
    { nev: 'idegen karakter', lista: [meghivott(token)], token: `${token.slice(1)}=`, naplo: /malformed token/ },
    { nev: 'hiányzó', lista: [meghivott(token)], token: undefined, naplo: /malformed token/ },
    { nev: 'tömb', lista: [meghivott(token)], token: [token], naplo: /malformed token/ },
  ];
  const kodok = new Set<string>();
  for (const e of esetek) {
    assert.equal(meghivotKeres(e.lista, e.token, MOST).ok, false, e.nev);
    const t = memTar(e.lista);
    const r = await meghivotBevalt({ token: e.token, jelszo: JO_JELSZO, jelszoUjra: JO_JELSZO }, deps(t.store));
    assert.equal(r.ok, false, e.nev);
    if (r.ok) continue;
    assert.match(r.naplo, e.naplo, e.nev);
    assert.ok(!r.naplo.includes(String(e.token)) || e.token === undefined, `${e.nev}: a token nem kerül a naplóba`);
    assert.ok(!r.naplo.includes(meghivoHash(token)), `${e.nev}: a hash nem kerül a naplóba`);
    assert.equal(t.irasok(), 0, e.nev);
    kodok.add(r.hiba);
  }
  assert.deepEqual([...kodok], ['ervenytelen']);
  // `studio-i18n-en` 2.2: the closed set maps to catalogue keys, not sentences; the sentence is
  // `studio.invite.error.ervenytelen`, resolved by the page / the form in the UI language.
  assert.equal(meghivoHibaKod('ervenytelen'), 'studio.invite.error.ervenytelen');
  assert.equal(meghivoHibaKod('toString'), undefined);
  assert.equal(meghivoHibaKod('__proto__'), undefined);
  assert.equal(meghivoHibaKod('mcp.instructions'), undefined);
  for (const k of Object.keys(MEGHIVO_HIBAK)) assert.match(String(meghivoHibaKod(k)), /^studio\.invite\.error\./);
});

test('MH-siker: active + invite törölve + jelszó + léptetett tokenVersion, EGY írásban, és munkamenet', async () => {
  const token = ujToken();
  const t = memTar([meghivott(token), ed({ id: 'mas', email: 'mas@pelda.hu', status: 'active' })]);
  const r = await meghivotBevalt({ token, jelszo: JO_JELSZO, jelszoUjra: JO_JELSZO }, deps(t.store));
  assert.equal(r.ok, true);
  assert.equal(t.irasok(), 1);
  const e = await t.rekord();
  assert.ok(e);
  assert.equal(e.status, 'active');
  assert.equal('invite' in e, false);
  assert.equal(e.tokenVersion, 2);
  assert.equal(e.passwordSetAt, MOST.toISOString());
  assert.ok(e.passwordHash && (await verifyPassword(JO_JELSZO, e.passwordHash)));
  assert.equal((await t.rekord('mas'))?.status, 'active', 'más rekordhoz nem nyúl');
  if (r.ok) {
    assert.deepEqual(r.claims, {
      purpose: 'session',
      editorId: 'admin',
      tokenVersion: 2,
      // studio-session-sliding-renewal 1.3: an accepted invitation is a sign-in, so `authAt` is now; with no
      // `sessionLifetimeSeconds` in the deps the lifetime is 43200 s.
      authAt: Math.floor(MOST.getTime() / 1000),
      expiresAt: Math.floor(MOST.getTime() / 1000) + 12 * 60 * 60,
    });
  }
});

test('MH-lifetime: the configured session lifetime is the new session\'s, with authAt = now', async () => {
  const token = ujToken();
  const t = memTar([meghivott(token)]);
  const r = await meghivotBevalt({ token, jelszo: JO_JELSZO, jelszoUjra: JO_JELSZO }, deps(t.store, { sessionLifetimeSeconds: 600 }));
  assert.equal(r.ok, true);
  if (r.ok) {
    const now = Math.floor(MOST.getTime() / 1000);
    assert.equal(r.claims.authAt, now);
    assert.equal(r.claims.expiresAt, now + 600);
  }
});

// ⭐ A MUTÁCIÓ (2) ITT ÉL: ha a siker nem törli az `invite`-ot, ez bukik.
test('MH-egyszer: a meghívó egyszer használható — siker után nincs invite, a második beváltás általános kudarc', async () => {
  const token = ujToken();
  const t = memTar([meghivott(token)]);
  const elso = await meghivotBevalt({ token, jelszo: JO_JELSZO, jelszoUjra: JO_JELSZO }, deps(t.store));
  assert.equal(elso.ok, true);
  assert.equal((await t.rekord())?.invite, undefined, 'a felhasznált meghívó TÖRLŐDIK');
  const masodik = await meghivotBevalt({ token, jelszo: `${JO_JELSZO}x`, jelszoUjra: `${JO_JELSZO}x` }, deps(t.store));
  assert.equal(masodik.ok, false);
  if (!masodik.ok) assert.equal(masodik.hiba, 'ervenytelen');
  assert.equal(t.irasok(), 1);
  assert.equal(meghivotKeres(await t.store.list(), token, MOST).ok, false, 'a lap sem ad űrlapot');
});

test('MH-utkozes: ha a meghívót írás közben más beváltotta, az újrafutó átalakító általános kudarcot ad', async () => {
  const token = ujToken();
  const t = memTar([meghivott(token)], (l) =>
    l.map((e) => {
      const { invite: _i, ...tobbi } = e;
      void _i;
      return { ...tobbi, status: 'active' as const, passwordHash: 'scrypt$1$1$1$YQ==$YQ==' };
    }),
  );
  const r = await meghivotBevalt({ token, jelszo: JO_JELSZO, jelszoUjra: JO_JELSZO }, deps(t.store));
  assert.equal(r.ok, false);
  if (!r.ok) {
    assert.equal(r.hiba, 'ervenytelen');
    assert.match(r.naplo, /while writing/);
  }
  assert.equal((await t.rekord())?.passwordHash, 'scrypt$1$1$1$YQ==$YQ==', 'a másik beváltás jelszava marad');
});

test('MH-szabaly: a jelszó-szabály sértése NEM ír, és a meghívó ÉRINTETLEN marad', async () => {
  const token = ujToken();
  const t = memTar([meghivott(token)]);
  const esetek: [string, string, string][] = [
    ['rovid', 'rovid', 'gyenge-jelszo'],
    ['admin@pelda.hu-jelszava', 'admin@pelda.hu-jelszava', 'gyenge-jelszo'],
    ['aaaaaaaaaaaaaaaa', 'aaaaaaaaaaaaaaaa', 'gyenge-jelszo'],
    [JO_JELSZO, `${JO_JELSZO}!`, 'nem-egyezik'],
    ['', '', 'hianyzo-mezo'],
  ];
  for (const [jelszo, jelszoUjra, kod] of esetek) {
    const r = await meghivotBevalt({ token, jelszo, jelszoUjra }, deps(t.store));
    assert.equal(r.ok, false, jelszo);
    if (!r.ok) assert.equal(r.hiba, kod, jelszo);
  }
  assert.equal(t.irasok(), 0);
  const e = await t.rekord();
  assert.equal(e?.status, 'invited');
  assert.deepEqual(e?.invite, { hash: meghivoHash(token), expiresAt: HOLNAP });
  // …és utána egy jó jelszóval még beváltható.
  assert.equal((await meghivotBevalt({ token, jelszo: JO_JELSZO, jelszoUjra: JO_JELSZO }, deps(t.store))).ok, true);
});

test('MH-fek: a közös fék meghívónként fog — ismeretlen tokenre nem fogy', async () => {
  const token = ujToken();
  const t = memTar([meghivott(token)]);
  const d = deps(t.store, { throttle: createThrottle({ mode: 'memory', limit: 1, windowSeconds: 300 }) });
  for (let i = 0; i < 3; i += 1) {
    await meghivotBevalt({ token: ujToken(), jelszo: JO_JELSZO, jelszoUjra: JO_JELSZO }, d);
  }
  const elso = await meghivotBevalt({ token, jelszo: 'rovid', jelszoUjra: 'rovid' }, d);
  assert.equal(!elso.ok && elso.hiba, 'gyenge-jelszo');
  const masodik = await meghivotBevalt({ token, jelszo: JO_JELSZO, jelszoUjra: JO_JELSZO }, d);
  assert.equal(!masodik.ok && masodik.hiba, 'tul-sok');
  assert.equal(t.irasok(), 0);
});

// ⭐ A MUTÁCIÓ (6) ITT ÉL: ha a POST-hiba újra tokenes átirányítás lesz, ez bukik.
test('MH-post-url: a POST egyetlen hibája sem irányít át, és a válaszban sehol nincs token', async () => {
  const token = ujToken();
  const esetek: [Editor[], unknown, string, string][] = [
    [[meghivott(token)], token, 'rovid', 'rovid'],
    [[meghivott(token)], token, JO_JELSZO, `${JO_JELSZO}!`],
    [[meghivott(token)], token, '', ''],
    [[meghivott(token)], ujToken(), JO_JELSZO, JO_JELSZO],
    [[meghivott(token, { status: 'active' })], token, JO_JELSZO, JO_JELSZO],
  ];
  const kodok = new Set<string>();
  for (const [lista, tk, jelszo, jelszoUjra] of esetek) {
    const r = await meghivotBevalt({ token: tk, jelszo, jelszoUjra }, deps(memTar(lista).store));
    assert.equal(r.ok, false);
    if (r.ok) continue;
    const v = meghivoActionValasz(r);
    assert.equal(v.kind, 'allapot', `${r.hiba}: hiba után NINCS átirányítás`);
    assert.ok(!JSON.stringify(v).includes(String(tk)), `${r.hiba}: a válaszban nincs token`);
    kodok.add(r.hiba);
  }
  assert.deepEqual([...kodok].sort(), ['ervenytelen', 'gyenge-jelszo', 'hianyzo-mezo', 'nem-egyezik']);
  // A fék-ág is állapot.
  assert.equal(meghivoActionValasz({ ok: false, hiba: 'tul-sok' }).kind, 'allapot');
  // A siker egyetlen átirányítása token nélküli, rögzített cél.
  assert.deepEqual(meghivoActionValasz({ ok: true }), { kind: 'redirect', to: '/studio/' });

  // ⚠ És az action nem kerülheti meg a döntést: a kódjában (kommentek nélkül) EGYETLEN
  // átirányítás van, a `meghivoActionValasz` céljára, és tokenből URL nem épül.
  const kod = readFileSync(new URL('../../app/[locale]/(studio)/studio/meghivo/actions.ts', import.meta.url), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:])\/\/.*$/gm, '$1');
  assert.deepEqual(kod.match(/\bredirect\s*\([^)]*\)/g), ['redirect(valasz.to)'], 'az action egyetlen átirányítása a siker célja');
  assert.doesNotMatch(kod, /URLSearchParams|[?&]token=/, 'az action URL-t nem épít a tokenből');
});

test('a hibakód csak a halmaz SAJÁT kulcsa lehet', () => {
  assert.equal(meghivoHibaKod('toString'), undefined);
  assert.equal(meghivoHibaKod('<script>'), undefined);
  for (const k of Object.keys(MEGHIVO_HIBAK)) assert.equal(typeof meghivoHibaKod(k), 'string');
});

test('MH-fejlec: a meghívó-út (locale-prefixszel is) no-referrer + no-store fejlécet kap, más Studio-út nem', () => {
  assert.equal(MEGHIVO_FEJLECEK['Referrer-Policy'], 'no-referrer');
  assert.equal(MEGHIVO_FEJLECEK['Cache-Control'], 'no-store');
  assert.equal(isStudioMeghivoPath('/studio/meghivo/'), true);
  assert.equal(isStudioMeghivoPath('/studio/meghivo'), true);
  assert.equal(isStudioMeghivoPath('/hu/studio/meghivo/'), true);
  assert.equal(isStudioMeghivoPath('/studio/belepes/'), false);
  assert.equal(isStudioMeghivoPath('/meghivo/'), false);
});
