import type { Locale } from '@/i18n/routing';
import type { SolutionDefinition } from '@/lib/blocks/types';
import { cegAdatok } from '@/lib/ceg-adatok';
import { serviceJsonLd, jsonLdScript } from '@/lib/jsonLd';
import { SITE_URL, localePath } from '@/lib/seo';
import { Mezo, torve } from '@/tenant/layout/components/blocks/Mezo';
import { toresNelkul } from '@/lib/sortores';

// The definition block (search-content: "Definition block at the top of service
// pages"). Two to three plain sentences directly under the H1 — what is built,
// for whom, how — written so that a quoted excerpt still says who does what.
// The situation-sentence H1 above it stays: the H1 speaks to the visitor who
// has arrived, this block answers the one who has not.
//
// The Service JSON-LD is emitted from the SAME text, so the schema restates the
// page and nothing more (machine-readable-surface).
//
// `withGeo`: the hub appends ONE location sentence — where the company works
// (src/tenant/geo.ts), Budapest–Szeged plus the country. Added 2026-09-23, after
// Google HU autocomplete showed that „szoftverfejlesztő cég" suggests exactly
// those two cities while the site named neither.
//
// ⛔ That sentence is NOT the registered seat. The seat stays unpublished
// (kereshetoseg.md §6); `seatLine()` is still null and still appended only if
// input 0.11 is ever answered. Two different facts, two different gates.
export default async function Definition({
  def,
  locale,
  path,
  withGeo = false,
  blockId,
}: {
  def: SolutionDefinition;
  locale: Locale;
  path: string;
  withGeo?: boolean;
  /** `studio-preview-editing`: a `def/text` horgonya — a geo-mondat NEM része a mezőnek. */
  blockId?: string;
}) {
  // design D4a: `ceg.json` over the descriptor, the same values the footer and the JSON-LD show
  const c = await cegAdatok();
  const geo = withGeo ? ` ${c.geoSentence[locale]}` : '';
  const seat = withGeo ? c.seatLine : null;
  const seatSentence = seat ? (locale === 'hu' ? ` Székhelyünk: ${seat}.` : ` Registered office: ${seat}.`) : '';
  const text = `${def.text[locale]}${geo}${seatSentence}`;
  const schema = serviceJsonLd({
    name: def.serviceName[locale],
    // A JSON-LD-ben a kényszerített sortörés szóköz — gépnek nem törés.
    description: toresNelkul(text),
    url: `${SITE_URL}${localePath(locale, path)}`,
    locale,
  });

  return (
    <>
      <p className="m-0 mt-10 text-[clamp(18px,1.6vw,21px)] leading-[1.5] text-text-lead text-pretty">
        <Mezo b={blockId} ut="def/text">
          {torve(def.text[locale])}
        </Mezo>
        {`${geo}${seatSentence}`}
      </p>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdScript(schema) }} />
    </>
  );
}
