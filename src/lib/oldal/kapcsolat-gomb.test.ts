import { test } from 'node:test';
import assert from 'node:assert/strict';
import { contactButtonRepeatsMenu } from './kapcsolat-cel.ts';

test('CB-01 a menu entry on the contact page makes the catalogue button a duplicate', () => {
  const menu = [{ href: '/szolgaltatasok/', label: 'Szolgáltatások' }, { href: '/kapcsolat/', label: 'Kapcsolat' }];
  assert.equal(contactButtonRepeatsMenu(menu, '/kapcsolat/'), true);
  assert.equal(contactButtonRepeatsMenu(menu, '/kapcsolat'), true, 'a trailing slash does not hide it');
  assert.equal(contactButtonRepeatsMenu([{ href: '/en/contact/', label: 'Contact' }], '/en/contact'), true);
});

test('CB-02 the button stays when nothing in the menu points at its target, or when there is no button', () => {
  assert.equal(contactButtonRepeatsMenu([{ href: '/szolgaltatasok/', label: 'Szolgáltatások' }], '/kapcsolat/'), false);
  assert.equal(contactButtonRepeatsMenu([{ label: 'Rólunk' }], '/kapcsolat/'), false, 'a parent without a page');
  assert.equal(contactButtonRepeatsMenu([{ href: '/kapcsolat/', label: 'Kapcsolat' }], null), false);
  assert.equal(contactButtonRepeatsMenu([{ href: '/', label: 'Főoldal' }], '/#kapcsolat'), false, 'home is not the section');
  assert.equal(contactButtonRepeatsMenu([{ href: '/#kapcsolat', label: 'Kapcsolat' }], '/#kapcsolat'), true);
});

test('CB-03 a design label of its own keeps the button; the same label does not', () => {
  const menu = [{ href: '/kapcsolat/', label: 'Kapcsolat' }];
  assert.equal(contactButtonRepeatsMenu(menu, '/kapcsolat/', 'Kérj ajánlatot'), false);
  assert.equal(contactButtonRepeatsMenu(menu, '/kapcsolat/', ' kapcsolat '), true);
});
