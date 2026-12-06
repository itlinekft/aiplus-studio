import assert from 'node:assert/strict';
import { test } from 'node:test';

import { servicesFromText, servicesKeepingEnglish, servicesToText } from './ceg-services.ts';

test('the saved list survives the two text boxes unchanged', () => {
  const list = [{ hu: 'Pörkölés', en: 'Roasting' }, { hu: 'Tanfolyam' }, { hu: 'Bolt', en: 'Shop' }];
  const t = servicesToText(list);
  assert.deepEqual(servicesFromText(t.hu, t.en), list);
});

test('blank lines are dropped with their pair; an empty box removes the list', () => {
  assert.deepEqual(servicesFromText(' Pörkölés \n\nBolt\n', 'Roasting\nstray\nShop'), [{ hu: 'Pörkölés', en: 'Roasting' }, { hu: 'Bolt', en: 'Shop' }]);
  assert.equal(servicesFromText('  \n', 'Roasting'), null);
  assert.deepEqual(servicesToText(undefined), { hu: '', en: '' });
});

test('without an English box, a stored English name follows its line by text', () => {
  const before = [{ hu: 'Pörkölés', en: 'Roasting' }, { hu: 'Tanfolyam', en: 'Course' }];
  assert.deepEqual(servicesKeepingEnglish('Tanfolyam\nBolt', before), [{ hu: 'Tanfolyam', en: 'Course' }, { hu: 'Bolt' }]);
  assert.equal(servicesKeepingEnglish('', before), null);
});
