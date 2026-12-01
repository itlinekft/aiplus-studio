/**
 * THE BRAND KIT'S SENTENCES — `marka-keszlet` D10. What the person and the client's Claude read, keyed by state and
 * code. The MCP answers and the Studio's „Márka" section use the same words. No sentence echoes a request.
 *
 * ⚠ PURE, no imports beyond types.
 */
import type { MarkaAllapot, MarkaHibaKod } from './munka.ts';

export const ALLAPOT_SZOVEG: Readonly<Record<MarkaAllapot, string>> = {
  varakozik: 'A márkakészlet piszkozata elmentve, a Studio csapatának munkása teszi fel az előnézetre.',
  fut: 'Készül az előnézet a márkakészletből.',
  elonezeten: 'A márka az előnézeten látható, az élő oldalon még nem.',
  'elesites-kerve': 'Az élesítést a szerkesztő kérte, a munkás hamarosan elvégzi.',
  elesitve: 'A márka él az oldalon.',
  hiba: 'Elakadt.',
};

export const MARKA_HIBAK: Readonly<Record<MarkaHibaKod, { readonly message: string; readonly nextStep: string }>> = {
  alkalmazas_bukott: {
    message: 'A márkakészletet nem sikerült az előnézetre tenni.',
    nextStep: 'Az élő oldal változatlan. Mentsd el újra a készletet a set_brand_kit hívással, és ha megint elakad, szólj annak, aki meghívott a Studióba.',
  },
  elesites_bukott: {
    message: 'A márka élesítése nem sikerült.',
    nextStep: 'Az élő oldal a régi márkával fut tovább. Szólj annak, aki meghívott a Studióba.',
  },
  kinezet_elonezeten: {
    message: 'Az előnézeten egy új kinézet is vár, ezért a márka külön nem élesíthető.',
    nextStep: 'A Kinézet részben döntsd el az új kinézetet: az „Élesítem az új kinézetet” a márkát is élesíti. Ha az oldal már él, az „Elvetem az új kinézetet” gombbal le is veheted az előnézetről, utána mentsd el újra a készletet.',
  },
  elonezet_elavult: {
    message: 'Az előnézeten már nem ez a márkakészlet van, mert közben egy kinézet települt rá.',
    nextStep: 'Mentsd el újra a készletet a set_brand_kit hívással, ettől az előnézet újra elkészül, és utána élesíthető.',
  },
  piszkozat_hianyzik: {
    message: 'A márkakészlet piszkozata vagy a logója hiányzik a tárból.',
    nextStep: 'Mentsd el újra a készletet a set_brand_kit hívással, a logót előtte töltsd fel a create_brand_upload jegyével.',
  },
  futtato_megszakadt: {
    message: 'Az előnézet készítése félbeszakadt, és órák óta nem folytatódott.',
    nextStep: 'Az élő oldal változatlan. Mentsd el újra a készletet a set_brand_kit hívással.',
  },
};

export const KERES_HIBAK = {
  marka_munka_fut: {
    message: 'A munkás éppen a mostani piszkozattal dolgozik, ezért most nem menthető új. Semmi nem változott.',
    nextStep: 'Nézz vissza néhány perc múlva a get_brand_kit hívással, és ha a munka végzett, mentsd újra.',
  },
  ervenytelen_keszlet: {
    message: 'A márkakészlet nem ment át az ellenőrzésen. Semmi nem íródott.',
    nextStep: 'A hibak lista mezőnként megmondja, mit kell javítani. Javítsd, és küldd újra.',
  },
  lekepezes_ketseges: {
    message: 'A Design System tokenjeiből nem egyértelmű, melyik szín vagy betű melyik szerepet kapja. Semmi nem íródott.',
    nextStep: 'Mutasd meg a szerkesztőnek a lekepezes.ketseges jelöltjeit, kérdezd meg, melyiket választja, és a választott értéket add meg kifejezetten (például szinek.accent).',
  },
  konfliktus: {
    message: 'A márkakészlet közben változott. Semmi nem íródott.',
    nextStep: 'Kérd le újra a get_brand_kit hívással, és küldd újra.',
  },
  nincs_keszlet: {
    message: 'Ennél az oldalnál még nincs márkakészlet.',
    nextStep: 'A logót a create_brand_upload jegyével töltsd fel, utána a set_brand_kit menti a készletet: színek, betűk, hangnem.',
  },
  nincs_elonezeten: {
    message: 'A márkakészletnek most nincs élesíthető előnézete.',
    nextStep: 'Csak az előnézeten álló márka élesíthető. A get_brand_kit megmondja, hol tart.',
  },
  kinezet_fut: {
    message: 'Most egy új kinézet készül, ezért a márka élesítése várjon.',
    nextStep: 'Ha a kinézet elkészült, a Kinézet részben döntesz róla. Utána a márka élesíthető.',
  },
  terv_elavult: {
    message: 'A márkakészlet azóta megváltozott, hogy a tervet megnézted. Semmi nem változott.',
    nextStep: 'Nézd meg a friss tervet, és azt erősítsd meg.',
  },
} as const;

export type KeresHibaKod = keyof typeof KERES_HIBAK;
