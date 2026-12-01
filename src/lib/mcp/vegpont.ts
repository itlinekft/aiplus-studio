/**
 * A NYILVÁNOS MCP-VÉGPONT ÚTJA — EGY helyen — `studio-mcp-surface` 6.5, 6.7.
 *
 * ## ⚠⚠ MIÉRT MODUL, ÉS NEM KÉT SZÖVEGKONSTANS
 *
 * A 6.7 követelménye KÖLCSÖNÖS hivatkozás: az `llms.txt` megnevezi az MCP-végpontot, a
 * csatlakozó-lap pedig az `llms.txt`-t. Két felület hirdeti UGYANAZT az utat — és pont ez
 * az az alakzat, amiből a `siteMap.ts` fejléce szerint négy hónapon át élt egy néma
 * sodródás a projektben (a menü és a sitemap külön forrásból). Ha az út két helyen áll
 * szövegként, az egyik elírása nem bukik el sehol: mindkét felület magabiztosan hirdet, és
 * az egyikük rosszat.
 *
 * ## ⚠⚠ A ZÁRÓ PERJEL A KONSTANS RÉSZE, ÉS EZ MÉRÉS EREDMÉNYE
 *
 * A site `trailingSlash: true`. MÉRVE 2026-09-24, futó szerveren:
 *
 *     POST /api/mcp   → 308 Permanent Redirect, location: /api/mcp/
 *     POST /api/mcp/  → 200, event-stream, `initialize` eredménnyel
 *
 * A 308 a metódust ÉS a törzset megőrzi, tehát aki követi az átirányítást, annak működik —
 * körönként egy plusz oda-vissza áron. Aki POST-on nem követ, annak NEM. Egy MCP-kliens
 * konfigurációjában pedig nem látszik, hogy követ-e: a hiba a felhasználónál „nem
 * csatlakozik" alakban jelenik meg. Ezért a HIRDETETT alak a perjeles — a csupasz út
 * továbbra is válaszol, csak nem azt hirdetjük.
 *
 * Since `mcp-url-no-redirect` (2026-11-14) the slash-less path is no longer redirected: the proxy serves it through
 * the slashed route (`SLASHLESS_API_PATHS`, `src/lib/hoszt-csatolas.ts`). The advertised form stays the slashed one.
 *
 * ## ⚠ AMI SZÁNDÉKOSAN NINCS ITT: a `SITE_URL`
 *
 * A teljes URL-t a hívó fűzi össze (`${SITE_URL}${MCP_VEGPONT_UT}`), mert a `SITE_URL` a
 * `lib/seo.ts`-ben lakik, az pedig a `@/i18n/routing` aliast importálja — és MÉRVE (a
 * `publikus-adat.ts` fejléce ugyanezt rögzíti): a `node --test
 * --experimental-strip-types` az aliast nem oldja fel. Egy ilyen import után erre a
 * modulra SELFTESTET NEM LEHETNE ÍRNI, és a néma zöld pont ott állna elő, ahol a két
 * felület egyezését mérni kell. A sodródás-veszélyes rész amúgy is az ÚT, nem a hoszt.
 *
 * ⚠ Amit ez NEM old meg: a konstans nem kényszeríti ki, hogy a hirdető felületek TÉNYLEG
 * innen vegyék az utat. Azt a `publikus.test.ts` forrás-olvasó állítása és az
 * `mcp.spec.ts` (REQ-MCP-005) élő mérése tartja.
 */

/**
 * A nyilvános MCP-végpont útja, ZÁRÓ PERJELLEL. ⚠ A perjel nem kozmetika — l. a fejlécet.
 */
export const MCP_VEGPONT_UT = '/api/mcp/' as const;

/** A MÁSIK gépi felület — a csatlakozó-lap erre hivatkozik vissza (6.7). */
export const LLMS_TXT_UT = '/llms.txt' as const;

/**
 * A csatlakozó-lap kanonikus, locale nélküli útvonala (`siteMap.ts` csomópont).
 *
 * ⚠ A nyelvi előtagot és a záró perjelet az `urlFor()` teszi rá — ez itt a REGISZTRÁCIÓS
 * alak, nem a hirdethető URL.
 */
export const CSATLAKOZO_LAP_UT = '/mcp' as const;
