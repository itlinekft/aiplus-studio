// A KÖRNYEZETI SZERZŐDÉS KAPUJÁNAK MUTÁCIÓS BIZONYÍTÁSA — `studio-packaging` 1.4.
//
// A `check:env` futtatja, a kapu előtt. Minden mutáció a VALÓDI forráson és szerződésen fut
// (memóriában), a minta illeszkedését `assert` igazolja, és a teszt a CÉLZOTT hibasort várja —
// nem egy tetszőleges pirosat (`.claude/rules/mutation-proof.md`).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { KIHAGY, ROOT, leltar } from './env-leltar.mjs';
import { ellenoriz, szerzodes } from './check-env.mjs';

const valodi = (f) => readFileSync(join(ROOT, f), 'utf8').replace(/\r\n/g, '\n');
const MAG = '.env.example';
const BERLO = '.env.berlo.example';

const gitFajlok = () =>
  execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], { cwd: ROOT, encoding: 'utf8' })
    .split('\n')
    .filter((f) => /\.(ts|tsx|mjs|cjs|js)$/.test(f) && !KIHAGY.some((r) => r.test(f)));

/** `uj`: kitalált fájlok (út → szöveg), a valódi fa MELLÉ — így a teszt nem függ a bérlő adatától. */
function futtat({ forras = {}, uj = {}, mag = valodi(MAG), berlo = valodi(BERLO) } = {}) {
  const olvas = (f) => (f in uj ? uj[f] : f in forras ? forras[f] : valodi(f));
  const fajlok = [...gitFajlok(), ...Object.keys(uj)];
  return ellenoriz({ nevek: leltar({ olvas, fajlok }), mag: szerzodes(mag, MAG), berlo: szerzodes(berlo, BERLO) });
}

/** A mutáció csak akkor mutáció, ha a minta illeszkedik — különben a zöld semmit nem mér. */
function csere(szoveg, regi, uj) {
  assert.ok(szoveg.includes(regi), `a minta NEM illeszkedik — a mutáció nem alkalmazódna: ${regi}`);
  const ki = szoveg.replace(regi, uj);
  assert.notEqual(ki, szoveg);
  return ki;
}

test('a valódi fa és szerződés zöld (a mutációk ehhez képest pirosak)', () => {
  assert.deepEqual(futtat(), []);
});

test('E1: aliason át olvasott, nem sorolt változó', () => {
  const f = 'src/lib/studio/login-deps.ts';
  const regi = 'mail: parseMailMode(env.STUDIO_MAIL),';
  const hibak = futtat({ forras: { [f]: csere(valodi(f), regi, `${regi}\n    uj: env.STUDIO_UJ,`) } });
  assert.ok(hibak.some((h) => h.startsWith('E1 STUDIO_UJ:')), hibak.join('\n'));
});

test('E2: kitalált sor a szerződésben', () => {
  const regi = '# @valaszthato @hatokor=helyi\n# A file-backend képeinek';
  const uj = '# @valaszthato @hatokor=mind\n# Kitalált.\n# STUDIO_KITALALT=\n\n' + regi;
  const hibak = futtat({ mag: csere(valodi(MAG), regi, uj) });
  assert.ok(hibak.some((h) => h.startsWith('E2 STUDIO_KITALALT:')), hibak.join('\n'));
});

test('E2 nem sül el platform-hatókörű, nem olvasott változóra', () => {
  // A BLOB_STORE_ID ma sem olvasott (a leltár mutatja), és platform: a zöld alap ezt fedi.
  assert.ok(!leltar().has('BLOB_STORE_ID'));
  const hibak = futtat();
  assert.ok(!hibak.some((h) => h.includes('BLOB_STORE_ID')));
});

test('E3: bérlő-változó a mag fájljában', () => {
  // Egy kitalált bérlő-fájl olvas egy változót, amit a MAG szerződése sorol — a bérlő adatától
  // függetlenül (a studio-core alap-bérlője egyetlen változót sem olvas).
  const uj = { 'src/tenant/__proba-e3.ts': 'export const x = process.env.BERLO_PROBA_E3;\n' };
  const mag = valodi(MAG) + '\n# @valaszthato @hatokor=helyi\n# Próba.\n# BERLO_PROBA_E3=\n';
  const hibak = futtat({ uj, mag });
  assert.ok(hibak.some((h) => h.startsWith('E3 BERLO_PROBA_E3:')), hibak.join('\n'));
});

test('E3: mag-változó csak a bérlő fájljában', () => {
  const blokk = "# @valaszthato @hatokor=mind\n# @line=all\n# Az L2 (Next Data Cache) kikapcsolása deploy nélkül: CSAK az `off` kapcsol ki.\n# en: Switch the L2 (Next Data Cache) off without a deploy: ONLY `off` switches it off.\n# STUDIO_TAR_L2=off\n";
  const mag = csere(valodi(MAG), blokk, '');
  const berlo = valodi(BERLO) + '\n' + blokk;
  const hibak = futtat({ mag, berlo });
  assert.ok(hibak.some((h) => h.startsWith('E3 STUDIO_TAR_L2:')), hibak.join('\n'));
});

test('E0: jelölő nélküli bejegyzés', () => {
  const regi = '# @valaszthato @hatokor=mind\n# @line=all\n# Az audit-napló helye';
  const hibak = futtat({ mag: csere(valodi(MAG), regi, '# Az audit-napló helye') });
  assert.ok(hibak.some((h) => /^E0 \.env\.example:\d+ STUDIO_AUDIT_BACKEND:/.test(h)), hibak.join('\n'));
});

test('a közvetlen `process.env[...]` és a destrukturált olvasás is számít', () => {
  const f = 'src/lib/studio/voice-lista.ts';
  const regi = "return process.env.STUDIO_VOICE_PATH ?? join(process.cwd(), 'voice');";
  const uj = `const { STUDIO_DESTR } = process.env;\n  void process.env['STUDIO_ZAROJEL'];\n  ${regi}`;
  const hibak = futtat({ forras: { [f]: csere(valodi(f), regi, uj) } });
  assert.ok(hibak.some((h) => h.startsWith('E1 STUDIO_DESTR:')), hibak.join('\n'));
  assert.ok(hibak.some((h) => h.startsWith('E1 STUDIO_ZAROJEL:')), hibak.join('\n'));
});

// ── E5: a kizáró csoport (`# @kizaro=<csoport>/<ág>`, hosted-tenants 6.3b) ──────────────────
const PAT_FEJ = '# @valaszthato @hatokor=mind\n# @kizaro=github-auth/pat\n';
const KULCS_FEJ = '# @kotelezo @hatokor=mind\n# @kizaro=github-auth/app\n# @line=all @own=optional @secret\n# A tartalom-App privát kulcsa';

test('E5: két kötelező ág (a PAT is kötelező) — a felállító mindkettőt követelné', () => {
  const hibak = futtat({ mag: csere(valodi(MAG), PAT_FEJ, '# @kotelezo @hatokor=mind\n# @kizaro=github-auth/pat\n') });
  assert.ok(hibak.some((h) => h.startsWith('E5 github-auth: exactly one required branch is needed, found 2')), hibak.join('\n'));
});

test('E5: az egyik ág kizárás-jelölője elhagyva — a csoportnak egy ága marad', () => {
  // Three branches since content-token-service: drop the PAT's and the token service's marker, the App's stays.
  const mag = csere(valodi(MAG), PAT_FEJ, '# @valaszthato @hatokor=mind\n').replaceAll('# @kizaro=github-auth/szolgaltatas\n', '');
  const hibak = futtat({ mag });
  assert.ok(hibak.some((h) => h.startsWith('E5 github-auth: the exclusive group has a single branch')), hibak.join('\n'));
});

test('E5: egy ágon belül kevert kötelezőség', () => {
  const hibak = futtat({ mag: csere(valodi(MAG), KULCS_FEJ, KULCS_FEJ.replace('@kotelezo', '@valaszthato')) });
  assert.ok(hibak.some((h) => h.startsWith('E5 github-auth/app: the branch mixes required and optional members')), hibak.join('\n'));
});

test('E5: eltérő hatókör a csoportban', () => {
  const hibak = futtat({ mag: csere(valodi(MAG), PAT_FEJ, '# @valaszthato @hatokor=preview:dev\n# @kizaro=github-auth/pat\n') });
  assert.ok(hibak.some((h) => h.startsWith("E5 github-auth: the group's members have different scopes")), hibak.join('\n'));
});

test('E0: hibás alakú kizárás-jelölő', () => {
  const hibak = futtat({ mag: csere(valodi(MAG), PAT_FEJ, '# @valaszthato @hatokor=mind\n# @kizaro=github-auth\n') });
  assert.ok(
    hibak.some((h) => /^E0 \.env\.example:\d+ STUDIO_CONTENT_GITHUB_TOKEN: malformed exclusion tag/.test(h)),
    hibak.join('\n'),
  );
});

// ── studio-self-host-mode: deployment lines (D1, D3, D4) ─────────────────────────────────────

import { ownLineSet } from './check-env.mjs';

const ownSet = (mag = valodi(MAG), berlo = valodi(BERLO)) =>
  ownLineSet({ mag: szerzodes(mag, MAG), berlo: szerzodes(berlo, BERLO) });
const names = (rows) => rows.map((r) => r.name).sort();

test('E6: a Production row without a line tag is refused, naming the variable and the tag', () => {
  const regi = '# @valaszthato @hatokor=production\n# @line=all\n# Bing Webmaster';
  const hibak = futtat({ mag: csere(valodi(MAG), regi, '# @valaszthato @hatokor=production\n# Bing Webmaster') });
  assert.ok(hibak.some((h) => /^E6 \.env\.example:\d+ BING_SITE_VERIFICATION: no deployment line; add "# @line=all"/.test(h)), hibak.join('\n'));
});

test('E6: an unknown line value and an unknown tag token are refused', () => {
  const regi = '# @line=all\n# Bing Webmaster';
  const h1 = futtat({ mag: csere(valodi(MAG), regi, '# @line=hosted\n# Bing Webmaster') });
  assert.ok(h1.some((h) => /^E6 .* BING_SITE_VERIFICATION: unknown line: hosted/.test(h)), h1.join('\n'));
  const h2 = futtat({ mag: csere(valodi(MAG), regi, '# @line=all @sekret\n# Bing Webmaster') });
  assert.ok(h2.some((h) => /^E6 .* BING_SITE_VERIFICATION: unknown or repeated tag token: @sekret/.test(h)), h2.join('\n'));
});

test('E6 does not apply to local and platform rows', () => {
  assert.deepEqual(futtat().filter((h) => h.startsWith('E6')), []);
  const local = szerzodes(valodi(MAG), MAG).filter((b) => b.hatokor === 'helyi' || b.hatokor === 'platform');
  assert.ok(local.length > 0 && local.every((b) => b.line === undefined));
});

test('E5: members of one exclusive branch must share a line', () => {
  // selfhost-github-app-setup D8: the App pair is `all` now; moving its key alone back to `operator` splits the branch
  const regi = '# @kizaro=github-auth/app\n# @line=all @own=optional @secret\n# A tartalom-App privát kulcsa';
  const hibak = futtat({ mag: csere(valodi(MAG), regi, '# @kizaro=github-auth/app\n# @line=operator @secret\n# A tartalom-App privát kulcsa') });
  assert.ok(hibak.some((h) => h.startsWith('E5 github-auth/app: the branch\'s members carry different deployment lines')), hibak.join('\n'));
});

test('a tenant row without a line tag counts as all and optional, and passes the gate', () => {
  const berlo = '# @valaszthato @hatokor=mind\n# A bérlő saját kitalált változója.\n# BERLO_KITALALT=\n';
  const set = ownSet(valodi(MAG), berlo);
  assert.ok(names(set.preview.optional).includes('BERLO_KITALALT'));
  assert.ok(names(set.production.optional).includes('BERLO_KITALALT'));
  assert.ok(!set.operator.some((r) => r.name === 'BERLO_KITALALT'));
  const parsed = szerzodes(berlo, BERLO);
  assert.equal(parsed[0].line, undefined);
  assert.equal(parsed[0].purpose, 'A bérlő saját kitalált változója.');
});

test('the purpose is the first comment line after the header, tag lines skipped', () => {
  const [pat] = szerzodes(valodi(MAG), MAG).filter((b) => b.nev === 'STUDIO_CONTENT_GITHUB_TOKEN');
  assert.match(pat.purpose, /^A tár-repó írása PAT-tal/);
  assert.equal(pat.line, 'all');
  // selfhost-github-app-setup D8: the PAT is an older site's credential; the walk writes the person's Apps
  assert.equal(pat.own, 'optional');
  assert.equal(pat.secret, true);
});

test('the real contract yields exactly the own-line required sets (pin, spec "Listing the own-line set")', () => {
  const set = ownSet();
  assert.deepEqual(names(set.preview.required), [
    'BLOB_READ_WRITE_TOKEN',
    'STUDIO_CONTENT_BACKEND',
    'STUDIO_CONTENT_BRANCH',
    'STUDIO_CONTENT_REPO',
    'STUDIO_ENABLED',
    'STUDIO_OAUTH_CLIENTS',
    'STUDIO_OAUTH_SIGNING_SECRET',
    'STUDIO_SESSION_SECRET',
    'STUDIO_TAR_WEBHOOK_SECRET',
  ]);
  assert.deepEqual(names(set.production.required), [
    'BLOB_READ_WRITE_TOKEN',
    'STUDIO_CONTENT_BACKEND',
    'STUDIO_CONTENT_BRANCH',
    'STUDIO_CONTENT_REPO',
    'STUDIO_TAR_WEBHOOK_SECRET',
  ]);
  // selfhost-github-app-setup D8: the content credential is the person's own App pair with the marker, or an older
  // site's PAT; each is optional in the listing, and the walk's `app` step writes the Apps
  for (const target of ['preview', 'production']) {
    for (const n of ['STUDIO_CONTENT_GITHUB_APP_ID', 'STUDIO_CONTENT_GITHUB_APP_KEY', 'STUDIO_OWN_LINE', 'STUDIO_CONTENT_GITHUB_TOKEN']) {
      assert.ok(names(set[target].optional).includes(n), `${target} ${n}`);
    }
  }
  assert.deepEqual(names(set.operator), [
    'STUDIO_CONTENT_TOKEN_SECRET',
    'STUDIO_CONTENT_TOKEN_SERVICE_URL',
    'STUDIO_DESIGN_SERVICE_URL',
    'STUDIO_KONZOL_KULCSOK',
    'STUDIO_PLUGIN_GIT_TOKEN',
    'STUDIO_PLUGIN_GIT_URL',
    'STUDIO_PLUGIN_GIT_USERNAME',
  ]);
  for (const n of ['STUDIO_RESEND_KEY', 'STUDIO_MAIL_FROM', 'STUDIO_LOGIN_THROTTLE', 'STUDIO_WRITE_TOKEN', 'STUDIO_AUDIT_BACKEND'])
    assert.ok(names(set.preview.optional).includes(n), n);
  const clients = set.preview.required.find((r) => r.name === 'STUDIO_OAUTH_CLIENTS');
  assert.match(clients.purpose, /aiplus-studio-claude=https:\/\/claude\.ai\/api\/mcp\/auth_callback/);
  // STUDIO_ENABLED never on Production
  assert.ok(![...set.production.required, ...set.production.optional].some((r) => r.name === 'STUDIO_ENABLED'));
});

test('the listing CLI: --list-line all exits 0 and prints no value; a bad argument exits 2', () => {
  const run = (...a) => {
    try {
      return { out: execFileSync('node', ['scripts/check-env.mjs', ...a], { cwd: ROOT, encoding: 'utf8', stdio: 'pipe' }), code: 0 };
    } catch (e) {
      return { out: String(e.stdout) + String(e.stderr), code: e.status };
    }
  };
  const ok = run('--list-line', 'all');
  assert.equal(ok.code, 0);
  assert.match(ok.out, /Operator-only — do NOT set/);
  assert.equal(JSON.parse(run('--list-line', 'all', '--json').out).preview.required.length, 9);
  assert.equal(run('--list-line', 'operator').code, 2);
  assert.equal(run('--frobnicate').code, 2);
});

test('E7: a core row without an English purpose is named; the listing reads the English line', () => {
  const src = valodi(MAG);
  const end = src.indexOf('\nSTUDIO_ENABLED=');
  const head = src.lastIndexOf('# @kotelezo', end);
  const block = src.slice(head, end);
  const bare = block.split('\n').filter((l) => !l.startsWith('# en:')).join('\n');
  assert.notEqual(bare, block, 'the row carries en lines to remove');
  const hibak = futtat({ mag: src.slice(0, head) + bare + src.slice(end) });
  assert.ok(hibak.some((h) => /^E7 \.env\.example:\d+ STUDIO_ENABLED:/.test(h)), hibak.join('\n'));
  assert.deepEqual(futtat().filter((h) => h.startsWith('E7')), [], 'the shipped contract has every English line');
  const rows = szerzodes('# @kotelezo @hatokor=mind\n# @line=all\n# Magyar cél.\n# en: English purpose,\n# en: second line.\nX_Y=\n', 'f');
  assert.equal(rows[0].purpose, 'Magyar cél.');
  assert.equal(rows[0].purposeEn, 'English purpose, second line.');
  assert.equal(ownLineSet({ mag: rows, berlo: [] }).production.required[0].purpose, 'English purpose, second line.');
});
