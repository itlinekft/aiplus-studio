/**
 * Human-readable field labels for company-details validation errors (`ceg-panel.tsx`).
 *
 * `cegHibai()` (`src/lib/oldal/ceg.ts`) emits machine paths like `nyitvatartas[0].nyit` or `profilok[0]` so tests and
 * MCP callers can pinpoint fields deterministically. In the Studio form, showing raw zero-based JSON paths to a
 * non-technical editor is confusing; this pure helper translates each path using the panel's existing catalogue keys.
 */
import type { CegHiba, CegMezo, Nap, Nyitvatartas } from '../oldal/ceg.ts';

export const CEG_NAP_KULCS = {
  hetfo: 'studio.company.dayMonday',
  kedd: 'studio.company.dayTuesday',
  szerda: 'studio.company.dayWednesday',
  csutortok: 'studio.company.dayThursday',
  pentek: 'studio.company.dayFriday',
  szombat: 'studio.company.daySaturday',
  vasarnap: 'studio.company.daySunday',
} as const satisfies Record<Nap, string>;

export const CEG_MEZO_KULCS = {
  telefon: 'studio.company.fieldPhone',
  email: 'studio.company.fieldEmail',
  adoszam: 'studio.company.fieldTaxNumber',
  szekhely: 'studio.company.fieldSeat',
  terulet: 'studio.company.fieldArea',
  leiras: 'studio.company.fieldDescription',
  szolgaltatasok: 'studio.company.fieldServices',
  profilok: 'studio.company.fieldProfiles',
  nyitvatartas: 'studio.company.fieldOpeningHours',
  registrationNumber: 'studio.company.fieldRegistrationNumber',
} as const satisfies Record<CegMezo, string>;

const ALMEZO_KULCS = {
  'szekhely.iranyitoszam': 'studio.company.labelPostcode',
  'szekhely.telepules': 'studio.company.labelCity',
  'szekhely.utca': 'studio.company.labelStreet',
  'leiras.hu': 'studio.company.labelDescription',
  'leiras.en': 'studio.company.labelDescriptionEn',
} as const;

export type CegHibaKulcs =
  | (typeof CEG_NAP_KULCS)[Nap]
  | (typeof CEG_MEZO_KULCS)[CegMezo]
  | (typeof ALMEZO_KULCS)[keyof typeof ALMEZO_KULCS]
  | 'studio.company.dayOpens'
  | 'studio.company.dayCloses'
  | 'studio.company.labelServices'
  | 'studio.company.labelServicesEn'
  | 'studio.companySettings.validationFailed';

export type CegFordito = (kulcs: CegHibaKulcs, valtozok?: Record<string, string>) => string;

/** Translates one `cegHibai()` field path into a localized UI label using the submitted opening-hours list when present. */
export function cegHibaMezoCimke(mezo: string, nyitvatartas: readonly Nyitvatartas[] | null | undefined, t: CegFordito): string {
  if (mezo in CEG_MEZO_KULCS) return t(CEG_MEZO_KULCS[mezo as CegMezo]);
  if (mezo in ALMEZO_KULCS) return t(ALMEZO_KULCS[mezo as keyof typeof ALMEZO_KULCS]);

  const nyitva = /^nyitvatartas\[(\d+)\](?:\.(nyit|zar|napok))?$/.exec(mezo);
  if (nyitva) {
    const idx = Number(nyitva[1]);
    const resz = nyitva[2];
    const sor = nyitvatartas?.[idx];
    const napLista = sor && sor.napok.length > 0 ? sor.napok.map((n) => t(CEG_NAP_KULCS[n])).join(', ') : `#${idx + 1}`;
    if (resz === 'nyit') return t('studio.company.dayOpens', { day: napLista });
    if (resz === 'zar') return t('studio.company.dayCloses', { day: napLista });
    return `${t(CEG_MEZO_KULCS.nyitvatartas)} (${napLista})`;
  }

  const lista = /^(profilok|terulet)\[(\d+)\]$/.exec(mezo);
  if (lista) {
    const kulcs = CEG_MEZO_KULCS[lista[1] as 'profilok' | 'terulet'];
    return `${t(kulcs)} (#${Number(lista[2]) + 1})`;
  }

  const szolg = /^szolgaltatasok\[(\d+)\]\.(hu|en)$/.exec(mezo);
  if (szolg) {
    const kulcs = szolg[2] === 'en' ? 'studio.company.labelServicesEn' : 'studio.company.labelServices';
    return `${t(kulcs)} (#${Number(szolg[1]) + 1})`;
  }

  return mezo;
}

/** Formats the validation error list for the Studio `Cégadatok` form. */
export function cegHibakSzoveg(hibak: readonly CegHiba[], nyitvatartas: readonly Nyitvatartas[] | null | undefined, t: CegFordito): string {
  const errors = hibak.map((h) => `${cegHibaMezoCimke(h.mezo, nyitvatartas, t)} — ${h.uzenet}`).join('; ');
  return t('studio.companySettings.validationFailed', { errors });
}
