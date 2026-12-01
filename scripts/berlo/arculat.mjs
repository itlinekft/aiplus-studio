#!/usr/bin/env node
/**
 * A BÉRLŐ ALAP-ARCULATA — `studio-packaging` 4.2; a márkakészlet logójából — `marka-keszlet` D6.
 *
 *   npm run berlo:arculat -- --leiro <berlo.json> --cel <repó-gyökér>
 *
 * A szómárkából és az akcentusból generált favicon-készlet és megosztási kép, cég-logó nélkül
 * (a `scripts/favicon.mjs` és `scripts/og-image.mjs` mintájára). Kiinduló arculat: a bérlő a saját
 * képeivel bármikor felülírja — a fájlok bérlő-tulajdonúak (`tulajdon.json` → `berlo`).
 *
 * `marka-keszlet` D6: with a brand kit (`arculatIr(leiro, cel, marka)`, called by `scripts/berlo/marka.mjs`) the same
 * files come from the LOGO: the icon source is the kit's square mark, else the logo when its `viewBox` is near square
 * (0.8–1.25), else the monogram in the kit's colours; the share images and `logo-512.png` (the JSON-LD logo) show the
 * logo on the kit's background. Without a kit the output is exactly what it was.
 *
 * Ír:
 *   public/favicon.svg, src/app/icon.svg   a monogram (a szómárka első betűje) az akcentus színében — vagy a jel/logó
 *   src/app/favicon.ico                    16 + 32 + 48 px (PNG-in-ICO)
 *   src/app/apple-icon.png                 180×180
 *   public/og-image.png, og-image-en.png   1200×630 megosztási kép (a mag `seo.ts`-e erre mutat)
 *   public/logo-512.png                    512×512 (az Organization JSON-LD `logo`-ja)
 *
 * ⚠ A betűt a Google Fonts-ból tölti, és a `document.fonts.check` NÉLKÜLE nem ír képet: egy
 * tartalék-betűs kép csendben rosszabb, mint a hiánya (az `og-image.mjs` szabálya).
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

import { ellenoriz } from './leiro.mjs';

const TAG = `[${'berlo'}:arculat]`;
/** A mag sötét felülete (`src/tenant/layout/styles/globals.css` → `--color-bg-primary`) és tinta-színei. */
const T = { bg: '#16161c', ink: '#f0f0f0', muted: '#7e7e91' };

const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

/** The monogram; with a kit, on its background in its accent (`szinek`: `{ hatter, accent }`). */
export function monogramSvg(leiro, { radius = 6, szinek = null } = {}) {
  const betu = esc([...leiro.wordmark.accent][0].toUpperCase());
  const szin = szinek ? szinek.accent : (leiro.brand.accentOnDark ?? leiro.brand.accent);
  const hatter = szinek ? szinek.hatter : T.bg;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">
  <rect width="32" height="32" rx="${radius}" fill="${hatter}"/>
  <text x="16" y="23" text-anchor="middle" font-family="sans-serif" font-weight="700" font-size="21" fill="${szin}">${betu}</text>
</svg>
`;
}

/** The root `viewBox` aspect ratio (w/h) of an SVG, or `null`. */
export function aranyVb(svg) {
  const gyoker = /<svg\b[^>]*>/i.exec(svg ?? '')?.[0];
  const m = gyoker ? /\bviewBox\s*=\s*["']\s*[-\d.eE]+[\s,]+[-\d.eE]+[\s,]+([-\d.eE]+)[\s,]+([-\d.eE]+)\s*["']/.exec(gyoker) : null;
  if (!m) return null;
  const [w, h] = [Number(m[1]), Number(m[2])];
  return w > 0 && h > 0 ? w / h : null;
}

/**
 * The icon source (D6): the mark, else a near-square logo, else the monogram (in the kit's colours when there is a
 * kit). `marka`: `{ keszlet, logoSvg, jelSvg }` or `null`.
 */
export function ikonForras(leiro, marka) {
  if (marka?.jelSvg) return { mod: 'jel', svg: () => marka.jelSvg };
  const a = aranyVb(marka?.logoSvg);
  if (marka?.logoSvg && a !== null && a >= 0.8 && a <= 1.25) return { mod: 'logo', svg: () => marka.logoSvg };
  const szinek = marka ? { hatter: marka.keszlet.szinek.hatter, accent: marka.keszlet.szinek.accent } : null;
  return { mod: 'monogram', svg: (radius) => monogramSvg(leiro, { radius, szinek }) };
}

const csalad = (n) => n.replace(/ /g, '+');

function oldal(w, h, hatter, csaladok, test) {
  const linkek = csaladok.map((c) => `family=${c}`).join('&');
  return `<!doctype html><html><head><meta charset="utf-8">
<link href="https://fonts.googleapis.com/css2?${linkek}&display=block" rel="stylesheet">
<style>html,body{margin:0;width:${w}px;height:${h}px;background:${hatter};overflow:hidden}</style>
</head><body>${test}</body></html>`;
}

function szomarka(leiro, px) {
  const szin = leiro.brand.accentOnDark ?? leiro.brand.accent;
  return (
    `<span style="font-family:'${leiro.brand.fonts.mono}',monospace;font-weight:700;font-size:${px}px;letter-spacing:-0.02em;line-height:1">` +
    `<span style="color:${szin}">${esc(leiro.wordmark.accent)}</span><span style="color:${T.ink}">${esc(leiro.wordmark.rest)}</span></span>`
  );
}

const svgKep = (svg, stilus) => `<img alt="" style="${stilus}" src="data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}">`;

/** The share images and the JSON-LD logo; `marka` as in `ikonForras`. `betuk` lists the font checks each needs. */
export function kepek(leiro, marka = null) {
  if (!marka) {
    const { sans, mono } = leiro.brand.fonts;
    const cs = [`${csalad(sans)}:wght@600`, `${csalad(mono)}:wght@700`];
    const megosztas = (sor) =>
      oldal(
        1200,
        630,
        T.bg,
        cs,
        `<div style="position:absolute;inset:0;padding:96px 104px;display:flex;flex-direction:column;justify-content:space-between">
        <div>${szomarka(leiro, 132)}</div>
        <div>
          <p style="margin:0 0 28px;font-family:'${leiro.brand.fonts.sans}',sans-serif;font-weight:600;font-size:52px;line-height:1.15;color:${T.ink};max-width:960px">${esc(sor)}</p>
          <p style="margin:0;font-family:'${leiro.brand.fonts.mono}',monospace;font-weight:700;font-size:28px;color:${T.muted}">${esc(leiro.domain)}</p>
        </div>
      </div>`,
      );
    const kell = { sans: `600 52px "${sans}"`, mono: `700 28px "${mono}"` };
    return [
      { file: 'public/og-image.png', w: 1200, h: 630, betuk: [kell.sans, kell.mono], html: megosztas(leiro.legalName) },
      { file: 'public/og-image-en.png', w: 1200, h: 630, betuk: [kell.sans, kell.mono], html: megosztas(leiro.legalName) },
      {
        file: 'public/logo-512.png',
        w: 512,
        h: 512,
        // csak a szómárka: a mono betű — a sans itt be sem töltődik, a check:fonts nem várhatja
        betuk: [kell.mono],
        html: oldal(512, 512, T.bg, cs, `<div style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center">${szomarka(leiro, 96)}</div>`),
      },
    ];
  }
  const k = marka.keszlet;
  const { hatter, tinta, accent } = k.szinek;
  const cs = [...new Set([csalad(k.betuk.cim), csalad(k.betuk.torzs)])];
  const jel = marka.logoSvg
    ? svgKep(marka.logoSvg, 'display:block;max-height:150px;max-width:620px;width:auto;height:auto')
    : `<span style="font-family:'${k.betuk.cim}',serif;font-size:120px;line-height:1;color:${accent}">${esc(leiro.wordmark.accent)}<span style="color:${tinta}">${esc(leiro.wordmark.rest)}</span></span>`;
  const megosztas = (sor) =>
    oldal(
      1200,
      630,
      hatter,
      cs,
      `<div style="position:absolute;inset:0;padding:96px 104px;display:flex;flex-direction:column;justify-content:space-between;border-bottom:16px solid ${accent};box-sizing:border-box">
        <div>${jel}</div>
        <div>
          <p style="margin:0 0 28px;font-family:'${k.betuk.cim}',serif;font-size:56px;line-height:1.15;color:${tinta};max-width:960px">${esc(sor)}</p>
          <p style="margin:0;font-family:'${k.betuk.torzs}',sans-serif;font-size:28px;color:${tinta};opacity:.75">${esc(leiro.domain)}</p>
        </div>
      </div>`,
    );
  const kell = [`400 56px "${k.betuk.cim}"`, `400 28px "${k.betuk.torzs}"`];
  const logo512 = marka.logoSvg
    ? svgKep(marka.logoSvg, 'display:block;max-width:400px;max-height:400px;width:auto;height:auto')
    : `<span style="font-family:'${k.betuk.cim}',serif;font-size:96px;color:${accent}">${esc(leiro.wordmark.accent)}<span style="color:${tinta}">${esc(leiro.wordmark.rest)}</span></span>`;
  return [
    { file: 'public/og-image.png', w: 1200, h: 630, betuk: kell, html: megosztas(leiro.legalName) },
    { file: 'public/og-image-en.png', w: 1200, h: 630, betuk: kell, html: megosztas(leiro.legalName) },
    {
      file: 'public/logo-512.png',
      w: 512,
      h: 512,
      betuk: marka.logoSvg ? [] : [kell[0]],
      html: oldal(512, 512, hatter, marka.logoSvg ? [] : [csalad(k.betuk.cim)], `<div style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center">${logo512}</div>`),
    },
  ];
}

/** Every file into `cel`. `marka`: `{ keszlet, logoSvg, jelSvg }` or `null` (the descriptor-only icons, as before). */
export async function arculatIr(leiro, cel, marka = null) {
  const { chromium } = await import('@playwright/test');
  const ir = (f, tartalom) => {
    mkdirSync(dirname(join(cel, f)), { recursive: true });
    writeFileSync(join(cel, f), tartalom);
    console.log(`${TAG} INFO ${f}`);
  };
  const forras = ikonForras(leiro, marka);
  ir('public/favicon.svg', forras.svg(6));
  ir('src/app/icon.svg', forras.svg(6));
  if (marka) console.log(`${TAG} INFO icon source: ${forras.mod}`);

  const bongeszo = await chromium.launch();
  try {
    const renderSvg = async (svg, meret, hatter = 'transparent') => {
      const p = await bongeszo.newPage({ viewport: { width: meret, height: meret } });
      await p.setContent(`<!doctype html><style>html,body{margin:0;background:${hatter}}img,svg{display:block;width:${meret}px;height:${meret}px}</style>${forras.mod === 'monogram' ? svg : svgKep(svg, '')}`);
      await p.evaluate(() => Promise.all([...document.images].map((i) => i.decode().catch(() => undefined))));
      const png = await p.screenshot({ type: 'png', omitBackground: hatter === 'transparent' });
      await p.close();
      return png;
    };
    // PNG-in-ICO: 6 bájtos fejléc, képenként 16 bájtos bejegyzés, aztán a PNG-k.
    const meretek = [16, 32, 48];
    const pngk = [];
    for (const m of meretek) pngk.push(await renderSvg(forras.svg(m === 16 ? 3 : 6), m));
    const fej = Buffer.alloc(6 + 16 * meretek.length);
    fej.writeUInt16LE(0, 0);
    fej.writeUInt16LE(1, 2);
    fej.writeUInt16LE(meretek.length, 4);
    let eltolas = fej.length;
    meretek.forEach((m, i) => {
      const e = 6 + 16 * i;
      fej.writeUInt8(m, e);
      fej.writeUInt8(m, e + 1);
      fej.writeUInt16LE(1, e + 4);
      fej.writeUInt16LE(32, e + 6);
      fej.writeUInt32LE(pngk[i].length, e + 8);
      fej.writeUInt32LE(eltolas, e + 12);
      eltolas += pngk[i].length;
    });
    ir('src/app/favicon.ico', Buffer.concat([fej, ...pngk]));
    // the apple icon has no transparency: a kit's mark sits on the kit's background
    ir('src/app/apple-icon.png', await renderSvg(forras.svg(0), 180, marka && forras.mod !== 'monogram' ? marka.keszlet.szinek.hatter : 'transparent'));

    for (const k of kepek(leiro, marka)) {
      const p = await bongeszo.newPage({ viewport: { width: k.w, height: k.h } });
      await p.setContent(k.html, { waitUntil: 'networkidle' });
      await p.evaluate(() => Promise.all([document.fonts.ready, ...[...document.images].map((i) => i.decode().catch(() => undefined))]));
      const ok = await p.evaluate((lista) => lista.every((f) => document.fonts.check(f)), k.betuk);
      if (!ok) throw new Error(`${TAG} a betű nem töltődött be (${k.file}) — tartalék-betűs képet nem írok`);
      ir(k.file, await p.screenshot({ type: 'png' }));
      await p.close();
    }
  } finally {
    await bongeszo.close();
  }
}

async function main() {
  const arg = (n) => {
    const i = process.argv.indexOf(`--${n}`);
    return i > 0 ? process.argv[i + 1] : undefined;
  };
  if (!arg('leiro') || !arg('cel')) {
    console.error('használat: npm run berlo:arculat -- --leiro <berlo.json> --cel <repó-gyökér>');
    process.exit(2);
  }
  const leiroUt = resolve(arg('leiro'));
  const cel = resolve(arg('cel'));
  const leiro = JSON.parse(readFileSync(leiroUt, 'utf8'));
  const hibak = ellenoriz(leiro, { alap: dirname(leiroUt) });
  if (hibak.length) {
    for (const h of hibak) console.error(`ERROR B1 ${h}`);
    process.exit(1);
  }
  await arculatIr(leiro, cel);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
