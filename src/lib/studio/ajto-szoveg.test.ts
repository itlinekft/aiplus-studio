import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { resolveCopy } from '../copy-resolver.ts';
import { SUGO, telepitAjto } from './ajto.ts';
import { ajtoSzoveg } from './ajto-szoveg.ts';

const HU_ACCENT = /[áéíóöőúüűÁÉÍÓÖŐÚÜŰ]/;

function methodName(key: string): string {
  const p = key.indexOf('(');
  return p >= 0 ? key.slice(0, p) : key;
}


describe('DOOR-HELP: catalogue round-trip and coverage', () => {
  test('DOOR-HELP-001: resolveCopy hu equals SUGO value byte for byte', () => {
    for (const key of Object.keys(SUGO)) {
      const name = methodName(key);
      const catalogValue = resolveCopy(`mcp.door.help.${name}`, {}, 'hu');
      assert.equal(
        catalogValue,
        SUGO[key],
        `mcp.door.help.${name} hu mismatch:\n  catalog: ${catalogValue}\n  SUGO:    ${SUGO[key]}`,
      );
    }
  });

  test('DOOR-HELP-002: the help keeps the contract keys of SUGO exactly (the door answer shape does not change)', () => {
    assert.deepEqual(Object.keys(ajtoSzoveg('hu').sugo), Object.keys(SUGO));
    assert.deepEqual(Object.keys(ajtoSzoveg('both').sugo), Object.keys(SUGO));
    assert.deepEqual(ajtoSzoveg('hu').sugo, SUGO, 'under hu the help is SUGO byte for byte');
  });

  test('DOOR-HELP-003: both language concatenates hu then en with newline', () => {
    const szoveg = ajtoSzoveg('both');
    for (const key of Object.keys(SUGO)) {
      const name = methodName(key);
      const hu = resolveCopy(`mcp.door.help.${name}`, {}, 'hu');
      const en = resolveCopy(`mcp.door.help.${name}`, {}, 'en');
      assert.equal(szoveg.sugo[key], `${hu}\n${en}`, `${key}: both does not equal hu+LF+en`);
    }
  });

  test('DOOR-HELP-004: en language contains no Hungarian accented letters', () => {
    const szoveg = ajtoSzoveg('en');
    for (const key of Object.keys(SUGO)) {
      const val = szoveg.sugo[key] ?? '';
      assert.ok(val.length > 0, `${key}: empty`);
      assert.doesNotMatch(val, HU_ACCENT, `${key}: EN value contains Hungarian accent`);
    }
    for (const code of Object.keys(szoveg.eredmeny)) {
      const val = szoveg.eredmeny[code];
      assert.doesNotMatch(val, HU_ACCENT, `result.${code}: EN value contains Hungarian accent`);
    }
  });
});

describe('DOOR-HELP: telepitAjto szoveg parameter', () => {
  test('DOOR-HELP-005: telepitAjto without szoveg returns SUGO', () => {
    const win = {} as Window & { itStudio?: Window['itStudio'] };
    const le = telepitAjto(win);
    const result = win.itStudio!.sugo() as Record<string, string>;
    assert.ok(typeof result === 'object' && result !== null && !('ok' in result), 'sugo() should return a plain record');
    for (const key of Object.keys(SUGO)) {
      assert.equal(result[key], SUGO[key], `${key}: should match SUGO without szoveg`);
    }
    le();
  });

  test('DOOR-HELP-006: telepitAjto with szoveg returns passed sugo map', () => {
    const sugoMap = { ...SUGO, 'verzio()': 'TEST VERSION', 'allapot()': 'TEST STATE' } as Record<string, string>;
    const win = {} as Window & { itStudio?: Window['itStudio'] };
    const le = telepitAjto(win, { sugo: sugoMap, eredmeny: {} });
    const result = win.itStudio!.sugo() as Record<string, string>;
    assert.ok(typeof result === 'object' && result !== null && !('ok' in result), 'sugo() should return a plain record');
    assert.equal(result['verzio()'], 'TEST VERSION', 'verzio should come from passed szoveg');
    assert.equal(result['allapot()'], 'TEST STATE', 'allapot should come from passed szoveg');
    le();
  });
});
