import type { Locale } from '@/i18n/routing';
import type { FaqEntry } from '@/lib/blocks/types';
import PageSection, { SECTION_TITLE } from '@/tenant/layout/components/PageSection';
import { faqJsonLd, jsonLdScript } from '@/lib/jsonLd';
import { richText, plainText } from './richText';
import { Mezo, torve } from '@/tenant/layout/components/blocks/Mezo';

// The buyer's questions, answered on the page that sells the thing
// (search-content: "Buyer questions answered on each solution page").
//
// Visible text, not an accordion: an answer engine assembling a fan-out reads
// what is in the HTML, and a closed <details> is a coin toss. The FAQPage
// JSON-LD comes from the same array, links reduced to text — word for word.
const HEADING = { hu: 'Gyakori kérdések', en: 'Common questions' };

export default function Faq({
  items,
  locale,
  alt = false,
  blokkId,
}: {
  items: FaqEntry[];
  locale: Locale;
  alt?: boolean;
  /** `studio-preview-editing`: a kérdés/válasz horgonya (`items/<i>/q`, `items/<i>/a`). */
  blokkId?: string;
}) {
  const schema = faqJsonLd(items.map((i) => ({ q: i.q[locale], a: plainText(i.a[locale]) })));
  return (
    <PageSection alt={alt} title={<h2 className={SECTION_TITLE}>{HEADING[locale]}</h2>}>
      <div className="mt-6 lg:mt-0 flex flex-col gap-8">
        {items.map((item, i) => (
          <div key={item.q.hu}>
            <h3 className="text-lg font-bold text-balance">
              <Mezo b={blokkId} ut={`items/${i}/q`}>
                {torve(item.q[locale])}
              </Mezo>
            </h3>
            <p className="mt-2 text-text-secondary leading-relaxed">
              <Mezo b={blokkId} ut={`items/${i}/a`}>
                {torve(item.a[locale], (s) => richText(s, locale))}
              </Mezo>
            </p>
          </div>
        ))}
      </div>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdScript(schema) }} />
    </PageSection>
  );
}
