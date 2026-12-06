import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { PLUGIN_VERZIO_UT, pluginVerzio, pluginVerzioValasz } from './plugin-verzio.ts';
import { SHARED_PLUGIN_MIN } from './tenant-kit.ts';

// SELFTEST — `tenant-plugin-marketplace` 3.2.

const tar = (tartalom: string | null) => ({
  read: async (p: string) => {
    assert.equal(p, PLUGIN_VERZIO_UT);
    return tartalom === null ? null : { bytes: new TextEncoder().encode(tartalom), version: { sha: 'x' } } as never;
  },
});

test('PV-01 a tár verziója és a két frissítési út', async () => {
  const v = await pluginVerzio(tar('{"verzio":"0.1.3","frissitve":"2026-10-23T18:00:00.000Z"}'));
  assert.deepEqual(v, { verzio: '0.1.3', frissitve: '2026-10-23T18:00:00.000Z' });
  const val = pluginVerzioValasz(v);
  assert.equal(val.ok, true);
  assert.match(JSON.stringify(val), /Check for updates/);
  // 5.3 mérése: az Update a plugin oldalán van, és a Desktop .in_use-figyelmeztetésére „Update anyway" a válasz
  assert.match(JSON.stringify(val), /a plugin oldalán Update/);
  assert.match(JSON.stringify(val), /Update anyway/);
  assert.match(JSON.stringify(val), /claude plugin update/);
  // D7 (2026-10-24): Chat/Cowork only sees an uploaded plugin, so its walk is the ZIP upload + Replace
  const d = (val as { frissites: { desktop: string } }).frissites.desktop;
  assert.match(d, /^Chat és Cowork módban: előbb futtasd újra a telepítőt/);
  // D9 (2026-10-25): nothing refreshes the ZIP in the background, and an upload loads only after a restart
  assert.match(d, /nyisd meg a Plugins oldalt: a Microsoft Store-ból telepített Windows alkalmazásban a bal oldali sávban Customize › Plugins, a többi buildben Settings › Plugins\. Ott Add › Upload plugin/);
  assert.match(d, /Customize › Plugins.*Settings › Plugins/); // both builds' routes, the Windows Store build named
  assert.doesNotMatch(d, /naponta/);
  assert.match(d, /lépj ki teljesen a Claude Desktopból, és indítsd újra\. Windowson a bal felső ≡ gombbal nyitott menüben File › Exit, Macen Claude › Quit\. ⚠ Az ablak bezárása ehhez nem elég/);
  assert.match(d, /Replace existing plugin\?” kérdésre Replace/);
  assert.match(d, /%LOCALAPPDATA%\\aiplus\\aiplus-studio/);
  assert.match(d, /Code módban: .*Check for updates/);
});

test('PV-02 nincs fájl ⇒ no_plugin_repo, a kiút megnevezve; hibás alak ⇒ DOB (nem „nincs")', async () => {
  const val = pluginVerzioValasz(await pluginVerzio(tar(null)));
  assert.deepEqual([val.ok, (val as { error: string }).error], [false, 'no_plugin_repo']);
  await assert.rejects(pluginVerzio(tar('{"verzio":"legujabb"}')), /X\.Y\.Z/);
});

test('PV-EN plugin version response speaks EN when lang is "en" (studio-i18n-en 5.1)', async () => {
  const HU_ACCENT = /[áéíóöőúüűÁÉÍÓÖŐÚÜŰ]/;
  const val = pluginVerzioValasz(null, 'en');
  assert.equal(val.ok, false);
  assert.doesNotMatch((val as { message: string }).message, HU_ACCENT, 'noRepoMessage not EN');
});

// `shared-studio-plugin` 6.3 — `plugin_verzio` reads `path` before its semver check.
test('PV-SH-01 a shared marker answers the pinned generic version with every old field, path and min', async () => {
  const v = await pluginVerzio(tar('{"verzio":"0.0.0","frissitve":"2026-12-03T10:00:00.000Z","path":"shared"}'));
  const val = pluginVerzioValasz(v) as Record<string, unknown> & { frissites: Record<string, string> };
  const pin = JSON.parse(readFileSync(new URL('./shared-plugin-pin.json', import.meta.url), 'utf8')) as { version: string; released?: string };
  assert.equal(val.ok, true);
  assert.equal(val.verzio, pin.version);
  // C5 rule 10: the pin carries the release time, and the answer shows the version with its date and hour
  assert.match(String(pin.released), /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/);
  assert.equal(val.released, pin.released);
  assert.equal(val.stamp, `v${pin.version} · ${pin.released}`);
  assert.equal(val.frissitve, '2026-12-03T10:00:00.000Z');
  assert.equal(val.path, 'shared');
  assert.equal(val.min, SHARED_PLUGIN_MIN);
  assert.deepEqual(Object.keys(val.frissites).sort(), ['claudeCode', 'desktop', 'hibaEseten']);
  for (const k of ['claudeCode', 'desktop', 'hibaEseten']) assert.ok(val.frissites[k]!.length > 20, k);
  assert.match(val.frissites.desktop!, /AI\+ marketplace/);
  assert.match(val.frissites.desktop!, /Add from a repository/);
  assert.match(val.frissites.desktop!, /aiplus-studio/);
  // the old per-tenant update skill compares X.Y.Z: the pin is above every per-tenant version
  assert.ok(Number(String(val.verzio).split('.')[0]) >= 1);
});

test('PV-SH-02 the path is read before the semver check: a shared marker with no usable verzio still answers', async () => {
  const v = await pluginVerzio(tar('{"path":"shared"}'));
  assert.equal((pluginVerzioValasz(v) as { ok: boolean; path?: string }).path, 'shared');
});

test('PV-SH-03 a per-tenant or path-less marker answers as today; a bad verzio still throws', async () => {
  for (const raw of ['{"verzio":"0.1.3","frissitve":null}', '{"verzio":"0.1.3","path":"per-tenant"}']) {
    const val = pluginVerzioValasz(await pluginVerzio(tar(raw))) as Record<string, unknown>;
    assert.equal(val.path, undefined);
    assert.equal(val.min, undefined);
    assert.equal(val.verzio, '0.1.3');
  }
  await assert.rejects(pluginVerzio(tar('{"verzio":"x","path":"per-tenant"}')), /X\.Y\.Z/);
});

test('PV-SH-04 the shared answer speaks EN when asked', async () => {
  const val = pluginVerzioValasz(await pluginVerzio(tar('{"verzio":"0.0.0","path":"shared"}')), 'en') as { frissites: { desktop: string } };
  assert.match(val.frissites.desktop, /Your Studio is moving/);
});
