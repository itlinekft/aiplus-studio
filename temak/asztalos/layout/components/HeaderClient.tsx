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

// Site header. Client component because the active-nav state and the language
// switcher both derive from the current path. Links stay plain <a> (full
// reload), exactly as the Astro MPA did.
//
// ROUTES COME FROM `src/tenant/site-map.ts`, not from literals here. This file used
// to hold hardcoded hrefs while `sitemap.ts` held a hardcoded array, and the two
// drifted apart unnoticed for four months — three of the five menu destinations
// ended up in no sitemap at all. One source now, with `scripts/check-sitemap.mjs`
// failing the build when the tree and the register disagree.
//
// THE WHOLE BAR IS NOW DERIVED, not just the Solutions dropdown (2026-08-27).
// ⚠ 2026-09-24 ÓTA A FORRÁS DOKUMENTUM, nem a tömb: a sáv a `content/nav.*.json`
// `order`/`label`/`parent` mezőiből áll össze (`Header.tsx` olvassa, ez a fájl
// propon kapja). Egy menütétel tehát ADAT, sosem egy sor JSX. Két dolgot javított,
// mindkettő mérve:
//   · a sáv Szolgáltatásokkal kezdett, miközben a nyilvántartás /megoldasok-kal —
//     a kettő némán mást mondott a sorrendről. Ma a dokumentum `order` mezője
//     MONDJA ki a sorrendet, nem a fájlbeli hely, és az eltérést a `check:sitemap`
//     R8 szabálya pirosítja.
//   · the Tudástár dropdown was the last hardcoded menu in the file, and its
//     four items were the only menu entries no gate could see.
//
// A SÁV MEGFORDULT, 2026-08-27 (docs/knowledge/weboldal-terv/00-dontesek.md).
// A belépési pont az IGÉNY, nem a terméknév: a régi négy tételből három befelé
// nézett — az egyik egy megbízó neve, „Monday irányítópult" egy vendor neve,
// „SET" egy belső terméknév. Az öt új tétel öt vevői helyzet:
//   Megoldások · Oktatás · Open source · Hogyan dolgozunk · Mibe kerül
// A Tudástár a láblécbe ment (Footer.tsx, `role: 'footer'`), a /szolgaltatasok és a
// /set pedig 308-cal az /oktatas-ra és az /open-source-ra. Egyik döntés sem itt
// áll: a csomópont-metaadatot a siteMap, a menü alakját a nav-dokumentum
// hordozza — ez a fájl csak rendereli őket.
//
// A dropdown akkor születik, amikor egy node GYEREKET KAP — ez az egész
// mechanizmus. A /mibe-kerul szándékosan gyerektelen, tehát flat link marad
// (§5: a publikált ár nem vevőt riaszt, hanem rossz vevőt szűr; ezért önálló
// tétel, és nem a Hogyan dolgozunk alá bújtatva).
//
// A sáv `lg` alatt EGYÁLTALÁN nem renderelődik (`hidden lg:flex`) — telefonon a
// logó, a nyelvváltó és a hamburger van, semmi más. A hat feliratnak tehát
// 1024px-en kell elférnie, nem 375-ön; a mobil panel egy sorba egy tételt tesz,
// ott a hatodik nem kerül semmibe.
//
// A sávon ÖT node ül plusz a Kapcsolat horgony: hat ülés, és tele van. A
// „Főoldal" azért nincs köztük, mert a logó már a home link — egy második
// példány ugyanabból a célból a legdrágább helyen. A mobil panelben marad. A
// plafont az R7 gate őrzi (check-sitemap.mjs), és a hetedik tétel a döntésnapló
// írásos módosításával jöhet, nem egy commit-tal.
//
// The dropdowns share NavDropdown rather than repeating its logic; see that
// file for why the behaviour is state-driven instead of CSS-only.
// A látható fókuszjel. A brief §3 kiköti („`:focus-visible` mindenhol, ahol
// kattintani lehet"), és a refaktor első kiadásában a fejlécben EGYETLEN ilyen
// jel sem volt — sem a sávlinkeken, sem a legördülő triggerén, sem a panel
// tételein, sem a nyelvváltón, sem a hamburgeren. Csak a böngésző alapértelmezett
// gyűrűje maradt, ami a sötét felületen alig látszik.
const FOCUS_RING =
  ' focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent';

/**
 * A FEJLÉC KLIENS-FELE. A menüt PROPON kapja — nem ő olvassa.
 *
 * ⚠ MIÉRT VAN SZÉTVÁGVA (menu-and-page-lifecycle 1.5). A menü mostantól
 * DOKUMENTUM (`content/nav.{hu,en}.json`), amit `node:fs`-sel kell beolvasni —
 * kliens-komponens azt nem tud. A szerveroldali `Header.tsx` olvas és átad, ez a
 * fájl pedig azt csinálja, amihez kliens kell: aktív-állapot a `usePathname()`-ből,
 * mobil panel, fókuszkezelés, nyelvváltó.
 *
 * A 24 beillesztési hely VÁLTOZATLAN maradt: `<Header />` továbbra is propok nélkül
 * hívható, mert a szerver-komponens vette át a nevet.
 */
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
  // Önálló lap 2026-09-21 óta (/kapcsolat): a kereső és az AI-válasz
  // idézhető URL-t kap, nem egy főoldali horgonyt. A főoldali szekció marad —
  // a lapok CTA-i továbbra is oda ugranak.
  const contactHref = urlFor('/kapcsolat', locale);

  // Az AKTÍV állapot marad kliensoldali: a `usePathname()`-ből jön, ami csak itt
  // érhető el. A menü ALAKJA (sorrend, felirat, szülő) a dokumentumból érkezett.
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

  // Escape closes the mobile panel, AND puts focus back on the hamburger.
  // No outside-click handler: the panel spans the full width under a fixed
  // header, so there is no "outside" to tap that is not itself a link.
  //
  // ⚠ TWO THINGS THE FIRST EDITION GOT WRONG (mérve 2026-08-27):
  //
  //  · Escape closed the panel but left focus wherever it was. If that was a
  //    panel link, the link unmounted under it and focus fell to <body> — so
  //    the next Tab restarted from the top of the document, and a keyboard
  //    reader lost their place entirely.
  //  · The panel did not trap focus, and the content behind it was not inert.
  //    The header is `fixed`, so the panel OVERLAYS the page: tabbing past its
  //    last link moved focus to links the panel physically covers. That is
  //    WCAG 2.4.3 (focus order) and 2.4.11 (focus not obscured).
  useEffect(() => {
    if (!menuOpen) return;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMenuOpen(false);
        burgerRef.current?.focus();
        return;
      }
      if (e.key !== 'Tab') return;

      // Focus trap. The panel is the only thing a reader can reach while it is
      // open; the hamburger stays in the loop because it is what closes it.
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

  // A TÉMA (asztalos-terv fejléce): 15 px-es tinta-színű menüpontok, 28 px köz, az aktív
  // tétel akcentus; a kapcsolat-link teli pirula-gomb a sáv végén. A logika változatlan.
  const linkCls = (active: boolean) =>
    active
      ? 'py-1.5 text-[15px] text-accent whitespace-nowrap' + FOCUS_RING
      : 'py-1.5 text-[15px] text-text-primary hover:text-accent transition-colors whitespace-nowrap' + FOCUS_RING;

  const contactCls =
    'inline-flex items-center px-[18px] py-2.5 rounded-full bg-accent hover:bg-accent-hover text-[15px] font-medium text-[oklch(0.98_0.008_80)] whitespace-nowrap transition-colors' +
    FOCUS_RING;

  const dropdownItemCls =
    'block px-3.5 py-2 pl-4 text-sm text-text-secondary hover:bg-accent/[0.07] hover:text-text-primary rounded transition-all';
  const dropdownItemActiveCls =
    'block px-3.5 py-2 pl-4 text-sm text-accent hover:bg-accent/[0.07] rounded transition-all';

  const mobileLinkCls = (active: boolean) =>
    `block px-4 py-3 rounded-md text-base font-medium${FOCUS_RING} ${
      active ? 'text-accent bg-bg-secondary' : 'text-text-primary hover:bg-bg-secondary'
    }`;
  const mobileGroupLabelCls =
    'px-4 pt-5 pb-1 text-xs font-semibold uppercase tracking-[0.14em] text-text-muted';
  const mobileSubLinkCls = (active: boolean) =>
    `block px-4 py-2.5 pl-7 rounded-md text-sm${FOCUS_RING} ${
      active ? 'text-accent' : 'text-text-secondary hover:bg-bg-secondary'
    }`;

  return (
    <>
      {/* The bar's invisible copy in the page flow pushes the page down by the bar's height (Savbar.tsx). */}
      {savbar ? <Savbar savbar={savbar} hely /> : null}
      {/* A magasság 4rem marad: a lap-renderelők a rögzített fejléc alá `pt-16`-tal tolnak. */}
      <header className="fixed top-0 left-0 right-0 z-50 bg-bg-primary/95 backdrop-blur-sm border-b border-border">
        {savbar ? <Savbar savbar={savbar} /> : null}
        <div className="tema-container h-16 flex items-center justify-between gap-6">
          <Logo size="md" />

          {/* Desktop */}
          <nav aria-label={t('menuOpen')} className="hidden lg:flex items-center gap-7">
            {/* No "Főoldal" item: the logo to the left is the home link, and the
                bar has no room to say it twice. The mobile panel still lists it. */}
            {entries.map((e) =>
              e.children.length ? (
                // ⚠ A `!` itt nem vakmerőség: gyereke csak annak az entry-nek lehet,
                // amire a gyerek `parent`-je hivatkozik — az pedig a `href`. Tervezett
                // tételnek nincs `href`-je, tehát gyereke sem lehet SOHA.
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
                // 2.4 — tervezett menüpont: látható jelöléssel, de NEM hivatkozás.
                // Nincs `href`-je (a dokumentum validátora ezt ki is kényszeríti), így
                // a menüpont megvárhatja a tartalmát törött link nélkül (D2).
                <span
                  key={e.label}
                  className={`${linkCls(false)} cursor-default text-text-muted`}
                  aria-disabled="true"
                >
                  {e.label}
                  <span className="ml-1.5 text-[0.65rem] uppercase tracking-wide opacity-70">
                    {t('plannedBadge')}
                  </span>
                </span>
              ) : (
                <a key={e.path} href={e.href} className={linkCls(e.active)}>
                  {e.label}
                </a>
              ),
            )}

            {/* Kapcsolat is an anchor on the home page, not a node — and stays
                one. The gate counts it as the sixth seat regardless (R7:
                `menuFor(doc, 'nav').length + 1`), so promoting it to a page would
                cost a seat and buy nothing. */}
            {otherLang && (
              <a
                href={otherLangHref}
                className={`px-3 py-1.5 text-[13px] tracking-[0.08em] font-medium border border-border rounded-full text-text-muted hover:text-text-primary hover:border-accent transition-colors${FOCUS_RING}`}
              >
                {otherLang.toUpperCase()}
              </a>
            )}

            {telefon ? (

              <a href={telHivatkozas(telefon)} className={`${contactCls} font-mono whitespace-nowrap`}>

                {telefon}

              </a>

            ) : null}

            <a href={contactHref} className={contactCls}>
              {gomb ?? t('contact')}
            </a>
          </nav>

          {/* Mobile trigger */}
          <div className="flex lg:hidden items-center gap-2">
            {otherLang && (
              <a
                href={otherLangHref}
                className={`px-3 py-1.5 text-[13px] tracking-[0.08em] font-medium border border-border rounded-full text-text-muted hover:text-text-primary hover:border-accent transition-colors${FOCUS_RING}`}
              >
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
              className={`p-2 -mr-2 rounded-md text-text-primary hover:text-accent transition-colors${FOCUS_RING}`}
            >
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                {menuOpen ? (
                  <>
                    <path d="M18 6 6 18" />
                    <path d="m6 6 12 12" />
                  </>
                ) : (
                  <>
                    <path d="M3 6h18" />
                    <path d="M3 12h18" />
                    <path d="M3 18h18" />
                  </>
                )}
              </svg>
            </button>
          </div>
        </div>

        {/* Mobile panel. The dropdowns flatten into labelled groups: a nested
            disclosure inside a panel that is itself a disclosure is two taps to
            reach a link, for no gain on a surface that scrolls anyway. It walks
            the same `entries` as the bar, so the two surfaces cannot drift — the
            old panel repeated all eleven dropdown items by hand. */}
        {/* A panel MINDIG a DOM-ban van, csak `hidden`. Az elozo kiadas felteteles
            renderrel dolgozott, ezert zart allapotban az `aria-controls="nav-mobile"`
            NEM LETEZO azonositora mutatott — az axe `aria-valid-attr-value` szabalya
            ezt hibakent jelenti, es nehany kepernyoolvaso ilyenkor fel sem kinalja
            az „ugorj a vezerelt elemre" muveletet. A `hidden` egyszerre veszi ki a
            tab-sorbol es az akadalymentessegi fabol. */}
        <nav
          id="nav-mobile"
          ref={panelRef}
          aria-label={t('menuOpen')}
          hidden={!menuOpen}
          className="lg:hidden border-t border-border bg-bg-primary max-h-[calc(100vh-4rem)] overflow-y-auto"
        >
            <div className="tema-container py-3">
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
                        className={mobileSubLinkCls(
                          canonical === c.match || canonical.startsWith(`${c.match}/`),
                        )}
                      >
                        {c.label}
                      </a>
                    ))}
                  </div>
                ) : e.planned ? (
                  <span
                    key={e.label}
                    className={`mt-4 ${mobileLinkCls(false)} cursor-default text-text-muted`}
                    aria-disabled="true"
                  >
                    {e.label}
                    <span className="ml-1.5 text-[0.65rem] uppercase tracking-wide opacity-70">
                      {t('plannedBadge')}
                    </span>
                  </span>
                ) : (
                  <a key={e.path} href={e.href} className={`mt-4 ${mobileLinkCls(e.active)}`}>
                    {e.label}
                  </a>
                ),
              )}

              <a href={contactHref} className={`mt-4 ${contactCls}`}>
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
