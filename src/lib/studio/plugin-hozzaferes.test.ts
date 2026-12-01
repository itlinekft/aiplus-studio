import assert from 'node:assert/strict';
import { test } from 'node:test';

import { UnauthenticatedError } from './api-auth.ts';
import { kapuHibaValasz } from './api-valasz.ts';
import { pluginGitEnv, pluginHozzaferes } from './plugin-hozzaferes.ts';
import type { Subject } from './types.ts';

// SELFTEST — `tenant-plugin-marketplace` 3.1: a deploy token csak bejelentkezett szerkesztőnek,
// no-store, és a naplóba soha.

const GIT = { url: 'https://git.example.invalid/csoport/minta-studio-plugin.git', felhasznalo: 'gitlab+deploy-token-7', token: 'titkos-deploy-token-ertek' };
const alany = { editor: { id: 'e1' }, origin: 'machine' } as unknown as Subject;
const kapuOk = async () => alany;
const kapuNem = async (): Promise<Subject> => {
  throw new UnauthenticatedError('nincs alany');
};
const kapuHiba = (err: unknown) => kapuHibaValasz(err, 'content.read');
const keres = () => new Request('https://studio.example/api/studio/plugin-hozzaferes/');

async function naplozva<T>(f: () => Promise<T>): Promise<{ eredmeny: T; naplo: string }> {
  const regi = [console.info, console.warn, console.error, console.log];
  const sorok: string[] = [];
  console.info = console.warn = console.error = console.log = (...a: unknown[]) => void sorok.push(a.map(String).join(' '));
  try {
    return { eredmeny: await f(), naplo: sorok.join('\n') };
  } finally {
    [console.info, console.warn, console.error, console.log] = regi;
  }
}

test('PH-01 bejelentkezett szerkesztő: url, username, token; no-store; a token nincs a naplóban', async () => {
  const { eredmeny: v, naplo } = await naplozva(() => pluginHozzaferes(keres(), { git: GIT, kapu: kapuOk, kapuHiba }));
  assert.equal(v.status, 200);
  assert.equal(v.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await v.json(), { url: GIT.url, username: GIT.felhasznalo, token: GIT.token });
  assert.ok(!naplo.includes(GIT.token), 'a token nincs a naplóban');
  assert.match(naplo, /kiadva machine:e1/);
});

test('PH-02 bejelentkezés nélkül 401 — és NEM derül ki, van-e repó (a beállítatlan Studio is 401)', async () => {
  for (const git of [GIT, null]) {
    const v = await pluginHozzaferes(keres(), { git, kapu: kapuNem, kapuHiba });
    assert.equal(v.status, 401);
    assert.ok(!(await v.text()).includes(GIT.token));
  }
});

test('PH-03 beállítatlan repó: 404, a kiút megnevezve', async () => {
  const v = await pluginHozzaferes(keres(), { git: null, kapu: kapuOk, kapuHiba });
  assert.equal(v.status, 404);
  assert.match((await v.json()).nextStep, /telepítőcsomag/);
});

test('PH-04 a három env csak együtt érvényes; üres vagy hiányzó darab ⇒ nincs repó', () => {
  const teljes = { STUDIO_PLUGIN_GIT_URL: GIT.url, STUDIO_PLUGIN_GIT_USERNAME: GIT.felhasznalo, STUDIO_PLUGIN_GIT_TOKEN: GIT.token };
  assert.deepEqual(pluginGitEnv(teljes), GIT);
  for (const k of Object.keys(teljes)) {
    assert.equal(pluginGitEnv({ ...teljes, [k]: undefined }), null, k);
    assert.equal(pluginGitEnv({ ...teljes, [k]: '  ' }), null, k);
  }
});
