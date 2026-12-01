#!/usr/bin/env node
/**
 * A KÖRNYEZETI SZERZŐDÉS KAPUJA — `studio-packaging` 1.3 (design D12, spec env-contract).
 *
 *   npm run check:env
 *
 * A leltár (`scripts/env-leltar.mjs`) és a két szerződés-fájl összevetése:
 *
 * - `ERROR E0 <fájl>:<sor> <név>`  a bejegyzés nem a D12 alakú: hiányzik a
 *                                  `# @kotelezo|@valaszthato @hatokor=…` sor, vagy a hatókör ismeretlen
 * - `ERROR E1 <név>`               a forrás olvassa, egyik szerződés-fájl sem sorolja
 * - `ERROR E2 <név>`               a szerződés sorolja, semmi nem olvassa, és nem `platform` hatókörű
 * - `ERROR E3 <név>`               rossz fájlban áll: a mag `.env.example`-je csak bérlő által olvasott
 *                                  nevet sorol, vagy egy mag által olvasott név csak a bérlő-fájlban áll
 *                                  (a `studio-core` csak a `.env.example`-t viszi)
 * - `ERROR E4 <név>`               mindkét fájl sorolja
 * - `ERROR E5 <csoport>[/<ág>]`    a `# @kizaro=<csoport>/<ág>` kizáró csoport hibás: egyetlen ága van,
 *                                  a tagok hatóköre eltér, egy ágon belül kevert a kötelezőség, vagy
 *                                  nem PONTOSAN EGY ága kötelező (a felállító ága)
 *                                  (a hibás alakú `@kizaro` sor E0); an exclusive branch whose members
 *                                  carry different deployment lines (studio-self-host-mode D1)
 * - `ERROR E6 <file>:<line> <name>` a `.env.example` row scoped to production, preview or `mind` has no
 *                                  `# @line=all|operator [@own=required|optional] [@secret]` tag line,
 *                                  or the tag line is malformed (studio-self-host-mode D1). Rows of
 *                                  `.env.berlo.example` default to `all`, optional (D4).
 *
 *   node scripts/check-env.mjs --list-line all
 *
 * prints the own-line env set per Vercel environment (required, optional, operator-only) from both
 * contracts, with each row's purpose and secret mark. Never a value: the contract holds none.
 *
 * A mutációs bizonyítás a `check-env.test.mjs`-ben, a célzott hibasorra illesztve.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { ROOT, leltar } from './env-leltar.mjs';

const TAG = `[${'check'}:env]`;
const HATOKOR = /^(production|preview:[a-z0-9._/-]+|mind|helyi|platform)$/;
const KIZARO = /^[a-z0-9-]+\/[a-z0-9-]+$/;
/** Deployment lines (studio-self-host-mode D1): `all` runs on every deployment, `operator` only on the operator's. */
export const LINES = ['all', 'operator'];
/** Scopes that reach Vercel and so need a line tag. */
const VERCEL_SCOPES = new Set(['production', 'preview:dev', 'mind']);
const LINE_TAG = /^#\s*@line=(\S*)((?:\s+\S+)*)\s*$/;

/** Parses the tokens after `@line=…`; returns `{own?, secret}` or `{error}`. */
function lineTokens(rest) {
  const out = { secret: false };
  for (const tok of rest.trim().split(/\s+/).filter(Boolean)) {
    const own = /^@own=(required|optional)$/.exec(tok);
    if (own && out.own === undefined) out.own = own[1];
    else if (tok === '@secret' && !out.secret) out.secret = true;
    else return { error: `unknown or repeated tag token: ${tok}` };
  }
  return out;
}

/** Egy szerződés-fájl bejegyzései: [{ nev, sor, kotelezo, hatokor, hiba? }]. */
export function szerzodes(szoveg, fajl) {
  const sorok = szoveg.split('\n');
  const ki = [];
  let jelolo = null; // az utolsó, még fel nem használt @-sor
  sorok.forEach((sor, i) => {
    const t = sor.trim();
    if (t === '') return;
    const m = /^#\s*@(kotelezo|valaszthato)\s+@hatokor=(\S+)\s*$/.exec(t);
    if (m) {
      jelolo = { kotelezo: m[1] === 'kotelezo', hatokor: m[2], sor: i + 1 };
      return;
    }
    // `# @kizaro=<csoport>/<ág>` — a fejléc UTÁNI sor; a fejléc formátuma ezért változatlan
    // (a felállító szigorú fejléc-mintája így a kizárás-sort magyarázó kommentként átlépi).
    const kz = /^#\s*@kizaro=(\S*)\s*$/.exec(t);
    if (kz) {
      if (jelolo) jelolo.kizaro = kz[1];
      return;
    }
    // `# @line=all|operator [@own=…] [@secret]` — its own line after the header, like `@kizaro`,
    // so the provisioner's strict header pattern is unaffected (studio-self-host-mode D1).
    const lt = LINE_TAG.exec(t);
    if (lt) {
      if (jelolo) {
        const tok = lineTokens(lt[2]);
        if (jelolo.line !== undefined) jelolo.lineError = 'more than one `@line` tag line';
        else if (!LINES.includes(lt[1])) jelolo.lineError = `unknown line: ${lt[1] || '(empty)'} (use all|operator)`;
        else if (tok.error) jelolo.lineError = tok.error;
        jelolo.line = lt[1];
        if (!tok.error) Object.assign(jelolo, { own: tok.own, secret: tok.secret });
      }
      return;
    }
    // `# en: …` — the row's purpose in English, beside the Hungarian one; several lines are joined
    const en = /^#\s*en:\s?(.*)$/.exec(t);
    if (en) {
      if (jelolo) jelolo.purposeEn = jelolo.purposeEn === undefined ? en[1].trim() : `${jelolo.purposeEn} ${en[1].trim()}`;
      return;
    }
    const v = /^#?\s*([A-Z][A-Z0-9_]*)=/.exec(t);
    if (!v) {
      // the first plain comment line after the header is the row's purpose
      if (jelolo && jelolo.purpose === undefined && t.startsWith('#') && !/^#\s*@/.test(t))
        jelolo.purpose = t.replace(/^#\s?/, '');
      return;
    }
    const bej = { nev: v[1], sor: i + 1, fajl };
    if (!jelolo) bej.hiba = 'no `# @kotelezo|@valaszthato @hatokor=…` line before it';
    else if (!HATOKOR.test(jelolo.hatokor)) bej.hiba = `unknown scope: ${jelolo.hatokor}`;
    else if (jelolo.kizaro !== undefined && !KIZARO.test(jelolo.kizaro))
      bej.hiba = `malformed exclusion tag: @kizaro=${jelolo.kizaro} (form: <group>/<branch>)`;
    else {
      Object.assign(bej, { kotelezo: jelolo.kotelezo, hatokor: jelolo.hatokor });
      if (jelolo.purpose !== undefined) bej.purpose = jelolo.purpose;
      if (jelolo.purposeEn !== undefined) bej.purposeEn = jelolo.purposeEn;
      if (jelolo.lineError) bej.lineError = jelolo.lineError;
      else if (jelolo.line !== undefined)
        Object.assign(bej, { line: jelolo.line, secret: jelolo.secret, ...(jelolo.own ? { own: jelolo.own } : {}) });
      if (jelolo.kizaro) {
        const [csoport, ag] = jelolo.kizaro.split('/');
        bej.kizaro = { csoport, ag };
      }
    }
    ki.push(bej);
    jelolo = null;
  });
  return ki;
}

/** A row's deployment line; a tenant row (or an untagged local/platform row) counts as `all`. */
export function rowLine(b) {
  return b.line ?? (b.hol === 'mag' && VERCEL_SCOPES.has(b.hatokor) ? undefined : 'all');
}

/** Whether the own line needs the row: `@own=…` where given, else the header's required tag. */
export function ownRequired(b) {
  return b.own ? b.own === 'required' : b.kotelezo === true;
}

/** The Vercel environments a scope reaches. */
export function scopeTargets(hatokor) {
  if (hatokor === 'production') return ['production'];
  if (hatokor === 'preview:dev') return ['preview'];
  if (hatokor === 'mind') return ['production', 'preview'];
  return [];
}

/**
 * The own-line env set (studio-self-host-mode D3): per environment the rows an own-line site needs and
 * the optional ones, and apart from them the operator-only rows. Pure; reads both contracts.
 */
export function ownLineSet({ mag, berlo }) {
  const rows = [...mag.map((b) => ({ ...b, hol: 'mag' })), ...berlo.map((b) => ({ ...b, hol: 'berlo' }))].filter(
    (b) => !b.hiba && !b.lineError && VERCEL_SCOPES.has(b.hatokor),
  );
  const view = (b) => ({
    name: b.nev,
    // the listing is English (model- and developer-facing); the Hungarian purpose only where no English one exists
    purpose: b.purposeEn ?? b.purpose ?? '',
    secret: b.secret === true,
    ...(b.kizaro ? { group: `${b.kizaro.csoport}/${b.kizaro.ag}` } : {}),
  });
  const out = { production: { required: [], optional: [] }, preview: { required: [], optional: [] }, operator: [] };
  for (const b of rows) {
    if (rowLine(b) === 'operator') {
      out.operator.push({ ...view(b), targets: scopeTargets(b.hatokor) });
      continue;
    }
    for (const t of scopeTargets(b.hatokor)) out[t][ownRequired(b) ? 'required' : 'optional'].push(view(b));
  }
  return out;
}

/** The listing as text: model- and developer-facing English, never a value. */
export function formatOwnLineSet(set) {
  const line = (r) => `  ${r.name}${r.secret ? '  [secret: store as sensitive]' : ''}${r.purpose ? `\n      ${r.purpose}` : ''}`;
  const parts = [];
  for (const [env, label] of [['production', 'Production'], ['preview', 'Preview, branch dev (the Studio)']]) {
    parts.push(`${label} — required:`, ...set[env].required.map(line));
    parts.push(`${label} — optional:`, ...set[env].optional.map(line));
  }
  parts.push('Operator-only — do NOT set on your own deployment:', ...set.operator.map(line));
  parts.push(
    '',
    'A row scoped to both environments is set as two Vercel rows on the own line: one for Production, one for Preview limited to branch dev.',
    'BLOB_READ_WRITE_TOKEN is the exception: the Blob store binding writes it as one sensitive row for Production and every Preview branch.',
  );
  return parts.join('\n');
}

/** A kapu: a hibasorok listája. Tiszta függvény — a teszt ezen mutál. */
export function ellenoriz({ nevek, mag, berlo }) {
  const hibak = [];
  const bejegyzesek = [...mag.map((b) => ({ ...b, hol: 'mag' })), ...berlo.map((b) => ({ ...b, hol: 'berlo' }))];
  for (const b of bejegyzesek) if (b.hiba) hibak.push(`E0 ${b.fajl}:${b.sor} ${b.nev}: ${b.hiba}`);
  // E6 — every core row that reaches Vercel names its deployment line (tenant rows default to `all`).
  for (const b of bejegyzesek) {
    if (b.hiba) continue;
    if (b.lineError) hibak.push(`E6 ${b.fajl}:${b.sor} ${b.nev}: ${b.lineError}`);
    else if (b.hol === 'mag' && VERCEL_SCOPES.has(b.hatokor) && b.line === undefined)
      hibak.push(`E6 ${b.fajl}:${b.sor} ${b.nev}: no deployment line; add "# @line=all" or "# @line=operator" after the header`);
  }
  // E7 — every core row has its purpose in English (`# en: …`), so an outsider can read the contract.
  for (const b of bejegyzesek) {
    if (b.hiba || b.hol !== 'mag') continue;
    if (!b.purposeEn) hibak.push(`E7 ${b.fajl}:${b.sor} ${b.nev}: no English purpose; add a "# en: <one line>" comment before the variable`);
  }
  const szerint = new Map();
  for (const b of bejegyzesek) szerint.set(b.nev, [...(szerint.get(b.nev) ?? []), b]);

  for (const [nev, e] of [...nevek].sort(([a], [b]) => a.localeCompare(b))) {
    const bs = szerint.get(nev);
    if (!bs) {
      hibak.push(`E1 ${nev}: read (${e.helyek[0]}), but no contract file lists it`);
      continue;
    }
    if (bs.length > 1) {
      hibak.push(`E4 ${nev}: both .env.example and .env.berlo.example list it`);
      continue;
    }
    const [b] = bs;
    if (e.mag && b.hol === 'berlo')
      hibak.push(`E3 ${nev}: a core file reads it (${e.helyek[0]}), but only .env.berlo.example lists it`);
    if (!e.mag && b.hol === 'mag')
      hibak.push(`E3 ${nev}: only a tenant addition reads it (${e.helyek[0]}), yet the core .env.example lists it`);
  }
  // E5 — a kizáró csoportok: ≥ 2 ág, közös hatókör, egy ágon belül egyforma kötelezőség, és
  // PONTOSAN EGY kötelező ág (a felállító ága). Kettő esetén a felállító mindkettőt követelné,
  // nulla esetén egyiket sem — a futásidő viszont pontosan egyet kér.
  const csoportok = new Map();
  for (const b of bejegyzesek) {
    if (!b.kizaro) continue;
    const cs = csoportok.get(b.kizaro.csoport) ?? [];
    cs.push(b);
    csoportok.set(b.kizaro.csoport, cs);
  }
  for (const [csoport, bs] of [...csoportok].sort(([a], [b]) => a.localeCompare(b))) {
    const agak = new Map();
    for (const b of bs) agak.set(b.kizaro.ag, [...(agak.get(b.kizaro.ag) ?? []), b]);
    const nevsor = bs.map((b) => b.nev).join(', ');
    if (agak.size < 2) hibak.push(`E5 ${csoport}: the exclusive group has a single branch (${nevsor}), so nothing is excluded`);
    if (new Set(bs.map((b) => b.hatokor)).size > 1)
      hibak.push(`E5 ${csoport}: the group's members have different scopes (${bs.map((b) => `${b.nev}=${b.hatokor}`).join(', ')})`);
    for (const [ag, tagok] of agak) {
      if (new Set(tagok.map((b) => b.kotelezo)).size > 1)
        hibak.push(`E5 ${csoport}/${ag}: the branch mixes required and optional members (${tagok.map((b) => b.nev).join(', ')})`);
      if (new Set(tagok.map(rowLine)).size > 1)
        hibak.push(`E5 ${csoport}/${ag}: the branch's members carry different deployment lines (${tagok.map((b) => `${b.nev}=${rowLine(b)}`).join(', ')})`);
    }
    const kotelezoAgak = [...agak].filter(([, tagok]) => tagok.every((b) => b.kotelezo)).map(([ag]) => ag);
    if (kotelezoAgak.length !== 1)
      hibak.push(`E5 ${csoport}: exactly one required branch is needed, found ${kotelezoAgak.length} (${kotelezoAgak.join(', ') || '—'})`);
  }

  for (const [nev, bs] of szerint) {
    if (nevek.has(nev)) continue;
    for (const b of bs) {
      if (b.hiba || b.hatokor === 'platform') continue;
      hibak.push(`E2 ${nev}: listed at ${b.fajl}:${b.sor}, but nothing reads it`);
    }
  }
  return hibak;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const olvas = (f) => szerzodes(readFileSync(join(ROOT, f), 'utf8'), f);
  const args = process.argv.slice(2);
  if (args.length) {
    // The listing only; usage errors exit 2 (aiplus-exit-codes v1, cli USAGE).
    const i = args.indexOf('--list-line');
    const json = args.includes('--json');
    const known = args.every((a, k) => a === '--list-line' || a === '--json' || (k === i + 1 && i >= 0));
    if (i < 0 || args[i + 1] !== 'all' || !known) {
      console.error(`${TAG} usage: node scripts/check-env.mjs [--list-line all [--json]]`);
      process.exit(2);
    }
    const set = ownLineSet({ mag: olvas('.env.example'), berlo: olvas('.env.berlo.example') });
    console.log(json ? JSON.stringify(set, null, 2) : formatOwnLineSet(set));
    process.exit(0);
  }
  const nevek = leltar();
  const mag = olvas('.env.example');
  const berlo = olvas('.env.berlo.example');
  const hibak = ellenoriz({ nevek, mag, berlo });
  for (const h of hibak) console.error(`ERROR ${h}`);
  if (hibak.length) {
    console.error(`${TAG} ${hibak.length} error(s)`);
    process.exit(1);
  }
  const magOlv = [...nevek.values()].filter((e) => e.mag).length;
  console.log(
    `${TAG} ✓ ${nevek.size} names read (core ${magOlv}, tenant ${nevek.size - magOlv}) · contract: .env.example ${mag.length}, .env.berlo.example ${berlo.length}`,
  );
}
