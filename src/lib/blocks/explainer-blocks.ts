/**
 * A MAGYARÁZÓ LAPOK ÉS A TUDÁSTÁR BLOKK-TÍPUSAI — `content-pages-wave3` 1.1.
 *
 * Négy lap ugyanazon a héjon áll (`Header` + gerinc + hero + váltakozó szakaszok), de a
 * szakaszaik NEM a tartalmi család folyamai: magyarázó bekezdések `mb-6`-tal, pontok,
 * összehasonlító táblázat, GYIK, gomb-felhívás. Ezek az `l5-explainer` sablon típusai:
 *
 *   `mi-az-agentic-ai`, `szoftverfejlesztes-ai-agentekkel` — szakaszok + GYIK + felhívás
 *   `mcp`        — a csatlakozó-lap: a próza itt, a végpont-URL, a kódrészletek és az
 *                  eszköz-lista KÓDBÓL (nem sodródhat el a valódi szervertől)
 *   `kapcsolat`  — hero + a közös kapcsolat-szakasz
 *
 * A `materials` (tudástár) saját sablont kap (`l5-materials`): más a lap-héja, és a rács
 * kliens-oldali szűrő.
 */
import type { SolutionDefinition } from './types.ts';
import type { Flat } from './solution-blocks.ts';
import type { TartalomKep } from './kep.ts';
import type { KapcsolatBovites } from '../urlap/mezok.ts';

/** A hero mezői (a lap fejléce). Négy mért változat — l. `ExplainerPage` `Hero`. */
export type ExplainerHeader = {
  /** A keresők H1-e (`KeywordH1`). Mellette a `title` sima nagy `p`, nem rajzolt cím. */
  keywordTitle?: string;
  /** A nagy nyitó sor. `keywordTitle` nélkül ez a `h1` (`LineMark`). */
  title?: string;
  /** A felvezető bekezdés a cím alatt. */
  lede?: string;
  /** A szolgáltatás-meghatározás (`Definition`, a JSON-LD-vel együtt). */
  definition?: Flat<SolutionDefinition>;
  /** A hero levegője, ha eltér (`kapcsolat`: `pt-16 md:pt-24 pb-4`). MÉRT SODRÓDÁS. */
  heroPad?: string;
  /** A mondat, amivel más lapok erre mutatnak (`link` `inbound: true`). */
  inboundLinkText?: string;
};

export type ExplainerSectionProps = {
  title: string;
  /** A címsor `id`-je — a lapon belüli horgony (`#kulonbseg`). Nem próza. */
  anchor: string;
  /** Bekezdések, `[szöveg](/út)` link-jelöléssel (`richText`). */
  paragraphs: string[];
  bullets?: string[];
  /** Összehasonlító táblázat; ha van, a szakasz széles (`wide`). */
  table?: { columns: string[]; rows: { key: string; label: string; cells: string[] }[] };
  /** `studio-images` D1 — deklarált kép-slot (`TartalomKep`), a felsorolás után. */
  kep?: TartalomKep;
};

export type ExplainerCtaProps = { lead: string; label: string; href: string };

/** A csatlakozó-lap prózája. A végpont-URL, a kódrészletek és az eszközök a kódé. */
export type McpConnectorProps = {
  endpoint: { title: string; body: string; slash: string };
  setup: { title: string; body: string; cliTitle: string; codeLabel: string };
  tools: { title: string; body: string; readOnly: string };
  limits: { title: string; body: string; items: string[] };
  load: { title: string; body: string };
  otherSurface: { title: string; body: string; link: string };
};

/**
 * A közös kapcsolat-szakasz: a címsora a lapé, a többi a katalógusé (`LandingContactProps`).
 * `first-tenant-fixes` D1/D6: az űrlap (`urlap`, csak ha van) és a kapcsolattartók a blokké.
 */
export type ContactSectionProps = { heading: string } & KapcsolatBovites;

export type MaterialTag = 'article' | 'presentation' | 'video' | 'weekly';

export type MaterialsGridProps = {
  heading: string;
  headingAccent: string;
  tagline: string;
  gridHeading: string;
  filters: { all: string; presentation: string; video: string; weekly: string; article: string };
  tagLabels: Record<MaterialTag, string>;
  /** A lap nyelvének jelölője a kártyán (`🇭🇺 Magyar`). */
  langLabel: string;
  /** Közönség-kód → felirat. Ismeretlen kód felirat nélkül kimarad (a régi viselkedés). */
  audienceLabels: Record<string, string>;
  /** Címke-alapú közönség, ha az anyag nem nevez meg sajátot. */
  audienceDefaults: Record<MaterialTag, string[]>;
  soonLabel: string;
  items: {
    key: string;
    tag: MaterialTag;
    /** `2026-05-25`, `2026-05` vagy ISO-hét (`2026-W19`) — a rács ebből rendez. */
    date: string;
    audience?: string[];
    href: string;
    thumbnail: string;
    duration: string;
    title: string;
    description: string;
  }[];
  upcoming: { key: string; tag: MaterialTag; date: string; audience?: string[]; title: string; description: string }[];
};
