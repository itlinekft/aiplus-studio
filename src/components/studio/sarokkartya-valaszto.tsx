'use client';

/**
 * A LAP SAROKKÁRTYA-VÁLASZTÓJA — `sarokkartya` 4.4. Ugyanazt a tár-metódust hívja, mint az ajtó
 * (`tar.sarokkartyaBeallit`), tehát ugyanaz a szabály, ugyanaz a draft-út (a vázlat-értesítőn át).
 *
 * ⚠ Az állapot-sor MINDIG ott áll (megjelenik / nem jelenik meg, és miért) — nem egy választás után
 * felbukkanó üzenet, ami lejjebb tolná a mező-fát.
 */
import { useTranslations } from 'next-intl';
import type { AjtoSarokkartya } from '@/lib/studio/ajto';
import type { KartyaKeszlet } from '@/lib/sarokkartya/resolve';

/** The reason a card is not shown -> the catalogue key of its sentence (resolved at render time). */
const OK_KULCS = {
  kikapcsolva: 'studio.cornerCard.reasonOff',
  'nincs-alap': 'studio.cornerCard.reasonNoDefault',
  'ismeretlen-kulcs': 'studio.cornerCard.reasonUnknownKey',
  'rejtett-cel': 'studio.cornerCard.reasonHiddenTarget',
  'sajat-cel': 'studio.cornerCard.reasonOwnTarget',
} as const satisfies Record<NonNullable<AjtoSarokkartya['ok']>, string>;

export default function SarokkartyaValaszto({
  allapot,
  keszlet,
  valaszt,
  mezoOsztaly,
}: {
  allapot: AjtoSarokkartya;
  keszlet: KartyaKeszlet;
  valaszt: (kartya: string) => void;
  mezoOsztaly: string;
}) {
  const t = useTranslations();
  const felirat = (kulcs: string | null) => keszlet.kartyak.find((k) => k.kulcs === kulcs)?.felirat ?? kulcs ?? '—';
  const allapotSzoveg = allapot.megjelenik
    ? t('studio.cornerCard.visitorSees', {
        card: felirat(allapot.kulcs),
        source: allapot.forras === 'alap' ? t('studio.cornerCard.sourceDefault') : t('studio.cornerCard.sourcePage'),
      })
    : t('studio.cornerCard.notShown', { reason: t(OK_KULCS[allapot.ok ?? 'kikapcsolva']) });
  const alapCimke = keszlet.alap === null
    ? t('studio.cornerCard.noCard')
    : t('studio.cornerCard.quotedCard', { card: felirat(keszlet.alap) });

  return (
    <section aria-label={t('studio.cornerCard.label')} data-szerkeszto-sarokkartya="" className="mt-4 space-y-1 border-l-2 border-neutral-700 pl-3">
      <label className="block" htmlFor="sarokkartya-valaszto">
        <span className="font-medium text-neutral-100">{t('studio.cornerCard.label')}</span>
        <select
          id="sarokkartya-valaszto"
          className={mezoOsztaly}
          value={allapot.valasztas}
          onChange={(e) => valaszt(e.target.value)}
        >
          <option value="default">{t('studio.cornerCard.optionDefault', { card: alapCimke })}</option>
          {keszlet.kartyak.map((k) => (
            <option key={k.kulcs} value={k.kulcs}>
              {k.felirat} ({k.kulcs})
            </option>
          ))}
          <option value="none">{t('studio.cornerCard.optionNone')}</option>
        </select>
      </label>
      {/* Egy sor, fix magassággal: a hosszabb ok nem tördel, tehát a választás a mező-fát nem tolja el. */}
      <p
        className="truncate text-[11px] leading-4 text-neutral-300"
        data-sarokkartya-allapot={allapot.megjelenik ? 'megjelenik' : allapot.ok}
        title={allapotSzoveg}
      >
        {allapotSzoveg}
      </p>
      <p className="text-[11px] leading-4 text-neutral-500">
        {t('studio.cornerCard.draftNote')}
      </p>
    </section>
  );
}
