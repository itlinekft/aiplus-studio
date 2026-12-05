'use client';

import { telHivatkozas } from '@/lib/valodi-ertek';
import { useEffect, useState, useRef } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { usePathname } from '@/i18n/navigation';
import type { Locale } from '@/i18n/routing';
import { defaultLocale, locales } from '@/tenant/nyelvek';
import { isSingleLanguage, urlFor } from '@/lib/site-map';
import type { BarEntry } from './Header';
import Logo from './Logo';
import NavDropdown from './NavDropdown';
import Savbar, { type SavbarAdat } from '@/components/oldal-keret/Savbar';

// A FEJLÉC KLIENS-FELE — a „technologia" téma kinézetével (`.tema/export/*.dc.html` <header>).
//
// A menü PROPON jön (`Header.tsx` olvassa a `content/nav.*.json`-ból); ez a fájl az
// aktív-állapotot (`usePathname()`), a mobil panelt, a fókuszkezelést és a nyelvváltót
// viszi. A LOGIKA a preseté, változatlanul; ami változott, az a kinézet:
//
//   · ragadós, áttetsző föld (#131210 / 88%) elmosással, alul egy szegély-vonal;
//   · a logó: akcentus-négyzet + szómárka;
//   · a sáv 15 px-es linkjei, az aktív akcentus-színű;
//   · a Kapcsolat KITÖLTÖTT gomb (tinta földön sötét betű, hoveren akcentus) — a
//     kapcsolat-lapon maga is akcentus, ahogy a terv `Kapcsolat` lapja mutatja.
//
// A sáv `lg` alatt nem renderelődik: ott logó, nyelvváltó és hamburger van, a panel
// egy sorba egy tételt tesz.
const FOCUS_RING =
  ' focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent';

export default function HeaderClient({
  menu,
  egynyelvu = [],
  telefon = '',
  savbar,
  gomb,
}: {
  menu: BarEntry[];
  egynyelvu?: string[];
  /** A bérlő telefonja, már `valodiErtek`-en át; üres: nincs mit mutatni. */
  telefon?: string;
  /** The announcement bar from the published site frame (design-import-complete 2.5); none without one. */
  savbar?: SavbarAdat;
  /** The call-to-action label from the published site frame (`fejlec.gomb`); none: the catalogue's „Kapcsolat". */
  gomb?: string;
}) {
  const locale = useLocale() as Locale;
  const t = useTranslations('nav');
  // next-intl usePathname() returns the locale-agnostic (canonical) path.
  const canonical = usePathname();

  // Egynyelvű bérlőnél (hosted-tenants 1.6) nincs másik nyelv: a nyelvváltó nem renderelődik.
  const otherLang = locales.find((l) => l !== locale) as Locale | undefined;
  // Egynyelvű tár-lapon (l. `Header.tsx`) a másik nyelv főoldalára, nem egy 404-re.
  const csakEzenANyelven = isSingleLanguage(canonical.replace(/(.)\/$/, '$1'), egynyelvu);
  const otherLangHref = !otherLang
    ? ''
    : csakEzenANyelven
      ? urlFor('/', otherLang)
      : otherLang === defaultLocale ? canonical : canonical === '/' ? `/${otherLang}/` : `/${otherLang}${canonical}`;

  const homeHref = urlFor('/', locale);
  const contactHref = urlFor('/kapcsolat', locale);
  const onContact = canonical === '/kapcsolat' || canonical.startsWith('/kapcsolat/');

  const entries = menu.map((e) => ({
    ...e,
    active:
      e.path !== undefined &&
      (canonical === e.path ||
        canonical.startsWith(`${e.path}/`) ||
        e.children.some((c) => canonical === c.match || canonical.startsWith(`${c.match}/`))),
  }));

  const isHome = canonical === '/' || canonical === '';

  const [menuOpen, setMenuOpen] = useState(false);
  const burgerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLElement>(null);

  // Escape zárja a panelt és a hamburgerre adja vissza a fókuszt; nyitott panelnél a
  // fókusz a panelben körbe jár (a fejléc `fixed`, a panel a lapot TAKARJA — WCAG 2.4.3, 2.4.11).
  useEffect(() => {
    if (!menuOpen) return;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMenuOpen(false);
        burgerRef.current?.focus();
        return;
      }
      if (e.key !== 'Tab') return;

      const panel = panelRef.current;
      if (!panel) return;
      const focusable = [
        burgerRef.current,
        ...Array.from(panel.querySelectorAll<HTMLElement>('a[href], button:not([disabled])')),
      ].filter((el): el is HTMLElement => !!el);
      if (!focusable.length) return;

      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const active = document.activeElement;

      if (e.shiftKey && active === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && active === last) {
        e.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [menuOpen]);

  const linkCls = (active: boolean) =>
    (active
      ? 'py-1.5 text-[15px] text-accent whitespace-nowrap'
      : 'py-1.5 text-[15px] text-text-primary hover:text-accent transition-colors whitespace-nowrap') + FOCUS_RING;

  const dropdownItemCls =
    'block px-4 py-2 text-sm text-text-secondary hover:bg-bg-card hover:text-text-primary transition-colors';
  const dropdownItemActiveCls = 'block px-4 py-2 text-sm text-accent hover:bg-bg-card transition-colors';

  const contactCls = `px-4 py-2.5 text-[15px] font-medium whitespace-nowrap transition-colors${FOCUS_RING} ${
    onContact ? 'bg-accent text-bg-primary' : 'bg-text-primary text-bg-primary hover:bg-accent'
  }`;

  const langCls = `px-2.5 py-1.5 font-mono text-xs border border-border text-text-secondary hover:text-text-primary hover:border-accent transition-colors${FOCUS_RING}`;

  const mobileLinkCls = (active: boolean) =>
    `block px-4 py-3 text-base${FOCUS_RING} ${
      active ? 'text-accent bg-bg-secondary' : 'text-text-primary hover:bg-bg-secondary'
    }`;
  const mobileGroupLabelCls = 'px-4 pt-5 pb-1 font-mono text-xs text-text-muted';
  const mobileSubLinkCls = (active: boolean) =>
    `block px-4 py-2.5 pl-7 text-sm${FOCUS_RING} ${
      active ? 'text-accent' : 'text-text-secondary hover:bg-bg-secondary'
    }`;

  return (
    <>
      {/* The bar's invisible copy in the page flow pushes the page down by the bar's height (Savbar.tsx). */}
      {savbar ? <Savbar savbar={savbar} hely /> : null}
      <header className="fixed top-0 left-0 right-0 z-50 bg-[rgba(19,18,16,0.88)] backdrop-blur-[8px] border-b border-border">
        {savbar ? <Savbar savbar={savbar} /> : null}
        <div className="tema-wrap h-16 flex items-center justify-between gap-6">
          <Logo size="md" />

          {/* Desktop */}
          <nav aria-label={t('menuOpen')} className="hidden lg:flex items-center gap-[clamp(14px,2.4vw,32px)]">
            {entries.map((e) =>
              e.children.length ? (
                <NavDropdown
                  key={e.path}
                  label={e.label}
                  href={e.href!}
                  triggerClassName={linkCls(e.active)}
                  itemClassName={dropdownItemCls}
                  activeItemClassName={dropdownItemActiveCls}
                  items={[
                    { href: e.href!, label: e.allLabel!, active: canonical === e.path },
                    ...e.children.map((c) => ({
                      href: c.href,
                      label: c.label,
                      active: canonical === c.match || canonical.startsWith(`${c.match}/`),
                    })),
                  ]}
                />
              ) : e.planned ? (
                // Tervezett menüpont: látható jelöléssel, de NEM hivatkozás (D2).
                <span
                  key={e.label}
                  className="py-1.5 text-[15px] whitespace-nowrap cursor-default text-text-muted"
                  aria-disabled="true"
                >
                  {e.label}
                  <span className="ml-1.5 font-mono text-[0.65rem] uppercase opacity-80">
                    {t('plannedBadge')}
                  </span>
                </span>
              ) : (
                <a key={e.path} href={e.href} className={linkCls(e.active)}>
                  {e.label}
                </a>
              ),
            )}

            {telefon ? (

              <a href={telHivatkozas(telefon)} className={`${contactCls} font-mono whitespace-nowrap`}>

                {telefon}

              </a>

            ) : null}

            <a href={contactHref} className={contactCls}>
              {gomb ?? t('contact')}
            </a>

            {otherLang && (
              <a href={otherLangHref} className={langCls}>
                {otherLang.toUpperCase()}
              </a>
            )}
          </nav>

          {/* Mobile trigger */}
          <div className="flex lg:hidden items-center gap-3">
            {otherLang && (
              <a href={otherLangHref} className={langCls}>
                {otherLang.toUpperCase()}
              </a>
            )}
            <button
              ref={burgerRef}
              type="button"
              aria-expanded={menuOpen}
              aria-controls="nav-mobile"
              aria-label={menuOpen ? t('menuClose') : t('menuOpen')}
              onClick={() => setMenuOpen((o) => !o)}
              className={`p-2 -mr-2 text-text-primary hover:text-accent transition-colors${FOCUS_RING}`}
            >
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="square" aria-hidden="true">
                {menuOpen ? (
                  <>
                    <path d="M18 6 6 18" />
                    <path d="m6 6 12 12" />
                  </>
                ) : (
                  <>
                    <path d="M3 7h18" />
                    <path d="M3 12h18" />
                    <path d="M3 17h18" />
                  </>
                )}
              </svg>
            </button>
          </div>
        </div>

        {/* A panel MINDIG a DOM-ban van, csak `hidden` — így az `aria-controls` zárt állapotban
            is létező azonosítóra mutat. A lenyílók itt címkézett csoportokká lapulnak. */}
        <nav
          id="nav-mobile"
          ref={panelRef}
          aria-label={t('menuOpen')}
          hidden={!menuOpen}
          className="lg:hidden border-t border-border bg-bg-primary max-h-[calc(100vh-4rem)] overflow-y-auto"
        >
          <div className="tema-wrap py-3">
            <a href={homeHref} className={mobileLinkCls(isHome)}>
              {t('home')}
            </a>

            {entries.map((e) =>
              e.children.length ? (
                <div key={e.path}>
                  <p className={mobileGroupLabelCls}>{e.label}</p>
                  <a href={e.href} className={mobileSubLinkCls(canonical === e.path)}>
                    {e.allLabel}
                  </a>
                  {e.children.map((c) => (
                    <a
                      key={c.href}
                      href={c.href}
                      className={mobileSubLinkCls(canonical === c.match || canonical.startsWith(`${c.match}/`))}
                    >
                      {c.label}
                    </a>
                  ))}
                </div>
              ) : e.planned ? (
                <span
                  key={e.label}
                  className={`mt-2 ${mobileLinkCls(false)} cursor-default text-text-muted`}
                  aria-disabled="true"
                >
                  {e.label}
                  <span className="ml-1.5 font-mono text-[0.65rem] uppercase opacity-80">{t('plannedBadge')}</span>
                </span>
              ) : (
                <a key={e.path} href={e.href} className={`mt-2 ${mobileLinkCls(e.active)}`}>
                  {e.label}
                </a>
              ),
            )}

            <a
              href={contactHref}
              className={`mt-4 block px-4 py-3 text-base font-medium${FOCUS_RING} ${
                onContact ? 'bg-accent text-bg-primary' : 'bg-text-primary text-bg-primary'
              }`}
            >
              {gomb ?? t('contact')}
            </a>
            {telefon ? (
              <a href={telHivatkozas(telefon)} className="mt-4 block font-mono text-sm text-text-secondary hover:text-accent transition-colors">
                {telefon}
              </a>
            ) : null}
          </div>
        </nav>
      </header>
    </>
  );
}
