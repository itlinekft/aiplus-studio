import { test } from 'node:test';
import assert from 'node:assert/strict';
import { contactButtonRepeatsMenu, contactEntriesOnTop, isContactHref } from './kapcsolat-cel.ts';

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

test('CB-04 isContactHref: the contact page with any fragment, query or trailing slash, and the landing contact section', () => {
  for (const h of ['/kapcsolat', '/kapcsolat/', '/kapcsolat#lablec', '/kapcsolat/?x=1#urlap', '/#kapcsolat', '/#kapcsolat ']) {
    assert.equal(isContactHref(h), true, h);
  }
  for (const h of ['/kapcsolatok', '/rolunk#kapcsolat', '/', '/#lablec', '/szolgaltatasok/kapcsolat', 'https://x.example/kapcsolat']) {
    assert.equal(isContactHref(h), false, h);
  }
});

test('CB-05 contactEntriesOnTop names only top-level, linked entries on the contact target', () => {
  const entries = [
    { href: '/rolunk', label: 'Rólunk' },
    { href: '/kapcsolat#lablec', label: 'Elérhetőség' },
    { href: '/kapcsolat', label: 'Kapcsolat', parent: '/rolunk' },
    { href: '/#kapcsolat', label: 'Írj nekünk', planned: true },
    { label: 'Csoport' },
  ];
  assert.deepEqual(contactEntriesOnTop(entries).map((e) => e.label), ['Elérhetőség']);
});
