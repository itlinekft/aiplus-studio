#!/usr/bin/env node
/**
 * LAP-SZERKEZET KAPU — `studio-editor-fields` 5.1 · D8.
 *
 *   node scripts/check-lap-szerkezet.mjs [--dir <content könyvtár>]
 *
 * Hat állítás, mindegyik a SAJÁT hibasorával (`ERROR H<n>`), hogy a mutációs bizonyítás a
 * célzott ágra illeszthessen, ne az exit-kódra (`.claude/rules/mutation-proof.md`):
 *
 *   H1 — nyelvi blokk-paritás: minden lap minden nyelvén azonos az `id:type` sorrend.
 *   H2 — minden objektum-tömb eleme érvényes, a tömbön belül egyedi `key`-t visel
 *        (a rögzített szerkezetű ágak — `ROGZITETT_AGAK`, az ábra — kivételével).
 *   H3 — a kulcsos tömbök kulcs-sorrendje nyelvenként azonos.
 *   H4 — minden props-kulcsnak van mező-felirata (a fallback háló, nem cél).
 *   H5 — minden regisztrált blokktípusnak van típus-felirata.
 *   H6 — minden LÁTHATÓ dokumentum visel `seo.title`-t és `seo.description`-t.
 *   H7 — every VISIBLE document carries the header fields its template's renderer needs.
 *
 * ⚠ H6 — MIÉRT GÉPI KAPU, ha már van közzétételi kapu. MÉRVE 2026-09-26: a Studio klónja
 * `seo` nélkül hoz létre lapot (szándékosan), a nyilvános `<head>` viszont követeli, és a
 * kettő között nem állt kapu — `megoldasok/becsles` élőn 404-et és HTTP 500-at adott, a
 * PRODUKCIÓS BUILD pedig BUKOTT rá (`generateStaticParams` előgyártja, `generateMetadata`
 * dob). A közzétételi kapu (egy hosztolt bérlő web-repójában) a Studio útját zárja; ez a sor MINDEN
 * utat mér, mert a tárba kézi JSON-szerkesztés és jövőbeli írók is írhatnak — és a
 * bukás helye különben a BUILD, a legrosszabb pillanatban.
 *
 * ⚠ MIÉRT KELL: a mentés igazít (D7), de a tárba KÉZI JSON-szerkesztés és jövőbeli írók is
 * írhatnak. Egy fél-igazított nyelv a felületről javíthatatlan (a nem-alapnyelvi szerkezet
 * zárva), tehát a commit ELŐTT kell megfogni.
 *
 * ⚠ A mérő UGYANAZ, mint a mentésé (`szerkezetiElteresek`) — két mérő szétcsúszna.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

import { routing } from '../src/i18n/routing.ts';
import { KNOWN_TYPES } from '../src/lib/blocks/registry.ts';
import { KEY_FIELD } from '../src/lib/blocks/item-key.ts';
import { missingLabelLocales, vanTipusCimke } from '../src/lib/studio/mezo-cimkek.ts';
import { katalogus, NYELVEK } from './katalogus.mjs';
import { isPublished, seoHianyLathatohoz } from '../src/lib/blocks/block-model.ts';
import { szerkezetiElteresek } from '../src/lib/studio/nyelvi-igazitas.ts';
import { tombKulcsMeres } from '../src/lib/studio/tomb-kulcsok.ts';
import { missingHeaderFields } from '../src/lib/blocks/required-header.ts';

const LABEL = '[check:lap-szerkezet]';
const args = process.argv.slice(2);
const dirIdx = args.indexOf('--dir');
const DIR = join(dirIdx >= 0 ? args[dirIdx + 1] : join(import.meta.dirname, '..', 'content'), 'pages');
const ALAP = routing.defaultLocale;

const hibak = [];
const hiba = (n, uzenet) => hibak.push(`${LABEL} ERROR H${n} — ${uzenet}`);
const objektum = (v) => typeof v === 'object' && v !== null && !Array.isArray(v);

const lapok = new Map();
let dokSzam = 0;
for (const f of readdirSync(DIR).filter((x) => x.endsWith('.json'))) {
  const m = /^(.*)\.([a-z]{2})\.json$/.exec(f);
  if (!m) continue;
  dokSzam++;
  if (!lapok.has(m[1])) lapok.set(m[1], {});
  lapok.get(m[1])[m[2]] = JSON.parse(readFileSync(join(DIR, f), 'utf8'));
}
// ⚠ AZ ÜRES HALMAZ NEM ZÖLD: nulla dokumentum fölött minden állítás triviálisan igaz.
if (dokSzam === 0) {
  console.error(`${LABEL} ERROR H0 — egyetlen lap-dokumentum sincs itt: ${DIR}. A kapu így semmit nem mérne.`);
  process.exit(1);
}

let tombSzam = 0;
let kulcsSzam = 0;
const cimkeNelkul = new Map();
// `tenant-extension-gaps` D7: a key is labelled by the core's list OR by the merged catalogue (core + tenant) in every
// Studio language, so a tenant labels its own blocks' fields in `messages/tenant/<lang>.json` without a core edit.
const ROOT_DIR = join(import.meta.dirname, '..');
const cimkeKatalogusok = Object.fromEntries(NYELVEK.map((l) => [l, katalogus(l, ROOT_DIR)]));

// H4's walk: every props key needs a field label. H2 is the shared measurer below (`tomb-kulcsok.ts`), the same
// one publishing runs, so a draft that publishes cannot fail this gate.
function bejar(v, ut, fajl) {
  if (Array.isArray(v)) {
    v.forEach((e, i) => bejar(e, `${ut}[${i}]`, fajl));
    return;
  }
  if (objektum(v)) {
    for (const [k, x] of Object.entries(v)) {
      if (!cimkeNelkul.has(k)) {
        const hiany = missingLabelLocales(k, cimkeKatalogusok);
        if (hiany.length) cimkeNelkul.set(k, { hol: `${fajl}: ${ut}.${k}`, hiany });
      }
      // An image value is one field (`url`, size, `alt`, `forras` inside are not fields): the Studio's field tree
      // shows it whole and the image tools write it whole (mezo-fa.ts, studio-images D1).
      if (k === 'kep' && objektum(x)) continue;
      bejar(x, `${ut}.${k}`, fajl);
    }
  }
}

for (const [lap, nyelvek] of lapok) {
  for (const [nyelv, dok] of Object.entries(nyelvek)) {
    for (const b of dok.blocks) bejar(b.props, b.id, `${lap}.${nyelv}`);
    const fajl = `${lap}.${nyelv}`;
    const m = tombKulcsMeres(dok);
    tombSzam += m.tombSzam;
    kulcsSzam += m.kulcsSzam;
    for (const h of m.hibak) {
      if (h.fajta === 'hianyzik') hiba(2, `${fajl}: ${h.ut} — nincs érvényes "${KEY_FIELD}". Adj az elemnek kulcsot: a Studio mentéskor írja, kézzel a „keyArray" (src/lib/blocks/item-key.ts) képzi egy cím-mezőből`);
      else hiba(2, `${fajl}: ${h.ut} — a "${h.kulcs}" kulcs a tömbön belül DUPLIKÁLT.`);
    }
  }
  const alap = nyelvek[ALAP];
  if (!alap) continue;
  for (const [nyelv, dok] of Object.entries(nyelvek)) {
    if (nyelv === ALAP) continue;
    for (const e of szerkezetiElteresek(alap, dok)) {
      if (e.szint === 'blokk') {
        hiba(1, `${lap} (${nyelv}): a blokk-szerkezet eltér az alapnyelvitől — ${ALAP}: [${e.alap.join(', ')}] · ${nyelv}: [${e.masik.join(', ')}]`);
      } else {
        const hiany = e.alap.filter((k) => !e.masik.includes(k));
        const tobblet = e.masik.filter((k) => !e.alap.includes(k));
        hiba(
          3,
          `${lap} (${nyelv}): ${e.ut} — a kulcs-sorrend eltér. ${ALAP}: [${e.alap.join(', ')}] · ${nyelv}: [${e.masik.join(', ')}]` +
            (hiany.length ? ` · hiányzik: ${hiany.join(', ')}` : '') +
            (tobblet.length ? ` · többlet: ${tobblet.join(', ')}` : ''),
        );
      }
    }
  }
}

for (const [k, { hol, hiany }] of cimkeNelkul) {
  hiba(4, `the props key "${k}" has no field label in ${hiany.join(', ')} (first seen: ${hol}). A tenant block's field: add studio.fieldLabel.${k} to messages/tenant/{${NYELVEK.join(',')}}.json. A core block's field: add it to the CIMKEK list of src/lib/studio/mezo-cimkek.ts and to messages/mag/{${NYELVEK.join(',')}}.json.`);
}
// The label text is the catalogue's (`studio-i18n-en` 5.3): a type needs `studio.blockType.<type>` in both languages.
const katalogusok = ['hu', 'en'].map((l) => [l, JSON.parse(readFileSync(join(import.meta.dirname, '..', 'messages', 'mag', `${l}.json`), 'utf8'))]);
for (const t of KNOWN_TYPES) {
  const hianyzik = katalogusok.filter(([, k]) => typeof k.studio?.blockType?.[t] !== 'string').map(([l]) => l);
  if (!vanTipusCimke(t) || hianyzik.length > 0) {
    hiba(5, `a(z) "${t}" blokktípusnak nincs felirata (${hianyzik.join(', ')}). Vedd fel a messages/mag/{hu,en}.json studio.blockType ágába.`);
  }
}

// ── H6: a LÁTHATÓ dokumentum SEO-ja ─────────────────────────────────────────
// ⚠ A mérő UGYANAZ a két függvény, amit a renderelés és a közzététel használ
// (`block-model.ts`) — egy saját, itt leírt feltétel pontosan az a szétcsúszás volna,
// ami ezt a hibát előállította.
let lathatoSzam = 0;
for (const [lap, nyelvek] of lapok) {
  for (const [nyelv, doc] of Object.entries(nyelvek)) {
    if (!isPublished(doc)) continue;
    lathatoSzam++;
    const hianyzik = seoHianyLathatohoz(doc);
    if (hianyzik !== null) {
      hiba(
        6,
        `${lap} (${nyelv}): a dokumentum LÁTHATÓ, de a SEO-mezői ${hianyzik === 'nincs' ? 'hiányoznak' : 'üresek'}. ` +
          'Enélkül a nyilvános lapja HTTP 500-at ad, és a produkciós build IS BUKIK rá. ' +
          'Írd meg a Studio SEO fülén, vagy vond vissza a lapot.',
      );
    }
  }
}

// ── H7: the VISIBLE document's required header ───────────────────
// The same measurer publishing uses (`required-header.ts`): a renderer that throws on a missing header field
// turns the live page into HTTP 500.
for (const [lap, nyelvek] of lapok) {
  for (const [nyelv, doc] of Object.entries(nyelvek)) {
    if (!isPublished(doc)) continue;
    const missing = missingHeaderFields(doc);
    if (missing !== null) {
      hiba(7, `${lap} (${nyelv}): the document is VISIBLE, but its header lacks ${missing.join(', ')} (template ${doc.template}); the public page answers HTTP 500. Fill it in the Studio, or take the page back.`);
    }
  }
}

if (hibak.length > 0) {
  for (const h of hibak) console.error(h);
  console.error(`${LABEL} ✗ ${hibak.length} hiba.`);
  process.exit(1);
}
console.log(
  `${LABEL} ✓ ${lapok.size} lap, ${dokSzam} dokumentum · ${tombSzam} kulcsos tömb, ${kulcsSzam} kulcs · ` +
    `${KNOWN_TYPES.length} típus-felirat · nyelvi szerkezet azonos · ${lathatoSzam} látható dokumentum SEO-ja megvan · a fejlécük is.`,
);
