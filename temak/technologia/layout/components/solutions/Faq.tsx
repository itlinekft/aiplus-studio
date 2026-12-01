import type { Locale } from '@/i18n/routing';
import type { FaqEntry } from '@/lib/blocks/types';
import PageSection, { SECTION_TITLE } from '@/tenant/layout/components/PageSection';
import { faqJsonLd, jsonLdScript } from '@/lib/jsonLd';
import { richText, plainText } from './richText';
import { Mezo, torve } from '@/tenant/layout/components/blocks/Mezo';
import { GyikLista } from '@/tenant/layout/components/tema/GyikLista';

/** A GYIK-szakasz alapcíme, ha a blokk nem visz sajátot. UI-felirat, nem tartalom. */
export const FAQ_HEADING: Record<Locale, string> = { hu: 'Gyakori kérdések', en: 'Common questions' };

// A MEGOLDÁS-LAP GYIK-JE — a „technologia" téma (`Megoldas-email-rendelesek.dc.html` #gyik):
// két hasáb, balra címke és cím, jobbra a lenyílók (`GyikLista`, az első nyitva).
//
// A cím: a blokk `title`-je, ha van (a terv „Amit először kérdezni szoktak"), különben az
// alapfelirat. A FAQPage JSON-LD változatlan: ugyanaz a szöveg, a linkek szövegre bontva.
export default function Faq({
  items,
  locale,
  alt = false,
  blokkId,
  title,
}: {
  items: FaqEntry[];
  locale: Locale;
  alt?: boolean;
  /** `studio-preview-editing`: a kérdés/válasz horgonya (`items/<i>/q`, `items/<i>/a`). */
  blokkId?: string;
  /** A blokk saját címe (`SolutionFaqProps.title`). */
  title?: string;
}) {
  const schema = faqJsonLd(items.map((i) => ({ q: i.q[locale], a: plainText(i.a[locale]) })));
  return (
    <PageSection
      id={blokkId}
      alt={alt}
      title={
        <h2 className={SECTION_TITLE}>
          {title ? (
            <Mezo b={blokkId} ut="title">
              {torve(title)}
            </Mezo>
          ) : (
            FAQ_HEADING[locale]
          )}
        </h2>
      }
    >
      <GyikLista
        items={items.map((item, i) => ({
          key: item.q.hu,
          q: (
            <Mezo b={blokkId} ut={`items/${i}/q`}>
              {torve(item.q[locale])}
            </Mezo>
          ),
          a: (
            <Mezo b={blokkId} ut={`items/${i}/a`}>
              {torve(item.a[locale], (s) => richText(s, locale))}
            </Mezo>
          ),
        }))}
      />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdScript(schema) }} />
    </PageSection>
  );
}
