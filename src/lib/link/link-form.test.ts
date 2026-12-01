import assert from 'node:assert/strict';
import { test } from 'node:test';

import { LINK_MAX, linkFajta, linkFormaHiba } from './link-form.ts';

// `link-target-edit` 2.1 — the page link form, on invented values.

const NY = ['hu', 'en'];

test('allowed forms and their kinds', () => {
  for (const [v, f] of [
    ['/', 'ut'], ['/termekek/adatlap-b', 'ut'], ['/szolgaltatasok#ar-1', 'ut'], ['/api/assets/abc.pdf', 'ut'], ['/hullam', 'ut'],
    ['#ajanlat', 'horgony'], ['https://pelda.example/x?y=1#z', 'https'], ['mailto:info@pelda.example', 'mailto'],
    ['mailto:info@pelda.example?subject=Hello', 'mailto'], ['tel:+36-1-234-5678', 'tel'], ['tel:(06)301234567', 'tel'],
  ] as const) {
    assert.equal(linkFormaHiba(v, NY), null, v);
    assert.equal(linkFajta(v), f, v);
  }
});

test('refused forms name their reason', () => {
  for (const [v, ok] of [
    ['', 'ures'], ['   ', 'ures'], [42, 'ures'], [`/${'a'.repeat(LINK_MAX)}`, 'tul_hosszu'], ['/a b', 'szokoz'], ['/a\u0007', 'szokoz'],
    ['#', 'horgony'], ['#ár', 'horgony'], ['/x#', 'horgony'], ['//evil.example/x', 'protokoll_relativ'],
    ['/hu/termekek', 'nyelvi_elotag'], ['/en', 'nyelvi_elotag'], ['/en#x', 'nyelvi_elotag'], ['termekek/x', 'relativ'],
    ['http://pelda.example', 'sema'], ['javascript:alert(1)', 'sema'], ['JavaScript:alert(1)', 'sema'], ['data:text/html,x', 'sema'],
    ['ftp://pelda.example', 'sema'], ['https://user:pw@pelda.example', 'felhasznalo'], ['mailto:nincs-kukac', 'mailto'],
    ['tel:hívjon', 'tel'], ['tel:12', 'tel'],
  ] as const) {
    assert.equal(linkFormaHiba(v, NY), ok, String(v));
  }
});

test('a path segment that only starts like a locale is not a prefix', () => {
  assert.equal(linkFormaHiba('/hullam', NY), null);
  assert.equal(linkFormaHiba('/english', NY), null);
});
