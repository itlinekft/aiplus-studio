/**
 * THE BLOCK KIT — `tema-karcsu` D8. Copied as is into a tenant's `src/tenant/layout/components/blocks/` by the lean
 * theme run; only the types a run uses are declared (`tema.ts`) and registered (`berloBlocks.tsx`).
 *
 * The rule (owner, 2026-11-06): the layout keeps no content. Every visible text and link is a field drawn through
 * `Mezo` (so the Studio can edit it in place), every picture is a `kep` slot declared in `kepMintak` (an empty slot shows
 * the design's placeholder with the `alt` field as its caption), and no component holds a text of the design.
 *
 * Every kit block reads the same props (`KitSection`): the blocks differ only in how they draw them. The look comes
 * from `kit.css` (neutral, token-based) and the theme's `tema.css` on top of it.
 */
import type { ReactNode } from 'react';

import { isTartalomKep, type TartalomKep } from '@/lib/blocks/kep';
import { imageSrcSet, SIZES } from '@/lib/blocks/image-variants';
import { urlFor } from '@/lib/site-map';
import type { Locale } from '@/i18n/routing';

import TerkepBlokk from '@/components/TerkepBlokk';
import { terkepAllapot } from '@/lib/embed/terkep-allapot';

import { Mezo } from './Mezo';
import type { BlockComponentProps } from './solutionBlocks';

export type KitButton = { key: string; label: string; href: string };

/** One label and value pair of an item, such as a date, a place or a rate. */
export type KitRow = { key: string; label: string; value: string };

export type KitItem = {
  key: string;
  title?: string;
  subtitle?: string;
  text?: string;
  /** The label and value pairs the design lists inside an item, one pair per row. Never pack several pairs into `value`, `price` or `text`. */
  rows?: KitRow[];
  value?: string;
  price?: string;
  href?: string;
  button?: KitButton;
  kep?: TartalomKep;
  alt?: string;
  /** Set by the theme run from the design, so leave it out. The share of the row that a card or a gallery tile takes on a wide screen. */
  pictureSpan?: 'full' | 'half' | 'third';
};

export type KitSection = {
  kicker?: string;
  title?: string;
  text?: string;
  paragraphs?: string[];
  buttons?: KitButton[];
  kep?: TartalomKep;
  alt?: string;
  items?: KitItem[];
  /** How many cards or quotes the design draws side by side on a wide screen, 1 to 4. Left out, the grid fits as many narrow cards as the width takes. */
  perRow?: number;
  columns?: string[];
  note?: string;
  noteLink?: KitButton;
  /** `map-embed` D5: a map's embed address (Google Maps or OpenStreetMap), drawn click-to-load; the site owner pastes it. */
  embed?: string;
  /** Set by the theme run from the design, so leave it out. The hero's picture lies behind its text (cover), or a picture block's picture runs as wide as the screen (bleed). */
  pictureLayout?: 'cover' | 'bleed';
  /** Set by the theme run from the design, so leave it out. A picture block draws its text under the picture. */
  pictureCaption?: 'below';
};

type P = BlockComponentProps<KitSection>;

/** A page path, an in-page anchor or an absolute URL, as a link the locale understands. */
function kitHref(href: string, locale: Locale): string {
  if (href.startsWith('#') || /^[a-z][a-z0-9+.-]*:/i.test(href)) return href;
  const [path, hash] = href.split('#');
  return `${urlFor(path || '/', locale)}${hash ? `#${hash}` : ''}`;
}

/** A picture slot: the uploaded picture, or the design's placeholder with the `alt` caption. */
function KitImage({ kep, alt, b, path, ratio = '4 / 3', className = '', sizes = SIZES.half }: { kep?: TartalomKep; alt?: string; b?: string; path: string; ratio?: string; className?: string; sizes?: string }): ReactNode {
  const slot = b === undefined ? {} : { 'data-kep-blokk': b, 'data-kep-ut': `${path}kep` };
  if (isTartalomKep(kep)) {
    return (
      <div className={`kit-image ${className}`} style={{ aspectRatio: ratio }} {...slot}>
        {/* `r2-media-variants`: the size variants come from our own `/api/assets/<name>?w=`; `src` stays the original. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={kep.url} {...imageSrcSet(kep, sizes)} width={kep.szelesseg} height={kep.magassag} alt={kep.alt} loading="lazy" decoding="async" />
      </div>
    );
  }
  if (!alt) return null;
  return (
    <div className={`kit-image kit-image--empty ${className}`} style={{ aspectRatio: ratio }} {...slot}>
      <span className="kit-image__caption" role="img" aria-label={alt}>
        <Mezo b={b} ut={`${path}alt`}>{alt}</Mezo>
      </span>
    </div>
  );
}

function KitButtons({ buttons, b, locale, path = 'buttons' }: { buttons?: KitButton[]; b?: string; locale: Locale; path?: string }): ReactNode {
  if (!buttons?.length) return null;
  return (
    <div className="kit-buttons">
      {buttons.map((x, i) => (
        <a key={x.key} href={kitHref(x.href, locale)} className={i === 0 ? 'kit-button' : 'kit-button kit-button--secondary'}>
          <Mezo b={b} ut={`${path}/${i}/label`}>{x.label}</Mezo>
        </a>
      ))}
    </div>
  );
}

/** The section-level picture, for the blocks whose layout has no picture place of its own. */
function TopImage({ kep, alt, b }: { kep?: TartalomKep; alt?: string; b?: string }): ReactNode {
  return isTartalomKep(kep) || alt ? <KitImage kep={kep} alt={alt} b={b} path="" ratio="16 / 9" className="kit-top-image" sizes={SIZES.wide} /> : null;
}

/** Kicker, title, lead and paragraphs: the head every kit block shares. */
function KitHead({ props, b, level = 2 }: { props: KitSection; b?: string; level?: 1 | 2 }): ReactNode {
  const H = level === 1 ? 'h1' : 'h2';
  return (
    <>
      {props.kicker ? <p className="kit-kicker"><Mezo b={b} ut="kicker">{props.kicker}</Mezo></p> : null}
      {props.title ? <H className={level === 1 ? 'kit-title kit-title--page' : 'kit-title'}><Mezo b={b} ut="title">{props.title}</Mezo></H> : null}
      {props.text ? <p className="kit-lead"><Mezo b={b} ut="text">{props.text}</Mezo></p> : null}
      {props.paragraphs?.map((x, i) => (
        <p key={i} className="kit-paragraph"><Mezo b={b} ut={`paragraphs/${i}`}>{x}</Mezo></p>
      ))}
    </>
  );
}

function KitNote({ props, b, locale }: { props: KitSection; b?: string; locale: Locale }): ReactNode {
  if (!props.note && !props.noteLink) return null;
  return (
    <p className="kit-note">
      {props.note ? <Mezo b={b} ut="note">{props.note}</Mezo> : null}
      {props.noteLink ? (
        <>
          {props.note ? ' ' : null}
          <a href={kitHref(props.noteLink.href, locale)} className="kit-link"><Mezo b={b} ut="noteLink/label">{props.noteLink.label}</Mezo></a>
        </>
      ) : null}
    </p>
  );
}

function ItemBody({ item, i, b, locale }: { item: KitItem; i: number; b?: string; locale: Locale }): ReactNode {
  const p = `items/${i}/`;
  return (
    <>
      {item.subtitle ? <p className="kit-item__subtitle"><Mezo b={b} ut={`${p}subtitle`}>{item.subtitle}</Mezo></p> : null}
      {item.title ? (
        <h3 className="kit-item__title">
          {item.href ? <a href={kitHref(item.href, locale)}><Mezo b={b} ut={`${p}title`}>{item.title}</Mezo></a> : <Mezo b={b} ut={`${p}title`}>{item.title}</Mezo>}
        </h3>
      ) : null}
      {item.text ? <p className="kit-item__text"><Mezo b={b} ut={`${p}text`}>{item.text}</Mezo></p> : null}
      {item.rows?.length ? (
        <dl className="kit-item__rows">
          {item.rows.map((r, k) => (
            <div key={r.key} className="kit-row">
              <dt className="kit-row__label"><Mezo b={b} ut={`${p}rows/${k}/label`}>{r.label}</Mezo></dt>
              <dd className="kit-row__value"><Mezo b={b} ut={`${p}rows/${k}/value`}>{r.value}</Mezo></dd>
            </div>
          ))}
        </dl>
      ) : null}
      {item.value ? <p className="kit-item__value"><Mezo b={b} ut={`${p}value`}>{item.value}</Mezo></p> : null}
      {item.price ? <p className="kit-item__price"><Mezo b={b} ut={`${p}price`}>{item.price}</Mezo></p> : null}
      {/* a key ending in `-filled` is the theme run's mark for a link the design paints as a button */}
      {item.button ? (
        <a href={kitHref(item.button.href, locale)} className={item.button.key?.endsWith('-filled') ? 'kit-button kit-item__button' : 'kit-link'}><Mezo b={b} ut={`${p}button/label`}>{item.button.label}</Mezo></a>
      ) : null}
    </>
  );
}

/** The item fields a block's own layout did not draw (`skip`), so no field the model filled stays invisible. */
function ItemRest({ item, i, b, locale, skip }: { item: KitItem; i: number; b?: string; locale: Locale; skip: readonly (keyof KitItem)[] }): ReactNode {
  const rest: KitItem = { key: item.key };
  for (const k of ['title', 'subtitle', 'text', 'rows', 'value', 'price', 'href', 'button'] as const) {
    if (!skip.includes(k) && item[k] !== undefined) (rest as Record<string, unknown>)[k] = item[k];
  }
  return <ItemBody item={rest} i={i} b={b} locale={locale} />;
}

/** The grid of cards or quotes: the design's own column count when the section names one, else the fitting grid. */
function gridClass(perRow?: number): string {
  return perRow !== undefined && [1, 2, 3, 4].includes(perRow) ? `kit-grid kit-grid--${perRow}` : 'kit-grid';
}

/** The item's share of the row, when it names one the kit knows. */
function spanOf(item: KitItem): KitItem['pictureSpan'] {
  return item.pictureSpan === 'full' || item.pictureSpan === 'half' || item.pictureSpan === 'third' ? item.pictureSpan : undefined;
}

/**
 * How cards or gallery tiles are drawn (`design-hero-and-photo-fidelity` D1). While no item names a span, the list is
 * today's. Once one does, every item takes a share of the row (a third when it names none), and the share sets its
 * picture's shape.
 */
function spanLayout(items: KitItem[] | undefined, ratio: string): { spanned: boolean; tile: (item: KitItem) => { className?: string; ratio: string; sizes: string } } {
  const spanned = Boolean(items?.some(spanOf));
  return {
    spanned,
    tile: (item) => {
      if (!spanned) return { ratio, sizes: SIZES.half };
      const span = spanOf(item) ?? 'third';
      return { className: `kit-span--${span}`, ratio: span === 'full' ? '16 / 9' : '4 / 3', sizes: span === 'full' ? SIZES.wide : SIZES.half };
    },
  };
}

/* ── tenant-hero: the opening of a page ─────────────────────────────────────── */
export function KitHeroBlock({ props, locale, blockId: b }: P): ReactNode {
  // The design's cover (`design-hero-and-photo-fidelity` D3): the same picture slot, outside the text's container, so it
  // lies behind the text on a wide screen and above it on a phone. With no picture and no caption there is no cover.
  const cover = props.pictureLayout === 'cover' && (isTartalomKep(props.kep) || Boolean(props.alt));
  // the theme run's mark on the block id: the design draws the buttons above the points
  const ctaFirst = Boolean(b?.includes('--cta-first'));
  return (
    <section data-blokk="tenant-hero" className={cover ? 'kit-section kit-hero kit-hero--cover' : 'kit-section kit-hero'}>
      {cover ? <KitImage kep={props.kep} alt={props.alt} b={b} path="" ratio="4 / 3" sizes="100vw" /> : null}
      <div className="kit-container kit-hero__grid">
        <div className="kit-hero__text">
          <KitHead props={props} b={b} level={1} />
          {ctaFirst ? <KitButtons buttons={props.buttons} b={b} locale={locale} /> : null}
          {props.items?.length ? (
            <ul className="kit-hero__points">
              {props.items.map((x, i) => <li key={x.key}><ItemBody item={x} i={i} b={b} locale={locale} /></li>)}
            </ul>
          ) : null}
          {ctaFirst ? null : <KitButtons buttons={props.buttons} b={b} locale={locale} />}
          <KitNote props={props} b={b} locale={locale} />
        </div>
        {cover ? null : <KitImage kep={props.kep} alt={props.alt} b={b} path="" ratio="4 / 3" />}
      </div>
    </section>
  );
}

/* ── tenant-cards: a grid of cards (services, products, people, prices) ─────── */
export function KitCardsBlock({ props, locale, blockId: b }: P): ReactNode {
  const { spanned, tile } = spanLayout(props.items, '3 / 2');
  return (
    <section data-blokk="tenant-cards" className="kit-section">
      <div className="kit-container">
        <KitHead props={props} b={b} />
        <TopImage kep={props.kep} alt={props.alt} b={b} />
        <ul className={spanned ? 'kit-grid kit-spans' : gridClass(props.perRow)}>
          {props.items?.map((item, i) => {
            const { className, ratio, sizes } = tile(item);
            return (
              <li key={item.key} className={className ? `kit-card ${className}` : 'kit-card'}>
                <KitImage kep={item.kep} alt={item.alt} b={b} path={`items/${i}/`} ratio={ratio} sizes={sizes} />
                <ItemBody item={item} i={i} b={b} locale={locale} />
              </li>
            );
          })}
        </ul>
        <KitButtons buttons={props.buttons} b={b} locale={locale} />
        <KitNote props={props} b={b} locale={locale} />
      </div>
    </section>
  );
}

/** A step's own number: its position, as `1`, `01`, `1.` or `1)`. Any other value (a year, „2 hét") stays a value. */
const STEP_NUMBER = /^\s*0?(\d{1,2})[.)]?\s*$/;

/* ── tenant-steps: numbered steps or a timeline ─────────────────────────────── */
export function KitStepsBlock({ props, locale, blockId: b }: P): ReactNode {
  // a section picture stands beside the steps, as a design draws it; without one the steps take the full width
  const pictured = isTartalomKep(props.kep) || Boolean(props.alt);
  const body = (
    <>
      <KitHead props={props} b={b} />
      <ol className="kit-steps">
        {props.items?.map((item, i) => {
          // a step that carries its own number draws it where the counter would be, never both
          const number = item.value !== undefined && STEP_NUMBER.exec(item.value)?.[1] === String(i + 1) ? item.value : undefined;
          return (
            <li key={item.key} className={number === undefined ? 'kit-step' : 'kit-step kit-step--numbered'}>
              {number === undefined ? null : <span className="kit-step__number"><Mezo b={b} ut={`items/${i}/value`}>{number}</Mezo></span>}
              <ItemRest item={item} i={i} b={b} locale={locale} skip={number === undefined ? [] : ['value']} />
            </li>
          );
        })}
      </ol>
      <KitButtons buttons={props.buttons} b={b} locale={locale} />
      <KitNote props={props} b={b} locale={locale} />
    </>
  );
  if (!pictured) {
    return (
      <section data-blokk="tenant-steps" className="kit-section kit-band">
        <div className="kit-container">{body}</div>
      </section>
    );
  }
  return (
    <section data-blokk="tenant-steps" className="kit-section kit-band">
      <div className="kit-container kit-split kit-steps-split">
        <KitImage kep={props.kep} alt={props.alt} b={b} path="" ratio="4 / 3" />
        <div>{body}</div>
      </div>
    </section>
  );
}

/* ── tenant-stats: numbers with labels ──────────────────────────────────────── */
export function KitStatsBlock({ props, locale, blockId: b }: P): ReactNode {
  return (
    <section data-blokk="tenant-stats" className="kit-section">
      <div className="kit-container">
        <KitHead props={props} b={b} />
        <TopImage kep={props.kep} alt={props.alt} b={b} />
        <dl className="kit-stats">
          {props.items?.map((item, i) => (
            <div key={item.key} className="kit-stat">
              <dt className="kit-stat__value"><Mezo b={b} ut={`items/${i}/value`}>{item.value ?? ''}</Mezo></dt>
              <dd className="kit-stat__label"><Mezo b={b} ut={`items/${i}/title`}>{item.title ?? ''}</Mezo></dd>
              <dd className="kit-stat__more"><ItemRest item={item} i={i} b={b} locale={locale} skip={['value', 'title']} /></dd>
            </div>
          ))}
        </dl>
        <KitButtons buttons={props.buttons} b={b} locale={locale} />
        <KitNote props={props} b={b} locale={locale} />
      </div>
    </section>
  );
}

/* ── tenant-faq: questions and answers, with a closing line ─────────────────── */
export function KitFaqBlock({ props, locale, blockId: b }: P): ReactNode {
  return (
    <section data-blokk="tenant-faq" className="kit-section">
      <div className="kit-container kit-narrow">
        <KitHead props={props} b={b} />
        <TopImage kep={props.kep} alt={props.alt} b={b} />
        <div className="kit-faq">
          {props.items?.map((item, i) => (
            <details key={item.key} className="kit-faq__item">
              <summary className="kit-faq__question"><Mezo b={b} ut={`items/${i}/title`}>{item.title ?? ''}</Mezo></summary>
              {item.text ? <p className="kit-faq__answer"><Mezo b={b} ut={`items/${i}/text`}>{item.text}</Mezo></p> : null}
              <ItemRest item={item} i={i} b={b} locale={locale} skip={['title', 'text']} />
            </details>
          ))}
        </div>
        <KitNote props={props} b={b} locale={locale} />
        <KitButtons buttons={props.buttons} b={b} locale={locale} />
      </div>
    </section>
  );
}

/* ── tenant-callout: a band with one sentence and a button ──────────────────── */
export function KitCalloutBlock({ props, locale, blockId: b }: P): ReactNode {
  return (
    <section data-blokk="tenant-callout" className="kit-section kit-callout">
      <div className="kit-container kit-callout__inner">
        <div>
          <KitHead props={props} b={b} />
          {props.items?.length ? <ul className="kit-list">{props.items.map((item, k) => <li key={item.key}><ItemBody item={item} i={k} b={b} locale={locale} /></li>)}</ul> : null}
          <KitNote props={props} b={b} locale={locale} />
          <TopImage kep={props.kep} alt={props.alt} b={b} />
        </div>
        <KitButtons buttons={props.buttons} b={b} locale={locale} />
      </div>
    </section>
  );
}

/* ── tenant-quotes: testimonials ────────────────────────────────────────────── */
export function KitQuotesBlock({ props, locale, blockId: b }: P): ReactNode {
  return (
    <section data-blokk="tenant-quotes" className="kit-section">
      <div className="kit-container">
        <KitHead props={props} b={b} />
        <TopImage kep={props.kep} alt={props.alt} b={b} />
        <ul className={gridClass(props.perRow)}>
          {props.items?.map((item, i) => (
            <li key={item.key} className="kit-quote">
              <blockquote className="kit-quote__text"><Mezo b={b} ut={`items/${i}/text`}>{item.text ?? ''}</Mezo></blockquote>
              {item.title ? <p className="kit-quote__name"><Mezo b={b} ut={`items/${i}/title`}>{item.title}</Mezo></p> : null}
              {item.subtitle ? <p className="kit-item__subtitle"><Mezo b={b} ut={`items/${i}/subtitle`}>{item.subtitle}</Mezo></p> : null}
              <ItemRest item={item} i={i} b={b} locale={locale} skip={['text', 'title', 'subtitle']} />
            </li>
          ))}
        </ul>
        <KitButtons buttons={props.buttons} b={b} locale={locale} />
        <KitNote props={props} b={b} locale={locale} />
      </div>
    </section>
  );
}

/* ── tenant-gallery: pictures (work, place, logos) ──────────────────────────── */
export function KitGalleryBlock({ props, locale, blockId: b }: P): ReactNode {
  const { spanned, tile } = spanLayout(props.items, '1 / 1');
  return (
    <section data-blokk="tenant-gallery" className="kit-section">
      <div className="kit-container">
        <KitHead props={props} b={b} />
        <TopImage kep={props.kep} alt={props.alt} b={b} />
        <ul className={spanned ? 'kit-gallery kit-spans' : 'kit-gallery'}>
          {props.items?.map((item, i) => {
            const { className, ratio, sizes } = tile(item);
            return (
              <li key={item.key} className={className}>
                <KitImage kep={item.kep} alt={item.alt} b={b} path={`items/${i}/`} ratio={ratio} sizes={sizes} />
                <ItemBody item={item} i={i} b={b} locale={locale} />
              </li>
            );
          })}
        </ul>
        <KitButtons buttons={props.buttons} b={b} locale={locale} />
        <KitNote props={props} b={b} locale={locale} />
      </div>
    </section>
  );
}

/* ── tenant-text: a title, paragraphs, at most one picture (also a page's opening) ── */
export function KitTextBlock({ props, locale, blockId: b }: P): ReactNode {
  const hasImage = isTartalomKep(props.kep) || Boolean(props.alt);
  // a picture with nothing beside it (the one under a page's title) takes the width, not half of a split
  const words = [props.kicker, props.title, props.text, props.note, props.noteLink, props.paragraphs?.length, props.items?.length, props.buttons?.length];
  if (hasImage && !words.some(Boolean)) {
    return (
      <section data-blokk="tenant-text" className="kit-section kit-text--picture">
        <div className="kit-container">
          <KitImage kep={props.kep} alt={props.alt} b={b} path="" ratio="16 / 9" sizes={SIZES.wide} />
        </div>
      </section>
    );
  }
  // the theme run's mark on the block id: this block is its page's head, so its title is the page's
  const head = Boolean(b?.endsWith('--head'));
  return (
    <section data-blokk="tenant-text" className={head ? 'kit-section kit-page-head' : 'kit-section'}>
      <div className={`kit-container ${hasImage ? 'kit-split' : 'kit-narrow'}`}>
        <div>
          <KitHead props={props} b={b} level={head ? 1 : 2} />
          {props.items?.length ? (
            <ul className="kit-list">
              {props.items.map((item, i) => <li key={item.key}><ItemBody item={item} i={i} b={b} locale={locale} /></li>)}
            </ul>
          ) : null}
          <KitButtons buttons={props.buttons} b={b} locale={locale} />
          <KitNote props={props} b={b} locale={locale} />
        </div>
        <KitImage kep={props.kep} alt={props.alt} b={b} path="" ratio="4 / 3" />
      </div>
    </section>
  );
}

/** The children in the content container, or as they are. */
function Contained({ on, children }: { on: boolean; children: ReactNode }): ReactNode {
  return on ? <div className="kit-container">{children}</div> : <>{children}</>;
}

/** A picture with its caption under it; with no caption text, the picture alone. */
function Captioned({ text, b, className, children }: { text?: string; b?: string; className: string; children: ReactNode }): ReactNode {
  if (!text) return children;
  return (
    <figure className="kit-figure">
      {children}
      <figcaption className={className}><Mezo b={b} ut="text">{text}</Mezo></figcaption>
    </figure>
  );
}

/* ── tenant-image: one wide picture slot (a map, a video cover, an embed's place) ── */
export function KitImageBlock({ props, locale, blockId: b }: P): ReactNode {
  // `design-hero-and-photo-fidelity` D1: a band as wide as the section (outside the content container), and the block's
  // text under the picture.
  const bleed = props.pictureLayout === 'bleed';
  const below = props.pictureCaption === 'below' && Boolean(props.text);
  return (
    <section data-blokk="tenant-image" className={bleed ? 'kit-section kit-bleed' : 'kit-section'}>
      <Contained on={!bleed}>
        <Contained on={bleed}>
          <KitHead props={below ? { ...props, text: undefined } : props} b={b} />
        </Contained>
        <Captioned text={below ? props.text : undefined} b={b} className={bleed ? 'kit-caption kit-container' : 'kit-caption'}>
          {terkepAllapot(props.embed).fajta === 'terkep' ? (
            <TerkepBlokk embed={props.embed} title={props.title ?? props.alt} kep={props.kep} locale={locale} ratio="16 / 9" slot={b === undefined ? undefined : { blokk: b, ut: 'kep' }} />
          ) : (
            <KitImage kep={props.kep} alt={props.alt} b={b} path="" ratio="16 / 9" sizes={bleed ? '100vw' : SIZES.wide} />
          )}
        </Captioned>
        <Contained on={bleed}>
          {props.items?.length ? <ul className="kit-list">{props.items.map((item, k) => <li key={item.key}><ItemBody item={item} i={k} b={b} locale={locale} /></li>)}</ul> : null}
          <KitButtons buttons={props.buttons} b={b} locale={locale} />
          <KitNote props={props} b={b} locale={locale} />
        </Contained>
      </Contained>
    </section>
  );
}

/* ── tenant-table: rows with a label and values (opening hours, a programme, prices) ── */
export function KitTableBlock({ props, locale, blockId: b }: P): ReactNode {
  return (
    <section data-blokk="tenant-table" className="kit-section">
      <div className="kit-container kit-narrow">
        <KitHead props={props} b={b} />
        <TopImage kep={props.kep} alt={props.alt} b={b} />
        <table className="kit-table">
          {props.columns?.length ? (
            <thead>
              <tr>{props.columns.map((c, i) => <th key={i} scope="col"><Mezo b={b} ut={`columns/${i}`}>{c}</Mezo></th>)}</tr>
            </thead>
          ) : null}
          <tbody>
            {props.items?.map((item, i) => (
              <tr key={item.key}>
                <th scope="row"><Mezo b={b} ut={`items/${i}/title`}>{item.title ?? ''}</Mezo></th>
                {(['subtitle', 'text', 'value', 'price'] as const).filter((k) => props.items!.some((x) => x[k] !== undefined)).map((k) => (
                  <td key={k}>{item[k] !== undefined ? <Mezo b={b} ut={`items/${i}/${k}`}>{item[k]!}</Mezo> : null}</td>
                ))}
                {item.button || item.href || item.rows?.length ? <td><ItemRest item={item} i={i} b={b} locale={locale} skip={['title', 'subtitle', 'text', 'value', 'price']} /></td> : null}
              </tr>
            ))}
          </tbody>
        </table>
        <KitButtons buttons={props.buttons} b={b} locale={locale} />
        <KitNote props={props} b={b} locale={locale} />
      </div>
    </section>
  );
}
