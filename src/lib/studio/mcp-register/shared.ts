/**
 * What every Studio MCP tool registration shares: the AI-surface language, the tool catalogue lookups (`leirat`, `cim`),
 * the request dependencies and the writer-answer serialiser (`iroValasz`). Moved verbatim out of the transport route
 * (`mcp-per-feature-registration`); the declarations are unchanged.
 */
import type { createMcpHandler } from 'mcp-handler';
import { kontextus } from '@/lib/studio/mcp-kontextus';
import { katalogusIndex, studioToolTitle, studioTools } from '@/lib/studio/tool-katalogus';
import { aiSurfaceLanguage, resultLang } from '@/lib/studio/ai-surface-language';
import { readVoiceListak } from '@/lib/studio/voice-lista';
import { type CikkValasz, type IrasEredmeny } from '@/lib/studio/cikk-mentes';
import { iroKontextus } from '@/lib/studio/iro-kontextus';
import { contentStore } from '@/lib/content-store/server';
import { feltoltesEredet } from '@/lib/studio/upload-ticket';
import { routing } from '@/i18n/routing';
import { SITE_URL } from '@/lib/seo';

/** The `server` a registration function receives (the handler factory's callback parameter). */
export type McpToolServer = Parameters<Parameters<typeof createMcpHandler>[0]>[0];

/**
 * The site's AI-surface language (`studio-i18n-en` D6): the tool descriptions and the instructions follow it. Only this
 * route reads the setting; the catalogue takes it as an explicit parameter.
 */
const AI_NYELV = aiSurfaceLanguage();

/**
 * ⚠ Ha egy név nincs a katalógusban, ez DOB — nem ad `undefined` annotációt.
 *
 * Egy hiányzó annotáció-blokk némán menne ki a kliensnek, és a `check:mcp-leltar` csak a
 * következő futásnál venné észre. A modul-szintű dobás a REGISZTRÁCIÓ pillanatában áll meg,
 * tehát a hiba a fejlesztő képernyőjén jelenik meg, nem a kliensén.
 */
const KATALOGUS = katalogusIndex(studioTools(AI_NYELV));

function leirat(name: string) {
  const sor = KATALOGUS.get(name);
  if (sor === undefined) {
    throw new Error(
      `[studio/mcp] the tool ${JSON.stringify(name)} is not in the tool catalogue. ` +
        'Every registration needs a catalogue row — the ONE source of the classification is ' +
        '`tool-katalogus.ts`, and `check:mcp-leltar` measures it.',
    );
  }
  return sor;
}

/** A tool's title on the tool list and the permission card, in the AI-surface language (`studio-i18n-en` 6.2). */
function cim(name: string): string {
  leirat(name);
  return studioToolTitle(name, AI_NYELV);
}

/**
 * A CIKK-ÍRÓ FÜGGŐSÉGEK — tár + alany + napló, EGY helyen.
 *
 * ⚠ A tár a KÉRÉSENKÉNT feloldott példány (`contentStore()`), az alany és a napló pedig a
 * kérés-kontextusból. Külön-külön összeszedve minden kezelőben egy elfelejtett mező
 * csendben más naplót vagy más tárat adna.
 */
function cikkFuggosegek() {
  const { store, assets } = contentStore();
  const ctx = kontextus();
  return { store, assets, subject: ctx.subject, audit: ctx.audit };
}

/** `social-drafts`: the social post store's dependencies — the article writers' set plus the site URL and locales. */
function socialFuggosegek() {
  return { ...cikkFuggosegek(), siteUrl: SITE_URL, nyelvek: routing.locales };
}

/** A read-only tool's answer: plain JSON (the writers go through `iroValasz`, which adds the structural context). */
function olvasoJson(v: unknown) {
  return { content: [{ type: 'text' as const, text: JSON.stringify(v, null, 2) }] };
}

/** The Studio host the agent reached — the links in the answer point there (`upload-ticket.ts` `feltoltesEredet`). */
function keresEredet(extra: { http?: { req?: { headers?: Headers } } }): string {
  const fej = extra.http?.req?.headers;
  return feltoltesEredet(fej ? Object.fromEntries(fej.entries()) : undefined, SITE_URL);
}

/**
 * AZ ÍRÓ TOOLOK VÁLASZA — EGYETLEN helyen sorosítva.
 *
 * ⚠⚠ EZ A 5b.1 FOJTÓPONTJA. A belépő szerkezeti kontextusa itt csatolódik a válaszhoz,
 * tehát nem kezelőnként kell emlékezni rá. Egy második sorosítási hely azt adná, hogy az
 * ÚJ író tool válaszáról a kontextus lemarad — némán, mert a hívás sikeres marad.
 *
 * ⚠ A HIBA-ÁGON IS: az elutasítás is válasz, és az a hívó, aki elakadt, épp annyira
 * rászorul a szerkezeti képre, mint aki sikerrel írt.
 */
/** The Studio's origin of this MCP request (the Studio host, not the site's): `feltoltesEredet` on its headers. */
function studioEredet(extra: { http?: { req?: { headers?: Headers } } } | undefined): string {
  const fej = extra?.http?.req?.headers;
  return feltoltesEredet(fej ? Object.fromEntries(fej.entries()) : undefined, SITE_URL);
}

async function iroValasz(
  // ⚠ `site-structure-and-menu` 3.1: a MENÜ-író (`edit_menu`) is itt sorosít — a 5b.1 indoka (a
  // protokoll nem hordoz munkamenetet, a szerkezeti kép a VÁLASZON jár) a menü-írásra ugyanúgy áll.
  // A menü-eredménynek nincs cikk-dokumentuma: a kontextus a darabszámokat és a teljes kép toolját adja.
  // ⚠ `page-read-create` 5.1: a LAP-írók (`create_page`, `create_language_variant`, `create_page_template`)
  // ugyanitt — a `lap` a menüéhez hasonlóan dokumentum nélküli eredmény.
  // ⚠ `studio-images`: a KÉP-út írói (`create_image_upload`, `set_block_image`) ugyanitt, `kep` kulccsal.
  // ⚠ `sarokkartya` 4.3: a `set_page_corner_card` ugyanitt, `kartya` kulccsal.
  // ⚠ `design-upload` D2: a `create_design_upload` ugyanitt, `design` kulccsal.
  // ⚠ `first-run-in-desktop` 3.2: the `set_company_details` here too, under `ceg`.
  // ⚠ `design-import-complete` 2.4: the `set_site_frame_field` here too, under `keret`.
  valasz:
    | CikkValasz<IrasEredmeny>
    | { readonly menu: Record<string, unknown> }
    | { readonly lap: Record<string, unknown> }
    | { readonly kep: Record<string, unknown> }
    | { readonly kartya: Record<string, unknown> }
    | { readonly design: Record<string, unknown> }
    | { readonly ceg: Record<string, unknown> }
    | { readonly keret: Record<string, unknown> }
    // ⚠ `social-drafts` D6: the social post writers here too, under `social`.
    | { readonly social: Record<string, unknown> }
    // ⚠ `kereso-konzol` D5: the `set_search_console_verification` here too, under `kereso`.
    | { readonly kereso: Record<string, unknown> }
    // ⚠ `marka-keszlet` D3, D4: the brand kit writers here too, under `marka`.
    | { readonly marka: Record<string, unknown> }
    // ⚠ `port-integrations` D6: `set_integration` here too, under `integraciok`.
    | { readonly integraciok: Record<string, unknown> }
    // ⚠ `article-tags` D2: `studio_set_article_tags` here too, under `articleTags` (no block list: the body is untouched).
    | { readonly articleTags: Record<string, unknown> }
    // ⚠ `article-text-fields-tool`: `studio_set_article_fields` here too, under `articleFields`.
    | { readonly articleFields: Record<string, unknown> }
    // ⚠ self-install image slot: `add_article_image` here too, under `articleImage` (its own fresh block list travels in it).
    | { readonly articleImage: Record<string, unknown> }
    // ⚠ `r2-site-snapshot` 4.1: the snapshot writers here too, under `siteSnapshot`.
    | { readonly siteSnapshot: Record<string, unknown> }
    // ⚠ `skill-supplements` D3: `studio_set_skill_supplement` here too, under `skillSupplement`.
    | { readonly skillSupplement: Record<string, unknown> }
    // ⚠ `shared-studio-plugin` D9: `studio_add_rule_entry` here too, under `ruleEntry`.
    | { readonly ruleEntry: Record<string, unknown> }
    // ⚠ `studio-auto-connect` D4: `studio_set_auto_connect` here too, under `autoConnect`.
    | { readonly autoConnect: Record<string, unknown> }
    // ⚠ `studio-newsletter` D8: the newsletter writers here too, under `newsletter`.
    | { readonly newsletter: Record<string, unknown> },
  // the Studio's origin, so an article answer carries its view's whole address.
  studioOrigin?: string,
) {
  const { store } = contentStore();
  if ('menu' in valasz || 'lap' in valasz || 'kep' in valasz || 'kartya' in valasz || 'design' in valasz || 'ceg' in valasz || 'keret' in valasz || 'social' in valasz || 'kereso' in valasz || 'marka' in valasz || 'integraciok' in valasz || 'articleTags' in valasz || 'articleFields' in valasz || 'articleImage' in valasz || 'siteSnapshot' in valasz || 'skillSupplement' in valasz || 'ruleEntry' in valasz || 'autoConnect' in valasz || 'newsletter' in valasz) {
    const torzs =
      'newsletter' in valasz
        ? valasz.newsletter
        : 'autoConnect' in valasz
        ? valasz.autoConnect
        : 'ruleEntry' in valasz
        ? valasz.ruleEntry
        : 'skillSupplement' in valasz
        ? valasz.skillSupplement
        : 'siteSnapshot' in valasz
        ? valasz.siteSnapshot
        : 'articleTags' in valasz
        ? valasz.articleTags
        : 'articleFields' in valasz
        ? valasz.articleFields
        : 'articleImage' in valasz
        ? valasz.articleImage
        : 'menu' in valasz
        ? valasz.menu
        : 'lap' in valasz
          ? valasz.lap
          : 'kep' in valasz
            ? valasz.kep
            : 'kartya' in valasz
              ? valasz.kartya
              : 'ceg' in valasz
                ? valasz.ceg
                : 'keret' in valasz
                  ? valasz.keret
                  : 'social' in valasz
                    ? valasz.social
                    : 'kereso' in valasz
                      ? valasz.kereso
                      : 'marka' in valasz
                        ? valasz.marka
                        : 'integraciok' in valasz
                          ? valasz.integraciok
                          : valasz.design;
    return {
      content: [
        {
          type: 'text' as const,
          text: JSON.stringify(
            {
              ...torzs,
              kontextus: await iroKontextus(store, {
                hangnemOlvaso: readVoiceListak,
                lang: resultLang(AI_NYELV),
                // A menu write carries no article-writer sentences (`studio-pane-leftovers` SM-11).
                scope: 'menu' in valasz ? 'site' : 'article',
              }),
            },
            null,
            2,
          ),
        },
      ],
    };
  }

  /*
   * ⚠ A `doc` NEM MEGY KI. A szerkezeti kontextus előállításához kell (audit, állapot,
   * blokkszám), és pont ezért utazik idáig — de a törzs 12–34 ezer bájt, amit a hívó épp
   * az imént küldött el. Egy visszaküldött törzs kétszer fizettetné meg ugyanazt a
   * szöveget, és a KÖVETKEZŐ írását rontaná el vele.
   */
  const doc = valasz.ok ? valasz.doc : undefined;
  // ⚠ A `draft` és az `uzenet` KIMEGY (`article-lifecycle` D3): enélkül az agent azt hinné, hogy
  // az élő cikket írta, és a látogató már az új szöveget látja.
  const kifele = valasz.ok
    ? {
        ok: true as const,
        blocks: valasz.blocks,
        verzio: valasz.verzio,
        ...(valasz.draft ? { draft: true as const, uzenet: valasz.uzenet } : {}),
        // `shared-studio-plugin` D4: the article gate's warnings (list, field, count; never the matched text).
        ...(valasz.warnings && valasz.warnings.length > 0 ? { warnings: valasz.warnings } : {}),
      }
    : valasz;

  return {
    content: [
      {
        type: 'text' as const,
        text: JSON.stringify(
          {
            ...kifele,
            // ⚠ A szólista-olvasó FÜGGVÉNYKÉNT megy át, nem kész listaként: itt a lánc
            // VÉGÉN járunk, a tár-írás már megtörtént. L. `iro-kontextus.ts`.
            kontextus: await iroKontextus(store, { doc, hangnemOlvaso: readVoiceListak, lang: resultLang(AI_NYELV), ...(studioOrigin === undefined ? {} : { studioOrigin }) }),
          },
          null,
          2,
        ),
      },
    ],
  };
}

export { AI_NYELV, KATALOGUS, leirat, cim, cikkFuggosegek, socialFuggosegek, olvasoJson, keresEredet, studioEredet, iroValasz };
