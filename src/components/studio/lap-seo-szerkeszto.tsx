'use client';

/**
 * A LAP SEO-SZERKESZTŐJE — `studio-menu-structure` D5, a referencia (a referencia-implementáció
 * `lap-seo-szerkeszto.tsx`) portja.
 *
 * ⚠ NINCS SAJÁT MENTÉSE. A `seo` a lap-dokumentum része, és a lap szerkesztő-tárába ír
 * (`tar.seoIr`); a lap meglévő Mentése viszi. Két mentő út ugyanarra a dokumentumra a
 * CAS-horgonyt osztaná meg, és az egyik a másik munkáját írná felül.
 *
 * ⚠ A karakterszám TÁJÉKOZTAT, nem tilt: a keresők a hosszabbat is elfogadják, csak levágják.
 */
import { useSyncExternalStore } from 'react';
import { useTranslations } from 'next-intl';

import type { SzerkesztoTar } from '@/lib/studio/ajto-allapot';

const AJANLOTT = { title: 60, description: 160 } as const;

const mezo =
  'mt-1 w-full rounded border border-neutral-700 bg-neutral-900 px-2 py-1 text-sm text-neutral-100 focus:border-neutral-400 focus:outline-none';

export default function LapSeoSzerkeszto({ tar, tartalekCim }: { tar: SzerkesztoTar; tartalekCim?: string }) {
  const t = useTranslations();
  const seo = useSyncExternalStore(
    tar.feliratkoz,
    () => tar.lapMost().seo,
    () => tar.lapMost().seo,
  ) as Record<string, unknown> | undefined;
  const szoveg = (k: string) => (typeof seo?.[k] === 'string' ? (seo[k] as string) : '');

  const Szamlalo = ({ k }: { k: keyof typeof AJANLOTT }) => {
    const n = szoveg(k).length;
    return (
      <span className={n > AJANLOTT[k] ? 'text-amber-300' : 'text-neutral-500'}>
        {n} / {AJANLOTT[k]}
      </span>
    );
  };

  return (
    <section aria-label="SEO" className="max-w-2xl space-y-4 text-sm">
      <p className="text-xs text-neutral-500">
        {t('studio.seo.note')}
      </p>
      <label className="block" htmlFor="seo-title">
        <span className="flex justify-between text-[11px] text-neutral-400">
          <span>{t('studio.seo.titleLabel')}</span>
          <Szamlalo k="title" />
        </span>
        <input
          id="seo-title"
          data-seo-mezo="title"
          className={mezo}
          value={szoveg('title')}
          placeholder={tartalekCim}
          onChange={(e) => tar.seoIr('title', e.target.value)}
        />
      </label>
      <label className="block" htmlFor="seo-description">
        <span className="flex justify-between text-[11px] text-neutral-400">
          <span>{t('studio.seo.descriptionLabel')}</span>
          <Szamlalo k="description" />
        </span>
        <textarea
          id="seo-description"
          data-seo-mezo="description"
          rows={3}
          className={`${mezo} resize-y`}
          value={szoveg('description')}
          onChange={(e) => tar.seoIr('description', e.target.value)}
        />
      </label>
      <label className="block" htmlFor="seo-ogImage">
        <span className="text-[11px] text-neutral-400">{t('studio.seo.ogImageLabel')}</span>
        <input
          id="seo-ogImage"
          data-seo-mezo="ogImage"
          className={`${mezo} font-mono`}
          value={szoveg('ogImage')}
          onChange={(e) => tar.seoIr('ogImage', e.target.value)}
        />
      </label>
      <label className="block" htmlFor="seo-canonical">
        <span className="text-[11px] text-neutral-400">{t('studio.seo.canonicalLabel')}</span>
        <input
          id="seo-canonical"
          data-seo-mezo="canonical"
          className={`${mezo} font-mono`}
          value={szoveg('canonical')}
          onChange={(e) => tar.seoIr('canonical', e.target.value)}
        />
      </label>
      <label className="flex items-center gap-2">
        <input
          type="checkbox"
          data-seo-mezo="noindex"
          checked={seo?.noindex === true}
          onChange={(e) => tar.seoIr('noindex', e.target.checked)}
        />
        <span className="text-neutral-300">{t('studio.seo.noindexLabel')}</span>
      </label>
    </section>
  );
}
