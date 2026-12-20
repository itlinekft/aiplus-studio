import assert from 'node:assert/strict';
import { test } from 'node:test';

import { tombKulcsHibaUzenet } from './tomb-kulcsok.ts';

const doc = (items: unknown[]) => ({ blocks: [{ id: 'faq', type: 'x', props: { items } }] }) as never;

test('ARRAY-KEYS-EN: the publish refusal is English, and the Hungarian is pinned byte for byte', () => {
  const hibas = doc([{ q: 'a' }, { q: 'b' }]);
  const hu = tombKulcsHibaUzenet(hibas, 'proba', 'hu');
  assert.ok(hu);
  const sorok = hu.split('\n');
  assert.equal(sorok[0], 'A(z) /proba (hu) piszkozatában van olyan lista, amelynek egy eleme nem kapott saját azonosítót, ezért a lap nem közzétehető:');
  assert.match(sorok[1]!, /^• faq\.items\[0\]: nincs „.+”$|^• faq\.items\[0\]: nincs „.+"$/);
  assert.match(sorok.at(-1)!, /^Adj a piszkozatban minden ilyen elemnek a listán belül egyedi „.+” értéket, aztán kérj új tervet\.$|^Adj a piszkozatban minden ilyen elemnek a listán belül egyedi „.+" értéket, aztán kérj új tervet\.$/);
  const en = tombKulcsHibaUzenet(hibas, 'proba', 'hu', 'en')!;
  assert.match(en, /^The \/proba \(hu\) draft has a list where an item is missing its key, so the page cannot be published:\n• faq\.items\[0\]: missing “/);
  assert.match(en, /In the draft, give every such item a unique “.+” value within its list, then request a new plan\.$/);
  assert.doesNotMatch(en, /[áéíóöőúüűÁÉÍÓÖŐÚÜŰ]/);
  const sok = tombKulcsHibaUzenet(doc(Array.from({ length: 8 }, () => ({ q: 'x' }))), 'p', 'hu')!;
  assert.match(sok, /\n… és még 2\.\n/);
  assert.match(tombKulcsHibaUzenet(doc(Array.from({ length: 8 }, () => ({ q: 'x' }))), 'p', 'hu', 'en')!, /\n… and 2 more\.\n/);
});
