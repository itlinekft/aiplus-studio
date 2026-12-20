import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { createTranslator } from 'use-intl/core';

import { elesitesEllenorzes, type ElesitesBemenet } from './oldal/elesites.ts';
import { goLiveToolFindings, resolveGoLive } from './oldal/golive-copy.ts';
import { intlLocale, isStrictCode, resolveCopy, studioMessages, studioProviderMessages } from './copy-resolver.ts';

// `studio-i18n-en` 1.2, design D2, D3: one resolver, its fallbacks, its server-only rule, and a tenant's override
// reading the same in the pane, a finding and MCP.

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

/** A door key and its variables (`studio.door.page.archive` takes `path` and `langs`). */
const DOOR_KEY = 'studio.door.page.archive';
const DOOR_VARS = { path: 'rolunk', langs: 'hu, en' };

/** Silences the resolver's fallback log for one call; returns the call's value and what was logged. */
function quiet<T>(fn: () => T): { value: T; logged: string[] } {
  const logged: string[] = [];
  const orig = console.warn;
  console.warn = (...a: unknown[]) => void logged.push(a.map(String).join(' '));
  try {
    return { value: fn(), logged };
  } finally {
    console.warn = orig;
  }
}

test('resolves a key in either language, with variables', () => {
  assert.equal(resolveCopy('studio.tabs.menu', {}, 'hu'), 'Menü');
  assert.equal(resolveCopy('studio.tabs.menu', {}, 'en'), 'Menu');
  assert.equal(
    resolveCopy('studio.mode.unknown', { ismeretlen: 'x', alap: 'teljes', modok: 'teljes, agent' }, 'en'),
    'Unknown view mode: “x”. The Studio opened in the “teljes” view. Existing modes: teljes, agent.',
  );
});

test('the language is the caller\'s, never the route\'s: a hu-only site resolves English', () => {
  // The resolver reads no routing and no tenant language list, so a `locales: ["hu"]` tree gets English for `en`.
  const src = readFileSync(join(ROOT, 'src/lib/copy-resolver.ts'), 'utf8');
  assert.doesNotMatch(src, /from '[^']*(i18n\/routing|i18n\/request|tenant\/nyelvek)/);
  assert.equal(resolveCopy('studio.golive.result.blocked', {}, 'en'), 'There is still a blocking item: the site cannot go live.');
});

test('a key missing in en falls back to hu, then to the code in brackets, logged with the code only', () => {
  const tenant = { hu: { studio: { only: { hu: 'Csak magyar' } } }, en: {} };
  const a = quiet(() => resolveCopy('studio.only.hu', {}, 'en', { tenant }));
  assert.equal(a.value, 'Csak magyar');
  assert.equal(a.logged.length, 1);
  assert.match(a.logged[0]!, /\[copy\] studio\.only\.hu: MISSING_MESSAGE in en/);
  const b = quiet(() => resolveCopy('studio.nowhere', {}, 'en'));
  assert.equal(b.value, '[studio.nowhere]');
  assert.equal(b.logged.length, 2);
  const c = quiet(() => resolveCopy('studio.nowhere', null, 'hu'));
  assert.equal(c.value, '[studio.nowhere]');
});

test('a broken tenant override falls back to the core Hungarian, never shows the raw message', () => {
  const tenant = { en: { studio: { tabs: { menu: 'Broken {' } } }, hu: {} };
  const r = quiet(() => resolveCopy('studio.tabs.menu', undefined, 'en', { tenant }));
  assert.equal(r.value, 'Menü');
  assert.match(r.logged[0]!, /INVALID_MESSAGE in en/);
  // Without a values object, use-intl would have returned 'Broken {' with no error: `vars ?? {}` is what catches it.
  const hu = { hu: { studio: { tabs: { menu: 'Hibás {' } } } };
  assert.equal(quiet(() => resolveCopy('studio.tabs.menu', undefined, 'hu', { tenant: hu })).value, '[studio.tabs.menu]');
});

/**
 * The values `mcp.instructions` takes (`site-second-language` D2): the site name and the language fragment. These tests
 * resolve it with the two-language fragment, so the text is the one every site had before the fragment became a slot.
 */
const instructionVars = (lang: 'hu' | 'en') => ({ siteName: 'Alfa', variantLine: resolveCopy('mcp.instructionsVariant.multi', {}, lang) });

test('6.5 a broken tenant override of mcp.* falls back to the core entry of the same language, then the core hu, never a key path', () => {
  const coreEn = resolveCopy('mcp.instructions', instructionVars('en'), 'en');
  const coreHu = resolveCopy('mcp.instructions', instructionVars('hu'), 'hu');
  assert.doesNotMatch(coreEn, /\[mcp\./);
  assert.match(coreEn, /create_language_variant — in two phases\)/, 'the two-language fragment is in the text');
  // An unparsable override, in en and in hu: the core text of the same language, not the merged hu and not [code].
  const broken = { en: { mcp: { instructions: 'Broken {' } }, hu: { mcp: { instructions: 'Hibás {' } } };
  const en = quiet(() => resolveCopy('mcp.instructions', instructionVars('en'), 'en', { tenant: broken }));
  assert.equal(en.value, coreEn);
  assert.match(en.logged[0]!, /\[copy\] mcp\.instructions: INVALID_MESSAGE in en, falling back to the core en/);
  const hu = quiet(() => resolveCopy('mcp.instructions', instructionVars('hu'), 'hu', { tenant: broken }));
  assert.equal(hu.value, coreHu);
  // An override that uses a variable the core key does not pass.
  const unknownVar = { hu: { mcp: { tools: { studio_allapot: { title: 'Állapot: {nincsIlyen}' } } } } };
  assert.equal(quiet(() => resolveCopy('mcp.tools.studio_allapot.title', {}, 'hu', { tenant: unknownVar })).value, 'Studio állapot');
  // The core en itself unusable (a missing variable from the caller) → the core hu; still no key path.
  const r = quiet(() => resolveCopy('mcp.overlap', {}, 'en', { tenant: broken }));
  assert.ok(r.logged.some((l) => /falling back to the core hu/.test(l)), r.logged.join('\n'));
  // A key the core does not have shows its code, as before.
  assert.equal(quiet(() => resolveCopy('mcp.nowhere', {}, 'en')).value, '[mcp.nowhere]');
});

test('7.1 studio.door.* gets the core fallback too, and a replaced subtree never shows a key path', () => {
  assert.ok(isStrictCode('studio.door.x') && isStrictCode('mcp.x'));
  assert.ok(!isStrictCode('studio.tabs.menu') && !isStrictCode('studio.doorway.x'));
  const coreHu = resolveCopy(DOOR_KEY, DOOR_VARS, 'hu');
  const coreEn = resolveCopy(DOOR_KEY, DOOR_VARS, 'en');
  assert.doesNotMatch(coreHu, /^\[/);
  // The whole door subtree replaced by a string, in both languages: the core entry of the language, never [code].
  const replaced = { hu: { studio: { door: 'x' } }, en: { studio: { door: 'x' } } };
  const hu = quiet(() => resolveCopy(DOOR_KEY, DOOR_VARS, 'hu', { tenant: replaced }));
  assert.equal(hu.value, coreHu);
  assert.match(hu.logged[0]!, /falling back to the core hu/);
  assert.equal(quiet(() => resolveCopy(DOOR_KEY, DOOR_VARS, 'en', { tenant: replaced })).value, coreEn);
  // The whole mcp namespace replaced.
  const mcpGone = { hu: { mcp: ['x'] }, en: { mcp: 'x' } };
  const instr = resolveCopy('mcp.instructions', instructionVars('en'), 'en');
  assert.equal(quiet(() => resolveCopy('mcp.instructions', instructionVars('en'), 'en', { tenant: mcpGone })).value, instr);
  // A broken door override (an unparsable string) falls back to the core too, not to the merged hu.
  const broken = { hu: { studio: { door: { page: { archive: 'Hibás {' } } } }, en: {} };
  assert.equal(quiet(() => resolveCopy(DOOR_KEY, DOOR_VARS, 'hu', { tenant: broken })).value, coreHu);
});

test('7.1 the last fallback log names the core attempts\' reasons, not "not in the core"', () => {
  // The core has mcp.overlap but the caller passes no variables: the core fails on formatting in en and hu.
  const r = quiet(() => resolveCopy('mcp.overlap', {}, 'en'));
  assert.equal(r.value, '[mcp.overlap]');
  const last = r.logged.at(-1)!;
  assert.match(last, /\[copy\] mcp\.overlap: FORMATTING_ERROR in the core en, FORMATTING_ERROR in the core hu, showing the code/);
  assert.doesNotMatch(last, /not in the core/);
  const missing = quiet(() => resolveCopy('mcp.nowhere', {}, 'hu'));
  assert.match(missing.logged.at(-1)!, /mcp\.nowhere: MISSING_MESSAGE in the core hu, showing the code/);
});

test('a missing variable is an error, not a raw placeholder', () => {
  const r = quiet(() => resolveCopy('studio.mode.unknown', { ismeretlen: 'x' }, 'en'));
  assert.equal(r.value, '[studio.mode.unknown]');
  assert.doesNotMatch(r.value, /\{/);
  assert.ok(r.logged.some((l) => /FORMATTING_ERROR/.test(l)));
});

test('the tenant catalogue wins over the core (studio-packaging D3)', () => {
  const m = studioMessages('en', { studio: { tabs: { menu: 'Navigation' } } }) as { studio: { tabs: Record<string, string> } };
  assert.equal(m.studio.tabs.menu, 'Navigation');
  assert.equal(m.studio.tabs.seo, 'SEO', 'the rest of the core namespace stays');
});

// ── A tenant's override reads the same in the pane, a finding and MCP (spec: "A tenant overrides a Studio text") ──

const TENANT = {
  hu: { studio: { golive: { findings: { nincs_fooldal: 'BÉRLŐ: nincs főoldal.' } }, tabs: { menu: 'Navigáció' } } },
  en: { studio: { golive: { findings: { nincs_fooldal: 'TENANT: no home page.' } }, tabs: { menu: 'Navigation' } } },
};

const URES: ElesitesBemenet = { lapok: [], menu: [], ceg: null, renderelt: [], landing: 'index', alapNyelv: 'hu', renderedFrame: [], ownLine: false };

test('tenant override: the pane (the nested provider\'s messages)', () => {
  const site = { nav: { a: 1 }, error: { b: 2 } };
  for (const lang of ['hu', 'en'] as const) {
    const m = studioProviderMessages(site, lang, TENANT[lang]) as { studio: { tabs: Record<string, string> } };
    const t = createTranslator({ locale: intlLocale(lang), messages: m as unknown as Record<string, never> });
    assert.equal((t as unknown as (k: string) => string)('studio.tabs.menu'), TENANT[lang].studio.tabs.menu);
    assert.deepEqual(Object.keys(m).sort(), ['error', 'nav', 'studio'], 'never mcp, never another namespace');
  }
});

test('tenant override: a finding, in the UI language', () => {
  const e = elesitesEllenorzes(URES);
  assert.equal(e.blokkolo[0]?.kod, 'nincs_fooldal');
  assert.equal(resolveGoLive(e, 'en', { tenant: TENANT }).blokkolo[0]?.uzenet, 'TENANT: no home page.');
  assert.equal(resolveGoLive(e, 'hu', { tenant: TENANT }).blokkolo[0]?.uzenet, 'BÉRLŐ: nincs főoldal.');
  // Without an override: the core text, byte for byte the sentence the check used to return.
  assert.equal(resolveGoLive(e, 'hu').blokkolo[0]?.uzenet, 'Nincs közzétett főoldal. Tedd közzé a főoldalt a Studióban.');
});

test('tenant override: MCP (request_go_live\'s findings, in the AI-surface language; both → Hungarian)', () => {
  const e = elesitesEllenorzes(URES);
  assert.equal(goLiveToolFindings(e, 'en', { tenant: TENANT }).blokkolo[0]?.uzenet, 'TENANT: no home page.');
  assert.equal(goLiveToolFindings(e, 'both', { tenant: TENANT }).blokkolo[0]?.uzenet, 'BÉRLŐ: nincs főoldal.');
  assert.equal(goLiveToolFindings(e, 'hu', { tenant: TENANT }).blokkolo[0]?.uzenet, 'BÉRLŐ: nincs főoldal.');
});

test('the frame finding (studio-self-host-setup 10.1): both lines, in hu and en', () => {
  const frame = [{ field: 'kolofon.cegLeiras', value: 'SAMPLE: one line.' }];
  const own = elesitesEllenorzes({ ...URES, renderedFrame: frame, ownLine: true });
  const hosted = elesitesEllenorzes({ ...URES, renderedFrame: frame, ownLine: false });
  const uzenet = (e: typeof own, lang: 'hu' | 'en') => resolveGoLive(e, lang).blokkolo.find((f) => f.kod === 'minta_cikk_keretben')?.uzenet;
  assert.equal(
    uzenet(own, 'hu'),
    'A cikkek keretében mintaszöveg maradt. Írd át a megnevezett mezőket az src/tenant/cikk-keret.ts fájlban, vagy kérd meg rá Claude-ot, aztán töltsd fel újra az oldalt.',
  );
  assert.equal(uzenet(hosted, 'hu'), 'A cikkek keretében mintaszöveg maradt. Ezt a Studióban nem tudod átírni, ezért szólj az üzemeltetőnek, ő kicseréli.');
  assert.equal(
    uzenet(own, 'en'),
    'Sample text is left in the article frame. Rewrite the named fields in the src/tenant/cikk-keret.ts file, or ask Claude to do it, then upload the site again.',
  );
  assert.equal(uzenet(hosted, 'en'), 'Sample text is left in the article frame. You cannot rewrite it in the Studio, so tell the operator, who will replace it.');
});

// ── Every `studio.*` and `mcp.*` message parses as ICU ──

function leaves(node: unknown, path: string, out: [string, string][]): [string, string][] {
  if (typeof node === 'string') out.push([path, node]);
  else if (node !== null && typeof node === 'object') for (const [k, v] of Object.entries(node)) leaves(v, path === '' ? k : `${path}.${k}`, out);
  return out;
}

test('every studio.* and mcp.* message of the core catalogue parses as ICU, in both languages', () => {
  for (const lang of ['hu', 'en'] as const) {
    const core = JSON.parse(readFileSync(join(ROOT, `messages/mag/${lang}.json`), 'utf8')) as Record<string, unknown>;
    const all = [...leaves(core.studio, 'studio', []), ...leaves(core.mcp, 'mcp', [])];
    assert.ok(all.length > 0);
    for (const [key] of all) {
      const errors: string[] = [];
      const t = createTranslator({ locale: intlLocale(lang), messages: core as Record<string, never>, onError: (e) => void errors.push(e.code) });
      // A dummy value for any argument: a parse error is INVALID_MESSAGE; a missing argument would be FORMATTING_ERROR.
      (t as unknown as (k: string, v: Record<string, string>) => string)(key, new Proxy({}, { get: () => 'x', has: () => true }) as Record<string, string>);
      assert.ok(!errors.includes('INVALID_MESSAGE'), `${lang} ${key} does not parse as ICU`);
    }
  }
});

// ── Server-only: no client component reaches copy-resolver.ts through its runtime imports ──

function files(dir: string, out: string[] = []): string[] {
  for (const n of readdirSync(dir)) {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) files(p, out);
    else if (/\.(ts|tsx)$/.test(n) && !/\.test\.tsx?$/.test(n)) out.push(p);
  }
  return out;
}

function resolveSpec(from: string, spec: string): string | null {
  let base: string;
  if (spec.startsWith('@/')) base = join(ROOT, 'src', spec.slice(2));
  else if (spec.startsWith('.')) base = resolve(dirname(from), spec);
  else return null;
  for (const c of [base, `${base}.ts`, `${base}.tsx`, join(base, 'index.ts'), join(base, 'index.tsx')]) {
    if (existsSync(c) && statSync(c).isFile()) return c;
  }
  return null;
}

/** The runtime imports of a file: `import type`, `export type` and all-`type` specifier lists are elided. */
function runtimeImports(file: string): string[] {
  const src = readFileSync(file, 'utf8');
  const out: string[] = [];
  const re = /(?:^|\n)\s*(import|export)\s+(type\s+)?([^'";]*?)\s*from\s*['"]([^'"]+)['"]|(?:^|\n)\s*import\s+['"]([^'"]+)['"]|import\(\s*['"]([^'"]+)['"]\s*\)/g;
  for (const m of src.matchAll(re)) {
    if (m[5] !== undefined || m[6] !== undefined) {
      out.push((m[5] ?? m[6])!);
      continue;
    }
    if (m[2] !== undefined) continue;
    const clause = m[3] ?? '';
    const braces = /^\{([\s\S]*)\}$/.exec(clause.trim());
    if (braces && braces[1]!.split(',').map((s) => s.trim()).filter(Boolean).every((s) => s.startsWith('type '))) continue;
    out.push(m[4]!);
  }
  return out;
}

test('copy-resolver.ts is server-only: no "use client" file reaches it', () => {
  const target = join(ROOT, 'src/lib/copy-resolver.ts');
  const clients = files(join(ROOT, 'src')).filter((f) => /^\s*['"]use client['"]/.test(readFileSync(f, 'utf8')));
  assert.ok(clients.length > 20, 'the scan finds the client components');
  for (const client of clients) {
    const seen = new Set<string>([client]);
    const queue: { file: string; via: string[] }[] = [{ file: client, via: [] }];
    while (queue.length) {
      const { file, via } = queue.shift()!;
      for (const spec of runtimeImports(file)) {
        const r = resolveSpec(file, spec);
        if (r === null || seen.has(r)) continue;
        const chain = [...via, relative(ROOT, r)];
        assert.notEqual(r, target, `${relative(ROOT, client)} imports copy-resolver.ts: ${chain.join(' → ')}`);
        seen.add(r);
        // A `'use server'` module reaches the client as action references only; its imports stay on the server.
        if (/^\s*['"]use server['"]/.test(readFileSync(r, 'utf8'))) continue;
        queue.push({ file: r, via: chain });
      }
    }
  }
});

test('intlLocale hands next-intl the copy language unchanged, English too (a Hungarian-only site narrows Locale to hu)', () => {
  assert.equal(intlLocale('hu'), 'hu');
  assert.equal(intlLocale('en'), 'en');
});
