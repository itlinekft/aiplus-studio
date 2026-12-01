// The map-embed parser (`map-embed` D1). Invented addresses only.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { MAP_EMBED_MAX_INPUT, MAP_EMBED_ORIGINS, mapEmbed } from './map-embed.ts';

test('a pasted Google Maps snippet keeps only the embed address', () => {
  const r = mapEmbed('<iframe src="https://www.google.com/maps/embed?pb=!1m18!1m12" width="600" style="border:0"></iframe>');
  assert.deepEqual(r, { ok: true, provider: 'google-maps', src: 'https://www.google.com/maps/embed?pb=!1m18!1m12' });
});

test('a Google address with extra params and entity-encoded ampersands', () => {
  const r = mapEmbed("<iframe src='https://www.google.com/maps/embed?pb=!1m3!2d19.04&amp;hl=hu' loading=\"lazy\"></iframe>");
  assert.deepEqual(r, { ok: true, provider: 'google-maps', src: 'https://www.google.com/maps/embed?pb=!1m3!2d19.04' });
});

test('an OpenStreetMap address keeps bbox, layer and marker, drops the rest', () => {
  const r = mapEmbed('https://www.openstreetmap.org/export/embed.html?bbox=19.0,47.4,19.1,47.5&layer=mapnik&foo=1&marker=47.45,19.05');
  assert.deepEqual(r, {
    ok: true,
    provider: 'openstreetmap',
    src: 'https://www.openstreetmap.org/export/embed.html?bbox=19.0%2C47.4%2C19.1%2C47.5&layer=mapnik&marker=47.45%2C19.05',
  });
});

test('an unknown OSM layer and a bad marker are dropped, not refused', () => {
  const r = mapEmbed('https://www.openstreetmap.org/export/embed.html?bbox=19.0,47.4,19.1,47.5&layer=x&marker=abc');
  assert.equal(r.ok && r.src, 'https://www.openstreetmap.org/export/embed.html?bbox=19.0%2C47.4%2C19.1%2C47.5');
});

test('another host, plain http, a port, user info or a fragment is refused', () => {
  for (const x of [
    'https://evil.example/maps/embed?pb=x',
    'http://www.google.com/maps/embed?pb=x',
    'https://www.google.com:8443/maps/embed?pb=x',
    'https://a@www.google.com/maps/embed?pb=x',
    'https://www.google.com/maps/embed?pb=x#y',
    'https://www.google.com/maps/place/x',
    'https://google.com/maps/embed?pb=x',
    'javascript:alert(1)',
  ]) {
    assert.deepEqual(mapEmbed(x), { ok: false, reason: 'nem_engedett_szolgaltato' }, x);
  }
});

test('a missing or invalid required param', () => {
  assert.deepEqual(mapEmbed('https://www.google.com/maps/embed?hl=hu'), { ok: false, reason: 'hianyzo_parameter' });
  assert.deepEqual(mapEmbed('https://www.google.com/maps/embed?pb=&hl=hu'), { ok: false, reason: 'hianyzo_parameter' });
  // URL parsing percent-encodes markup, so it stays opaque text inside Google's own `pb`, on Google's host only.
  const enc = mapEmbed('https://www.google.com/maps/embed?pb=<script>');
  assert.ok(enc.ok && enc.src === 'https://www.google.com/maps/embed?pb=%3Cscript%3E');
  assert.deepEqual(mapEmbed('https://www.openstreetmap.org/export/embed.html?layer=mapnik'), { ok: false, reason: 'hianyzo_parameter' });
  assert.deepEqual(mapEmbed('https://www.openstreetmap.org/export/embed.html?bbox=1,2,3'), { ok: false, reason: 'hianyzo_parameter' });
});

test('empty, too long, not an address, a snippet without src', () => {
  assert.deepEqual(mapEmbed(''), { ok: false, reason: 'ures' });
  assert.deepEqual(mapEmbed('   '), { ok: false, reason: 'ures' });
  assert.deepEqual(mapEmbed(undefined), { ok: false, reason: 'ures' });
  assert.deepEqual(mapEmbed('x'.repeat(MAP_EMBED_MAX_INPUT + 1)), { ok: false, reason: 'tul_hosszu' });
  assert.deepEqual(mapEmbed('Budapest, Fő utca 1.'), { ok: false, reason: 'nem_cim' });
  assert.deepEqual(mapEmbed('<iframe width="600"></iframe>'), { ok: false, reason: 'nem_cim' });
});

test('the canonical address is a fixed point', () => {
  for (const x of [
    'https://www.google.com/maps/embed?pb=!1m18!1m12',
    'https://www.openstreetmap.org/export/embed.html?bbox=19.0,47.4,19.1,47.5&layer=hot',
  ]) {
    const a = mapEmbed(x);
    assert.ok(a.ok);
    assert.deepEqual(mapEmbed(a.src), a);
  }
});

test('the CSP origins cover every provider host', () => {
  assert.deepEqual([...MAP_EMBED_ORIGINS].sort(), ['https://www.google.com', 'https://www.openstreetmap.org']);
});
