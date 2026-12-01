import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Fragment, createElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import { torveMind } from './torve-mind.ts';

const html = (n: ReactNode) => renderToStaticMarkup(createElement(Fragment, null, n));

test('TM1: minden törés-alak <br> lesz — U+2028, U+2029, LF, CRLF, CR', () => {
  for (const t of [' ', ' ', '\n', '\r\n', '\r']) {
    assert.equal(html(torveMind(`egy${t}kettő`)), 'egy<br/>kettő', JSON.stringify(t));
  }
});

test('TM2: a főoldal mért esete — „Kereskedő cég, ↵teljes ügyvitel"', () => {
  assert.equal(html(torveMind('Kereskedő cég,  teljes ügyvitel')), 'Kereskedő cég, <br/>teljes ügyvitel');
});

test('TM3: törés nélküli szöveg változatlan', () => {
  assert.equal(torveMind('sima szöveg'), 'sima szöveg');
});

test('TM4: a natív elem és a tömb gyerekeiben is tör (richText-kimenet)', () => {
  const n = ['előtte ', createElement('strong', { key: 'b' }, 'félkövér\nmég'), createElement('a', { key: 'a', href: '/x' }, 'link')];
  assert.equal(html(torveMind(n)), 'előtte<br/><strong>félkövér<br/>még</strong><a href="/x">link</a>');
});

test('TM5: komponens-elem gyerekeibe NEM nyúl', () => {
  const Comp = ({ children }: { children?: ReactNode }) => createElement('span', { 'data-c': String(typeof children) }, children);
  assert.equal(html(torveMind(createElement(Comp, null, 'a b'))), '<span data-c="string">a b</span>');
});

test('TM6: idempotens — a már tört kimenet második menetben nem változik', () => {
  const egyszer = html(torveMind('a b\nc'));
  assert.equal(html(torveMind(torveMind('a b\nc'))), egyszer);
  assert.equal(egyszer, 'a<br/>b<br/>c');
});
