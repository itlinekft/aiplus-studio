'use client';

import { useEffect, useMemo, useState } from 'react';
import type { MaterialTag, MaterialsGridProps } from '@/lib/blocks/explainer-blocks';
import { Mezo } from '@/tenant/layout/components/blocks/Mezo';
import MaterialsCard from './MaterialsCard';
import HeroBackdrop from '@/tenant/layout/components/motion/HeroBackdrop';

// Filter order matches the catalogue's `filters` map insertion order.
const FILTER_KEYS = ['all', 'presentation', 'video', 'weekly', 'article'] as const;
const TAG_FILTERS: MaterialTag[] = ['presentation', 'video', 'weekly', 'article'];

// Date sort — VERBATIM from MaterialsGrid.astro (task 5.3): ISO week → that
// week's Monday, YYYY-MM → the 15th, else Date.parse; descending.
function dateValue(d: string): number {
  if (!d) return 0;
  const wk = d.match(/^(\d{4})-W(\d{2})$/);
  if (wk) {
    const year = parseInt(wk[1], 10);
    const week = parseInt(wk[2], 10);
    const jan4 = new Date(Date.UTC(year, 0, 4));
    const dow = jan4.getUTCDay() || 7;
    const monday = jan4.getTime() - (dow - 1) * 86400000;
    return monday + (week - 1) * 7 * 86400000;
  }
  const mo = d.match(/^(\d{4})-(\d{2})$/);
  if (mo) return Date.UTC(parseInt(mo[1], 10), parseInt(mo[2], 10) - 1, 15);
  const ts = Date.parse(d);
  return isNaN(ts) ? 0 : ts;
}
const byDateDesc = (a: { date: string }, b: { date: string }) =>
  dateValue(b.date) - dateValue(a.date);

// Ported from MaterialsGrid.astro (task 4.10). Client component: tag filter with
// URL-hash sync + hashchange, so /materials#presentation deep-links and the
// header dropdown anchors both drive the same filter.
/**
 * 2026-09-26 (`content-pages-wave3`): a szöveg és az anyag-lista a tudástár dokumentumából jön
 * (`materials-grid` blokk, `l5-materials`). Eddig a `materials` katalógus-névtér és a
 * `src/data/materials.ts` adta. A dokumentum nyelvenként CSAK az azon a nyelven látható anyagot
 * viszi — a régi `locales` szűrő a migrációban futott le.
 */
export default function MaterialsGrid({ props: c, blockId: b }: { props: MaterialsGridProps; blockId?: string }) {
  const [filter, setFilter] = useState<string>('all');

  const items = useMemo(() => c.items.slice().sort(byDateDesc), [c.items]);
  // A mező-horgony útja a DOKUMENTUM-beli sorszám, nem a rendezett megjelenésé.
  const docIndex = (list: readonly { key: string }[], key: string) => list.findIndex((x) => x.key === key);
  const upcoming = useMemo(() => c.upcoming.slice().sort(byDateDesc), [c.upcoming]);

  const langLabel = c.langLabel;
  // Egyes kódoknak (pl. 'decision-maker') nincs felirata; a keresés `undefined`-ot ad, és
  // kimarad — pontosan, ahogy az Astro-forrásban.
  const audienceLabelsFor = (item: { tag: MaterialTag; audience?: string[] }): string[] => {
    const codes = item.audience ?? c.audienceDefaults[item.tag] ?? [];
    return codes.map((code) => c.audienceLabels[code]).filter(Boolean);
  };

  // Hash-on-load + hashchange sync (header dropdown anchors change the hash).
  useEffect(() => {
    const fromHash = () => {
      const h = (window.location.hash || '').replace('#', '');
      setFilter(TAG_FILTERS.includes(h as MaterialTag) ? h : 'all');
    };
    fromHash();
    window.addEventListener('hashchange', fromHash);
    return () => window.removeEventListener('hashchange', fromHash);
  }, []);

  const onFilterClick = (key: string) => {
    setFilter(key);
    if (key === 'all') history.replaceState(null, '', window.location.pathname);
    else window.location.hash = key;
  };

  const isVisible = (tag: MaterialTag) => filter === 'all' || tag === filter;

  return (
    <section id="materials" className="py-12 md:py-16 px-4 sm:px-6 lg:px-8">
      <div className="max-w-6xl mx-auto">
        {/* SZÁLAK — az anyagok, amiket átadunk: a szálak befognak, ahogy
            összeérnek. ⚠ A gazda a FEJLÉC blokkja, nem a teljes szakasz: a
            kártyaráccsal együtt a szakasz több ezer px magas lenne, és a
            `slice` ott már csak egy keskeny középsávot engedne látni — a
            jelenet gyakorlatilag eltűnnék. A rövid gazda a fejléc mellé ülteti. */}
        <div className="relative isolate">
          <HeroBackdrop variant="streams" />
          <div className="mb-10">
            <h1 className="text-3xl sm:text-4xl md:text-5xl font-bold leading-tight tracking-tight">
              <Mezo b={b} ut="heading">{c.heading}</Mezo>
              <br />
              <span className="gradient-text"><Mezo b={b} ut="headingAccent">{c.headingAccent}</Mezo></span>
            </h1>
            <p className="mt-4 text-base sm:text-lg text-text-secondary measure leading-relaxed">
              <Mezo b={b} ut="tagline">{c.tagline}</Mezo>
            </p>
          </div>
        </div>

        {/* A kártyacímek (h3) ez alá a h2 alá tartoznak. Enélkül a lap 55 h3-at
            hordott h2 nélkül — a címsor-rend kihagyott egy szintet, és a
            keresők meg az AI-retrieval nem tudták szakaszokra bontani a
            3900 szavas tudástárat (seo-geo-visibility, check:seo). */}
        <h2 className="mb-4 font-mono text-xs uppercase tracking-[0.14em] text-text-secondary">
          <Mezo b={b} ut="gridHeading">{c.gridHeading}</Mezo>
        </h2>
        <div className="flex flex-wrap gap-2 mb-8 pb-5 border-b border-border" data-filter-bar>
          {FILTER_KEYS.map((key) => {
            const active = filter === key;
            return (
              <button
                key={key}
                type="button"
                data-filter={key}
                onClick={() => onFilterClick(key)}
                className={`font-mono text-[11px] px-3 py-1.5 rounded-full border uppercase tracking-wider transition-colors ${
                  active
                    ? 'border-accent text-accent'
                    : 'border-border text-text-secondary hover:border-accent hover:text-accent'
                }`}
              >
                {c.filters[key]}
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {items.map((item) => (
            <div
              key={item.key}
              data-tag={item.tag}
              className="h-full"
              style={{ display: isVisible(item.tag) ? undefined : 'none' }}
            >
              <MaterialsCard
                title={<Mezo b={b} ut={`items/${docIndex(c.items, item.key)}/title`}>{item.title}</Mezo>}
                description={<Mezo b={b} ut={`items/${docIndex(c.items, item.key)}/description`}>{item.description}</Mezo>}
                thumbnail={item.thumbnail}
                duration={item.duration}
                tag={item.tag}
                tagLabel={c.tagLabels[item.tag]}
                langLabel={langLabel}
                audienceLabels={audienceLabelsFor(item)}
                date={item.date}
                href={item.href}
              />
            </div>
          ))}

          {upcoming.map((item) => (
            <div
              key={item.key}
              data-tag={item.tag}
              className="h-full"
              style={{ display: isVisible(item.tag) ? undefined : 'none' }}
            >
              <MaterialsCard
                title={<Mezo b={b} ut={`upcoming/${docIndex(c.upcoming, item.key)}/title`}>{item.title}</Mezo>}
                description={<Mezo b={b} ut={`upcoming/${docIndex(c.upcoming, item.key)}/description`}>{item.description}</Mezo>}
                tag={item.tag}
                tagLabel={c.tagLabels[item.tag]}
                audienceLabels={audienceLabelsFor(item)}
                date={item.date}
                soon
                soonLabel={c.soonLabel}
              />
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
