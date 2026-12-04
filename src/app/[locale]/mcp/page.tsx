import SarokkartyaHely from '@/tenant/layout/SarokkartyaHely';
import type { Metadata } from 'next';
import EpulLap, { epulMetadata } from '@/components/EpulLap';
import { oldalKapu } from '@/lib/oldal/server';
import { notFound } from 'next/navigation';
import { hasLocale } from 'next-intl';
import { setRequestLocale } from 'next-intl/server';
import { routing, type Locale } from '@/i18n/routing';
import { pageMetadata } from '@/lib/seo';
import { nodeFor } from '@/lib/site-map';
import { CSATLAKOZO_LAP_UT } from '@/lib/mcp/vegpont';
import { readPublishedDocument } from '@/lib/blocks/read';
import ExplainerPage from '@/tenant/layout/ExplainerPage';

// A CSATLAKOZÓ-LAP — `studio-mcp-surface` 6.5, 6.7.
//
// ══════════════════════════════════════════════════════════════════════════
// ⚠⚠ A LELTÁR A REGISZTRÁCIÓKBÓL JÖN — ÉS EZ A LAP EGYETLEN TEHERVISELŐ ÁLLÍTÁSA
// ══════════════════════════════════════════════════════════════════════════
//
// A tool-lista a `PUBLIC_TOOLS`-ból renderelődik. A katalógus és a `registerTool`-hívások
// egyezését a `check:mcp-leltar` méri, FELÜLETENKÉNT és KÉT IRÁNYBAN — tehát a lánc, ami
// ezt a lapot a szerverhez köti, gépi:
//
//     registerTool(...)  ──(check:mcp-leltar, kétirányú)──  PUBLIC_TOOLS  ──(import)──  ez a lap
//
// ⚠ A lánc gyenge pontja kimondva: a kapu a NEVEKET veti össze, nem a viselkedést. Ha egy
// tool mást csinál, mint amit a `summary` állít, azt sem a kapu, sem ez a lap nem fogja
// észrevenni — arra a kód-átnézés van. Amit ez a szerkezet kizár, az a MÁSIK, gyakoribb
// hiba: hogy a lap egy már törölt toolt hirdessen, vagy egy újról hallgasson. A
// referencián pontosan ez sodródott el, egy kézzel írt darabszámon.
//
// ⚠⚠ ÉS EZÉRT NINCS EGYETLEN TOOL-NÉV SEM LEÍRVA sem itt, sem a lap dokumentumában (`pages/mcp.*.json`).
//
// ══════════════════════════════════════════════════════════════════════════
// ⚠ SZERVER-RENDERELT, KLIENS-JAVASCRIPT NÉLKÜL
// ══════════════════════════════════════════════════════════════════════════
//
// Nincs `'use client'`, nincs állapot, nincs effekt. A követelmény szcenáriója azt méri,
// hogy a lap JS FUTTATÁSA NÉLKÜL is teljes — és ez nem stílus-kérdés: ezt a lapot részben
// olyan ügynökök olvassák, amelyek nem futtatnak JavaScriptet. Egy kliens-oldalon
// összerakott tool-lista pont annak lenne láthatatlan, akinek szól.
//
// ══════════════════════════════════════════════════════════════════════════
// ⚠ WCAG 2.2 AA — amit ez a lap KONKRÉTAN tesz
// ══════════════════════════════════════════════════════════════════════════
//
//   · Címsor-rend: egy H1, alatta H2-k, kihagyás nélkül (1.3.1). A `check:seo` méri.
//   · A GÖRGETHETŐ kódterület `tabIndex={0}` + `role="group"` + `aria-label` —
//     billentyűzettel elérhető (2.1.1), és látható fókuszjelet kap (2.4.7, 2.4.11).
//     ⚠ Enélkül a vízszintesen görgethető doboz tartalma egérrel elérhető, billentyűvel
//     NEM: pontosan az a hiba, amit a `/mi-az-agentic-ai` táblázata már megoldott.
//   · A színek a mért tokenekből jönnek (`globals.css`), nem beégetett hexből — a
//     törzsszöveg `text-text-primary`/`text-text-secondary`, egyik sem `text-muted`.
//   · A tool-leltár `<dl>`: a név és a magyarázata SZERKEZETILEG tartozik össze, nem csak
//     vizuálisan (1.3.1).
//   · A „csak olvas" jelzés SZÖVEG, nem szín (1.4.1) — színvakon és monokrómban is olvad.
//
// ══════════════════════════════════════════════════════════════════════════
// 2026-09-26 (`content-pages-wave3`): A PRÓZA A TÁRBAN, A LÁNC A KÓDBAN
// ══════════════════════════════════════════════════════════════════════════
//
// A lap szövege (cím, felvezető, a hat szakasz címe és magyarázata) a tár-repó
// `pages/mcp.<nyelv>.json` dokumentumából jön (`l5-explainer`, `mcp-connector` blokk), és a
// Studio szerkeszti. A route-fájl MARAD — a 6.5 követeli (`check:mcp-leltar` 7.) —, és a
// fenti lánc sem mozdul: a végpont-URL, a két kódrészlet és a tool-lista továbbra is a
// kódból renderelődik (`McpConnectorBlock`), tehát szerkesztő nem írhatja el a szervertől.

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

// The connector page is optional. The person may withdraw or archive it (or a store may never have had it):
// with no published document this route answers 404, as the catch-all does for any other page, and the membership
// (sitemap, `llms.txt`, search) leaves it out. A document of the wrong template is still a fault, and still stops.
async function readMcpDocument(locale: Locale) {
  const doc = await readPublishedDocument('mcp', locale);
  if (doc === null) notFound();
  if (doc.template !== 'l5-explainer') {
    throw new Error(`[mcp] a(z) mcp (${locale}) dokumentuma "${doc.template}" sablonú, "l5-explainer" kellene.`);
  }
  return doc;
}

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  if (await oldalKapu()) return epulMetadata(locale);
  const doc = await readMcpDocument(locale);
  const title = doc.seo?.title;
  const description = doc.seo?.description;
  if (typeof title !== 'string' || typeof description !== 'string') {
    throw new Error(`[mcp] a(z) mcp (${locale}) dokumentumából hiányzik a seo.title vagy a seo.description.`);
  }
  return pageMetadata({
    locale,
    path: CSATLAKOZO_LAP_UT,
    title,
    description,
    noindex: !nodeFor(CSATLAKOZO_LAP_UT)?.index,
  });
}

export default async function McpPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  if (await oldalKapu()) return <EpulLap locale={locale} />; // first-run-in-desktop D2
  const doc = await readMcpDocument(locale);
  return (
    <>
      <ExplainerPage doc={doc} locale={locale} />
      <SarokkartyaHely mezo={doc.sarokkartya} lapUt={doc.path} locale={locale} />
    </>
  );
}
