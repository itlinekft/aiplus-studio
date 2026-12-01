import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { MCP_TRANSPORTS, mcpTransport } from './mcp-transport.ts';

/** A forrás KOMMENT NÉLKÜL — különben egy tagadó állítás a saját magyarázatára illeszkedik. */
function kod(path: string): string {
  return readFileSync(new URL(path, import.meta.url), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:])\/\/.*$/gm, '$1');
}

test('a fehérlista pontosan mcp és sse', () => {
  assert.deepEqual([...MCP_TRANSPORTS], ['mcp', 'sse']);
});

test('a fehérlistás értékek átmennek', () => {
  assert.equal(mcpTransport('mcp'), 'mcp');
  assert.equal(mcpTransport('sse'), 'sse');
});

test('⚠⚠ a 0.4 mérés két elnyelt útja NEM megy át', () => {
  // Ez a két érték a MÉRÉSBŐL jön, nem kitalált: a stubos mérésben a nyilvános route
  // ezekre 200-at adott. Ha ez a két assert elbukik, a mérés szerinti hiba visszatért.
  assert.equal(mcpTransport('studio'), null, '/api/studio/ → transport="studio"');
  assert.equal(mcpTransport('cms'), null, '/api/cms/ → transport="cms"');
});

test('a hiányzó és a nem-string érték null', () => {
  assert.equal(mcpTransport(undefined), null);
  assert.equal(mcpTransport(null), null);
  assert.equal(mcpTransport(''), null);
});

test('⚠ nincs normalizálás — a whitespace és a kisbetűsítés NEM old fel', () => {
  // Szándékos: kétféle URL ne vezessen ugyanoda.
  assert.equal(mcpTransport(' mcp'), null);
  assert.equal(mcpTransport('mcp '), null);
  assert.equal(mcpTransport('MCP'), null);
  assert.equal(mcpTransport('Mcp'), null);
});

test('a prototípus-mezők nem szivárognak be fehérlistás értékként', () => {
  // `includes` tömbön fut, nem objektum-kulcson — ez a teszt azt rögzíti, hogy így is marad.
  assert.equal(mcpTransport('constructor'), null);
  assert.equal(mcpTransport('__proto__'), null);
  assert.equal(mcpTransport('toString'), null);
});

test('⚠ a modul nem normalizál — a forrásban se legyen trim/toLowerCase', () => {
  const forras = kod('./mcp-transport.ts');
  assert.ok(!/\.trim\(\)/.test(forras), 'trim() került a feloldásba');
  assert.ok(!/toLowerCase\(\)/.test(forras), 'toLowerCase() került a feloldásba');
});
