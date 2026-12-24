#!/usr/bin/env node
/**
 * EXISTING-SITE IMPORT — the tenant-import change, task 4.1 (design D6, spec `existing-site-import`).
 *
 *   node scripts/berlo/import-tar.mjs --forras <store checkout> --cel <new directory> --terkep <map.json> \
 *        --leiro <berlo.json> --allapot elo|epul [--elesitve <ISO time>] [--szaraz]
 *
 * Copies an existing content store (a checkout of its repo: the store root is `<forras>/content`, the repo layout
 * the provisioner writes) into a NEW directory, never in place. On the way it:
 * - renames block types and templates by the declared map (`blokkTipusok`, `sablonok`) in every page document of
 *   `pages/`, `pages-draft/` and `pages-archive/` — the fields `template`, `allow[]` and `blocks[].type`, nothing else
 *   (a block `id` is the instance's, menus and anchors point at it);
 * - writes `content/oldal.json` with the state the operator chose (`--allapot`), so an imported site never reads as
 *   `epul` by a missing file (`src/lib/oldal/read.ts` fails closed);
 * - writes `content/ceg.json` from the tenant descriptor's `org` in the core's shape (`src/lib/oldal/ceg.ts`); a valid
 *   `ceg.json` already in the source wins field by field, since the person wrote it;
 * - strips `content/editors.json` (the tenant gets fresh invites; the source's hashes never travel);
 * - keeps every other file byte-identical.
 *
 * Everything is decided in memory first. The counts are asserted and every page is validated with the core's own
 * read checks (`allowIgazitas` + `validatePage`, the extended type set = core types + exactly the map's `tenant-*`
 * names) BEFORE the first byte is written; any finding stops the run and nothing is written. The output is a pure
 * function of the input (no clock, sorted walk), so a second run on the same input gives the same bytes.
 *
 * Findings, one line each, so a mutation proof can target its own branch (`.claude/rules/mutation-proof.md`):
 * - `ERROR I1 <count>: várt <n>, talált <m> (<diff>)`   a declared count does not match
 * - `ERROR I2 <file>: ismeretlen …`                      a type or template the core and the map do not know
 * - `ERROR I3 <file>: …`                                 the core's page validation refuses the document
 * - `ERROR I4 térkép: …`                                 the map file is malformed
 * - `ERROR I5 leíró|ceg: …`                              the descriptor or the source's `ceg.json` is invalid
 * - `ERROR I6 cél: …`                                    the target is not a fresh directory outside the source
 * - `ERROR I7 <file>: …`                                 the source cannot be read safely (symlink, bad JSON, a
 *                                                        leftover old name after the renames)
 */
import { existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, renameSync, rmdirSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';

import { KNOWN_TYPES } from '../../src/lib/blocks/registry.ts';
import { KNOWN_TEMPLATES, allowFor } from '../../src/lib/blocks/templates.ts';
import { validatePage } from '../../src/lib/blocks/block-model.ts';
import { allowBovitve } from '../../src/lib/blocks/berlo-tipusok.ts';
import { TENANT_PREFIX, isTenantName } from '../../src/lib/blocks/tenant-names.ts';
import { allowIgazitas } from '../../src/lib/blocks/read.ts';
import { OLDAL_KULCS, isAllapot, oldalHibai, oldalJson } from '../../src/lib/oldal/allapot.ts';
import { CEG_KULCS, cegHibai, cegJson } from '../../src/lib/oldal/ceg.ts';
import { BerloLeiro } from './leiro.mjs';

// ⚠ Built from pieces on purpose: Tailwind reads `scripts/` for class candidates (see check-mag.mjs).
export const TAG = `[${'import'}-tar]`;

/** The store root inside a content repo checkout (`services/provisioner/src/oldal-allapot.ts` `OLDAL_UT`). */
export const TAR_GYOKER = 'content';
export const EDITORS = `${TAR_GYOKER}/editors.json`;
const OLDAL_UT = `${TAR_GYOKER}/${OLDAL_KULCS}`;
const CEG_UT = `${TAR_GYOKER}/${CEG_KULCS}`;
/** Page-document prefixes: published, draft, archive (`src/lib/blocks/document-key.ts`). */
const LAP_ELOTAGOK = ['pages/', 'pages-draft/', 'pages-archive/'].map((p) => `${TAR_GYOKER}/${p}`);
/** The tenant name rule of `berlo-tipusok.ts` (`NEV`), for block types and templates alike. */
const TENANT_NAME = new RegExp(`^${TENANT_PREFIX}[a-z0-9]+(-[a-z0-9]+)*$`);
const SZAMLALOK = ['lapok', 'blokkok', 'allow'];

const enc = new TextEncoder();
const dec = (b) => new TextDecoder('utf-8', { fatal: true }).decode(b);
const kanonikus = (doc) => `${JSON.stringify(doc, null, 2)}\n`;
const objektum = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/** The map file's faults; empty = valid. */
export function terkepHibai(t) {
  const h = [];
  if (!objektum(t)) return ['a térkép nem objektum'];
  for (const k of Object.keys(t)) if (!['v', 'leiras', 'blokkTipusok', 'sablonok', 'vart'].includes(k)) h.push(`ismeretlen mező: "${k}"`);
  if (t.v !== 1) h.push('a "v" 1 kell legyen');
  const parok = (nev, mag) => {
    const m = t[nev];
    if (!objektum(m)) return void h.push(`a "${nev}" objektum kell (régi név → új név)`);
    const celok = new Set();
    for (const [regi, uj] of Object.entries(m)) {
      if (mag.includes(regi)) h.push(`${nev}: „${regi}" mag-név — mag-típust vagy -sablont nem nevezünk át`);
      if (typeof uj !== 'string' || !TENANT_NAME.test(uj)) h.push(`${nev}: „${regi}" → ${JSON.stringify(uj)}: tenant-előtagú kebab-név kell (${TENANT_NAME})`);
      else if (mag.includes(uj)) h.push(`${nev}: „${uj}" ütközik egy mag-névvel`);
      if (celok.has(uj)) h.push(`${nev}: „${uj}" két régi névnek is célja`);
      celok.add(uj);
      if (uj in m) h.push(`${nev}: „${uj}" egyszerre cél és forrás (láncolt átnevezés)`);
    }
  };
  parok('blokkTipusok', KNOWN_TYPES);
  parok('sablonok', KNOWN_TEMPLATES);
  if (!objektum(t.vart)) h.push(`a "vart" objektum kell: { ${SZAMLALOK.join(', ')} }`);
  else {
    for (const k of Object.keys(t.vart)) if (!SZAMLALOK.includes(k)) h.push(`vart: ismeretlen számláló "${k}"`);
    for (const k of SZAMLALOK) if (!Number.isInteger(t.vart[k]) || t.vart[k] < 0) h.push(`vart.${k}: nemnegatív egész kell`);
  }
  return h;
}

/** Every file under `dir`, sorted, as `/`-separated paths relative to it; `.git` at the top is not content. */
function bejar(dir, hibak) {
  const ki = [];
  const lep = (d) => {
    for (const n of readdirSync(d).sort()) {
      const ut = join(d, n);
      const r = relative(dir, ut).split(sep).join('/');
      if (r === '.git') continue;
      const st = lstatSync(ut);
      if (st.isSymbolicLink()) hibak.push(`ERROR I7 ${r}: szimbolikus link — a forrás csak valódi fájlokat tartalmazhat`);
      else if (st.isDirectory()) lep(ut);
      else if (st.isFile()) ki.push(r);
      else hibak.push(`ERROR I7 ${r}: nem közönséges fájl`);
    }
  };
  lep(dir);
  return ki;
}

/** `content/pages-archive/a__b.hu.draft.json` → `{ path: 'a/b', locale: 'hu' }` (for the core's messages). */
function lapAzonosito(f) {
  const nev = f.slice(f.lastIndexOf('/') + 1);
  const m = /^(.+?)\.([a-z]{2})(?:\.earlier-[0-9a-f]{12})?(?:\.draft|\.saved-draft)?\.json$/.exec(nev);
  return m ? { path: m[1].replaceAll('__', '/'), locale: m[2] } : { path: nev, locale: '?' };
}

/** Collects every string value equal to one of `nevek`, with its JSON path. */
function maradekok(v, nevek, ut = '', ki = []) {
  if (typeof v === 'string') {
    if (nevek.has(v)) ki.push(`${ut || '(gyökér)'} = "${v}"`);
  } else if (Array.isArray(v)) v.forEach((x, i) => maradekok(x, nevek, `${ut}[${i}]`, ki));
  else if (objektum(v)) for (const [k, x] of Object.entries(v)) maradekok(x, nevek, ut ? `${ut}.${k}` : k, ki);
  return ki;
}

/** The descriptor's `org` in the core's `ceg.json` shape (only the fields it has). */
export function cegLeirobol(leiro) {
  const o = leiro.org ?? {};
  const ki = { v: 1 };
  // `null` (the site shows none, studio-self-host-setup D5) is skipped like a missing value: the store refuses an empty
  // phone or tax number (`cegHibai`).
  if (o.phone !== undefined && o.phone !== null) ki.telefon = o.phone;
  if (o.contactEmail !== undefined) ki.email = o.contactEmail;
  if (o.taxNumber !== undefined && o.taxNumber !== null) ki.adoszam = o.taxNumber;
  if (Array.isArray(o.serviceArea) && o.serviceArea.length > 0) ki.terulet = o.serviceArea;
  return ki;
}

/**
 * THE PLAN: every output file in memory, the counts, and the findings. Writes nothing.
 * @returns {{ fajlok: Map<string, Uint8Array>, szamok: object, tipusonkent: object, deklaraciok: object, hibak: string[], figyelmeztetesek: string[], info: string[] }}
 */
export function tervez({ forras, terkep, leiro, allapot, elesitve }) {
  const hibak = [];
  const figyelmeztetesek = [];
  const info = [];
  const fajlok = new Map();
  const szamok = { lapok: 0, blokkok: 0, allow: 0, dokumentumok: 0, ismeretlen: 0 };
  const tipusonkent = {};
  const deklaraciok = {};
  const ures = { fajlok, szamok, tipusonkent, deklaraciok, hibak, figyelmeztetesek, info };

  for (const h of terkepHibai(terkep)) hibak.push(`ERROR I4 térkép: ${h}`);
  const leiroEll = BerloLeiro.safeParse(leiro);
  if (!leiroEll.success) for (const i of leiroEll.error.issues) hibak.push(`ERROR I5 leíró: ${i.path.join('.') || '(gyökér)'}: ${i.message}`);
  if (!isAllapot(allapot)) hibak.push(`ERROR I5 oldal: az --allapot "epul" vagy "elo" kell, nem ${JSON.stringify(allapot)}`);
  if (!existsSync(join(forras, TAR_GYOKER)) || !lstatSync(join(forras, TAR_GYOKER)).isDirectory()) {
    hibak.push(`ERROR I7 ${TAR_GYOKER}/: a forrásban nincs tár-gyökér (a tár-repó kicsekkolt fáját add meg)`);
  }
  if (hibak.length > 0) return ures;

  const blokkMap = terkep.blokkTipusok;
  const sablonMap = terkep.sablonok;
  const ismertTipusok = [...KNOWN_TYPES, ...Object.values(blokkMap)];
  const ismertSablonok = [...KNOWN_TEMPLATES, ...Object.values(sablonMap)];
  const regiNevek = new Set([...Object.keys(blokkMap), ...Object.keys(sablonMap)]);

  let forrasOldal = null;
  let forrasCeg = null;
  for (const f of bejar(forras, hibak)) {
    const bytes = new Uint8Array(readFileSync(join(forras, f)));
    if (f === EDITORS) {
      info.push(`${EDITORS} levéve (a bérlő friss meghívókat kap)`);
      continue;
    }
    if (f === OLDAL_UT || f === CEG_UT) {
      let raw;
      try {
        raw = JSON.parse(dec(bytes));
      } catch {
        raw = undefined;
      }
      if (f === OLDAL_UT) forrasOldal = raw !== undefined && oldalHibai(raw).length === 0 ? raw : null;
      else if (raw === undefined || cegHibai(raw).length > 0) {
        const mezok = raw === undefined ? 'nem értelmezhető JSON' : cegHibai(raw).map((x) => x.mezo).join(', ');
        hibak.push(`ERROR I5 ceg: a forrás ${CEG_UT}-ja érvénytelen (${mezok}) — javítsd a forrásban, vagy vedd ki`);
      } else forrasCeg = raw;
      continue; // both are written below
    }
    if (!LAP_ELOTAGOK.some((p) => f.startsWith(p)) || !f.endsWith('.json')) {
      fajlok.set(f, bytes);
      continue;
    }

    // A page document: rename, count, then validate with the core's own read checks.
    let doc;
    try {
      doc = JSON.parse(dec(bytes));
    } catch (err) {
      hibak.push(`ERROR I7 ${f}: nem értelmezhető JSON (${err.message})`);
      continue;
    }
    if (!objektum(doc) || !Array.isArray(doc.allow) || !Array.isArray(doc.blocks) || typeof doc.template !== 'string') {
      hibak.push(`ERROR I7 ${f}: nem lap-dokumentum (template, allow[], blocks[] kell)`);
      continue;
    }
    szamok.dokumentumok++;
    let valtozott = false;
    if (doc.template in sablonMap) {
      tipusonkent[doc.template] = (tipusonkent[doc.template] ?? 0) + 1;
      doc.template = sablonMap[doc.template];
      szamok.lapok++;
      valtozott = true;
    }
    doc.allow = doc.allow.map((t) => {
      if (!(t in blokkMap)) return t;
      szamok.allow++;
      valtozott = true;
      return blokkMap[t];
    });
    for (const b of doc.blocks) {
      if (objektum(b) && b.type in blokkMap) {
        tipusonkent[b.type] = (tipusonkent[b.type] ?? 0) + 1;
        b.type = blokkMap[b.type];
        szamok.blokkok++;
        valtozott = true;
      }
    }

    const { path, locale } = lapAzonosito(f);
    if (!leiro.locales.includes(locale)) figyelmeztetesek.push(`${f}: a(z) "${locale}" nyelv nincs a leíró locales listáján — a bérlő nem szolgálja ki`);
    if (!ismertSablonok.includes(doc.template)) {
      szamok.ismeretlen++;
      hibak.push(`ERROR I2 ${f}: ismeretlen sablon "${doc.template}" — se a mag, se a térkép nem ismeri`);
    }
    const ismeretlen = [...new Set([...doc.allow, ...doc.blocks.map((b) => b?.type)])].filter((t) => !ismertTipusok.includes(t));
    for (const t of ismeretlen) {
      szamok.ismeretlen++;
      hibak.push(`ERROR I2 ${f}: ismeretlen blokktípus "${t}" — se a mag, se a térkép nem ismeri`);
    }
    if (ismertSablonok.includes(doc.template) && ismeretlen.length === 0) {
      const sajat = doc.allow.filter((t) => isTenantName(t));
      for (const t of sajat) (deklaraciok[t] ??= new Set()).add(doc.template);
      try {
        if (KNOWN_TEMPLATES.includes(doc.template)) {
          // The core read path: the core part of `allow` equals the template's; the tenant types the document carries
          // are the ones the tenant must declare on this template (`berlo.blockTypes[].templates`).
          const vart = allowBovitve(allowFor(doc.template), doc.template, sajat.map((type) => ({ type, label: type, templates: [doc.template] })));
          validatePage(allowIgazitas(structuredClone(doc), path, locale, vart), ismertTipusok);
        } else {
          // A tenant template: the core cannot know its allow list, so it checks the document against itself.
          validatePage(doc, ismertTipusok);
        }
      } catch (err) {
        hibak.push(`ERROR I3 ${f}: ${err.message}`);
      }
    }

    if (!valtozott) {
      fajlok.set(f, bytes);
      continue;
    }
    if (dec(bytes) !== kanonikus(JSON.parse(dec(bytes)))) figyelmeztetesek.push(`${f}: a forrás nem kanonikus JSON — az átnevezett dokumentum kanonikus alakban íródik`);
    const kesz = enc.encode(kanonikus(doc));
    // A block `id` is the instance's name and may equal a type name; anchors and menus point at it, so it stays.
    const maradt = maradekok(doc, regiNevek).filter((m) => !/^blocks\[\d+\]\.id = /.test(m));
    if (maradt.length > 0) hibak.push(`ERROR I7 ${f}: régi név maradt az átnevezés után: ${maradt.join('; ')}`);
    fajlok.set(f, kesz);
  }

  // No old name may survive anywhere else in the store either (a reference the map does not cover).
  for (const [f, bytes] of fajlok) {
    if (!f.startsWith(`${TAR_GYOKER}/`) || !f.endsWith('.json') || LAP_ELOTAGOK.some((p) => f.startsWith(p))) continue;
    let raw;
    try {
      raw = JSON.parse(dec(bytes));
    } catch {
      continue; // not ours to judge; copied byte-identical
    }
    const maradt = maradekok(raw, regiNevek);
    if (maradt.length > 0) hibak.push(`ERROR I7 ${f}: régi név a lap-dokumentumokon kívül: ${maradt.join('; ')} — a térkép ezt nem fedi`);
  }

  // The declared counts — asserted BEFORE anything is written.
  for (const k of SZAMLALOK) {
    const vart = terkep.vart[k];
    const talalt = szamok[k];
    if (vart !== talalt) {
      const kul = talalt - vart;
      hibak.push(`ERROR I1 ${k}: várt ${vart}, talált ${talalt} (${kul > 0 ? '+' : '−'}${Math.abs(kul)}) — típusonként: ${JSON.stringify(tipusonkent)}`);
    }
  }

  // oldal.json: the operator's state. The go-live time is kept from the source only when both say `elo`.
  const ido = elesitve ?? (allapot === 'elo' && forrasOldal?.allapot === 'elo' ? forrasOldal.elesitve : undefined);
  try {
    fajlok.set(OLDAL_UT, enc.encode(oldalJson({ v: 1, allapot, ...(ido !== undefined ? { elesitve: ido } : {}) })));
  } catch (err) {
    hibak.push(`ERROR I5 oldal: ${err.message}`);
  }
  // ceg.json: the descriptor's facts, the source's own file laid over them.
  const ceg = { ...cegLeirobol(leiro), ...(forrasCeg ?? {}) };
  try {
    fajlok.set(CEG_UT, enc.encode(cegJson(ceg)));
    const mezok = Object.keys(ceg).filter((k) => k !== 'v');
    info.push(`${CEG_UT}: ${mezok.length} mező (${mezok.join(', ') || '—'})${forrasCeg ? `; a forrásból megtartva: ${Object.keys(forrasCeg).filter((k) => k !== 'v').join(', ')}` : ''}`);
  } catch (err) {
    hibak.push(`ERROR I5 ceg: ${err.message}`);
  }

  return { fajlok: new Map([...fajlok].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))), szamok, tipusonkent, deklaraciok: Object.fromEntries(Object.entries(deklaraciok).map(([t, s]) => [t, [...s].sort()])), hibak, figyelmeztetesek, info };
}

/** The target's faults: it must be new (or an empty directory) and outside the source, and the source outside it. */
export function celHibai(forras, cel) {
  const f = resolve(forras);
  const c = resolve(cel);
  const belul = (a, b) => a === b || a.startsWith(b + sep);
  if (belul(c, f)) return [`ERROR I6 cél: ${c} a forráson belül van (vagy azonos vele) — az import sosem ír helyben`];
  if (belul(f, c)) return [`ERROR I6 cél: ${c} tartalmazza a forrást`];
  if (existsSync(c) && (!lstatSync(c).isDirectory() || readdirSync(c).length > 0)) {
    return [`ERROR I6 cél: ${c} létezik és nem üres könyvtár — az import nem ír felül; adj új könyvtárat, vagy töröld az előző előnézetet`];
  }
  return [];
}

/** Writes the plan into a sibling temp directory, then renames it into place (the target is complete or absent). */
export function vegrehajt(terv, cel) {
  const c = resolve(cel);
  const tmp = `${c}.import-${process.pid}`;
  for (const [f, bytes] of terv.fajlok) {
    mkdirSync(dirname(join(tmp, f)), { recursive: true });
    writeFileSync(join(tmp, f), bytes);
  }
  if (existsSync(c)) rmdirSync(c); // empty, checked by celHibai
  renameSync(tmp, c);
}

/** The whole run: plan, check, write. Returns the plan; `irt` says whether the target was written. */
export function importTar({ forras, cel, terkep, leiro, allapot, elesitve, szaraz = false, naplo = console }) {
  const terv = tervez({ forras, terkep, leiro, allapot, elesitve });
  terv.hibak.unshift(...celHibai(forras, cel));
  naplo.log(`${TAG} INFO forrás ${resolve(forras)} → cél ${resolve(cel)}${szaraz ? ' (száraz futás)' : ''}`);
  for (const i of terv.info) naplo.log(`${TAG} INFO ${i}`);
  for (const w of terv.figyelmeztetesek) naplo.warn(`${TAG} WARNING ${w}`);
  naplo.log(
    `${TAG} INFO dokumentumok ${terv.szamok.dokumentumok}, átnevezve: lapok ${terv.szamok.lapok}, blokkok ${terv.szamok.blokkok}, ` +
      `allow ${terv.szamok.allow}; ismeretlen típus ${terv.szamok.ismeretlen} — típusonként ${JSON.stringify(terv.tipusonkent)}`,
  );
  for (const [t, s] of Object.entries(terv.deklaraciok)) naplo.log(`${TAG} INFO a bérlő deklarálja: ${t} → ${s.join(', ')}`);
  if (terv.hibak.length > 0) {
    for (const h of terv.hibak) naplo.error(`${TAG} ${h}`);
    naplo.error(`${TAG} ERROR ${terv.hibak.length} hiba — semmi nem íródott`);
    return { ...terv, irt: false };
  }
  if (szaraz) {
    naplo.log(`${TAG} INFO száraz futás: ${terv.fajlok.size} fájl íródna — semmi nem íródott`);
    return { ...terv, irt: false };
  }
  vegrehajt(terv, cel);
  naplo.log(`${TAG} INFO kész: ${terv.fajlok.size} fájl → ${resolve(cel)}`);
  return { ...terv, irt: true };
}

function main() {
  const args = process.argv.slice(2);
  const ertek = (n) => {
    const i = args.indexOf(n);
    return i >= 0 ? args[i + 1] : undefined;
  };
  const kell = ['--forras', '--cel', '--terkep', '--leiro', '--allapot'];
  const hianyzik = kell.filter((n) => ertek(n) === undefined);
  if (hianyzik.length > 0) {
    console.error(`${TAG} ERROR hiányzó kapcsoló: ${hianyzik.join(', ')}`);
    console.error('  node scripts/berlo/import-tar.mjs --forras <tár-checkout> --cel <új könyvtár> --terkep <térkép.json> --leiro <berlo.json> --allapot elo|epul [--elesitve <ISO>] [--szaraz]');
    process.exit(2);
  }
  const json = (n) => {
    try {
      return JSON.parse(readFileSync(ertek(n), 'utf8'));
    } catch (err) {
      console.error(`${TAG} ERROR ${n} ${ertek(n)}: nem olvasható JSON (${err.message})`);
      process.exit(2);
    }
  };
  const { irt, hibak } = importTar({
    forras: ertek('--forras'),
    cel: ertek('--cel'),
    terkep: json('--terkep'),
    leiro: json('--leiro'),
    allapot: ertek('--allapot'),
    elesitve: ertek('--elesitve'),
    szaraz: args.includes('--szaraz'),
  });
  process.exit(irt || hibak.length === 0 ? 0 : 1);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
