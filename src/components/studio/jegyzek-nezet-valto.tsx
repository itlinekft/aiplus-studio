'use client';

/**
 * AZ ELRENDEZÉS-VÁLTÓ — három LINK, nem három gomb (referencia `jegyzek-nezet-valto.tsx`).
 *
 * Az elrendezés a `?nezet=`-ben él, tehát a váltás navigáció: a link másolható, új lapon
 * nyitható. A sima bal-klikket `router.replace`-szel, `scroll: false`-szal cseréljük — nincs
 * teljes újratöltés, a görgetés ott marad. `replace`, nem `push`: az elrendezés ábrázolás, nem
 * hely, a vissza-gomb ne elrendezés-előzményen lépkedjen.
 */
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import type { MouseEvent } from 'react';

import { JEGYZEK_NEZETEK, NEZET_CIMKE_KOD, type JegyzekNezet } from '@/lib/studio/jegyzek';

export default function JegyzekNezetValto({ most, hrefek }: { most: JegyzekNezet; hrefek: Record<JegyzekNezet, string> }) {
  const router = useRouter();
  const t = useTranslations();
  const kattint = (e: MouseEvent<HTMLAnchorElement>, href: string) => {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    router.replace(href, { scroll: false });
  };
  return (
    <nav aria-label={t('studio.list.layoutNav')} className="flex gap-1 text-xs">
      {JEGYZEK_NEZETEK.map((n) => (
        <a
          key={n}
          href={hrefek[n]}
          aria-current={n === most ? 'page' : undefined}
          onClick={(e) => kattint(e, hrefek[n])}
          className={
            n === most
              ? 'rounded bg-neutral-800 px-2 py-0.5 text-neutral-100'
              : 'rounded px-2 py-0.5 text-neutral-400 hover:text-neutral-100'
          }
        >
          {t(NEZET_CIMKE_KOD[n])}
        </a>
      ))}
    </nav>
  );
}
