/**
 * THE BRAND KIT TOOLS' MCP SIDE — `marka-keszlet` D3, D4, D8. A module apart from the route (the `design-munka/mcp.ts`
 * precedent): the route depends on Next; the schemas and answer shapes here are testable.
 *
 * Every answer carries one Hungarian `nextStep`. No answer claims the live site changed: a save reaches the draft and
 * the preview, and the go-live is the person's click in the Studio.
 */
import { z } from 'zod';

import { betuNevek } from './betuk.ts';
import { KORLAT } from './keszlet.ts';
import { MAX_LOGO_BAJT } from './svg.ts';
import { ALLAPOT_SZOVEG, KERES_HIBAK, MARKA_HIBAK } from './szovegek.ts';
import { kinezetStudioUrl } from '../design-munka/tar.ts';
import { markaElesitesTerv, type MarkaAllas, type MarkaHiba, type MarkaJegy, type MentesValasz } from './tar.ts';
import { sajatVonalon, sajatVonalSzoveg, vonalSzoveg } from '../studio/sajat-vonal.ts';

const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'hatjegyű hex szín: #rrggbb');
const logoNev = z.string().regex(/^[a-f0-9]{64}\.svg$/, 'a create_brand_upload feltöltésének válaszában kapott név');

export const SetBrandKitSchema = {
  logo: z
    .object({
      svg: logoNev.describe('A logó a feltöltés válaszának `logo` nevével.'),
      jel: logoNev.nullable().optional().describe('Opcionális négyzetes jel (az ikonokhoz és a favikonhoz). Nélküle a logóból vagy a monogramból készül.'),
    })
    .nullable()
    .optional()
    .describe('A logó. `null`: nincs logó, a fejléc a szómárkát mutatja. Elhagyva a mostani marad.'),
  szinek: z
    .object({
      accent: hex.optional().describe('A márka kiemelő színe a világos háttéren (link, gomb, szómárka), a háttéren legalább 4,5:1 kontraszttal.'),
      accentOnDark: hex.optional().describe('A kiemelő szín sötét alapra. Az oldal sötét alapján (#16161c) legalább 4,5:1.'),
      hatter: hex.optional().describe('A márka háttérszíne.'),
      tinta: hex.optional().describe('A szöveg színe a háttéren, legalább 4,5:1 kontraszttal.'),
    })
    .optional(),
  betuk: z
    .object({
      cim: z.string().min(1).max(60).optional().describe(`A címsorok betűcsaládja. Ezek közül: ${betuNevek().join(', ')}.`),
      torzs: z.string().min(1).max(60).optional().describe('A szövegtörzs betűcsaládja, ugyanebből a listából.'),
      mono: z.string().min(1).max(60).nullable().optional().describe(`Egyforma szélességű betű a címkékhez: ${betuNevek('mono').join(', ')}. \`null\`: az oldal mostanija marad.`),
    })
    .optional(),
  hang: z
    .object({
      leiras: z.string().max(KORLAT.leiras).optional().describe('Két-három mondat arról, hogyan szól a márka.'),
      szabalyok: z.array(z.string().max(KORLAT.szabaly)).max(KORLAT.szabalyDb).optional().describe('Rövid hangnem-szabályok, soronként egy.'),
      tilos: z.array(z.string().max(KORLAT.tilos)).max(KORLAT.tilosDb).optional().describe('Kerülendő szavak és fordulatok.'),
      mintak: z.array(z.string().max(KORLAT.minta)).max(KORLAT.mintaDb).optional().describe('Néhány mintamondat a márka hangján.'),
    })
    .optional(),
  kepStilus: z.string().max(KORLAT.kepStilus).nullable().optional().describe('Egy mondat a márka képi stílusáról, a képgeneráláshoz.'),
  tokens: z
    .record(z.string(), z.unknown())
    .optional()
    .describe('Egy Claude Design System `project/tokens.json` fájlja, változatlanul. A színeit és betűit a szerepekre képezzük; a kifejezetten megadott mezők nyernek.'),
  ellenorzes: z.boolean().optional().describe('`true`: csak ellenőriz és megmutatja az összefésült készletet, nem ment.'),
};

export function createBrandUploadValasz(j: MarkaJegy | null): Record<string, unknown> {
  if (j === null) return { ok: false, error: 'not_configured', message: 'A logó-feltöltés ezen a telepítésen nem érhető el.', nextStep: vonalSzoveg('Ez üzemeltetési beállítás. Szólj annak, aki meghívott a Studióba.', 'settingOwn') };
  return {
    ok: true,
    uploadUrl: j.uploadUrl,
    ticket: j.ticket,
    expiresAt: j.expiresAt,
    maxBytes: MAX_LOGO_BAJT,
    accepts: ['image/svg+xml'],
    // ⚠ No shell command in the answer (a directory review finding): the upload procedure is fixed in the
    // `marka` skill, which pins the origin. The answer carries data only, as `create_image_upload` does.
    next:
      `Egy SVG, legfeljebb ${MAX_LOGO_BAJT / 1024} kB, viewBox attribútummal. Az XML-fejlécet, a megjegyzéseket és a metaadatot eltávolítjuk; ` +
      'szkriptet, eseménykezelőt és külső hivatkozást tartalmazó SVG-t nem fogadunk el. Az uploadUrl-re a jegyet Bearer fejlécben, a fájlt a `file` mezőben küldd (a `marka` skill rögzített lépése). ' +
      'A feltöltés válaszának `logo` nevét a set_brand_kit logo.svg (vagy logo.jel) mezőjébe írd. A jegy egy feltöltésre szól, és 15 percig él. A feltöltés csak tárol, az oldalon semmi nem változik.',
  };
}

export function getBrandKitValasz(a: MarkaAllas, eredet: string): Record<string, unknown> {
  const studioUrl = kinezetStudioUrl(eredet);
  if (!a.aktualis && !a.munka)
    return { ok: true, elo: null, piszkozat: null, munka: null, uzenet: KERES_HIBAK.nincs_keszlet.message, studioUrl, nextStep: KERES_HIBAK.nincs_keszlet.nextStep };
  const m = a.munka;
  const kovetkezo = (): string => {
    if (!m) return a.piszkozat && sajatVonalon() ? sajatVonalSzoveg('brandNoPreviewOwn') : 'A piszkozat még nem ment előnézetre. Mentsd el a set_brand_kit hívással.';
    switch (m.allapot) {
      case 'varakozik':
        return 'A piszkozat sorban áll az előnézetre. A Studio csapatának munkása néhány percen belül felteszi. Nézz vissza 5 perc múlva.';
      case 'fut':
        return 'Készül az előnézet, az élő oldal közben nem változik. Nézz vissza 5 perc múlva.';
      case 'elonezeten':
        return `Az előnézet kész: ${m.elonezet ?? ''}. Mutasd meg a szerkesztőnek. Ha jó, ő élesíti a Studióban, az Indulás fülön az „Élesítem a márkát” gombbal: ${studioUrl}. MCP-n át az élesítés nem indítható.`;
      case 'elesites-kerve':
        return 'A szerkesztő kérte az élesítést, a munkás néhány percen belül elvégzi. Nézz vissza 5 perc múlva.';
      case 'elesitve':
        return 'A márka él. A hangnem a szabalyok hívás hang mezőjében van, írásnál azt kövesd.';
      case 'hiba':
        return m.hiba ? MARKA_HIBAK[m.hiba.kod].nextStep : 'Szólj annak, aki meghívott a Studióba.';
    }
  };
  return {
    ok: true,
    elo: a.elo,
    piszkozat: a.piszkozat,
    piszkozatEl: a.piszkozatEl,
    munka: m
      ? {
          allapot: m.allapot,
          allapotSzoveg: ALLAPOT_SZOVEG[m.allapot],
          hash: m.hash,
          kerve: m.kerve,
          frissitve: m.frissitve,
          elonezet: m.elonezet,
          ...(m.hiba ? { hiba: { kod: m.hiba.kod, ...MARKA_HIBAK[m.hiba.kod] } } : {}),
          ...(m.elesitve ? { elesitve: m.elesitve } : {}),
        }
      : null,
    ...(m?.allapot === 'elonezeten' ? { elesitesTerv: markaElesitesTerv(m) } : {}),
    studioUrl,
    nextStep: kovetkezo(),
  };
}

/** A waiting design preview takes the new brand, and its go-live takes the brand too (spec `brand-kit`). */
const VARO_KINEZET_ELOTTE =
  'Figyelem: egy kinézet-előnézet vár a szerkesztő döntésére. Ha elmented a márkát, az az előnézet is az új színekkel és betűkkel látszik, és a kinézet élesítése a márkát is élesíti. Ezt mondd meg neki a mentés előtt.';
const VARO_KINEZET_UTANA =
  'Egy kinézet-előnézet vár a szerkesztő döntésére: az az előnézet most már az új színekkel és betűkkel látszik, és a kinézet élesítése a márkát is élesíti. Ezt mondd meg neki.';

export function setBrandKitValasz(v: MentesValasz, eredet: string): Record<string, unknown> {
  if (!v.ok) return { ...(v as MarkaHiba) };
  if (v.ellenorzes)
    return {
      ok: true,
      ellenorzes: true,
      keszlet: v.keszlet,
      ...(v.lekepezes ? { lekepezes: v.lekepezes } : {}),
      ...(v.waitingDesignPreview ? { waitingDesignPreview: true } : {}),
      nextStep:
        'A készlet átment az ellenőrzésen, de nem mentettem. Mutasd meg a szerkesztőnek, és ha jó, küldd el újra ellenorzes nélkül.' +
        (v.waitingDesignPreview ? ` ${VARO_KINEZET_ELOTTE}` : ''),
    };
  return {
    ok: true,
    keszlet: v.keszlet,
    hash: v.hash,
    allapot: v.munka?.allapot ?? 'varakozik',
    savedTo: 'draft',
    live: false,
    ...(v.lekepezes ? { lekepezes: v.lekepezes } : {}),
    studioUrl: kinezetStudioUrl(eredet),
    ...(v.waitingDesignPreview ? { waitingDesignPreview: true } : {}),
    nextStep:
      vonalSzoveg(
        'A márkakészlet piszkozatként elmentve, az élő oldal nem változott. A Studio csapatának munkása néhány percen belül az előnézetre teszi; ' +
          'az állapotát a get_brand_kit adja. A hangnem már most érvényes: a szabalyok hívás hang mezőjében látod.',
        'brandSavedOwn',
      ) + (v.waitingDesignPreview ? ` ${VARO_KINEZET_UTANA}` : ''),
  };
}
