/**
 * The server half of the contact form (`first-tenant-fixes` 2.1): turns a contact block's `urlap` into the
 * serialisable `UrlapAdat` the client form takes. A theme's `Contact.tsx` calls this; it never builds the
 * field list or the sentences itself, so a theme cannot bring back a form that lies.
 */
import { getTranslations } from 'next-intl/server';

import type { Locale } from '@/i18n/routing';
import { fieldSteps, mezoKulcsok, submissionCondition, urlapMezoi, type Urlap } from '@/lib/urlap/mezok';
import type { UrlapAdat } from './bekuldes';

export type UrlapAdatBe = {
  /** The block's `urlap` prop; `undefined` → the block has no form → `null`. */
  readonly urlap: Urlap | undefined;
  readonly locale: Locale;
  /** The visitor-facing page path the block renderer got (`/`, `/kapcsolat`). */
  readonly oldal: string;
  readonly blokk: string | undefined;
  /** The way out the error sentence names, already through `valodiErtek`. */
  readonly telefon: string;
  readonly email: string;
};

export async function urlapAdat(be: UrlapAdatBe): Promise<UrlapAdat | null> {
  if (!be.urlap || !be.blokk) return null;
  const t = await getTranslations({ locale: be.locale, namespace: 'urlap' });
  const mezok = urlapMezoi(be.urlap);
  const kulcsok = mezoKulcsok(mezok);
  const steps = fieldSteps(mezok);
  const stepped = new Set(steps).size > 1;
  const flow = stepped || mezok.some((m) => m.showWhen || m.optionsWhen);
  return {
    oldal: be.oldal,
    nyelv: be.locale,
    blokk: be.blokk,
    mezok: mezok.map((m, i) => ({
      kulcs: kulcsok[i]!,
      fajta: m.fajta,
      cimke: m.cimke?.trim() || t(`fajta.${m.fajta}`),
      kotelezo: m.kotelezo === true,
      ...(m.opciok ? { opciok: [...m.opciok] } : {}),
      ...(m.placeholder?.trim() ? { placeholder: m.placeholder.trim() } : {}),
      ...(m.showWhen ? { showWhen: submissionCondition(mezok, m.showWhen) } : {}),
      ...(m.optionsWhen
        ? {
            optionsWhen: m.optionsWhen.flatMap((r) => {
              const showWhen = submissionCondition(mezok, r.showWhen);
              return showWhen ? [{ showWhen, opciok: [...r.opciok] }] : [];
            }),
          }
        : {}),
      ...(stepped ? { step: steps[i] } : {}),
    })),
    ...(be.urlap.notice?.trim() ? { notice: be.urlap.notice.trim() } : {}),
    adatkezeles: be.urlap.adatkezeles ?? null,
    szovegek: {
      siker: t('siker'),
      nemKuldheto: be.telefon
        ? t('nemKuldhetoTelefon', { telefon: be.telefon })
        : be.email
          ? t('nemKuldhetoEmail', { email: be.email })
          : t('nemKuldheto'),
      tulSok: t('tulSok'),
      hibasMezo: t.raw('hibasMezo') as string,
      tulHosszu: t.raw('tulHosszu') as string,
      ismeretlen: t('ismeretlen'),
      kuldes: be.urlap.gomb?.trim() || t('kuldes'),
      kuldesFolyamatban: t('kuldesFolyamatban'),
      kotelezo: t('kotelezo'),
      ...(flow ? { next: t('next'), back: t('back'), progress: t.raw('progress') as string } : {}),
    },
  };
}
