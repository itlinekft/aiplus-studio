import { getLocale } from 'next-intl/server';

import { huOnlyPaths, urlFor } from '@/lib/site-map';
import type { Locale } from '@/i18n/routing';
import { locales } from '@/tenant/nyelvek';
import { menuFor } from '@/lib/nav/nav-document';
import { readNavDocument } from '@/lib/nav/nav-read';
import { menuEloSzuro } from '@/lib/nav/elo';
import { readPublishedPagePaths } from '@/lib/blocks/read';
import HeaderClient from './HeaderClient';
import { valodiErtek } from '@/lib/valodi-ertek';
import { cegAdatok } from '@/lib/ceg-adatok';
import { berlo } from '@/tenant';
import { savbarAdat } from '@/lib/oldal-keret/layout';
import { keretMezo } from '@/lib/oldal-keret/server';

// A FEJLÉC SZERVER-FELE — ez olvassa a menüt, és ez viseli a `Header` nevet.
//
// Tézis: `openspec/changes/menu-and-page-lifecycle/` 1.5.
//
// ⚠ MIÉRT KELL EGY SZERVER-BURKOLÓ. A menü 2026-09-24 óta DOKUMENTUM
// (`content/nav.{hu,en}.json`), amit `node:fs`-sel olvasunk — a kliens-komponens
// azt nem tudja. A menü ALAKJA tehát itt áll össze, és propon megy át; az
// aktív-állapot, a mobil panel és a nyelvváltó marad a kliens-felén
// (`HeaderClient.tsx`), mert azokhoz `usePathname()` kell.
//
// ⚠ A 24 BEILLESZTÉSI HELY VÁLTOZATLAN. A `<Header />` továbbra is propok nélkül
// hívható — ezért kapta a szerver-komponens a régi nevet, és ezért lett a kliens
// `HeaderClient`. Egy prop bevezetése 24 fájlt íratott volna át, semmiért.
//
// ROUTES COME FROM `src/tenant/site-map.ts`, not from literals — a `urlFor()` a
// kódból jön, mert az URL-alak (záró per-jel, `/en` prefix) nem menü-döntés.
// A SORREND, a FELIRAT és a SZÜLŐ-VISZONY viszont a dokumentumból (D1).

/** Egy sáv-tétel, ahogy a kliens-fél megkapja. Az `active` ott számolódik. */
export type BarEntry = {
  /** Kanonikus útvonal az aktív-állapothoz. Tervezett tételnél nincs. */
  path?: string;
  /** Kész URL az adott nyelven. Tervezett tételnél nincs — nincs hova mutatnia. */
  href?: string;
  label: string;
  /** A lenyíló fejének felirata. Csak ott, ahol van gyerek. */
  allLabel?: string;
  planned: boolean;
  children: { href: string; label: string; match: string }[];
};

export default async function Header() {
  const locale = (await getLocale()) as Locale;

  // A tár-lapra mutató menüpont csak publikált lapra kap linket (`studio-page-create` D4).
  const elo = new Set((await readPublishedPagePaths(locale)).map((p) => `/${p}`));
  // design-import-complete 3.2: a section entry shows only while its block is in the published page.
  const navDoc = await readNavDocument(locale);
  const eloE = await menuEloSzuro(locale, navDoc, elo);
  const menu: BarEntry[] = menuFor(navDoc, 'nav', { elo: eloE }).map((item) => ({
    path: item.href,
    href: item.href === undefined ? undefined : urlFor(item.href, locale),
    label: item.label,
    allLabel: item.allLabel,
    planned: item.planned,
    children: item.children
      // A tervezett tétel nem lehet lenyíló-gyerek: nincs URL-je, amire mutasson.
      .filter((c) => c.href !== undefined)
      .map((c) => ({
        href: urlFor(c.href!, locale),
        label: c.label,
        match: c.href!,
      })),
  }));

  // ⚠ EGYNYELVŰ TÁR-LAP (2026-10-04, `termekek/ai-adatvedelmi-atjaro`, csak magyarul): a
  // nyelvváltó vakon a másik nyelv azonos útjára mutat, ami ilyen lapnál 404. Itt soroljuk
  // azokat a lapokat, amelyek EZEN a nyelven publikáltak, a másikon nem; a kliens-fél ezeken
  // a másik nyelv főoldalára visz.
  // Egynyelvű BÉRLŐ (hosted-tenants 1.6): nincs másik nyelv, nincs mit sorolni.
  const masik = locales.find((l) => l !== locale) as Locale | undefined;
  const masikon = new Set(masik ? (await readPublishedPagePaths(masik)).map((p) => `/${p}`) : []);
  // A `huOnly` code page has no store document: it is single-language too.
  const huOnly = locale === 'hu' ? huOnlyPaths(masikon) : [];
  const egynyelvu = masik ? [...[...elo].filter((p) => !masikon.has(p)), ...huOnly] : [];

  // A fejléc telefonja (`first-tenant-fixes` D6): ugyanaz a forrás, mint a kapcsolat-kártyáé; minta-érték
  // nem-demó bérlőn nem jelenik meg.
  // first-run-in-desktop D4a: the phone from `ceg.json` over the descriptor.
  const telefon = valodiErtek((await cegAdatok()).REGISTERED_DETAILS.phone, berlo.demoCeg !== null);

  // design-import-complete 2.5: the announcement bar, only from the published site frame.
  const savbar = await savbarAdat(locale);
  // The design's own call-to-action label, from the published site frame; without one the catalogue's.
  // Passed as a spread: a rollout merges this file into a tenant whose own HeaderClient may not take `gomb` yet
  // (measured: a test tenant's main, v0.10.21); a spread is not checked for extra props, and that HeaderClient ignores it.
  const gomb = (await keretMezo(locale, 'fejlec.gomb')) ?? undefined;

  return <HeaderClient menu={menu} egynyelvu={egynyelvu} telefon={telefon} savbar={savbar} {...(gomb ? { gomb } : {})} />;
}
