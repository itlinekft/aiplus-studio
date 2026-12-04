/**
 * AZ AI-KÉSZÜLTSÉG PONTSZÁMA — TISZTA, DETERMINISZTIKUS (`port-audits` 2.1, 2.3).
 *
 * Mit mér: az oldal GÉPI felületeit — sitemap, `llms.txt`, a `<head>` metaadata, a nyelvi párok, az
 * Organization és az Article JSON-LD bemenete, a `robots.txt` és a rejtett karakterek. Mindegyik
 * ellenőrzés egy TÉNYT kérdez (megvan-e, egyezik-e), nem konvenciót: hossz-, kulcsszó- vagy
 * terjedelem-szabály nincs, mert ebben a magban egyiket sem mérte senki (15. elv).
 *
 * ## ⚠ HONNAN JÖN — és mi NEM jön onnan
 *
 * A referencia-Studio `audit_ai_readiness`-e egy CIKK TÖRZSÉT pontozza; az itt `cikk_audit` néven
 * már megvan. Ez a modul OLDAL-szintű, és új — a referencia `audit.ts`-éből két dolog jön át:
 *   · a súlyozott képlet: `round(100 × (Σsúly − Σbukott súly) / Σsúly)`;
 *   · a rejtett/vezérlő karakterek halmaza (`REJTETT`).
 * ⚠ A NEM ALKALMAZHATÓ ellenőrzés (nincs mit mérni — pl. nincs publikált cikk, egy nyelv van) a
 * nevezőből is kiesik: a kis oldal se jutalmat, se büntetést ne kapjon azért, ami nincs.
 *
 * A determinizmus SZERKEZETI: nincs `Date`, nincs véletlen, nincs `localeCompare` — a bemenetet a
 * gyűjtő rendezi, és a kimenet sorrendje a bemenetéé.
 */
import { jsonLdEllenorizMind } from '../jsonld-ellenor.ts';
import type { AiKod } from './kodok.ts';
import { vonalSzoveg } from '../studio/sajat-vonal.ts';

export type Sulyossag = 'hiba' | 'figyelmeztetes' | 'megjegyzes';

/** A gyűjtő pillanatképe — ennyit lát a pontozó, és semmi mást. */
export type AiBemenet = {
  readonly nyelvek: readonly string[];
  /** Látható tár-lapok nyelvenként (egy elem = egy lap egy nyelven). */
  readonly lapok: readonly {
    readonly ut: string;
    readonly nyelv: string;
    readonly seo: { readonly title?: string; readonly description?: string };
    /** A fejléc string-mezői (út → érték) — a rejtett-karakter vizsgálathoz és a cím-vázlathoz. */
    readonly fej: readonly { readonly mezo: string; readonly ertek: string }[];
    /** A lap első prózai szövege, ha van — a leírás-vázlathoz. */
    readonly elsoSzoveg: string | null;
  }[];
  /** A sitemap/`llms.txt` tagság (`tagsagBol`): út → nyelvek, és hogy tár- vagy kódlap. */
  readonly tagsag: readonly { readonly ut: string; readonly nyelvek: readonly string[]; readonly tarbeli: boolean }[];
  /** A látható, de a lap-tábla szerint SZÁNDÉKOSAN nem indexelt lapok, az indokkal. */
  readonly nemIndexelt: readonly { readonly ut: string; readonly indok: string }[];
  /** A kódlapok `<head>`-adata nyelvenként (`pageMeta`); `null` = nincs cím vagy leírás. */
  readonly kodMeta: readonly { readonly ut: string; readonly nyelv: string; readonly meta: { title: string; description: string } | null }[];
  /** A menü `href`-es pontjai nyelvenként. */
  readonly menu: readonly { readonly nyelv: string; readonly felirat: string; readonly href: string }[];
  /** A PUBLIKÁLT cikkek. */
  readonly cikkek: readonly { readonly slug: string; readonly cim: string; readonly osszefoglalo: string }[];
  /** A `[locale]` layout Organization JSON-LD-je, ahogy kimegy (`organizationJsonLd()`). */
  readonly szervezet: Readonly<Record<string, unknown>> | null;
  /** A `robots()` kimenete. */
  readonly robots: {
    readonly rules: readonly { readonly userAgent?: string | readonly string[]; readonly disallow?: string | readonly string[] }[];
    readonly sitemap?: string | readonly string[];
  } | null;
  /** Az `llms.txt` bevezetője az alapnyelven (a bérlő katalógusa). */
  readonly llmsBevezeto: string | null;
  /**
   * `kereshetoseg-skill` D3: a cégnézet mezői, amelyek még a sablon minta-sorát hordják (`cegNezetErtekek` a NYERS
   * nézeten: `telefon`, `leiras.hu`, `szolgaltatasok (hu)`, `terulet (hu)` …). Demó bérlőn üres. Hiányzó mező = nem mérve.
   */
  readonly mintaMezok?: readonly string[];
  /**
   * `kereso-konzol` D9: the JSON-LD nodes the core emits, with where (`oldal` for the site-wide company and WebSite
   * nodes, `<path> (<locale>)` for a page's FAQPage). Missing = not measured.
   */
  readonly jsonLd?: readonly { readonly hol: string; readonly node: unknown }[];
};

export type AiEllenorzes = {
  readonly code: string;
  readonly label: string;
  readonly weight: number;
  /** `false` = nincs mit mérni; a pontszám nevezőjéből kiesik. */
  readonly applicable: boolean;
  readonly passed: boolean;
  /** Miért számít — egy mondat, mért állítással. */
  readonly miert: string;
  /** Amit mértünk: darabszámok. */
  readonly mert: Readonly<Record<string, number | boolean>>;
};

export type AiLelet = {
  readonly check: string;
  readonly severity: Sulyossag;
  readonly hol: Readonly<Record<string, string>>;
  readonly message: string;
  /** A javítási vázlat — SZÖVEG, nem írás. */
  readonly javitas: { readonly muvelet: string; readonly uj: unknown };
};

export type AiEredmeny = {
  readonly score: number;
  readonly checks: readonly AiEllenorzes[];
  readonly findings: readonly AiLelet[];
};

/**
 * A rejtett és vezérlő karakterek — a referencia `audit.ts` halmaza, változatlanul. Escape-ekből
 * építve, hogy a forrás grep-elhető maradjon, és egy másolás ne ejtsen ki csendben egy tagot.
 */
export const REJTETT = new RegExp(
  '[' +
    '\\u0000-\\u0008\\u000B\\u000C\\u000E-\\u001F\\u007F' + // C0 vezérlők (tab, LF marad)
    '\\u0080-\\u009F' + // C1 vezérlők
    '\\u00AD' + // feltételes elválasztó
    '\\u200B-\\u200F' + // zero-width space/joinerek, LRM/RLM
    '\\u202A-\\u202E' + // bidi beágyazás/felülírás
    '\\u2060-\\u2064' + // word joiner, láthatatlan operátorok
    '\\u2066-\\u2069' + // bidi izolátorok
    '\\uFEFF' + // BOM / zero-width no-break space
    ']',
);

/** A tisztító: MINDEN előfordulást kivesz (a `REJTETT` maga nem globális — a `test` állapotmentes marad). */
export const tisztit = (s: string): string => s.replace(new RegExp(REJTETT.source, 'g'), '');

const SULY = {
  'seo-meta': 3,
  sitemap: 3,
  'llms-txt': 3,
  'nyelvi-par': 2,
  'jsonld-szervezet': 2,
  'jsonld-sameas': 1,
  'jsonld-cikk': 1,
  'tiszta-szoveg': 3,
  robots: 2,
  'minta-gepi-felulet': 3,
  'jsonld-ervenyes': 1,
  // `kereshetoseg-uzem` D3: the closed code list (`kodok.ts`) must name every check, and nothing else
} as const satisfies Record<AiKod, number>;

/** A sablon minta-sora (`tenant:init`): ugyanaz a minta, mint a `valodi-ertek.ts` `mintaErtek`-jéé. */
const MINTA_SOR = /^\s*(MINTA|SAMPLE)\s*:/i;

const ures = (s: unknown): boolean => typeof s !== 'string' || s.trim() === '';

/** A leírás-vázlat: az első mondat; 200 karakter fölött szóhatáron vágva. ⚠ Vázlat, nem szabály. */
export function leirasVazlat(szoveg: string | null): string | null {
  if (szoveg === null) return null;
  const tiszta = tisztit(szoveg).replace(/\s+/g, ' ').trim();
  if (tiszta === '') return null;
  const mondat = /^(.+?[.!?…])(\s|$)/.exec(tiszta)?.[1] ?? tiszta;
  if (mondat.length <= 200) return mondat;
  const vag = mondat.slice(0, 200);
  return `${vag.slice(0, Math.max(vag.lastIndexOf(' '), 1))}…`;
}

const SEO_MUVELET = (ut: string, nyelv: string) =>
  `az ajtó seoIr("title", …) és seoIr("description", …) a megnyitott ${ut} lapon (${nyelv}), a draftba — a közzététel a szerkesztőé`;
/** studio-self-host-mode D8: on the own line the tenant data is in the person's own code repo. */
const berloAdat = () =>
  vonalSzoveg('a bérlő cégadata (berlo.json), MCP-ből nem írható — szólj az üzemeltetőnek; a mező csak akkor kerüljön be, ha a lapokon is látható tény', 'berloAdatOwn');
/** `kereshetoseg-skill`: a gépi felület cégadatai a `ceg.json`-ból jönnek, és ezt a szerkesztő Claude-ja írja. */
const CEG_MUVELET = (mezo: string) =>
  `set_company_details { ${mezo}: … } — a cég SAJÁT szavaival, a lapokon már álló szövegből; élő oldalon a Studio „Cégadatok" panelje menti`;

/** `kereso-konzol` D9: where a structured-data finding is fixed, by the node that carries it. */
const JSONLD_MUVELET = (tipus: string) =>
  tipus.includes('FAQPage')
    ? 'a lap GYIK-blokkjának kérdése vagy válasza (az ajtó mezoIr-ja a draftba) — a közzététel a szerkesztőé'
    : tipus.includes('Organization') || tipus.includes('LocalBusiness')
      ? CEG_MUVELET('a hibás mező (pl. szekhely, profilok, nyitvatartas)')
      : vonalSzoveg('a csomópontot a mag vagy a téma kódja írja — szólj az üzemeltetőnek', 'jsonldCodeOwn');

export function aiKeszultseg(be: AiBemenet): AiEredmeny {
  const checks: AiEllenorzes[] = [];
  const findings: AiLelet[] = [];
  const ellenoriz = (
    code: keyof typeof SULY,
    label: string,
    miert: string,
    applicable: boolean,
    leletek: AiLelet[],
    mert: Record<string, number | boolean>,
  ) => {
    findings.push(...leletek);
    checks.push({ code, label, weight: SULY[code], applicable, passed: !applicable || leletek.every((l) => l.severity === 'megjegyzes'), miert, mert });
  };

  /* 1. seo-meta ───────────────────────────────────────────────────────────────────────────── */
  {
    const l: AiLelet[] = [];
    for (const p of be.lapok) {
      const hiany = (['title', 'description'] as const).filter((m) => ures(p.seo[m]));
      if (hiany.length === 0) continue;
      const fejCim = p.fej.find((f) => f.mezo === 'title')?.ertek ?? p.fej[0]?.ertek ?? null;
      l.push({
        check: 'seo-meta',
        severity: 'hiba',
        hol: { lap: p.ut, nyelv: p.nyelv, mezok: hiany.join(',') },
        message: `A(z) ${p.ut} lapnak (${p.nyelv}) nincs ${hiany.map((m) => `seo.${m}`).join(' és ')} mezője — a <head> és az llms.txt sora ebből jönne.`,
        javitas: {
          muvelet: SEO_MUVELET(p.ut, p.nyelv),
          uj: {
            ...(hiany.includes('title') ? { title: fejCim === null ? null : tisztit(fejCim).trim() } : {}),
            ...(hiany.includes('description') ? { description: leirasVazlat(p.elsoSzoveg) } : {}),
            forras: 'vázlat a lap saját fejlécéből és első bekezdéséből — a szerkesztő hagyja jóvá',
          },
        },
      });
    }
    ellenoriz(
      'seo-meta',
      'Minden látható lapnak van SEO-címe és -leírása',
      'A lap <head>-címe és -leírása a seo mezőkből jön, és az llms.txt sora is: leírás nélkül a lap kimarad az llms.txt-ből, a kereső pedig maga választ kivonatot.',
      be.lapok.length > 0,
      l,
      { lapNyelv: be.lapok.length, hianyos: l.length },
    );
  }

  /* 2. sitemap ────────────────────────────────────────────────────────────────────────────── */
  const tag = new Map(be.tagsag.map((t) => [t.ut, new Set(t.nyelvek)]));
  {
    const l: AiLelet[] = [];
    for (const m of be.menu) {
      const ut = m.href.split(/[?#]/, 1)[0].replace(/(.)\/+$/, '$1');
      if (/^\/articles\//.test(ut) || tag.get(ut)?.has(m.nyelv)) continue;
      l.push({
        check: 'sitemap',
        severity: 'hiba',
        hol: { menu: m.felirat, nyelv: m.nyelv, href: m.href },
        message: `A(z) „${m.felirat}" menüpont (${m.nyelv}) célja, ${m.href}, nincs a sitemapben — vagy nem létezik, vagy nem látható, vagy nem indexelhető ezen a nyelven.`,
        javitas: {
          muvelet: 'az okot az audit_links (frame: true) mondja meg; a menüpontot az edit_menu igazítja (terv — a mentés a szerkesztőé), a rejtett lapot a szerkesztő élesíti',
          uj: null,
        },
      });
    }
    for (const n of be.nemIndexelt) {
      l.push({
        check: 'sitemap',
        severity: 'megjegyzes',
        hol: { lap: n.ut },
        message: `A(z) ${n.ut} lap látható, de a lap-tábla szándékosan kihagyja a sitemapből: ${n.indok}`,
        javitas: { muvelet: 'nincs teendő, ha a kihagyás szándékos; különben fejlesztői munka (lap-tábla)', uj: null },
      });
    }
    ellenoriz(
      'sitemap',
      'Minden menüpont célja szerepel a sitemapben',
      'A sitemap a kereső és az AI-kereső lap-listája. Amire a menü mutat, de a sitemap nem hirdeti, az vagy rossz helyre mutat, vagy a gépnek láthatatlan.',
      be.menu.length > 0,
      l,
      {
        sitemapLapUrl: be.tagsag.reduce((s, t) => s + t.nyelvek.length, 0),
        cikkUrl: be.cikkek.length,
        menuCel: be.menu.length,
        hianyzo: l.filter((x) => x.severity !== 'megjegyzes').length,
        szandekosanKihagyott: be.nemIndexelt.length,
      },
    );
  }

  /* 3. llms-txt ───────────────────────────────────────────────────────────────────────────── */
  {
    const l: AiLelet[] = [];
    const seoOf = new Map(be.lapok.map((p) => [`${p.nyelv}\u0000${p.ut}`, p.seo]));
    const kodOf = new Map(be.kodMeta.map((k) => [`${k.nyelv}\u0000${k.ut}`, k.meta]));
    let sorok = 0;
    for (const t of be.tagsag) {
      for (const n of t.nyelvek) {
        const seo = seoOf.get(`${n}\u0000${t.ut}`);
        const van = t.tarbeli ? seo !== undefined && !ures(seo.title) && !ures(seo.description) : kodOf.get(`${n}\u0000${t.ut}`) != null;
        if (van) {
          sorok++;
          continue;
        }
        l.push({
          check: 'llms-txt',
          severity: 'hiba',
          hol: { lap: t.ut, nyelv: n },
          message: `A(z) ${t.ut} lap (${n}) a sitemapben van, de az llms.txt-ből kimarad: nincs címe vagy leírása.`,
          javitas: {
            muvelet: t.tarbeli ? SEO_MUVELET(t.ut, n) : 'kódlap: a metaadata a lap generateMetadata-jában él — fejlesztői munka',
            uj: null,
          },
        });
      }
    }
    for (const c of be.cikkek) {
      if (!ures(c.osszefoglalo)) {
        sorok++;
        continue;
      }
      l.push({
        check: 'llms-txt',
        severity: 'hiba',
        hol: { cikk: c.slug },
        message: `A(z) „${c.cim}" cikknek nincs összefoglalója — az llms.txt sora és a lap leírása ebből jön.`,
        javitas: { muvelet: `a cikk összefoglalóját a Studio cikk-nézete írja (/studio?cikk=${c.slug}&mod=agent); a szöveget a cikk nyitó bekezdéséből vázold`, uj: null },
      });
    }
    if (ures(be.llmsBevezeto)) {
      l.push({
        check: 'llms-txt',
        severity: 'hiba',
        hol: { mezo: 'llmsIntro' },
        message: 'Az llms.txt bevezetője üres — a gépi olvasó nem tudja meg egy mondatban, kiről szól az oldal.',
        javitas: { muvelet: CEG_MUVELET('leiras'), uj: null },
      });
    }
    ellenoriz(
      'llms-txt',
      'Az llms.txt minden sitemap-lapot és cikket leírással sorol',
      'Az llms.txt a gépi olvasók tartalomjegyzéke: lap-soronként cím és leírás. Ahol egyik hiányzik, a generátor a sort kihagyja (és a build-naplóba ír) — a gép a lapról nem tud.',
      be.tagsag.length + be.cikkek.length > 0,
      l,
      { sorok, hianyzo: l.length, bevezeto: !ures(be.llmsBevezeto) },
    );
  }

  /* 4. nyelvi-par ─────────────────────────────────────────────────────────────────────────── */
  {
    const l: AiLelet[] = [];
    const nyelvei = new Map<string, Set<string>>();
    for (const p of be.lapok) nyelvei.set(p.ut, (nyelvei.get(p.ut) ?? new Set()).add(p.nyelv));
    for (const [ut, ny] of nyelvei) {
      const hiany = be.nyelvek.filter((n) => !ny.has(n));
      if (hiany.length === 0) continue;
      l.push({
        check: 'nyelvi-par',
        severity: 'figyelmeztetes',
        hol: { lap: ut, hianyzoNyelvek: hiany.join(',') },
        message: `A(z) ${ut} lap ${hiany.join(', ')} nyelven nem látható — ott sem a sitemap, sem az llms.txt nem hirdeti, és a hreflang sem mutat rá.`,
        javitas: {
          muvelet: `create_language_variant { utak: ["${ut}"], nyelvek: [${hiany.map((n) => `"${n}"`).join(', ')}] } — előbb terv; utána a szöveget fordítsd, az élesítés a szerkesztőé. Ha a változat megvan, csak rejtett: az élesítés a szerkesztőé.`,
          uj: null,
        },
      });
    }
    ellenoriz(
      'nyelvi-par',
      'Minden látható lap minden nyelven látható',
      'A sitemap és az llms.txt nyelvenként sorol, a hreflang csak a meglévő változatot hirdeti: a hiányzó nyelven a lap a gépnek nem létezik.',
      be.nyelvek.length > 1 && be.lapok.length > 0,
      l,
      { lap: nyelvei.size, hianyos: l.length },
    );
  }

  /* 5–6. jsonld-szervezet, jsonld-sameas ──────────────────────────────────────────────────── */
  {
    const o = be.szervezet ?? {};
    const hiany = ['name', 'url', 'logo'].filter((k) => ures(o[k]));
    if (ures(o.email) && ures(o.telephone)) hiany.push('email|telephone');
    ellenoriz(
      'jsonld-szervezet',
      'Az Organization JSON-LD név, URL, logó és elérhetőség adatot hordoz',
      'Minden lap kiírja (a [locale] layout). Entitás-azonosításra és rich resultra való — a mag saját kalibrációja szerint (jsonLd.ts) az AI-idézést NEM mozdítja, ezért a súlya mérsékelt.',
      true,
      hiany.length === 0
        ? []
        : [{ check: 'jsonld-szervezet', severity: 'hiba', hol: { mezok: hiany.join(',') }, message: `Az Organization JSON-LD-ből hiányzik: ${hiany.join(', ')}.`, javitas: { muvelet: berloAdat(), uj: null } }],
      { hianyzoMezo: hiany.length },
    );
    const sameAs = Array.isArray(o.sameAs) ? o.sameAs.length : 0;
    ellenoriz(
      'jsonld-sameas',
      'Az Organization JSON-LD sameAs listája nem üres',
      'A sameAs köti össze a céget a máshol megjelenő profiljaival (pl. cégjegyzék, közösségi oldal) — ez az entitás-egyértelműsítés.',
      true,
      sameAs > 0
        ? []
        : [
            {
              check: 'jsonld-sameas',
              severity: 'figyelmeztetes',
              hol: { mezo: 'sameAs' },
              message: 'Az Organization JSON-LD-ben nincs sameAs.',
              // `kereshetoseg-mag` D2: the company's own profiles are company details now, so the person's Claude fixes it.
              javitas: { muvelet: CEG_MUVELET('profilok'), uj: null },
            },
          ],
      { sameAs },
    );
  }

  /* 7. jsonld-cikk ────────────────────────────────────────────────────────────────────────── */
  {
    const l: AiLelet[] = [];
    for (const c of be.cikkek) {
      const hiany = [ures(c.cim) ? 'headline (title)' : null, ures(c.osszefoglalo) ? 'description (summary)' : null].filter((x): x is string => x !== null);
      if (hiany.length === 0) continue;
      l.push({
        check: 'jsonld-cikk',
        severity: 'hiba',
        hol: { cikk: c.slug },
        message: `A(z) ${c.slug} cikk Article JSON-LD-jéből hiányzik: ${hiany.join(', ')}.`,
        javitas: { muvelet: `a cikk címét és összefoglalóját a Studio cikk-nézete írja (/studio?cikk=${c.slug}&mod=agent)`, uj: null },
      });
    }
    ellenoriz(
      'jsonld-cikk',
      'Minden publikált cikk Article JSON-LD-je teljes (cím, leírás)',
      'A cikk-lap Article JSON-LD-t ír ki a címből, az összefoglalóból és a megjelenés dátumából; a dátumot a publikáltság garantálja, a másik kettőt ez méri.',
      be.cikkek.length > 0,
      l,
      { cikk: be.cikkek.length, hianyos: l.length },
    );
  }

  /* 8. tiszta-szoveg ──────────────────────────────────────────────────────────────────────── */
  {
    const l: AiLelet[] = [];
    const felulet = (hol: Record<string, string>, ertek: string | undefined, muvelet: string) => {
      if (typeof ertek !== 'string' || !REJTETT.test(ertek)) return;
      l.push({
        check: 'tiszta-szoveg',
        severity: 'hiba',
        hol,
        message: 'Rejtett vagy vezérlő karakter a szövegben — láthatatlan a szerkesztőben, de egy downstream modell elolvassa. Ez a prompt-injection klasszikus hordozója.',
        javitas: { muvelet, uj: tisztit(ertek) },
      });
    };
    for (const p of be.lapok) {
      felulet({ lap: p.ut, nyelv: p.nyelv, mezo: 'seo.title' }, p.seo.title, SEO_MUVELET(p.ut, p.nyelv));
      felulet({ lap: p.ut, nyelv: p.nyelv, mezo: 'seo.description' }, p.seo.description, SEO_MUVELET(p.ut, p.nyelv));
      for (const f of p.fej) felulet({ lap: p.ut, nyelv: p.nyelv, mezo: `fej/${f.mezo}` }, f.ertek, `az ajtó fejIr("${f.mezo}", …) a megnyitott ${p.ut} lapon (${p.nyelv})`);
    }
    for (const m of be.menu) felulet({ menu: m.felirat, nyelv: m.nyelv }, m.felirat, 'edit_menu `atnevez` a tisztított felirattal (terv — a mentés a szerkesztőé)');
    for (const c of be.cikkek) {
      felulet({ cikk: c.slug, mezo: 'title' }, c.cim, `a Studio cikk-nézete (/studio?cikk=${c.slug}&mod=agent)`);
      felulet({ cikk: c.slug, mezo: 'summary' }, c.osszefoglalo, `a Studio cikk-nézete (/studio?cikk=${c.slug}&mod=agent)`);
    }
    if (typeof be.szervezet?.name === 'string') felulet({ mezo: 'Organization.name' }, be.szervezet.name, berloAdat());
    ellenoriz(
      'tiszta-szoveg',
      'Nincs rejtett vagy vezérlő karakter a gépi olvasású szövegekben',
      'A SEO-mezők, a fejlécek, a menü-feliratok és a cikk-fejek mennek a gépi felületekre (head, llms.txt, JSON-LD). Egy zero-width vagy bidi karakter ott láthatatlan utasítás-hordozó.',
      true,
      l,
      { hibas: l.length },
    );
  }

  /* 9. robots ─────────────────────────────────────────────────────────────────────────────── */
  {
    const l: AiLelet[] = [];
    const lista = (x: string | readonly string[] | undefined): readonly string[] => (x === undefined ? [] : typeof x === 'string' ? [x] : x);
    for (const r of be.robots?.rules ?? []) {
      if (lista(r.disallow).includes('/')) {
        l.push({
          check: 'robots',
          severity: 'hiba',
          hol: { userAgent: lista(r.userAgent).join(',') || '*' },
          message: `A robots.txt a(z) ${lista(r.userAgent).join(', ') || '*'} számára az egész oldalt tiltja (Disallow: /).`,
          javitas: { muvelet: 'a robots.txt a mag kódja (src/app/robots.ts) — fejlesztői döntés, nem tartalom', uj: null },
        });
      }
    }
    if (be.robots === null || lista(be.robots.sitemap).length === 0) {
      l.push({
        check: 'robots',
        severity: 'hiba',
        hol: { mezo: 'sitemap' },
        message: 'A robots.txt nem nevezi meg a sitemapet.',
        javitas: { muvelet: 'a robots.txt a mag kódja (src/app/robots.ts) — fejlesztői munka', uj: null },
      });
    }
    ellenoriz(
      'robots',
      'A robots.txt nem zárja ki az oldalt, és megnevezi a sitemapet',
      'A robots.txt dönti el, melyik crawler olvashat; egy „Disallow: /" az egész oldalt kiveszi annak a botnak, és a sitemap-sor nélkül a lap-listát a crawlernek kell kitalálnia.',
      true,
      l,
      { szabaly: be.robots?.rules.length ?? 0 },
    );
  }

  /* 10. minta-gepi-felulet — `kereshetoseg-skill` D3 ──────────────────────────────────────── */
  {
    const l: AiLelet[] = [];
    // `leiras.hu`, `szolgaltatasok (en)` → `leiras`, `szolgaltatasok`: a `set_company_details` mezőneve
    const mezok = [...new Set((be.mintaMezok ?? []).map((h) => h.split(/[.\s(]/, 1)[0]!))];
    for (const m of mezok) {
      l.push({
        check: 'minta-gepi-felulet',
        severity: 'hiba',
        hol: { mezo: m },
        message: `A(z) ${m} cégadat még a sablon minta-sora — a nyilvános felületek (llms.txt, MCP, JSON-LD, lábléc) ezért kihagyják, és a gép nem tudja meg belőle, mit csinál a cég.`,
        // ⚠ Értéket nem találunk ki: a szerkesztő Claude-ja a lapokon álló szövegből fogalmaz, a szerkesztő jóváhagyja.
        javitas: { muvelet: CEG_MUVELET(m), uj: null },
      });
    }
    const fo = be.kodMeta.filter((k) => k.ut === '/' && k.meta && (MINTA_SOR.test(k.meta.title) || MINTA_SOR.test(k.meta.description)));
    for (const k of fo) {
      l.push({
        check: 'minta-gepi-felulet',
        severity: 'hiba',
        hol: { lap: '/', nyelv: k.nyelv },
        message: `A kezdőlap (${k.nyelv}) címe vagy leírása még a sablon minta-sora — a <head> és az llms.txt kezdőlap-sora ezt mondaná.`,
        javitas: { muvelet: SEO_MUVELET('/ (landing)', k.nyelv), uj: null },
      });
    }
    ellenoriz(
      'minta-gepi-felulet',
      'A gépi felületeken nincs sablon minta-sor',
      'A sablon minta-sora (`MINTA:`) nem tény: a nyilvános felületek kihagyják, ezért amíg a cég saját szövege nincs meg, az llms.txt, az MCP és a JSON-LD hallgat arról, amit a mező mondana.',
      be.mintaMezok !== undefined || be.kodMeta.some((k) => k.ut === '/'),
      l,
      { mintaMezo: mezok.length, mintaKezdolap: fo.length },
    );
  }

  /* 11. jsonld-ervenyes — `kereso-konzol` D9 ─────────────────────────────────────────────────── */
  {
    const nodes = be.jsonLd ?? [];
    const l: AiLelet[] = jsonLdEllenorizMind(nodes).map((x) => ({
      check: 'jsonld-ervenyes',
      severity: 'figyelmeztetes',
      hol: { hol: x.hol, tipus: x.tipus, mezo: x.mezo },
      message: `${x.tipus} (${x.hol}): ${x.uzenet}`,
      javitas: { muvelet: JSONLD_MUVELET(x.tipus), uj: null },
    }));
    ellenoriz(
      'jsonld-ervenyes',
      'A kiírt JSON-LD a schema.org és a Google szabályai szerint érvényes',
      'Egy hibás strukturált adat-csomópontot a Google kihagy a gazdag találatokból, és a gép félreérti a céget vagy a GYIK-et. A publikálást nem állítja meg, figyelmeztet.',
      be.jsonLd !== undefined,
      l,
      { csomopont: nodes.length, lelet: l.length },
    );
  }

  /* A KÉPLET — a referencia `audit.ts`-éé, a nem alkalmazhatókat a nevezőből is kivéve. */
  const alk = checks.filter((c) => c.applicable);
  const ossz = alk.reduce((s, c) => s + c.weight, 0);
  const vesztett = alk.filter((c) => !c.passed).reduce((s, c) => s + c.weight, 0);
  return { score: ossz === 0 ? 100 : Math.round((100 * (ossz - vesztett)) / ossz), checks, findings };
}
