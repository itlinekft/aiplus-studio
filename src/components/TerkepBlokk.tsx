import { getTranslations } from 'next-intl/server';

import type { Locale } from '@/i18n/routing';
import { isTartalomKep } from '@/lib/blocks/kep';
import { terkepAllapot } from '@/lib/embed/terkep-allapot';

import TerkepBetolto from './TerkepBetolto';

// The server half of the map (`map-embed` D3): checks the stored `embed`, takes the copy in the page's language, and
// hands the client loader only a checked address. An invalid value renders nothing; the log carries the code only.
export default async function TerkepBlokk({ embed, title, kep, locale, ratio, slot }: { embed: unknown; title?: string; kep?: unknown; locale: Locale; ratio?: string; slot?: { blokk: string; ut: string } }) {
  const a = terkepAllapot(embed);
  if (a.fajta !== 'terkep') {
    if (a.fajta === 'hibas') console.warn(`[terkep] WARNING embed not rendered: ${a.reason}`);
    return null;
  }
  const t = await getTranslations({ locale, namespace: 'embed' });
  const provider = t(`provider.${a.provider}`);
  return (
    <TerkepBetolto
      src={a.src}
      title={title?.trim() || provider}
      loadLabel={t('load')}
      notice={t('notice', { providerInSentence: t(`providerInSentence.${a.provider}`) })}
      {...(isTartalomKep(kep) ? { poster: { url: kep.url, width: kep.szelesseg, height: kep.magassag } } : {})}
      {...(ratio ? { ratio } : {})}
      {...(slot ? { slot } : {})}
    />
  );
}
