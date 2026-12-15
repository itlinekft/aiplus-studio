#!/usr/bin/env node
/**
 * A BÉRLŐ-RÉTEG RENDERELÉSE — `studio-packaging` 4.1 (design D1, D5, D11).
 *
 *   npm run tenant:init -- --leiro <berlo.json> --cel <repó-gyökér> [--tema <azonosító>] [--felulir]
 *
 * A `berlo-sablon/` fájljaiból a cél-repóba írja a bérlő-réteget (`src/tenant/**`,
 * `messages/tenant/<nyelv>.json`) a leíró értékeivel, majd beállítja a `merge.ours.driver`-t, hogy
 * a `.gitattributes` `merge=ours` sorai hassanak (D5). A leírót előbb a `check:tenant` validálója
 * méri — érvénytelen leíróból nem renderel.
 *
 * ⚠ Meglévő `src/tenant/`-et NEM ír felül `--felulir` nélkül: egy bérlő kézzel gondozott rétegét
 * (egy hosztolt bérlőé ilyen) egy elgépelt `--cel` különben némán eltüntetné.
 *
 * A jelölők: `⟦j:út⟧` → JSON-literál, `⟦r:út⟧` → nyers szöveg. Az út a `szarmaztat()` objektumán
 * fut; ismeretlen út HIBA (a sablon és a renderelő nem csúszhat szét némán).
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

import { ROOT, betuAdat, ellenoriz } from './leiro.mjs';

export const SABLON = join(ROOT, 'berlo-sablon');
/**
 * A kiinduló layout (`hosted-tenants` M1.3, preset a magban): a `preset/layout/**` bájtra a bérlő
 * `src/tenant/layout/**`-jába kerül. EGYSZER — egy meglévő bérlő-layoutot a `--felulir` sem ír
 * felül (design D2: a másolat a bérlőé; a preset-javítás külön futással megy át, M7.2).
 */
export const PRESET = join(ROOT, 'preset', 'layout');
export const PRESET_CEL = 'src/tenant/layout';

/**
 * A TÉMÁK (`hosted-tenants` 5.9, D23). Egy téma mappája: `tema.json` (leíró) + négy alkönyvtár, ami
 * a bérlő-repóba kerül — `layout/` → `src/tenant/layout/`, `tenant/` → `src/tenant/`, `public/` →
 * `public/`, `seed/` → `seed/` (a minta-lapok: a 6.2 a tárat EGYSZER, a seedből hozza létre). Az
 * `alap` téma a preset (`preset/`); a többi a `temak/<azonosító>/`. Mint a preset: csak FRISS bérlőre
 * (meglévő layoutot nem ír felül — a témaváltás az 5.8, halasztva).
 */
export const TEMAK = join(ROOT, 'temak');
export const ALAP_TEMA = 'alap';
const TEMA_ALKONYVTARAK = [
  ['layout', PRESET_CEL],
  ['tenant', join('src', 'tenant')],
  ['public', 'public'],
  ['seed', 'seed'],
];
/**
 * A sablonból renderelt fájlok közül EZEKET írhatja felül a téma: a márka-színek és a betűk a téma
 * kinézetének részei. Minden más átfedés hiba — különben a sorrend döntene, némán.
 */
export const TEMA_FELULIRHATJA = ['src/tenant/brand.css', 'src/tenant/fonts.ts'];

/** A téma gyökere; ismeretlen azonosító vagy leíró nélküli mappa: hiba, az ismertek listájával. */
export function temaGyoker(id) {
  const gy = id === ALAP_TEMA ? join(ROOT, 'preset') : join(TEMAK, id);
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(id) || !existsSync(join(gy, 'tema.json'))) {
    throw new Error(`ismeretlen téma: ${JSON.stringify(id)} — ismert: ${temaLista().map((t) => t.id).join(', ')}`);
  }
  return gy;
}

/** A katalógus: minden téma leírója (az `alap` elöl). */
export function temaLista() {
  const ids = existsSync(TEMAK) ? readdirSync(TEMAK).filter((n) => existsSync(join(TEMAK, n, 'tema.json'))).sort() : [];
  return [ALAP_TEMA, ...ids].map((id) => JSON.parse(readFileSync(join(id === ALAP_TEMA ? join(ROOT, 'preset') : join(TEMAK, id), 'tema.json'), 'utf8')));
}

/** A téma fájljai a cél-útjukkal: [{ ut, tartalom, preset: true }]. */
export function temaFajlok(id) {
  const gy = temaGyoker(id);
  const ki = [];
  for (const [al, cel] of TEMA_ALKONYVTARAK) {
    const d = join(gy, al);
    if (!existsSync(d)) continue;
    for (const f of fajlokBenne(d)) ki.push({ ut: join(cel, relative(d, f)).replaceAll('\\', '/'), tartalom: readFileSync(f), preset: true });
  }
  return ki;
}

function* fajlokBenne(d) {
  for (const n of readdirSync(d)) {
    const ut = join(d, n);
    if (statSync(ut).isDirectory()) yield* fajlokBenne(ut);
    else yield ut;
  }
}

const TAG = `[${'tenant'}:init]`;

const GA_CSP = {
  script: ['https://www.googletagmanager.com', 'https://www.google-analytics.com'],
  connect: [
    'https://www.google-analytics.com',
    'https://*.google-analytics.com',
    'https://*.analytics.google.com',
    'https://*.googletagmanager.com',
  ],
};

// The core video block's click-to-load player (`src/components/YouTubeLejatszo.tsx`) is an iframe from the
// privacy-enhanced YouTube host; every tenant gets the block, so every tenant gets the frame entry (a tenant
// that never embeds a video may remove it from its `integraciok.ts`).
const VIDEO_FRAME = ['https://www.youtube-nocookie.com'];

export const kebab = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/** A `next/font/google` hívás opciói, a betű tényleges adatából (súly, készlet). */
export function betuOpciok(nev, valtozo) {
  const adat = betuAdat(nev);
  const opciok = {
    subsets: ['latin', ...(adat.subsets.includes('latin-ext') ? ['latin-ext'] : [])],
    ...(adat.weights.includes('variable') ? {} : { weight: ['400', '700'].filter((w) => adat.weights.includes(w)) }),
    variable: valtozo,
    display: 'swap',
  };
  // ⚠ JS-objektum-literál, NEM JSON: a next/font fordítója idézőjeles kulcsra „Unexpected object
  // key type"-tal bukik (mérve 2026-10-04, a studio-core első buildjén).
  const ertek = (v) => (Array.isArray(v) ? `[${v.map((x) => JSON.stringify(x)).join(', ')}]` : JSON.stringify(v));
  return `{\n${Object.entries(opciok).map(([k, v]) => `  ${k}: ${ertek(v)},`).join('\n')}\n}`;
}

/** A leíró + a belőle számolt értékek: ez a sablon-jelölők névtere. */
export function szarmaztat(leiro, { alap, ev = new Date().getFullYear() } = {}) {
  const { brand, org, wordmark } = leiro;
  const marka = `${wordmark.accent}${wordmark.rest}`;
  const logoUt = leiro.logo ? join(alap, leiro.logo.svg) : null;
  return {
    ...leiro,
    defaultLocale: leiro.locales[0],
    // studio-i18n-en D6: one line only when the descriptor sets it, so an older descriptor renders byte for byte as before
    // and a tenant adopts it by one added line. The core reads it with `?? 'hu'` (`src/lib/studio/ai-surface-language.ts`).
    aiSurfaceLanguageSor:
      leiro.aiSurfaceLanguage === undefined
        ? ''
        : `export const aiSurfaceLanguage: 'hu' | 'en' | 'both' = ${JSON.stringify(leiro.aiSurfaceLanguage)};\n`,
    // A nyilvános hoszt: a leíró `siteHost`-ja (hosztolt bérlő: `<id>.<a hoszt-szolgáltató domainje>`), különben `www.<domain>`.
    siteUrl: `https://${leiro.siteHost ?? `www.${leiro.domain}`}`,
    siteUrlPer: `https://${leiro.siteHost ?? `www.${leiro.domain}`}/`,
    titleSuffix: ` | ${marka}`,
    wordmarkSzoveg: marka,
    logoSvg: logoUt ? readFileSync(logoUt, 'utf8') : null,
    accentSotet: brand.accentOnDark ?? brand.accent,
    // `visitor-numbers` D8: the descriptor keeps the switch, so `tenant:init --felulir` never turns it off.
    vercelWebAnalytics: leiro.analytics.vercelWebAnalytics === true,
    csp: {
      script: leiro.analytics.ga4 ? GA_CSP.script : [],
      connect: leiro.analytics.ga4 ? GA_CSP.connect : [],
      frame: VIDEO_FRAME,
      formAction: [],
    },
    fontSansId: brand.fonts.sans.replace(/ /g, '_'),
    fontMonoId: brand.fonts.mono.replace(/ /g, '_'),
    // One family for both text and code is a valid descriptor; importing the name twice does not build.
    fontImportok: [...new Set([brand.fonts.sans, brand.fonts.mono].map((n) => n.replace(/ /g, '_')))].join(', '),
    fontSansOpciok: betuOpciok(brand.fonts.sans, `--font-${kebab(brand.fonts.sans)}`),
    fontMonoOpciok: betuOpciok(brand.fonts.mono, `--font-${kebab(brand.fonts.mono)}`),
    // D28: hiányzó év → `null` (a JSON-LD kihagyja), hiányzó terület → üres lista.
    foundingYearVagyNull: org.foundingYear ?? null,
    szolgaltatasiTerulet: org.serviceArea ?? [],
    // studio-self-host-setup D5: `null` ⇒ the site shows none (''); missing ⇒ the sample, as before. The publish check
    // still flags a missing tax number: it reads '' as missing.
    taxNumberText: org.taxNumber === null ? '' : (org.taxNumber ?? 'MINTA: adószám'),
    phoneText: org.phone === null ? '' : (org.phone ?? 'MINTA: telefonszám'),
    companyTaxHu: org.taxNumber === null ? '' : org.taxNumber ? `Adószám: ${org.taxNumber}` : 'MINTA: adószám',
    companyTaxEn: org.taxNumber === null ? '' : org.taxNumber ? `Tax number: ${org.taxNumber}` : 'SAMPLE: tax number',
    metaCimHu: `MINTA: ${leiro.displayName} kezdőlap | ${marka}`,
    metaCimEn: `SAMPLE: ${leiro.displayName} home | ${marka}`,
    copyrightHu: `© ${ev} ${leiro.legalName} Minden jog fenntartva.`,
    copyrightEn: `© ${ev} ${leiro.legalName} All rights reserved.`,
    // Demó-cég mód (`demo-tenant-mode`): a bérlő nyelveire szűkítve; rendes bérlőn `null`.
    demoCegVagyNull: leiro.demoCeg
      ? {
          szoveg: Object.fromEntries(leiro.locales.map((l) => [l, leiro.demoCeg.szoveg[l]])),
          link: leiro.demoCeg.link
            ? { href: leiro.demoCeg.link.href, cimke: Object.fromEntries(leiro.locales.map((l) => [l, leiro.demoCeg.link.cimke[l]])) }
            : null,
          ...(leiro.demoCeg.indexelheto === true ? { indexelheto: true } : {}),
        }
      : null,
  };
}

const JELOLO = /⟦([jr]):([A-Za-z0-9_.]+)⟧/g;

/** Egy sablon-szöveg renderelése. Ismeretlen út: hiba, a fájl és az út megnevezésével. */
export function renderel(szoveg, adat, fajl = '(sablon)') {
  return szoveg.replace(JELOLO, (_, mod, ut) => {
    let v = adat;
    for (const k of ut.split('.')) {
      if (v === null || typeof v !== 'object' || !(k in v)) throw new Error(`${fajl}: ismeretlen sablon-út: ${ut}`);
      v = v[k];
    }
    if (mod === 'j') return JSON.stringify(v === undefined ? null : v);
    if (typeof v !== 'string') throw new Error(`${fajl}: a ⟦r:${ut}⟧ nem szöveg`);
    return v;
  });
}

function* sablonok(d) {
  for (const n of readdirSync(d)) {
    const ut = join(d, n);
    if (statSync(ut).isDirectory()) yield* sablonok(ut);
    else if (n.endsWith('.sablon')) yield ut;
  }
}

/** A renderelt fájlok listája: [{ ut (a cél-gyökérhez képest), tartalom }]. Nem ír. */
export function renderelMind(leiro, { alap, ev, tema = ALAP_TEMA } = {}) {
  const adat = szarmaztat(leiro, { alap, ev });
  const renderelt = [...sablonok(SABLON)].map((f) => ({
    ut: relative(SABLON, f).replaceAll('\\', '/').replace(/\.sablon$/, ''),
    tartalom: renderel(readFileSync(f, 'utf8').replace(/\r\n/g, '\n'), adat, relative(ROOT, f).replaceAll('\\', '/')),
  }));
  const temaba = temaFajlok(tema);
  const felulirt = new Set();
  for (const t of temaba) {
    if (!renderelt.some((r) => r.ut === t.ut)) continue;
    if (!TEMA_FELULIRHATJA.includes(t.ut)) throw new Error(`a(z) ${tema} téma ${t.ut} fájlja ütközik a sablonból rendereltel (csak ${TEMA_FELULIRHATJA.join(', ')} írható felül)`);
    felulirt.add(t.ut);
  }
  return [...renderelt.filter((r) => !felulirt.has(r.ut)), ...temaba];
}

function main() {
  const arg = (n) => {
    const i = process.argv.indexOf(`--${n}`);
    return i > 0 ? process.argv[i + 1] : undefined;
  };
  const leiroUt = arg('leiro');
  const cel = arg('cel');
  if (!leiroUt || !cel) {
    console.error('használat: npm run tenant:init -- --leiro <berlo.json> --cel <repó-gyökér> [--tema <azonosító>] [--felulir]');
    process.exit(2);
  }
  const celGyoker = resolve(cel);
  const leiro = JSON.parse(readFileSync(resolve(leiroUt), 'utf8'));
  const alap = dirname(resolve(leiroUt));
  const hibak = ellenoriz(leiro, { alap });
  if (hibak.length) {
    for (const h of hibak) console.error(`ERROR B1 ${h}`);
    console.error(`${TAG} a leíró érvénytelen — nem renderelek`);
    process.exit(1);
  }
  if (existsSync(join(celGyoker, 'src', 'tenant')) && !process.argv.includes('--felulir')) {
    console.error(`${TAG} ERROR a cél már hordoz bérlő-réteget (${join(celGyoker, 'src', 'tenant')}) — --felulir nélkül nem írom felül`);
    process.exit(1);
  }
  const kertTema = arg('tema');
  const tema = kertTema ?? ALAP_TEMA;
  let vanLayout = existsSync(join(celGyoker, PRESET_CEL));
  // Az érintetlen preset nem a bérlő munkája: a kért téma lecseréli (a régi preset-fájlok törölve,
  // különben a téma által nem hordozott preset-fájl ott maradna).
  if (vanLayout && kertTema && kertTema !== ALAP_TEMA && erintetlenPreset(celGyoker)) {
    rmSync(join(celGyoker, PRESET_CEL), { recursive: true, force: true });
    vanLayout = false;
    console.log(`${TAG} INFO a cél layoutja az érintetlen preset — a(z) ${tema} téma lecseréli`);
  }
  // Kifejezetten kért téma, ami nem kerülhet fel: HIBA, nem csendes kihagyás — a hívó (a felállító)
  // különben egy másik kinézetű bérlőt adna át, mint amit az ügyfél választott.
  if (vanLayout && kertTema && kertTema !== ALAP_TEMA) {
    console.error(`${TAG} ERROR a cél saját (nem preset) layoutot hordoz (${PRESET_CEL}) — a kért ${tema} téma nem kerülhet fel; a témaváltás az 5.8 (halasztva)`);
    process.exit(1);
  }
  let mind;
  try {
    mind = renderelMind(leiro, { alap, tema });
  } catch (e) {
    console.error(`${TAG} ERROR ${e.message}`);
    process.exit(1);
  }
  // Meglévő layout mellett a téma EGYIK fájlját sem írjuk (a márka/betű felülírását sem): a téma
  // egy egész, egy félig felvitt téma rosszabb a régi kinézetnél. A témaváltás az 5.8 (halasztva).
  // A sablon-fájlok ilyenkor a téma felülírása NÉLKÜL (különben a brand.css/fonts.ts kimaradna).
  const fajlok = vanLayout ? renderelMind(leiro, { alap, tema: ALAP_TEMA }).filter((f) => !f.preset) : mind;
  if (vanLayout) console.log(`${TAG} INFO a cél már hordoz layoutot (${PRESET_CEL}) — a(z) ${tema} téma NEM írja felül (${mind.length - fajlok.length} téma-fájl kihagyva)`);
  else console.log(`${TAG} INFO téma: ${tema} (${mind.filter((f) => f.preset).length} fájl)`);
  for (const { ut, tartalom } of fajlok) {
    const hova = join(celGyoker, ut);
    mkdirSync(dirname(hova), { recursive: true });
    writeFileSync(hova, tartalom);
  }
  console.log(`${TAG} INFO ${fajlok.length} fájl renderelve (${leiro.id}) → ${celGyoker}`);
  hatarGeneral(celGyoker, resolve(leiroUt));
  bovitmenyDoksiGeneral(celGyoker);
  if (existsSync(join(celGyoker, '.git'))) {
    execFileSync('git', ['config', 'merge.ours.driver', 'true'], { cwd: celGyoker });
    console.log(`${TAG} INFO git config merge.ours.driver true — a bérlő-fájlok merge=ours szerint olvadnak`);
  } else {
    console.warn(`${TAG} WARN a cél nem git-repó: a merge.ours.driver-t a klónozás után állítsd be (git config merge.ours.driver true)`);
  }
}

/**
 * A szerkesztő-határ dokumentumai (`docs/szerkeszto-hatar.md`, `docs/szerkeszto-ajto-szerzodes.json`)
 * bérlő-függők (repó- és MCP-nevek a leíróból), tehát a bérlő-réteggel együtt generálandók — különben
 * minden bérlő a mag minta-változatát viszi, és a `check:hatar` az első naptól piros (mérve 2026-10-05
 * egy valódi bérlőn). A CÉL saját generátora fut (az ő mag-verziója), a leíró útjával.
 */
export function hatarGeneral(celGyoker, leiroUt) {
  const gen = join(celGyoker, 'scripts', 'szerkeszto-hatar.mjs');
  if (!existsSync(gen)) {
    console.warn(`${TAG} WARN a célban nincs ${relative(celGyoker, gen)} — a szerkesztő-határ dokumentumai nem generálódtak (npm run hatar)`);
    return;
  }
  execFileSync(process.execPath, ['--experimental-strip-types', gen], { cwd: celGyoker, env: { ...process.env, BERLO_LEIRO: leiroUt }, stdio: ['ignore', 'inherit', 'inherit'] });
  console.log(`${TAG} INFO szerkesztő-határ dokumentumai generálva (${leiroUt})`);
}

/**
 * The extension-point page (`docs/extension-points.md`, `tenant-extension-points` 3.6) is tenant-owned and
 * generated from the tenant's manifest, so it is generated with the tenant layer — otherwise `check:extensions`
 * (BV6) is red from the first day. The TARGET's own generator runs (its core version).
 */
export function bovitmenyDoksiGeneral(celGyoker) {
  const gen = join(celGyoker, 'scripts', 'berlo', 'bovitmenyek.mjs');
  if (!existsSync(gen)) {
    console.warn(`${TAG} WARN the target has no ${relative(celGyoker, gen)} — docs/extension-points.md not generated (npm run tenant:extensions -- --doc)`);
    return;
  }
  mkdirSync(join(celGyoker, 'docs'), { recursive: true });
  execFileSync(process.execPath, ['--experimental-strip-types', '--no-warnings', gen, '--doc'], { cwd: celGyoker, stdio: ['ignore', 'inherit', 'inherit'] });
  console.log(`${TAG} INFO docs/extension-points.md generated from the manifest`);
}

/** A mappa fájljai (relatív út → bájtok), rekurzívan. */
function fajlTerkep(gyoker) {
  const ki = new Map();
  const jar = (d) => {
    for (const n of readdirSync(d)) {
      const u = join(d, n);
      if (statSync(u).isDirectory()) jar(u);
      else ki.set(relative(gyoker, u), readFileSync(u));
    }
  };
  if (existsSync(gyoker)) jar(gyoker);
  return ki;
}

/**
 * A cél layoutja a ÉRINTETLEN preset-e (bájtra, ugyanazokkal a fájlokkal)? Egy friss studio-core-
 * klónban ez a helyzet: a kiadás a minta-bérlőt az `alap` témával hordozza. Az ilyen layout nem a
 * bérlő munkája — egy kért téma lecserélheti. Mérve 2026-10-05: e nélkül a felállító (`--tema
 * asztalos --felulir` a v0.1.9 klónjában) 92 téma-fájlt hagyott ki, és a bérlő NÉMÁN az alapot kapta.
 */
export function erintetlenPreset(celGyoker) {
  const cel = fajlTerkep(join(celGyoker, PRESET_CEL));
  const preset = fajlTerkep(PRESET);
  if (cel.size === 0 || cel.size !== preset.size) return false;
  for (const [ut, b] of preset) {
    const c = cel.get(ut);
    if (!c || !c.equals(b)) return false;
  }
  return true;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
