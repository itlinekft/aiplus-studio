#!/usr/bin/env node
/**
 * A BÉRLŐ-LEÍRÓ VALIDÁLÓJA — `studio-packaging` 2.1–2.2 (design D1).
 *
 *   node scripts/berlo/leiro.mjs <berlo.json> [...]     # ERROR B1 <út>: <ok> sorok, exit 1
 *   node scripts/berlo/leiro.mjs --schema               # a berlo.schema.json újragenerálása
 *
 * A séma EGY helyen él: az itteni zod-leíró. A `berlo.schema.json` belőle generált (szerkesztőknek
 * és a bérlő-repók IDE-jének); a `check:tenant` méri, hogy a kettő nem tért el.
 *
 * A séma fölött három mérés, amit egy JSON Schema nem tud:
 * - **kontraszt** — a `brand.accent` a `#0a0a0f` sötét alapon, a `check:figures` képletével; AA
 *   (4,5:1) alatt az `accentOnDark` kötelező, és annak is át kell mennie. Mért eset: a `#C81E1E`
 *   ott 3,4:1 (`.claude/rules/copilot-instructions.md`).
 * - **betűk** — a `brand.fonts` neveit a `next/font/google` betűlistája ellen. Ismeretlen névre
 *   a `next/font` csak a BUILDNÉL bukna, percekkel később és a leírótól távol.
 * - **logó** — az opcionális SVG-ben nincs `<script>`, `on*` attribútum, külső `href`.
 *
 * A leíró NEM hordoz titkot: az ismeretlen mező hiba (`.strict()`), így egy `token` mező sem fér be.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { z } from 'zod';

export const ROOT = resolve(import.meta.dirname, '..', '..');
export const SCHEMA_UT = join(ROOT, 'berlo.schema.json');
export const SOTET_ALAP = '#0a0a0f';
export const AA = 4.5;

const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'hat jegyű hex szín kell (#rrggbb)');
const hoszt = z
  .string()
  .regex(/^(?=.{4,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/, 'kisbetűs hosztnév kell, séma és út nélkül (pl. pelda.hu)');
const kebab = (min, max) =>
  z.string().regex(new RegExp(`^[a-z][a-z0-9-]{${min - 1},${max - 1}}$`), `kebab-case, ${min}–${max} karakter, betűvel kezdődik`);
const repo = z
  .string()
  .regex(/^([A-Za-z0-9][A-Za-z0-9-]{0,38}\/)?[a-z][a-z0-9._-]{1,99}$/, 'repó-név, vagy `tulajdonos/név`');
const email = z.string().regex(/^[^@\s]+@[^@\s]+\.[^@\s]+$/, 'e-mail cím kell');

// The locale rules stand once, here: the schema below and `checkLocales` (the provisioner's `locales` command,
// site-second-language-guided D10) both read these three definitions.
const LocaleList = z
  .array(z.enum(['hu', 'en']))
  .min(1)
  .refine((l) => l[0] === 'hu', 'az első (alap) nyelv a `hu`')
  // A csak-magyar bérlő működik (hosted-tenants 1.6, D12): a v1-korlát (pontosan ["hu", "en"],
  // studio-packaging 4.1) 2026-10-04-én megszűnt — a mag a `MagNyelv`/`MagSzoveg`/`szukit`
  // réteggel nyelv-generikus. Az alapnyelv továbbra is a `hu` (előtag nélkül szolgálva).
  .refine((l) => new Set(l).size === l.length, 'ismétlődő nyelv');
/** The demo banner's text and its link's label exist in every language of the list (no banner: nothing to cover). */
const demoCegCoversLocales = (l) => !l.demoCeg || l.locales.every((n) => l.demoCeg.szoveg?.[n] && (!l.demoCeg.link || l.demoCeg.link.cimke?.[n]));
const DEMO_CEG_LOCALES_MESSAGE = 'a demó-sáv szövege és a link címkéje a bérlő minden nyelvén kell (locales)';
/** A Hungarian site's font carries `latin-ext` (ő, ű). A name outside the font list is not a locale rule: `ellenoriz` names it. */
const fontMissesLocale = (locales, name, fontData) => locales.includes('hu') && fontData !== undefined && !fontData.subsets.includes('latin-ext');

export const BerloLeiro = z
  .object({
    $schema: z.string().optional(),
    id: kebab(2, 20),
    displayName: z.string().min(1),
    legalName: z.string().min(1),
    wordmark: z.object({ accent: z.string().min(1), rest: z.string() }).strict(),
    // A név magyar alakjai: a mag szövegei ezekkel illesztik be a nevet (studio-packaging 4.1).
    // Kézzel, nem levezetve — a hangrend és a névelő a név kiejtésétől függ, nem a betűitől.
    nyelvtan: z
      .object({ nevelo: z.enum(['a', 'az']), nevRol: z.string().min(2), nevOn: z.string().min(2) })
      .strict(),
    logo: z.object({ svg: z.string().regex(/^[^/\\]+\.svg$/, 'a leíró melletti .svg fájl neve') }).strict().optional(),
    domain: hoszt,
    studioHost: hoszt,
    // A nyilvános hoszt, ha NEM `www.<domain>` (hosted-tenants D24): a hosztolt bérlő `<id>.<a hoszt-szolgáltató domainje>`-n
    // szolgál — a wildcard egyszintű, a `www.<id>.<domain>`-t semmi nem szolgálja ki.
    siteHost: hoszt.optional(),
    locales: LocaleList,
    // studio-i18n-en D6: the language of the Studio's AI surface (MCP tool descriptions, server instructions,
    // nextStep sentences, parameter descriptions). `both` = Hungarian first, then English. Absent ⇒ `hu`.
    // `tenant:init` renders it into `src/tenant/nyelvek.ts` only when it is set, so an older descriptor renders as before.
    aiSurfaceLanguage: z.enum(['hu', 'en', 'both']).optional(),
    brand: z
      .object({
        accent: hex,
        accentOnDark: hex.optional(),
        fonts: z.object({ sans: z.string().min(1), mono: z.string().min(1) }).strict(),
      })
      .strict(),
    org: z
      .object({
        // D28 (2026-10-05): az alapítás éve és a szolgáltatási terület OPCIONÁLIS — a feliratkozás nem
        // kérdezi őket; hiányukban a JSON-LD nem ír `foundingDate`-et, a városlista üres.
        foundingYear: z.number().int().min(1900).max(2100).optional(),
        contactEmail: email,
        // `null`: the site shows none (studio-self-host-setup D5); missing: the sample is rendered, as before.
        taxNumber: z.string().regex(/^\d{8}-\d-\d{2}$/, 'magyar adószám: 12345678-1-23').nullable().optional(),
        phone: z.string().min(6).nullable().optional(),
        serviceArea: z.array(z.string().min(1)).optional(),
      })
      .strict(),
    // `visitor-numbers` D8: `vercelWebAnalytics` keeps the Web Analytics switch across a re-render (missing = off).
    analytics: z.object({ ga4: z.string().regex(/^G-[A-Z0-9]+$/).nullable(), vercelWebAnalytics: z.boolean().optional() }).strict(),
    siteVerification: z.object({ google: z.array(z.string().min(1)), bing: z.string().min(1).nullable() }).strict(),
    github: z
      .object({
        org: z.string().regex(/^[A-Za-z0-9][A-Za-z0-9-]{0,38}$/, 'GitHub-szervezet neve'),
        // `név` a szervezetben, vagy `tulajdonos/név`, ha a repó máshol él (egy hosztolt bérlő web-repója ma
        // egy személyes fiókban van — a leíró a valóságot írja, nem a kívánatosat).
        // `editor` is optional (studio-self-host-setup D5): an own-line site has no editor repo of its own, it uses the
        // shared public Studio plugin.
        repos: z.object({ web: repo, content: repo, editor: repo.optional() }).strict(),
      })
      .strict(),
    vercel: z.object({ team: z.string().min(1), project: kebab(2, 60), region: z.string().regex(/^[a-z]{3}\d$/, 'Vercel-régió (pl. fra1)') }).strict(),
    firstAdmin: z.object({ email, displayName: z.string().min(1) }).strict(),
    // Demó-cég mód (`demo-tenant-mode`): kitalált bemutató-cég — sáv minden lapon + `noindex`.
    // A szöveg a bérlőé, minden nyelvén; a link opcionális (pl. a bemutató gazdája).
    demoCeg: z
      .object({
        szoveg: z.object({ hu: z.string().min(1), en: z.string().min(1).optional() }).strict(),
        link: z
          .object({
            href: z.string().regex(/^https:\/\/[^\s]+$/, 'https:// kezdetű cím kell'),
            cimke: z.object({ hu: z.string().min(1), en: z.string().min(1).optional() }).strict(),
          })
          .strict()
          .nullable(),
        // Owner decision: `true` ⇒ a sáv marad, de a lapok indexelhetők (`demo-indexelheto`). Hiány ⇒ `noindex`, mint eddig.
        indexelheto: z.boolean().optional(),
      })
      .strict()
      .optional(),
    // Belső bérlő (`internal-tenant` D2): a platform-üzemeltető saját vagy partner-oldala. A lejárati sáv nem zárolja és
    // nem kapcsolja le, a `teszt-takarit` sosem választja ki, a konzol „belső"-t mutat. Csak `true` vagy hiány:
    // egy `false` nem jelent semmit, ezért hiba (a félreérthető beállítás nem fér be).
    belso: z.literal(true).optional(),
  })
  .strict()
  .refine(demoCegCoversLocales, {
    path: ['demoCeg'],
    message: DEMO_CEG_LOCALES_MESSAGE,
  })
  .refine((l) => l.studioHost !== l.domain && l.studioHost !== `www.${l.domain}` && l.studioHost !== l.siteHost, {
    path: ['studioHost'],
    message: 'a Studio-hoszt nem lehet a nyilvános hoszt (a Studio-kapu hatóköre ezen múlik)',
  });

// ── kontraszt, a check:figures képletével ──────────────────────────────────────────
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const luminance = (h) => {
  const [r, g, b] = rgb(h).map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
export const kontraszt = (a, b) => {
  const [l1, l2] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (l1 + 0.05) / (l2 + 0.05);
};
const arany = (x) => `${x.toFixed(1).replace('.', ',')}:1`;

// ── a next/font/google betűlistája ─────────────────────────────────────────────────
let betuk;
export function googleBetuk() {
  if (!betuk) {
    const req = createRequire(join(ROOT, 'package.json'));
    betuk = new Set(Object.keys(req('next/dist/compiled/@next/font/dist/google/font-data.json')));
  }
  return betuk;
}

/** Egy betű next/font-adata (súlyok, készletek). */
export function betuAdat(nev) {
  const req = createRequire(join(ROOT, 'package.json'));
  return req('next/dist/compiled/@next/font/dist/google/font-data.json')[nev];
}

// ── SVG ─────────────────────────────────────────────────────────────────────────────
export function svgHibak(svg) {
  const h = [];
  if (!/<svg[\s>]/i.test(svg)) h.push('nem SVG (nincs <svg> elem)');
  if (/<script[\s/>]/i.test(svg)) h.push('<script> elem');
  if (/\son[a-z]+\s*=/i.test(svg)) h.push('on* eseménykezelő attribútum');
  if (/<foreignObject[\s/>]/i.test(svg)) h.push('<foreignObject> elem');
  for (const m of svg.matchAll(/\b(?:xlink:)?href\s*=\s*["']([^"']*)["']/gi)) {
    if (!m[1].startsWith('#')) h.push(`külső href: ${m[1]}`);
  }
  return h;
}

/**
 * The locale rules alone, on a descriptor of any shape (site-second-language-guided D10): the supported set with the
 * base language first, the demo banner in every language of the list, and a font that carries Hungarian. Returns the
 * failing fields, `[{ field, message }]`, empty when the list is fine. It judges no other field and reads no file: a
 * stored ledger record carries keys the strict schema refuses (`regiHosztok`) and a logo path that does not resolve.
 */
export function checkLocales(leiro) {
  const list = LocaleList.safeParse(leiro?.locales);
  if (!list.success) return list.error.issues.map((i) => ({ field: 'locales', message: i.message }));
  const findings = [];
  const l = { ...leiro, locales: list.data };
  let covered = false;
  try {
    covered = !!demoCegCoversLocales(l);
  } catch {
    covered = false;
  }
  if (!covered) findings.push({ field: 'demoCeg', message: DEMO_CEG_LOCALES_MESSAGE });
  for (const k of ['sans', 'mono']) {
    const name = leiro?.brand?.fonts?.[k];
    if (typeof name !== 'string' || !googleBetuk().has(name)) continue;
    if (fontMissesLocale(l.locales, name, betuAdat(name)))
      findings.push({ field: `brand.fonts.${k}`, message: `„${name}" nem hordoz latin-ext készletet — az ő és az ű nem ebből a betűből jönne` });
  }
  return findings;
}

/**
 * A leíró összes hibája: ['<út>: <ok>', …]. `alap` a leíró könyvtára (a logó fájlhoz).
 * Tiszta a fájlrendszeren kívül csak a logó olvasásában — a tesztek ide adnak SVG-t.
 */
export function ellenoriz(leiro, { alap = ROOT, olvasSvg } = {}) {
  const e = BerloLeiro.safeParse(leiro);
  if (!e.success) return e.error.issues.map((i) => `${i.path.join('.') || '(gyökér)'}: ${i.message}`);
  const l = e.data;
  const hibak = [];

  const sajat = kontraszt(l.brand.accent, SOTET_ALAP);
  if (sajat < AA && !l.brand.accentOnDark)
    hibak.push(
      `brand.accentOnDark: kötelező, mert a brand.accent (${l.brand.accent}) a ${SOTET_ALAP} sötét alapon ${arany(sajat)}, az AA ${AA}:1 alatt`,
    );
  if (l.brand.accentOnDark) {
    const s = kontraszt(l.brand.accentOnDark, SOTET_ALAP);
    if (s < AA) hibak.push(`brand.accentOnDark: ${l.brand.accentOnDark} a ${SOTET_ALAP} alapon ${arany(s)}, az AA ${AA}:1 alatt`);
  }

  // the schema above already holds the list and the demo banner rules; what is left of the locale rules is the font's
  const localeFindings = checkLocales(l);
  for (const k of ['sans', 'mono']) {
    const nev = l.brand.fonts[k];
    const locale = localeFindings.find((f) => f.field === `brand.fonts.${k}`);
    if (!googleBetuk().has(nev)) hibak.push(`brand.fonts.${k}: „${nev}" nincs a next/font/google betűi között`);
    else if (locale) hibak.push(`${locale.field}: ${locale.message}`);
  }

  if (l.logo) {
    const ut = join(alap, l.logo.svg);
    const olvas = olvasSvg ?? ((p) => (existsSync(p) ? readFileSync(p, 'utf8') : null));
    const svg = olvas(ut);
    if (svg === null) hibak.push(`logo.svg: a fájl nincs meg (${l.logo.svg})`);
    else for (const h of svgHibak(svg)) hibak.push(`logo.svg: ${h}`);
  }
  return hibak;
}

export function schemaJson() {
  const s = z.toJSONSchema(BerloLeiro, { target: 'draft-2020-12', io: 'input' });
  return `${JSON.stringify({ ...s, title: 'Bérlő-leíró (studio-packaging D1)' }, null, 2)}\n`;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  if (args.includes('--schema')) {
    writeFileSync(SCHEMA_UT, schemaJson());
    console.log(`[berlo] séma írva: ${SCHEMA_UT}`);
    process.exit(0);
  }
  if (!args.length) {
    console.error('használat: node scripts/berlo/leiro.mjs <berlo.json> [...] | --schema');
    process.exit(2);
  }
  let osszes = 0;
  for (const f of args) {
    const ut = resolve(f);
    let leiro;
    try {
      leiro = JSON.parse(readFileSync(ut, 'utf8'));
    } catch (err) {
      console.error(`ERROR B1 (gyökér): ${f} nem olvasható JSON — ${err.message}`);
      osszes++;
      continue;
    }
    const hibak = ellenoriz(leiro, { alap: dirname(ut) });
    for (const h of hibak) console.error(`ERROR B1 ${h}`);
    osszes += hibak.length;
    if (!hibak.length) console.log(`[berlo] ✓ ${f} (${leiro.id})`);
  }
  if (osszes) process.exit(1);
}
