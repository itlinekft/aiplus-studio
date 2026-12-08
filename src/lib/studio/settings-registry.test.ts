import assert from 'node:assert/strict';
import { test } from 'node:test';

import { FEATURES } from './feature-surface.ts';
import { COMPANY_PROFILES, NEXT_STEP_OFFERS_SETTING, SETTINGS, settingByKey } from './settings-registry.ts';
import { isGuideDocument, supplementPath } from './skill-supplements.ts';
import { STUDIO_TOOLS } from './tool-katalogus.ts';

// SELFTEST — `guided-next-step` task 1.1. Core files only: no tenant file is read, so the suite passes the same in a
// tenant tree.

test('SETTINGS-01 every setting is fully declared: a unique key, a closed value set, a default per company profile', () => {
  assert.ok(SETTINGS.length > 0, 'the registry is empty');
  assert.equal(new Set(SETTINGS.map((s) => s.key)).size, SETTINGS.length, 'a key is declared twice');
  for (const s of SETTINGS) {
    assert.match(s.key, /^[a-z]+(\.[a-z_]+)+$/, s.key);
    assert.equal(s.type, 'enum', s.key);
    assert.ok(s.values.length >= 2 && new Set(s.values).size === s.values.length, `${s.key}: values`);
    assert.deepEqual(Object.keys(s.defaults).sort(), [...COMPANY_PROFILES].sort(), `${s.key}: a default for each profile, and no other`);
    for (const p of COMPANY_PROFILES) assert.ok(s.values.includes(s.defaults[p]), `${s.key}: the ${p} default is not an allowed value`);
    assert.equal(settingByKey(s.key), s);
  }
  assert.equal(settingByKey('no.such_setting'), undefined);
});

test('SETTINGS-02 every setting belongs to a declared module that owns its document, its writer and its reader', () => {
  const tools = new Set(STUDIO_TOOLS.map((t) => t.name));
  for (const s of SETTINGS) {
    const feature = FEATURES.find((f) => f.id === s.module);
    assert.ok(feature, `${s.key}: module ${s.module} is not a declared feature`);
    assert.ok(feature.contentKeys.includes(s.storagePath), `${s.key}: ${s.storagePath} is not declared under ${s.module} in feature-surface.ts`);
    for (const tool of [s.writer, s.reader]) {
      assert.ok(tools.has(tool), `${s.key}: ${tool} is not a Studio tool`);
      assert.ok(feature.tools.includes(tool), `${s.key}: ${tool} is not a tool of ${s.module}`);
    }
    assert.notEqual(s.writer, s.reader, `${s.key}: one writer, and a reader that does not write`);
  }
});

test('SETTINGS-03 guide.next_step_offers: on or off, on for every profile, in the guide skill\'s supplement', () => {
  const s = settingByKey('guide.next_step_offers');
  assert.equal(s, NEXT_STEP_OFFERS_SETTING);
  assert.deepEqual(s, {
    module: 'core',
    key: 'guide.next_step_offers',
    type: 'enum',
    values: ['on', 'off'],
    defaults: { 'sole-trader': 'on', micro: 'on', small: 'on', medium: 'on' },
    storagePath: 'szabalyok/kiegeszitesek/site-guide.md',
    writer: 'studio_set_skill_supplement',
    reader: 'szabalyok',
  });
  // The writer takes the switch's document from this entry: the two cannot name different skills.
  assert.equal(s?.storagePath, supplementPath('site-guide'));
  assert.ok(isGuideDocument('site-guide'));
});
