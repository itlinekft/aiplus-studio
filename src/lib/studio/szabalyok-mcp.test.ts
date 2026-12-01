import assert from 'node:assert/strict';
import { test } from 'node:test';

import { hangOsszefuz, szabalyokValasz } from './szabalyok-mcp.ts';
import type { IranymutatasTabla } from '../tartalmi-iranymutatas.ts';

const URES_TABLA: IranymutatasTabla = { blokkok: {}, sablonFeluliras: {} };

test('SZB-EN szabalyok responses speak EN when lang is "en" (studio-i18n-en 5.1)', () => {
  const HU_ACCENT = /[áéíóöőúüűÁÉÍÓÖŐÚÜŰ]/;

  const hang = hangOsszefuz(undefined, { irany: null, marka: null }, 'en');
  assert.doesNotMatch(String(hang.sorrend), HU_ACCENT, 'sorrend not EN');

  const valasz = szabalyokValasz(undefined, URES_TABLA, undefined, { irany: null, marka: null }, 'en');
  assert.doesNotMatch(String(valasz.note), HU_ACCENT, 'note not EN');
  assert.doesNotMatch(String(valasz.rulesNote), HU_ACCENT, 'rulesNote not EN');
});
