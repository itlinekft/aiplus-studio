import assert from 'node:assert/strict';
import { test } from 'node:test';

import { BELEPES_HIBAK, belepesHibaKod } from './belepes-hiba.ts';
import type { EditorStore } from './editors/store.ts';
import { jelszavasBelepes } from './jelszavas-belepes.ts';
import { createThrottle } from './login-throttle.ts';
import type { LoginDeps } from './login.ts';
import { hashPassword } from './password.ts';
import type { Editor } from './types.ts';

// SELFTEST — `studio-password-login` 3.4, 3.5, 4.1.

const JELSZO = 'selftest-jelszo-hosszu';

const ed = (over: Partial<Editor>): Editor => ({
  id: 'x',
  kind: 'human',
  email: 'x@pelda.hu',
  displayName: 'X',
  role: 'szerkeszto',
  status: 'active',
  tokenVersion: 1,
  secrets: [],
  ...over,
});

async function deps(): Promise<{ deps: LoginDeps; olvasas: () => number }> {
  const hash = await hashPassword(JELSZO);
  const lista = [
    ed({ id: 'aktiv', email: 'aktiv@pelda.hu', passwordHash: hash }),
    ed({ id: 'visszavont', email: 'visszavont@pelda.hu', status: 'revoked', passwordHash: hash }),
    ed({ id: 'jelszo-nelkul', email: 'nincs@pelda.hu' }),
  ];
  let n = 0;
  const editors: EditorStore = {
    async list() {
      n += 1;
      return lista;
    },
    async get(id) {
      return lista.find((e) => e.id === id) ?? null;
    },
    async mutate() {
      throw new Error('nem ír');
    },
  };
  return {
    deps: {
      editors,
      // ⚠ Kikapcsolt fék: itt az OKOK egyformaságát mérjük, nem a féket (az a login-deps selftesté).
      throttle: createThrottle({ mode: 'off', limit: 0, windowSeconds: 0 }),
      sessionSecret: 's',
      publicOrigin: '',
      sendMagicLink: async () => {},
    },
    olvasas: () => n,
  };
}

// ⭐ A MUTÁCIÓ ITT ÉL (3.5): ha az ismeretlen cím külön kódot kap, ez az állítás bukik.
test('⚠⚠ 3.5 — a NÉGY elutasítási ok UGYANAZT a kódot adja, és csak a NAPLÓ különbözteti meg', async () => {
  const { deps: d } = await deps();
  const esetek = [
    // `studio-i18n-en` 2.2: the log line is English; the person still gets only the closed code.
    { email: 'ismeretlen@pelda.hu', jelszo: JELSZO, naplo: /unknown address/ },
    { email: 'visszavont@pelda.hu', jelszo: JELSZO, naplo: /status revoked/ },
    { email: 'nincs@pelda.hu', jelszo: JELSZO, naplo: /no password/ },
    { email: 'aktiv@pelda.hu', jelszo: 'rossz-jelszo-hosszu', naplo: /wrong password/ },
  ];
  const kodok = new Set<string>();
  for (const e of esetek) {
    const r = await jelszavasBelepes(e, d);
    assert.equal(r.ok, false, e.email);
    if (r.ok) continue;
    assert.match(r.naplo, e.naplo);
    kodok.add(r.hiba);
  }
  assert.deepEqual([...kodok], ['nincs-belepes']);
});

test('a jó jelszó munkamenet-állításokat ad, a cím kis/nagybetűjétől függetlenül', async () => {
  const { deps: d } = await deps();
  const r = await jelszavasBelepes({ email: ' AKTIV@pelda.hu ', jelszo: JELSZO }, d);
  assert.equal(r.ok, true);
  if (r.ok) {
    assert.equal(r.claims.editorId, 'aktiv');
    assert.equal(r.claims.purpose, 'session');
  }
});

test('⚠ a tár EGYSZER olvasódik — a hash és a keresés ugyanazt a pillanatképet látja', async () => {
  const { deps: d, olvasas } = await deps();
  await jelszavasBelepes({ email: 'aktiv@pelda.hu', jelszo: JELSZO }, d);
  assert.equal(olvasas(), 1);
});

test('hiányzó mezőre saját kód — ez nem árul el címet', async () => {
  const { deps: d } = await deps();
  const r = await jelszavasBelepes({ email: 'aktiv@pelda.hu', jelszo: '' }, d);
  assert.equal(r.ok ? null : r.hiba, 'hianyzo-mezo');
});

test('⚠ 3.4 — a lap CSAK a halmaz saját kulcsát fordítja; a prototípus és a szabad szöveg semmi', () => {
  for (const kod of Object.keys(BELEPES_HIBAK)) assert.match(String(belepesHibaKod(kod)), /^studio\.signIn\.error\./);
  for (const rossz of ['toString', 'constructor', '__proto__', '<script>alert(1)</script>', '', undefined, 42]) {
    assert.equal(belepesHibaKod(rossz), undefined, String(rossz));
  }
});

// ── 4.2 — a VÁLASZIDŐ sem különböztet ──────────────────────────────────────────
//
// ⚠ Nem „elvileg jó": MÉRJÜK. A kérdés nagyságrendi — scrypt-nyi idő (~tíz ms) kontra
// azonnali válasz (~tized ms) —, ezért a küszöb durva és stabil: a mediánok aránya legalább
// 0,1. Az ál-ellenőrzés nélkül ez az arány ~0,01 alá esik (mérve, l.
// `docs/knowledge/meresek/jelszavas-belepes-valaszido-2026-09-25.md`), tehát tízszeres a tartalék.
//
// ⚠ VÁLTOGATVA mérünk: körönként mindhárom eset egyszer. Egymás után mérve egy terhelési hullám
// csak az egyik esetet sújtotta (mérve 2026-10-30, a bérlő `npm run check`-jében, párhuzamos
// selftestek mellett: 6 futásból 1 bukott, 85,5 ms kontra 22,8 ms, arány 0,27 < 0,3).
async function mediánok(fns: readonly (() => Promise<unknown>)[], n: number): Promise<number[]> {
  const t: number[][] = fns.map(() => []);
  for (let i = 0; i < n; i += 1) {
    for (const [j, fn] of fns.entries()) {
      const s = performance.now();
      await fn();
      t[j]!.push(performance.now() - s);
    }
  }
  return t.map((x) => x.sort((a, b) => a - b)[Math.floor(n / 2)]!);
}

// ⭐ A MUTÁCIÓ ITT ÉL (4.2): az ál-ellenőrzés nélkül a nem létező cím azonnal válaszol.
test('⚠⚠ 4.2 — ismeretlen cím és létező cím rossz jelszóval: EGY nagyságrend', async () => {
  const { deps: d } = await deps();
  const [letezo, ismeretlen, jelszoNelkul] = (await mediánok(
    ['aktiv@pelda.hu', 'senki@pelda.hu', 'nincs@pelda.hu'].map((email) => () => jelszavasBelepes({ email, jelszo: 'rossz-jelszo-hosszu' }, d)),
    9,
  )) as [number, number, number];
  const arany = (a: number, b: number) => Math.min(a, b) / Math.max(a, b);
  assert.ok(
    arany(letezo, ismeretlen) >= 0.1,
    `IDŐ-ORACLE: létező ${letezo.toFixed(2)} ms, ismeretlen ${ismeretlen.toFixed(2)} ms`,
  );
  assert.ok(
    arany(letezo, jelszoNelkul) >= 0.1,
    `IDŐ-ORACLE: létező ${letezo.toFixed(2)} ms, jelszó nélküli ${jelszoNelkul.toFixed(2)} ms`,
  );
});
