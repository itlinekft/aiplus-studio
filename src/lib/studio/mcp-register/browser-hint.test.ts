/**
 * The built-in browser hint is added to a tool result that names a Studio or site page, and only there.
 * Invented hosts only.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { BROWSER_HINT_FIELD, hasSiteLink, linkHosts, withBrowserHint } from './browser-hint.ts';

const HOSTS = linkHosts('https://pelda-studio.example.test', 'https://www.pelda.example.test/');
const HINT = 'open it in the built-in browser';
const answer = (v: unknown) => ({ content: [{ type: 'text' as const, text: JSON.stringify(v, null, 2) }] });
const parsed = (r: { content: { text?: unknown }[] }) => JSON.parse(String(r.content[0]?.text)) as Record<string, unknown>;

test('linkHosts keeps the host with its port and skips what is no URL', () => {
  const h = linkHosts('http://localhost:3000', 'not a url', undefined, '');
  assert.deepEqual([...h], ['localhost:3000']);
});

test('a studioUrl on the Studio host gets the hint, at the end, the other fields unchanged', () => {
  const r = withBrowserHint(answer({ ok: true, studioUrl: 'https://pelda-studio.example.test/studio/?tab=menu&mod=agent' }), HOSTS, HINT);
  const v = parsed(r);
  assert.equal(v[BROWSER_HINT_FIELD], HINT);
  assert.equal(v.ok, true);
  assert.deepEqual(Object.keys(v).at(-1), BROWSER_HINT_FIELD);
});

test('a link inside a nextStep sentence, nested, and on the site host counts', () => {
  assert.equal(hasSiteLink({ a: [{ kovetkezoLepes: 'Küldd el neki: https://pelda-studio.example.test/studio/?lap=rolunk.' }] }, HOSTS), true);
  assert.equal(hasSiteLink({ url: 'https://WWW.pelda.example.test/rolunk/' }, HOSTS), true);
});

test('a relative Studio link counts', () => {
  assert.equal(hasSiteLink({ next: 'A terv linkje: /studio/?tab=menu&mod=agent' }, HOSTS), true);
  assert.equal(hasSiteLink({ next: '/en/studio/' }, HOSTS), true);
  assert.equal(hasSiteLink({ path: 'megoldasok/studio-bemutato' }, HOSTS), false);
});

test('an outside address or no address leaves the answer as it was, the same object', () => {
  const kulso = answer({ ok: true, docs: 'https://search.google.com/search-console' });
  assert.equal(withBrowserHint(kulso, HOSTS, HINT), kulso);
  const nincs = answer({ ok: true, blocks: 3 });
  assert.equal(withBrowserHint(nincs, HOSTS, HINT), nincs);
});

test('a key that looks like a link is not a link; a part already carrying the hint is not hinted twice', () => {
  assert.equal(hasSiteLink({ 'https://pelda-studio.example.test/studio/': 1 }, HOSTS), false);
  const mar = answer({ studioUrl: 'https://pelda-studio.example.test/studio/', [BROWSER_HINT_FIELD]: 'x' });
  assert.equal(withBrowserHint(mar, HOSTS, HINT), mar);
});

test('a text that is no JSON object, a non-text part and a result of another shape pass unchanged', () => {
  const sima = { content: [{ type: 'text', text: 'https://pelda-studio.example.test/studio/' }] };
  assert.equal(withBrowserHint(sima, HOSTS, HINT), sima);
  const tomb = answer(['https://pelda-studio.example.test/studio/']);
  assert.equal(withBrowserHint(tomb, HOSTS, HINT), tomb);
  const kep = { content: [{ type: 'image', data: 'AA==', mimeType: 'image/png' }] };
  assert.equal(withBrowserHint(kep, HOSTS, HINT), kep);
  assert.equal(withBrowserHint(null, HOSTS, HINT), null);
  assert.equal(withBrowserHint('x', HOSTS, HINT), 'x');
});

test('an error answer that names the Studio page keeps isError and gets the hint', () => {
  const r = withBrowserHint({ isError: true, ...answer({ error: 'blocked', studioUrl: 'https://pelda-studio.example.test/studio/?tab=kozossegi' }) }, HOSTS, HINT);
  assert.equal(r.isError, true);
  assert.equal(parsed(r)[BROWSER_HINT_FIELD], HINT);
});

test('the catalogue carries the sentence in hu and en, and both name the built-in browser and the own Chrome', () => {
  for (const [lang, words] of [
    ['hu', ['beépített böngész', 'Chrome', 'kártyán', 'Open browser', 'Side panel', 'Ctrl+Shift+B', 'Cmd+Shift+B', 'egyszer']],
    ['en', ['built-in browser', 'Chrome', 'card', 'Open browser', 'Side panel', 'Ctrl+Shift+B', 'Cmd+Shift+B', 'once per conversation']],
  ] as const) {
    const cat = JSON.parse(readFileSync(new URL(`../../../../messages/mag/${lang}.json`, import.meta.url), 'utf8')) as {
      mcp: { next: Record<string, unknown> };
    };
    const s = cat.mcp.next.builtInBrowser;
    assert.equal(typeof s, 'string', lang);
    for (const w of words) assert.ok(String(s).includes(w), `${lang}: ${w}`);
  }
});

test('registerStudioTools wraps the registration, not the handlers one by one', () => {
  const src = readFileSync(new URL('./index.ts', import.meta.url), 'utf8');
  assert.match(src, /const server = withBrowserHintedTools\(studioServer\);/);
  assert.match(src, /mcpNext\('builtInBrowser'\)/);
});
