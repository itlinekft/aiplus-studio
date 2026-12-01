import assert from 'node:assert/strict';
import { test } from 'node:test';

import { PLUGIN_VERZIO_UT, pluginVerzio, pluginVerzioValasz } from './plugin-verzio.ts';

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
  assert.match(d, /Customize › Plugins › Add plugin › Upload plugin/);
  assert.doesNotMatch(d, /naponta/);
  assert.match(d, /lépj ki a Claude Desktopból teljesen, és indítsd újra/);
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
