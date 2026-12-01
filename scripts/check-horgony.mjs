#!/usr/bin/env node
/**
 * A HORGONY-LEFEDETTSÉG — `studio-preview-editing` 1.4 · H6–H8.
 *
 * ```bash
 * npm run check:horgony                                   # localhost:3000, a `content/` tár ellen
 * HORGONY_URL=http://localhost:3000 HORGONY_TAR=.set/studio-dev/content npm run check:horgony
 * npm run check:horgony -- --rogzit                        # a mért értéket írja küszöbnek
 * npm run check:horgony -- --verbose                       # a horgony nélküli mezők listája
 * ```
 *
 * Az előnézet-szerkesztő csak azt a szöveget tudja megfogni, ami `data-blokk-id` +
 * `data-mezo-ut` horgonyt visel. Ez a kapu a RENDERELT lapokon méri, a tár dokumentumaiból
 * számolt szerkeszthető mezőkhöz képest, blokktípusonként.
 *
 *   H6 — típusonként a lefedettség (horgonyzott / szerkeszthető) nem csökkenhet a
 *        `horgony-kuszob.json`-ban rögzített mért érték alá.
 *   H7 — minden horgony LÉTEZŐ, szerkeszthető mezőre mutat (a blokk létezik a lapon, és az
 *        út a props-fájában szerkeszthető szöveg). A rossz út rosszabb a hiányzónál: a
 *        szerkesztő egy másik mezőt írna át, mint amit a látogató lát.
 *   H8 — minden lap elérhető (200). ⚠ A némán kimaradt lap 0 horgonyt adna, és a H6 a
 *        MARADÉK lapokon mérne — zöld volna, amíg a lefedettség el nem tűnik.
 *
 * ## ⚠ MIÉRT NEM RÉSZE A `npm run check`-nek
 *
 * Renderelt HTML kell hozzá, tehát futó szerver. A `check` lánc minden kapuja statikus.
 * A szervert a tárnak MEG KELL egyeznie a `HORGONY_TAR`-ral: más tár → más blokk-azonosítók
 * és más props, a H7 ekkor jogosan bukik.
 *
 * A bukás a konkrét állítást nevezi meg (`ERROR H<n>`) — `.claude/rules/mutation-proof.md`.
 */
import process from 'node:process';
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import { mezoFa } from '../src/lib/studio/mezo-fa.ts';
import { isPublished } from '../src/lib/blocks/block-model.ts';
import { SESSION_COOKIE, signSession } from '../src/lib/studio/session.ts';

const LABEL = '[check:horgony]';
const BASE = (process.env.HORGONY_URL ?? 'http://localhost:3000').replace(/\/+$/, '');
const TAR = process.env.HORGONY_TAR ?? 'content';
const KUSZOB_FAJL = path.join(import.meta.dirname, 'horgony-kuszob.json');
const ROGZIT = process.argv.includes('--rogzit');
const VERBOSE = process.argv.includes('--verbose');

/*
 * ⚠ ELŐNÉZET-MÓD (`page-draft-layer` 4.3): `HORGONY_ELONEZET=1` a Studio draft-előnézetét kéri
 * (`/studio/elonezet/<út>/`) a nyilvános út helyett, belépett sessionnel — a Studio-iframe EZT tölti.
 * A dokumentum draft-first: ha a tárban draft áll, a horgonyokat ahhoz mérjük.
 * Kell: `STUDIO_SESSION_SECRET` (a futó példányé) és `HORGONY_SZERKESZTO` (alapból `dev-admin`).
 */
const ELONEZET = process.env.HORGONY_ELONEZET === '1';
let suti = null;
if (ELONEZET) {
  const titok = process.env.STUDIO_SESSION_SECRET ?? '';
  if (titok.trim() === '') {
    console.error(`${LABEL} ERROR H0 — HORGONY_ELONEZET=1, de nincs STUDIO_SESSION_SECRET: az előnézet belépést kér, a kapu a belépő lapot mérné.`);
    process.exit(1);
  }
  const token = await signSession(
    { purpose: 'session', editorId: process.env.HORGONY_SZERKESZTO ?? 'dev-admin', tokenVersion: 1, expiresAt: Math.floor(Date.now() / 1000) + 600 },
    titok,
  );
  suti = `${SESSION_COOKIE}=${token}`;
}

let hibak = 0;
const hiba = (kod, uzenet) => {
  hibak++;
  console.error(`${LABEL} ERROR ${kod} — ${uzenet}`);
};

/** A szerkeszthető szöveg-levelek útjai — ugyanaz a fa, amit a Studio mező-fája mutat. */
function szerkesztheto(csomopontok, ki = []) {
  for (const c of csomopontok) {
    if (c.fajta === 'szoveg' && c.szerkesztheto) ki.push(c.ut.join('/'));
    else if (c.fajta === 'lista') for (const e of c.elemek) ki.push(e.ut.join('/'));
    else if (c.fajta === 'kartyak') for (const e of c.elemek) szerkesztheto(e.gyerekek, ki);
    else if (c.fajta === 'csoport') szerkesztheto(c.gyerekek, ki);
  }
  return ki;
}

const attr = (tag, nev) => {
  const m = tag.match(new RegExp(`\\s${nev}="([^"]*)"`));
  return m ? m[1].replaceAll('&amp;', '&') : null;
};

/** Minden nyitó tag, ami MINDKÉT horgony-attribútumot viseli. */
function horgonyok(html) {
  const ki = [];
  for (const [tag] of html.matchAll(/<[a-zA-Z][^>]*\sdata-mezo-ut="[^"]*"[^>]*>/g)) {
    const b = attr(tag, 'data-blokk-id');
    const ut = attr(tag, 'data-mezo-ut');
    if (b !== null && ut !== null) ki.push({ b, ut });
  }
  return ki;
}

const lapDir = path.join(TAR, 'pages');
const fajlok = readdirSync(lapDir).filter((f) => /\.(hu|en)\.json$/.test(f)).sort();
if (fajlok.length === 0) {
  console.error(`${LABEL} ERROR H0 — egyetlen lap-dokumentum sincs itt: ${lapDir}. A kapu így semmit nem mérne.`);
  process.exit(1);
}

/** típus → { osszes, horgonyzott, hianyzo[] } */
const tipusok = new Map();
const tipus = (t) => {
  if (!tipusok.has(t)) tipusok.set(t, { osszes: 0, horgonyzott: 0, hianyzo: [] });
  return tipusok.get(t);
};

for (const f of fajlok) {
  const locale = f.endsWith('.en.json') ? 'en' : 'hu';
  const draftFajl = path.join(TAR, 'pages-draft', f);
  const doc = JSON.parse(readFileSync(ELONEZET && existsSync(draftFajl) ? draftFajl : path.join(lapDir, f), 'utf8'));
  // ⚠ A NYILVÁNOS mérés a nem publikált lapot (draft, ütemezett) KIHAGYJA, és kimondja: a
  // látogató oldalán az 404, szándékosan (`readPublishedDocument`), tehát nem H8-hiba. Mérve
  // 2026-09-26: egy `megoldasok/…` lap `publishAt: null` volt, a kapu pirosra ment tőle, és
  // a `--rogzit` minden más típus küszöbét is megtagadta. Az előnézet-mód (`HORGONY_ELONEZET=1`)
  // továbbra is méri — ott a draft is renderel.
  if (!ELONEZET && !isPublished(doc)) {
    console.log(`${LABEL} INFO nem publikált, a nyilvános mérésből kimarad: ${f}`);
    continue;
  }
  const elotag = locale === 'hu' ? '' : '/en';
  // A főoldal dokumentuma (`landing`) a `/`-en renderel — `publicPathOf` (`landing-page-blocks` 3.1).
  const nyilvanos = doc.path === 'landing' ? '' : `${doc.path}/`;
  const url = ELONEZET ? `${BASE}${elotag}/studio/elonezet/${doc.path}/` : `${BASE}${elotag}/${nyilvanos}`;
  let html;
  try {
    const r = await fetch(url, { redirect: 'manual', headers: suti === null ? {} : { cookie: suti } });
    if (r.status !== 200) {
      hiba('H8', `${url} → HTTP ${r.status}`);
      continue;
    }
    html = await r.text();
  } catch (e) {
    hiba('H8', `${url} nem érhető el (${e.cause?.code ?? e.message}). Fut a szerver a ${BASE}-n?`);
    continue;
  }

  const blokkok = new Map(doc.blocks.map((b) => [b.id, b]));
  const vart = new Map(doc.blocks.map((b) => [b.id, new Set(szerkesztheto(mezoFa(b.props ?? {})))]));
  const talalt = new Set();
  for (const { b, ut } of horgonyok(html)) {
    if (!blokkok.has(b)) {
      hiba('H7', `${f}: a horgony blokkja nincs a lapon: ${b} (${ut})`);
      continue;
    }
    if (!vart.get(b).has(ut)) {
      hiba('H7', `${f}: ${b} (${blokkok.get(b).type}) — a „${ut}" nem szerkeszthető mező a props-fában`);
      continue;
    }
    talalt.add(`${b}\u0000${ut}`);
  }
  for (const [id, utak] of vart) {
    const t = tipus(blokkok.get(id).type);
    for (const ut of utak) {
      t.osszes++;
      if (talalt.has(`${id}\u0000${ut}`)) t.horgonyzott++;
      else t.hianyzo.push(`${f} ${id} ${ut}`);
    }
  }
}

const meres = Object.fromEntries(
  [...tipusok.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([t, v]) => [t, v.osszes === 0 ? 1 : Math.floor((v.horgonyzott / v.osszes) * 1000) / 1000]),
);

let osszes = 0;
let horgonyzott = 0;
for (const [t, v] of [...tipusok.entries()].sort(([a], [b]) => a.localeCompare(b))) {
  osszes += v.osszes;
  horgonyzott += v.horgonyzott;
  console.log(`${LABEL} ${t.padEnd(24)} ${String(v.horgonyzott).padStart(4)} / ${String(v.osszes).padEnd(4)} ${meres[t]}`);
  if (VERBOSE) for (const h of v.hianyzo) console.log(`${LABEL}     – ${h}`);
}
console.log(`${LABEL} összesen ${horgonyzott} / ${osszes} mező horgonyzott, ${fajlok.length} lapon`);

if (ROGZIT) {
  if (hibak > 0) {
    console.error(`${LABEL} ERROR H0 — hibás mérést nem rögzítek küszöbnek.`);
    process.exit(1);
  }
  writeFileSync(KUSZOB_FAJL, `${JSON.stringify(meres, null, 2)}\n`);
  console.log(`${LABEL} küszöb rögzítve: ${path.relative(process.cwd(), KUSZOB_FAJL)}`);
  process.exit(0);
}

let kuszob;
try {
  kuszob = JSON.parse(readFileSync(KUSZOB_FAJL, 'utf8'));
} catch {
  hiba('H6', `nincs küszöb (${KUSZOB_FAJL}) — futtasd egyszer \`--rogzit\`-tel.`);
  kuszob = {};
}
for (const [t, k] of Object.entries(kuszob)) {
  const m = meres[t];
  if (m === undefined) hiba('H6', `a(z) ${t} típus egyetlen lapon sem mérhető — a küszöbe ${k}`);
  else if (m < k) hiba('H6', `${t}: a lefedettség ${m}, a küszöb ${k}`);
}

if (hibak > 0) process.exit(1);
console.log(`${LABEL} OK`);
