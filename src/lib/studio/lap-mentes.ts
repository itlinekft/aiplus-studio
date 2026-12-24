/**
 * A LAP MENTÉSE, KÖZZÉTÉTELE, ELVETÉSE ÉS ÁLLAPOTA — `studio-ui` 4.1, 4.2 · `page-draft-layer` D5.
 *
 * ══════════════════════════════════════════════════════════════════════════
 * KÉT TENGELY, ÖT MŰVELET
 * ══════════════════════════════════════════════════════════════════════════
 * DOKUMENTUM-VÁLTOZAT (a draft, `pages-draft/`):
 *   MENTÉS          `content.write`   — a DRAFTBA ír. A látogató nem látja.
 *   KÖZZÉTÉTEL      `content.publish` — draft → publikált, a draft megszűnik. Egy commit.
 *   ELVETÉS         `content.publish` — a draft törlése. ⚠ Munkát semmisít meg.
 * LAP-ÁLLAPOT (a `publishAt`, a PUBLIKÁLT dokumentumban):
 *   LÁTHATÓVÁ TÉTEL `content.publish` — a `publishAt` kikerül.
 *   VISSZAVONÁS     `content.publish` — `publishAt: null`. ⚠ A lap eltűnik a nyilvános oldalról.
 *
 * ⚠ A GÉP-ALANY SOHA NEM KAP `content.publish`-t (`studio-editor-identity`). Tehát az
 * ajtón át érkező mentés MEGY — és a draftba megy, tehát a látogatót nem éri el —, a
 * közzététel, az elvetés és az állapot-műveletek NEM. Nem azért, mert itt letiltjuk,
 * hanem mert a képesség-tábla az `origin`-hoz köti. Ez a modul csak KÉRDEZ.
 *
 * ══════════════════════════════════════════════════════════════════════════
 * ⚠ A HATÓKÖR-ZÁRÁS ITT IS LEFUT
 * ══════════════════════════════════════════════════════════════════════════
 * A mentés SAJÁT commit-pontot használ (a `lifecycle.ts` tervei a lap ÉLETCIKLUSÁRÓL
 * szólnak, nem a tartalmáról), ezért az `assertContentWriteScope` itt is meghívódik.
 * A fojtópont a FÜGGVÉNY, nem a hívási hely: a szabály az, hogy MINDEN tartalom-író út
 * áthalad rajta, és ezt a `check:authz` méri — nem a fegyelem.
 *
 * ══════════════════════════════════════════════════════════════════════════
 * ⚠ SOSEM DOB — nevesített válasz
 * ══════════════════════════════════════════════════════════════════════════
 * A hívó lehet szerver-akció mögül a felület, vagy az ajtón át egy agent. Egy felszálló
 * kivétel az elsőnek „valami elromlott", a másodiknak „eltört az oldal". Mindkettőnek a
 * nevesített kód a használható válasz.
 */
import type { AssetStore, ContentStore, ContentVersion, ContentWrite } from '../content-store/contract.ts';
import { ContentStoreConflictError } from '../content-store/contract.ts';
import { goLiveMessage, goLiveNote, scheduledMessage } from './golive-message.ts';
import { resolveCopy, type CopyLang, type CopyVars } from '../copy-resolver.ts';
import { eloBlokkTipusok, freshLiveProbe, liveTypeFinding, liveTypeRefusal, type LiveProbe } from './elo-tipusok.ts';
import { adatkezelesHiba, privacyLinkMissing } from './urlap-kapu.ts';
import { newsletterReadinessRefusal } from '../newsletter/gate.ts';
import { missingHeaderFields, requiredHeaderRefusal } from '../blocks/required-header.ts';
import { pagePlaceholderFields, placeholderRefusal } from './placeholder-gate.ts';
import { guidanceRefusal, newGuidanceFindings } from './guidance-gate.ts';
import { berloIranymutatasTabla } from '../tartalmi-iranymutatas-berlo.ts';
import type { IranymutatasTabla } from '../tartalmi-iranymutatas.ts';
import {
  isPublished,
  seoHianyLathatohoz,
  seoHianyUzenet,
  type MenuKivetelIndok,
  type PageDocument,
} from '../blocks/block-model.ts';
import { PAGES_PREFIX, documentKey, draftDocumentKey, publicPathOf } from '../blocks/document-key.ts';
import { jsonLdEllenorizMind } from '../jsonld-ellenor.ts';
import { faqDokumentumbol } from '../jsonld-tiszta.ts';
import { validateStoredDocument } from '../blocks/read.ts';
import { linkHibaMondat, linkekItelete } from './link-mentes.ts';
import { embedItelet } from './embed-mentes.ts';
import { routing, type Locale } from '../../i18n/routing.ts';
import { PageOpError, confirm, existingLocales, planArchive, planPublish, planWithdraw } from '../pages/lifecycle.ts';
import { noticeAfterWrite } from './schedule-notice.ts';
import { ScheduleTimeError, formatScheduleTime, normaliseScheduleTime } from '../pages/schedule-time.ts';
import { assertContentWriteScope } from './content-scope.ts';
import { applyActorTrace } from './actor-trace.ts';
import { storeErrorSentence } from './store-error.ts';
import {
  MissingCapabilityError,
  UnconfirmedDestructiveError,
  requireCapability,
  requireConfirmedDestructive,
} from './authz.ts';
import { withAudit, type AuditContext } from './audit/index.ts';
import type { Subject } from './types.ts';
import type { AjtoHiba, AjtoHibaKod, AjtoValasz } from './ajto.ts';
import { igazitNyelvet, szerkezetiElteresek } from './nyelvi-igazitas.ts';
import { diffPage, type DiffSor } from './lap-diff.ts';
import { MenuHelyKellHiba, assertElhelyezve, elerhetosegUtoirat } from './elerhetoseg.ts';
import { kepekOre } from './kep-or.ts';
import { kepSlotok, type KepSlot } from './lap-kep.ts';
import { berloKepMintak, berloTipusCimkek } from '../blocks/berlo-tipusok.ts';
import { KNOWN_TYPES } from '../blocks/registry.ts';
import { ujSzovegHibak, type LapTalalat } from '../copy-rules/engine.ts';
import { tombKulcsHibaUzenet, tombKulcsMeres } from './tomb-kulcsok.ts';
import { parsePageDocument } from '../blocks/parse-page.ts';
import { mapLegacyTenantNames } from '../blocks/tenant-names.ts';

export type MentesFuggosegek = {
  store: ContentStore;
  subject: Subject;
  audit: AuditContext;
  /**
   * The language of the result's sentences (`studio-i18n-en` D3): the Studio action passes the editor's UI language;
   * absent, Hungarian (the door's agent path, the operator CLI, the tests — the AI-surface language of these results
   * is a declared stage-2 gap).
   */
  lang?: CopyLang;
  /** A bináris tár — a mentés kép-őre (`studio-images` D9) ezen nézi, hogy a kép létezik-e. */
  assets?: AssetStore;
  /**
   * `kereso-konzol` D9: the site-wide JSON-LD nodes every page carries (the company node, WebSite), built by the
   * Studio actions from the published company view. Absent: only the published pages' FAQPage is checked.
   */
  jsonLdKornyezet?: () => Promise<readonly { readonly hol: string; readonly node: unknown }[]>;
  /** `link-target-edit` D3: the site's own hosts (`sajatHostok()`); absent, the own-domain warning does not fire. */
  sajatHostok?: readonly string[];
  /**
   * `live-block-types` D3: the probe seat of the live-type gate, so one plan asks the live build once per distinct
   * type set. The plan entry points fill it for their own call; a test sets it to inject a stubbed `fetch`. Absent,
   * each publish builder asks on its own through the global `fetch`.
   */
  liveProbe?: LiveProbe;
};

/**
 * `nyelvek` — az EGY commitban írt dokumentumok nyelvei: a mentett, plusz amit a szerkezet-
 * igazítás hozott (`studio-editor-fields` D7).
 */
/**
 * THE REFUSALS THE PERSON MAY OVERRIDE (`publish-override`): a fill-in placeholder and a contact form without a
 * privacy link. Every other publish gate would stop the next rollout or break the live page, so it is never listed.
 */
export const OVERRIDABLE_GATES = ['placeholder', 'privacy'] as const;
export type OverridableGate = (typeof OVERRIDABLE_GATES)[number];

/** A closed override list from an untrusted value (a server action argument); anything else is dropped. */
export function overrideList(v: unknown): OverridableGate[] {
  if (!Array.isArray(v)) return [];
  return OVERRIDABLE_GATES.filter((g) => v.includes(g));
}

export type MentesValasz = AjtoValasz<{
  uzenet?: string;
  verzio?: string;
  nyelvek?: string[];
  /** `true`: a mentés a DRAFTBA ment, a publikált lap változatlan (`page-draft-layer` 2.1). */
  draft?: boolean;
  /** `kereso-konzol` D9: the structured-data findings after a publish — a warning, the publish already happened. */
  jsonLdFigyelmeztetesek?: string[];
  /** `link-target-edit` D5: the changed links that were saved with a warning (a hidden target, a redirect …). */
  linkFigyelmeztetes?: { mezo: string; ertek: string; ok: string; uzenet: string }[];
  /** `map-embed` D2: the `embed` fields whose pasted snippet was stored as its canonical map address. */
  embedNormalizalva?: { mezo: string }[];
  /** `golive-waits-for-draft`: a schedule waits, and it shows the published version, not this draft. */
  scheduleNotice?: string;
}> | (AjtoHiba & { overridable: OverridableGate });

const PUBLIKALT_LAP = new RegExp(`^${PAGES_PREFIX}(.+)\\.([a-z]{2})\\.json$`);

/**
 * THE STRUCTURED-DATA WARNING after a publish — `kereso-konzol` D9. The site-wide nodes plus the FAQPage of each page
 * document the commit wrote. Never blocks and never throws (principle 2: it only costs availability): a fault in the
 * check itself is logged and the publish answer stays as it is.
 */
export async function jsonLdFigyelmeztetes(
  f: Pick<MentesFuggosegek, 'jsonLdKornyezet'>,
  irasok: readonly ContentWrite[],
  lang?: CopyLang,
): Promise<{ readonly mondat: string; readonly leletek: string[] } | null> {
  try {
    const nodes: { hol: string; node: unknown }[] = [...(f.jsonLdKornyezet ? await f.jsonLdKornyezet() : [])];
    for (const i of irasok) {
      const m = i.op === 'put' ? PUBLIKALT_LAP.exec(i.path) : null;
      if (!m || i.op !== 'put') continue;
      const faq = faqDokumentumbol(dekod(i.bytes));
      if (faq !== null) nodes.push({ hol: `${publicPathOf(m[1]!.replaceAll('__', '/'))} (${m[2]})`, node: faq });
    }
    const l = jsonLdEllenorizMind(nodes);
    if (l.length === 0) return null;
    console.warn(`[lap-mentes] WARNING jsonld: ${l.length} lelet ${nodes.length} csomóponton — a publikálás megtörtént`);
    return {
      mondat: resolveCopy('studio.save.jsonLdWarning', { szam: l.length }, lang),
      leletek: l.map((x) => `${x.tipus} (${x.hol}) ${x.mezo}: ${x.uzenet}`),
    };
  } catch (err) {
    console.warn(`[lap-mentes] WARNING jsonld-ellenőrzés nem futott (${err instanceof Error ? err.name : 'hiba'}) — a publikálás megtörtént`);
    return null;
  }
}

/**
 * The sentence after a publish when a visible page keeps an empty image slot (the theme's placeholder shows).
 * `studio-i18n-en` D3: the catalogue key; the sentence is `studio.save.emptyImageWarning`, resolved in the caller's
 * language (the Hungarian text is pinned byte for byte by `ures-kep-figyelmeztetes.test.ts`).
 */
export const URES_KEP_MONDAT_KULCS = 'studio.save.emptyImageWarning';

/**
 * THE EMPTY-IMAGE WARNING after a publish (owner's Cowork take 2, 2026-11-10: the new page's hero slot was
 * empty and its striped placeholder showed live). A warning, never a refusal: a theme may hide an empty slot, and the
 * agent may publish after the editor's yes. Only visible documents count. Never throws (principle 2).
 */
export function uresKepFigyelmeztetes(
  irasok: readonly ContentWrite[],
  lang?: CopyLang,
): { readonly mondat: string; readonly slotok: string[] } | null {
  try {
    return uresKepFigyelmeztetesDokbol(
      irasok.flatMap((i) => (i.op === 'put' && PUBLIKALT_LAP.test(i.path) ? [dekod(i.bytes)] : [])),
      lang,
    );
  } catch (err) {
    console.warn(`[lap-mentes] WARNING empty-image check did not run (${err instanceof Error ? err.name : 'error'}) — published anyway`);
    return null;
  }
}

/**
 * The theme's image patterns the empty-slot warning counts. A theme row on a CORE type (the base theme's
 * `landing-contact`) adds an optional slot whose renderer draws nothing while it is empty, so no placeholder can show
 * there and it never warns; a row on the tenant's own type keeps warning.
 */
export function warnedImagePatterns(
  patterns: Readonly<Record<string, readonly string[]>> = berloKepMintak(),
): Readonly<Record<string, readonly string[]>> {
  const core = new Set<string>(KNOWN_TYPES);
  return Object.fromEntries(Object.entries(patterns).filter(([type]) => !core.has(type)));
}

/**
 * An empty picture slot named in words (`live-block-types` D7, keys `studio.save.slot.*`): the block's own heading,
 * else the type's Studio label (the catalogue's for a core type, the declared one for a tenant type), and for a slot
 * inside a list the card's number. Never an internal path.
 */
function slotInWords(doc: PageDocument, slot: KepSlot, lang?: CopyLang): string {
  const props = doc.blocks.find((b) => b.id === slot.blokkId)?.props as Record<string, unknown> | undefined;
  const heading = typeof props?.title === 'string' ? props.title.trim() : '';
  const typeLabel = (KNOWN_TYPES as readonly string[]).includes(slot.blokkTipus)
    ? resolveCopy(`studio.blockType.${slot.blokkTipus}`, {}, lang)
    : (berloTipusCimkek()[slot.blokkTipus] ?? slot.blokkTipus);
  const nev = heading !== '' ? heading : typeLabel;
  const index = slot.mezoUt.split('/').find((r) => /^\d+$/.test(r));
  return index === undefined
    ? resolveCopy('studio.save.slot.block', { nev }, lang)
    : resolveCopy('studio.save.slot.item', { nev, n: Number(index) + 1 }, lang);
}

/**
 * The kit's block types (`scripts/design/kit/kit.json`; the test pins the two lists together). Every kit picture goes
 * through `KitImage`, which draws NOTHING for a slot with no picture and no `alt` text: no placeholder can show there.
 */
export const KIT_BLOCK_TYPES: ReadonlySet<string> = new Set(
  ['hero', 'cards', 'steps', 'stats', 'faq', 'callout', 'quotes', 'gallery', 'text', 'image', 'table']
    .map((t) => `tenant-${t}`),
);

/** True for an empty kit slot the renderer leaves out: the object holding `kep` has no `alt`. */
function drawsNothing(props: unknown, slotPath: string): boolean {
  let owner: unknown = props;
  for (const part of slotPath.split('/').slice(0, -1)) owner = (owner as Record<string, unknown> | undefined)?.[part];
  const alt = (owner as { alt?: unknown } | undefined)?.alt;
  return typeof alt !== 'string' || alt === '';
}

/** The same check over the published documents themselves (the page go-live path writes through a plan). */
export function uresKepFigyelmeztetesDokbol(
  docs: readonly PageDocument[],
  lang?: CopyLang,
): { readonly mondat: string; readonly slotok: string[] } | null {
  try {
    // path → the words that name the slot (`live-block-types` D7); the log and `slotok` keep the paths
    const slotok = new Map<string, string>();
    for (const doc of docs) {
      if (!isPublished(doc)) continue;
      for (const s of kepSlotok(doc, warnedImagePatterns())) {
        if (s.van || slotok.has(s.ut)) continue;
        if (KIT_BLOCK_TYPES.has(s.blokkTipus) && drawsNothing(doc.blocks.find((b) => b.id === s.blokkId)?.props, s.mezoUt)) continue;
        slotok.set(s.ut, slotInWords(doc, s, lang));
      }
    }
    if (slotok.size === 0) return null;
    const lista = [...slotok.keys()];
    const szavak = [...new Set(slotok.values())];
    console.warn(`[lap-mentes] WARNING empty image slot(s) on a visible page: ${lista.length} (${lista.slice(0, 8).join(', ')}) — published anyway`);
    const mondat =
      `${resolveCopy(URES_KEP_MONDAT_KULCS, {}, lang)}${resolveCopy('studio.save.emptyImageSlots', { helyek: szavak.slice(0, 8).join(', ') }, lang)}` +
      `${szavak.length > 8 ? resolveCopy('studio.save.emptyImageMore', { szam: szavak.length - 8 }, lang) : ''}.`;
    return { mondat, slotok: lista };
  } catch (err) {
    console.warn(`[lap-mentes] WARNING empty-image check did not run (${err instanceof Error ? err.name : 'error'}) — published anyway`);
    return null;
  }
}

/** The empty-image sentence for a page that just went live, read back from the store; never throws (principle 2). */
async function uresKepUtoirat(store: ContentStore, page: string, locales: readonly string[], lang?: CopyLang): Promise<string> {
  try {
    const docs = (await Promise.all(locales.map((l) => olvasPublikalt(store, page, l)))).filter((d): d is PageDocument => d !== null);
    return uresKepFigyelmeztetesDokbol(docs, lang)?.mondat ?? '';
  } catch (err) {
    console.warn(`[lap-mentes] WARNING empty-image check did not run after go-live of ${page} (${err instanceof Error ? err.name : 'error'})`);
    return '';
  }
}

/** A PUBLIKÁLT dokumentum kulcsa — a közös képzőből (`document-key.ts`, D1). */
export const lapKulcs = documentKey;
/** A DRAFT kulcsa. */
export const draftKulcs = draftDocumentKey;

const dekod = (bytes: Uint8Array) => parsePageDocument(bytes);
const bajtok = (d: PageDocument) => new TextEncoder().encode(`${JSON.stringify(d, null, 2)}\n`);

/** A publikált FÁJL (`publishAt`-szűrés nélkül). */
export async function olvasPublikalt(store: ContentStore, path: string, locale: string): Promise<PageDocument | null> {
  const d = await store.read(lapKulcs(path, locale));
  return d === null ? null : dekod(d.bytes);
}

/** A draft, ha van. */
async function olvasDraft(store: ContentStore, path: string, locale: string): Promise<PageDocument | null> {
  const d = await store.read(draftKulcs(path, locale));
  return d === null ? null : dekod(d.bytes);
}

/**
 * DRAFT-FIRST olvasás az írás alapjához (`page-draft-layer` D3). ⚠ Ha az írás a draftba megy, az
 * olvasás pedig a publikáltból, minden második mentés némán eldobja az elsőt.
 */
export async function olvasSzerkesztoi(store: ContentStore, path: string, locale: string): Promise<PageDocument | null> {
  return (await olvasDraft(store, path, locale)) ?? (await olvasPublikalt(store, path, locale));
}

/** `door-reload-after-conflict` D1: the editor document (the draft, else the published page) and where it came from. */
export async function olvasSzerkesztoiForrassal(
  store: ContentStore,
  path: string,
  locale: string,
): Promise<{ readonly lap: PageDocument; readonly forras: 'draft' | 'published' } | null> {
  const d = await olvasDraft(store, path, locale);
  if (d) return { lap: d, forras: 'draft' };
  const p = await olvasPublikalt(store, path, locale);
  return p ? { lap: p, forras: 'published' } : null;
}

const hiba = (kod: AjtoHibaKod, uzenet: string): MentesValasz => ({
  ok: false,
  hiba: kod,
  uzenet,
});

/**
 * A közös hiba-fordítás. Egy helyen, mert a három művelet UGYANAZOKBA a falakba ütközik,
 * és háromféle megfogalmazás a hívónak háromféle hibának látszana.
 */
export function valaszHibabol(err: unknown, lang?: CopyLang): MentesValasz {
  if (err instanceof MissingCapabilityError) {
    return hiba('nincs_jogosultsag', err.message);
  }
  // ⚠ NEM `nincs_jogosultsag`: a hívó következő lépése TERV, nem más alany. A
  // `nincs_jogosultsag` arra tanítaná az agentet, hogy adja fel.
  // `scheduled-publish` D2: a refused time carries its own code; the sentence comes from the catalogue.
  if (err instanceof ScheduleTimeError) {
    return hiba(err.code, resolveCopy(`studio.schedule.${err.code}`, null, lang));
  }
  if (err instanceof UnconfirmedDestructiveError) {
    return hiba('nem_tamogatott', err.message);
  }
  // `publish-menu-placement` D3: a kapu nevesített kódja — a hívó következő lépése a HELY
  // választása, nem az újrapróbálás.
  if (err instanceof MenuHelyKellHiba) {
    return hiba('menu_hely_kell', err.message);
  }
  if (err instanceof ContentStoreConflictError) {
    return hiba(
      'konfliktus',
      resolveCopy('studio.save.conflict', { utak: err.contendedPaths.join(', ') }, lang),
    );
  }
  // A named refusal of a planner: the person reads its sentence, without the log's `[page]` prefix.
  if (err instanceof PageOpError) {
    return hiba('nem_tamogatott', err.message.replace(/^\[page\] /, ''));
  }
  return hiba('mentes_sikertelen', storeErrorSentence(err, lang) ?? (err instanceof Error ? err.message : String(err)));
}

/**
 * A lap TARTALMÁNAK mentése.
 *
 * ⚠ A `expectedVersion` a HÍVÓTÓL jön, és ez szándékos: az a tár-fej, amiből a
 * szerkesztő dolgozott. Ha itt olvasnánk ki frissen, minden mentés vakon felülírná a
 * közben történt idegen módosítást — a CAS pont attól véd.
 */
export async function mentLapot(
  f: MentesFuggosegek,
  input: {
    lap: PageDocument;
    locale: Locale;
    expectedVersion: ContentVersion;
    /**
     * `page-version-history` D4: the draft is an earlier version restored from this commit. Only the audit action
     * (`lap.valtozat`, not the archive restore's `lap.visszaallitas`) and the message differ; every save check runs.
     */
    forras?: { oid: string };
  },
): Promise<MentesValasz> {
  // A write input is mapped before any check (`english-public-names` D4): an older skill text may still say `berlo-…`.
  input = { ...input, lap: mapLegacyTenantNames(input.lap) };
  const kulcs = draftKulcs(input.lap.path, input.locale);
  try {
    requireCapability(f.subject, 'content.write');

    return await withAudit(
      f.subject,
      { action: input.forras ? 'lap.valtozat' : 'lap.mentes', resource: kulcs },
      f.audit,
      async () => {
        // ⚠ A SZERZŐ-NYOM a mentéssel EGYÜTT íródik. Külön írásként egy bukott második
        // commit olyan dokumentumot hagyna, aminek a tartalma új, a nyoma régi.
        const nyom = applyActorTrace(
          { createdBy: input.lap.createdBy, updatedBy: input.lap.updatedBy },
          f.subject,
        );
        // ⚠ A MENÜ-KIVÉTEL nem tartalom (`publish-menu-placement` D2): a mentés a meglévőt
        // MEGŐRZI (egy kivétel nélkül küldött dokumentum nem törli), a változtatását ELUTASÍTJA.
        const tarolt = await olvasSzerkesztoi(f.store, input.lap.path, input.locale);
        const meglevo = tarolt?.menuKivetel;
        if (input.lap.menuKivetel !== undefined && JSON.stringify(input.lap.menuKivetel) !== JSON.stringify(meglevo)) {
          return hiba('rossz_argumentum', resolveCopy('studio.save.menuKivetelReadOnly', {}, f.lang));
        }
        const { menuKivetel: _kuldott, ...tartalom } = input.lap;
        let dokumentum: PageDocument = { ...tartalom, ...(meglevo !== undefined ? { menuKivetel: meglevo } : {}), ...nyom };
        // ⚠ A draft UGYANAZON a validáción megy át, mint az olvasás — egy érvénytelen draft
        // kiírva a Studiót törné el (a draft-first olvasó dobna rá). Dob → `mentes_sikertelen`.
        validateStoredDocument(dokumentum, input.lap.path, input.locale);
        // ⚠ `studio-images` D9: a kép-mező CSAK létező, saját címre mutathat, alt-tal — minden felületről.
        const kepHiba = await kepekOre(dokumentum, f.assets, f.lang);
        if (kepHiba !== null) return hiba('mentes_sikertelen', kepHiba);
        // `link-target-edit` D2: every changed `href` is judged (form, then target); a version restore only warns.
        const linkek = await linkekItelete({ store: f.store, assets: f.assets ?? null }, dokumentum, tarolt, {
          locale: input.locale,
          nyelvek: routing.locales,
          alapNyelv: routing.defaultLocale,
          visszaallitas: input.forras !== undefined,
          lang: f.lang,
          sajatHostok: f.sajatHostok ?? [],
        });
        if (linkek.hibak.length > 0) return hiba('link_ervenytelen', linkHibaMondat(linkek.hibak[0], f.lang));
        // `map-embed` D2: every `embed` field is reduced to an allow-listed map address, or the save is refused.
        // A version restore never refuses (as links only warn there, D2): an old value the table now refuses is kept, and the
        // loader renders nothing for it (fail closed, D3).
        const embedek = embedItelet(dokumentum);
        if (embedek.hibak.length > 0 && input.forras === undefined) {
          const e = embedek.hibak[0];
          console.warn(`[lap-mentes] WARNING embed_ervenytelen lap=${input.lap.path} locale=${input.locale} block=${e.blockId} reason=${e.reason}`);
          return hiba(
            'embed_ervenytelen',
            resolveCopy('studio.save.embedRefused', { mezo: `${e.blockId}/${e.mezo}`, miert: resolveCopy(`studio.save.embed.${e.reason}`, {}, f.lang) }, f.lang),
          );
        }
        if (embedek.hibak.length > 0) console.warn(`[lap-mentes] WARNING embed kept on restore lap=${input.lap.path} locale=${input.locale} count=${embedek.hibak.length}`);
        dokumentum = embedek.lap;
        // A többi nyelv: DRAFT-FIRST (D3) — az igazítás és a paritás a draft-halmazon belül értendő.
        const olvas = (locale: string) => olvasSzerkesztoi(f.store, input.lap.path, locale);

        const irasok = [{ op: 'put' as const, path: kulcs, bytes: bajtok(dokumentum) }];
        const igazitott: string[] = [];

        if (input.locale === routing.defaultLocale) {
          /*
           * ⚠ A TÖBBI NYELV IGAZÍTÁSA, UGYANABBAN A COMMITBAN (D7). A külön commit
           * köztes állapotot hagyna: a `hu` már új szerkezetű, az `en` még régi — és
           * ha a második commit bukik, a drift MARAD. A CAS a teljes kötegre áll.
           */
          for (const masikNyelv of routing.locales) {
            if (masikNyelv === routing.defaultLocale) continue;
            const masik = await olvas(masikNyelv);
            // A HIÁNY nem szétcsúszás: a nyelvi változat még nem készült el.
            if (masik === null) continue;
            const uj = igazitNyelvet(dokumentum, masik);
            if (JSON.stringify(uj) === JSON.stringify(masik)) continue;
            irasok.push({
              op: 'put',
              path: draftKulcs(input.lap.path, masikNyelv),
              bytes: bajtok({ ...uj, ...applyActorTrace({ createdBy: uj.createdBy, updatedBy: uj.updatedBy }, f.subject) }),
            });
            igazitott.push(masikNyelv);
          }
        } else {
          /*
           * ⚠ A ZÁR SZERVEROLDALI PÁRJA (D6). A felület tiltása nem védelem: egy közvetlen
           * hívás vagy egy régi kliens más szerkezetet küldhetne. A mérés UGYANAZ, mint a
           * kapué (`szerkezetiElteresek`).
           */
          const alap = await olvas(routing.defaultLocale);
          const elteres = alap === null ? [] : szerkezetiElteresek(alap, dokumentum);
          if (elteres.length > 0) {
            const e = elteres[0];
            return hiba(
              'szerkezet_zarolva',
              resolveCopy('studio.save.structureLocked', { nyelv: input.locale, hol: `${e.szint}${e.ut ? `: ${e.ut}` : ''}`, alap: routing.defaultLocale }, f.lang),
            );
          }
        }

        assertContentWriteScope(irasok.map((i) => i.path));

        const verzio = await f.store.commit(irasok, {
          message:
            (input.forras
              ? `studio: ${input.lap.path} (${input.locale}) korábbi változat ${input.forras.oid.slice(0, 7)} a draftba`
              : `studio: ${input.lap.path} (${input.locale}) mentve a draftba`) +
            (igazitott.length > 0 ? `; szerkezet igazítva: ${igazitott.join(', ')}` : ''),
          expectedVersion: input.expectedVersion,
        });

        const notice = await noticeAfterWrite(
          async () => (await Promise.all(routing.locales.map((l) => olvasPublikalt(f.store, input.lap.path, l)))).map((d) => d?.publishAt),
          f.lang,
        );

        return {
          ok: true as const,
          ...(notice === '' ? {} : { scheduleNotice: notice }),
          uzenet:
            (igazitott.length > 0
              ? resolveCopy('studio.save.savedToDraftAligned', { nyelvek: igazitott.join(', ') }, f.lang)
              : resolveCopy('studio.save.savedToDraft', {}, f.lang)) +
            // ⚠ Az ajtó 1.6.0 óta a publikálás NEM csak emberi gomb: a `kozzetetel()` kétfázisú
            // ajtó-művelet. A régi mondat („a publikálás emberi lépés") az agentet félrevitte — a
            // szimulált Cowork-agent 2026-09-27 éjjel ellentmondásként jelezte a skillekkel szemben.
            resolveCopy('studio.save.publishedUntouched', {}, f.lang) +
            linkek.figyelmeztetesek.map((l) => ` ${resolveCopy('studio.save.linkWarning', { mezo: `${l.blockId}/${l.mezo}`, ertek: l.ertek, miert: l.uzenet }, f.lang)}`).join('') +
            (embedek.normalizalva.length > 0 ? resolveCopy('studio.save.embedNormalized', { mezok: embedek.normalizalva.join(', ') }, f.lang) : '') +
            (notice === '' ? '' : ` ${notice}`),
          ...(linkek.figyelmeztetesek.length > 0
            ? { linkFigyelmeztetes: linkek.figyelmeztetesek.map((l) => ({ mezo: `${l.blockId}/${l.mezo}`, ertek: l.ertek, ok: l.ok, uzenet: l.uzenet })) }
            : {}),
          ...(embedek.normalizalva.length > 0 ? { embedNormalizalva: embedek.normalizalva.map((mezo) => ({ mezo })) } : {}),
          verzio: verzio.oid,
          nyelvek: [input.locale, ...igazitott],
          draft: true,
        };
      },
    );
  } catch (err) {
    return valaszHibabol(err, f.lang);
  }
}

/**
 * Láthatóvá tétel és visszavonás — a `lifecycle.ts` tervein át. A lap-állapot tengelye: a
 * PUBLIKÁLT dokumentumot írja, a draftot nem (`page-draft-layer` 2.4).
 *
 * ⚠ Ezek NEM a tartalmat írják, hanem a lap állapotát, és a terv-készítés a
 * `menu-and-page-lifecycle` dolga. A `confirm()` maga is meghívja a hatókör-zárást.
 */
async function allapotMuvelet(
  f: MentesFuggosegek,
  input: { page: string; locales?: readonly Locale[]; tervAzonosito?: string; idopont?: string },
  fajta: 'publish' | 'withdraw',
): Promise<MentesValasz> {
  try {
    requireCapability(f.subject, 'content.publish');
    // `scheduled-publish` D2: checked again at apply time — a plan confirmed after its time is refused, not applied.
    const at = input.idopont === undefined || fajta !== 'publish' ? undefined : normaliseScheduleTime(input.idopont);
    // ⚠ A GÉP-ALANY ITT AKAD EL — `studio-destructive-ops` D1 óta NEM a képesség-táblán,
    // hanem ITT: terv és megerősítés nélkül a destruktív út nem nyílik meg neki.
    requireConfirmedDestructive(f.subject, fajta === 'publish' ? 'lap.lathatova' : 'lap.visszavonas', input.tervAzonosito);

    return await withAudit(
      f.subject,
      {
        action: fajta === 'publish' ? 'lap.lathatova' : 'lap.visszavonas',
        resource: input.page,
        tervAzonosito: input.tervAzonosito,
        ...(at === undefined ? {} : { scheduledFor: at }),
      },
      f.audit,
      async () => {
        // ⚠ A MENÜ-KAPU (`publish-menu-placement` D3) — a terv ELŐTT: elhelyezetlen lap nem élesedik.
        if (fajta === 'publish') await assertElhelyezve(f.store, [input.page]);
        const terv =
          fajta === 'publish'
            ? await planPublish(f.store, input.page, input.locales, at, f.lang, f.liveProbe)
            : await planWithdraw(f.store, input.page, input.locales);
        const verzio = await confirm(f.store, terv);
        // ⚠ A SZERKESZTŐNEK MONDAT JÁR, nem a commit-üzenet (éjszakai E2E, 2026-09-27: a sáv
        // „studio: lap KÖZZÉTÉVE — …"-t írt ki, a régi, félrevezető szóval). A `terv.message` a
        // tár története marad.
        const nyelvek = terv.locales.join(', ');
        const uzenet =
          fajta === 'publish' && at !== undefined
            ? (await scheduledMessage(f.store, 'studio.save.scheduledDone', { nyelvek, ido: formatScheduleTime(at, f.lang === 'en' ? 'en' : 'hu') }, f.lang)) +
              (await uresKepUtoirat(f.store, input.page, terv.locales, f.lang))
            : fajta === 'publish'
            ? (await goLiveMessage(f.store, 'studio.save.goliveDone', { nyelvek }, f.lang)) +
              // `reachability-notice` 3.1: az emberi gomb tervet nem mutat — a figyelmeztetés itt szól.
              (await elerhetosegUtoirat(f.store, { tipus: 'lap', ut: input.page })) +
              (await uresKepUtoirat(f.store, input.page, terv.locales, f.lang))
            : resolveCopy('studio.save.hiddenDone', { nyelvek }, f.lang);
        return { ok: true as const, uzenet, verzio: verzio.oid };
      },
    );
  } catch (err) {
    return valaszHibabol(err, f.lang);
  }
}

/**
 * LÁTHATÓVÁ TÉTEL — a `publishAt` kikerül a PUBLIKÁLT dokumentumból. A draftot nem érinti
 * (`page-draft-layer` D5; a korábbi neve `kozzeteszLapot` volt — a „Közzététel" ma a draft
 * előléptetése).
 */
export const lathatovaTeszLapot = (
  f: MentesFuggosegek,
  /** `idopont`: `scheduled-publish` — an ISO time with a zone; the page goes live then instead of now. */
  input: { page: string; locales?: readonly Locale[]; tervAzonosito?: string; idopont?: string },
): Promise<MentesValasz> => allapotMuvelet(f, input, 'publish');

/**
 * ⚠ A ROMBOLÓ MŰVELET. A felület ezt KÜLÖN megerősítéshez köti, és a megerősítés
 * kimondja, mi vész el — de a megerősítés a FELÜLETÉ, nem ezé a modulé: egy agent az
 * ajtón át amúgy sem jut el idáig (nincs `content.publish`-e).
 */
export const visszavonLapot = (
  f: MentesFuggosegek,
  input: { page: string; locales?: readonly Locale[]; tervAzonosito?: string },
): Promise<MentesValasz> => allapotMuvelet(f, input, 'withdraw');

// ══════════════════════════════════════════════════════════════════════════
// A DRAFT-MŰVELETEK — `page-draft-layer` D5, D6
// ══════════════════════════════════════════════════════════════════════════

/** A lap draftjainak nyelvei, a megadott nyelvekre szűkítve. */
async function draftNyelvek(store: ContentStore, page: string, locales?: readonly Locale[]): Promise<Locale[]> {
  const ki: Locale[] = [];
  for (const l of locales ?? routing.locales) {
    if ((await store.read(draftKulcs(page, l))) !== null) ki.push(l);
  }
  return ki;
}

export type ValtozasValasz = AjtoValasz<{ sorok: DiffSor[] }>;

/**
 * A VÁLTOZÁSLISTA a Közzététel dialógusához (D7): minden draftos nyelvre a `diffPage`.
 * Olvasás, `content.read` elég — de a dialógus CSAK ezzel a listával nyílhat meg.
 */
export async function lapValtozasai(
  f: Pick<MentesFuggosegek, 'store' | 'lang'>,
  input: { page: string; locales?: readonly Locale[] },
): Promise<ValtozasValasz> {
  try {
    const sorok: DiffSor[] = [];
    for (const l of await draftNyelvek(f.store, input.page, input.locales)) {
      const draft = (await olvasDraft(f.store, input.page, l))!;
      sorok.push(...diffPage(await olvasPublikalt(f.store, input.page, l), draft, l));
    }
    return { ok: true, sorok };
  } catch (err) {
    return { ok: false, hiba: 'mentes_sikertelen', uzenet: storeErrorSentence(err, f.lang) ?? (err instanceof Error ? err.message : String(err)) };
  }
}

const lapHiba = (hiba: AjtoHibaKod, uzenet: string): LapIrasok => ({ ok: false, hiba, uzenet });
/** A refusal the person may override: it names its gate. */
const overridableRefusal = (gate: OverridableGate, uzenet: string): LapIrasok => ({ ok: false, hiba: 'nem_tamogatott', uzenet, overridable: gate });

/** Egy lap írás-listája — `batch-lifecycle-mezomutat` D2: az egylapos és a köteges végrehajtó UGYANEZT hívja. */
export type LapIrasok =
  | { ok: true; irasok: ContentWrite[]; dependentPaths: string[]; nyelvek: Locale[]; menupontok: string[]; menuOnlySub?: boolean }
  | { ok: false; hiba: AjtoHibaKod; uzenet: string; overridable?: OverridableGate };

/**
 * A SZÖVEGKAPU a közzétételen (döntés, 2026-10-03: „Block new, list the backlog") — a bérlő
 * szövegszabályai (`../copy-rules/`, profil: `web`; ugyanaz a motor, mint a `check:copy`). Csak az ÚJ
 * találat akaszt meg: ami a mostani publikált lapon is megvan, az a hátralék, nem ennek a draftnak a hibája.
 * `null`: mehet; különben a szerkesztőnek szóló mondat a hibákkal.
 */
function szovegKapu(hibak: readonly LapTalalat[], page: string, l: string, lang?: CopyLang): string | null {
  if (hibak.length === 0) return null;
  const sorok = hibak.slice(0, 6).map((h) => `• ${h.msg}${h.text ? ` („${excerptOf(h.text)}”)` : ''}`);
  const tobb = hibak.length > 6 ? `\n${resolveCopy('studio.save.copyRuleMore', { szam: hibak.length - 6 }, lang)}` : '';
  return (
    resolveCopy('studio.save.copyRuleHeader', { lap: page, nyelv: l }, lang) +
    `${sorok.join('\n')}${tobb}\n` +
    resolveCopy('studio.save.copyRuleFooter', {}, lang)
  );
}

/** What the text gate quotes of an offending text: one line, at most 80 characters. */
const excerptOf = (text: string): string => text.replace(/\s+/g, ' ').slice(0, 80);

// ══════════════════════════════════════════════════════════════════════════
// THE PUBLISH GATE SET — `site-second-language-guided` D2
// ══════════════════════════════════════════════════════════════════════════

/** The per-document gates of a publish, in the order they run. The first one throws; the other nine return. */
export const PUBLISH_GATES = [
  'stored-document',
  'live-block-types',
  'array-keys',
  'required-header',
  'privacy',
  'newsletter',
  'placeholder',
  'field-limits',
  'text-rules',
  'seo',
] as const;
export type PublishGate = (typeof PUBLISH_GATES)[number];

/**
 * One thing a gate found, from the gate's own data. `field`: where it points (a field key or path, a block id, for the
 * live-type gate the block type's name); `rule`: the gate's rule; `excerpt`: the text gate's quote; `limit`: the limit
 * the field is over.
 */
export type PublishGateFinding = { readonly field?: string; readonly rule?: string; readonly excerpt?: string; readonly limit?: number };

export type PublishGateRefusal = {
  readonly gate: Exclude<PublishGate, 'stored-document'>;
  /** The publish door's own wording. It may quote the document: a caller that answers a request must not pass it on. */
  readonly sentence: string;
  readonly findings: readonly PublishGateFinding[];
  /** `true` for the two gates the person may override at the publish door (`OVERRIDABLE_GATES`); the gate's name is the override's. */
  readonly overridable: boolean;
};

export type PublishGateOptions = {
  /** The gates the person overrides; absent, none. */
  readonly override?: readonly OverridableGate[];
  readonly lang?: CopyLang;
  /** `live-block-types` D3: the probe seat; absent, a fresh one asking through the global `fetch`. */
  readonly liveProbe?: LiveProbe;
  /** The types of `design/elo.json` (`eloBlokkTipusok`), `null` without the file; absent, read from the store. */
  readonly liveTypes?: ReadonlySet<string> | null;
  /** The field-limit table; absent, the tenant's. A test passes its own. */
  readonly fieldLimits?: IranymutatasTabla;
};

const seoFindings = (doc: PageDocument): PublishGateFinding[] =>
  (['title', 'description'] as const).flatMap((name): PublishGateFinding[] => {
    const value: unknown = (doc.seo as Record<string, unknown> | undefined)?.[name];
    if (typeof value !== 'string') return [{ field: `seo/${name}`, rule: 'missing' }];
    return value.trim() === '' ? [{ field: `seo/${name}`, rule: 'empty' }] : [];
  });

/**
 * THE GATES A DOCUMENT PASSES BEFORE IT IS WRITTEN AS PUBLISHED: one list, in one order, for the publish door, the
 * publish with go-live and the second-language operation. `doc` is the document that would be written, `published` the
 * one it replaces (`null`: every text is new, so the field-limit and text gates judge all of them). The newsletter and
 * SEO gates run only on a visible document.
 *
 * `null`: every gate passed. The first gate (`validateStoredDocument`) throws by name, as it always did; the other
 * nine return. The locale is any string: a language need not be routed to be judged.
 */
export async function publishGateRefusal(
  store: ContentStore,
  doc: PageDocument,
  published: PageDocument | null,
  page: string,
  locale: string,
  opts: PublishGateOptions = {},
): Promise<PublishGateRefusal | null> {
  const { override = [], lang } = opts;
  const refusal = (gate: PublishGateRefusal['gate'], sentence: string, findings: readonly PublishGateFinding[]): PublishGateRefusal => ({
    gate,
    sentence,
    findings,
    overridable: (OVERRIDABLE_GATES as readonly string[]).includes(gate),
  });

  validateStoredDocument(doc, page, locale);
  // `live-block-types` D2: the live build is asked, and a pending design install (`design/elo.json`) must pass too.
  const liveTypes = opts.liveTypes === undefined ? await eloBlokkTipusok(store) : opts.liveTypes;
  const live = await liveTypeFinding(doc, liveTypes, page, locale, lang, opts.liveProbe ?? freshLiveProbe());
  if (live !== null) return refusal('live-block-types', live.sentence, live.missing.map((type) => ({ field: type, rule: live.key })));
  // `check:lap-szerkezet` H2, the same measurer: a draft that passes here must pass the next rollout's gate.
  const keyError = tombKulcsHibaUzenet(doc, page, locale, lang);
  if (keyError !== null) {
    const found = tombKulcsMeres(doc).hibak;
    return refusal('array-keys', keyError, found.map((h) => ({ field: h.ut, rule: h.fajta === 'hianyzik' ? 'missing-key' : 'duplicate-key' })));
  }
  // `check:lap-szerkezet` H7, the same measurer: a header the renderer needs is a live 500 when missing.
  const headerError = requiredHeaderRefusal(doc, page, locale);
  if (headerError !== null) {
    const missing = missingHeaderFields(doc) ?? [];
    return refusal('required-header', headerError, missing.map((f) => ({ field: f === 'header' ? 'header' : `header/${f}`, rule: 'missing' })));
  }
  const privacyError = override.includes('privacy') ? null : adatkezelesHiba(doc, page, locale, lang);
  if (privacyError !== null) {
    const { formBlocks, signupBlocks } = privacyLinkMissing(doc);
    return refusal('privacy', privacyError, [
      ...formBlocks.map((id) => ({ field: id, rule: 'form' })),
      ...signupBlocks.map((id) => ({ field: id, rule: 'signup' })),
    ]);
  }
  // `studio-newsletter` D6: a visible signup needs a ready newsletter; no override
  if (isPublished(doc)) {
    const newsletterError = await newsletterReadinessRefusal(store, doc, page, locale, process.env, lang);
    if (newsletterError !== null) return refusal('newsletter', newsletterError, []);
  }
  const placeholderError = override.includes('placeholder') ? null : placeholderRefusal(doc, page, locale, lang);
  if (placeholderError !== null) return refusal('placeholder', placeholderError, pagePlaceholderFields(doc).map((field) => ({ field })));
  // `check:iranymutatas`, the same measurer: a field-limit finding the draft adds would stop the next rollout.
  const table = opts.fieldLimits ?? berloIranymutatasTabla();
  const guidanceError = guidanceRefusal(table, doc, published, page, locale, lang);
  if (guidanceError !== null) {
    const found = newGuidanceFindings(table, doc, published);
    return refusal('field-limits', guidanceError, found.map((l) => ({ field: `${l.blokkId}/${l.mezo}`, rule: l.szabaly, limit: l.hatar })));
  }
  const textFindings = ujSzovegHibak(doc, published, page);
  const textError = szovegKapu(textFindings, page, locale, lang);
  if (textError !== null) {
    return refusal(
      'text-rules',
      textError,
      textFindings.map((h) => ({ ...(h.block ? { field: h.block } : {}), rule: h.id, ...(h.text ? { excerpt: excerptOf(h.text) } : {}) })),
    );
  }
  if (isPublished(doc)) {
    const missing = seoHianyLathatohoz(doc);
    if (missing !== null) return refusal('seo', seoHianyUzenet(missing, page, locale), seoFindings(doc));
  }
  return null;
}

/**
 * A KÖZZÉTÉTEL írásai: minden draftos nyelv draftja a publikált helyére, a draft törlésével.
 *
 * ⚠ A `publishAt` a PUBLIKÁLT dokumentum tengelye (D5): a meglévő publikált értéke marad.
 * ⚠ A MÁSIK ÚT A LÁTHATÓSÁGHOZ: egy MÁR látható lap draftjának közzététele is kitesz tartalmat, és
 * ha a draftból hiányzik a `seo`, a nyilvános lap HTTP 500-ra vált — ezért a látható lapot kapuzzuk.
 */
export async function kozzetetelIrasok(
  store: ContentStore,
  page: string,
  locales?: readonly Locale[],
  override: readonly OverridableGate[] = [],
  lang?: CopyLang,
  /** `live-block-types` D3: the plan's probe seat; absent, a fresh one asking through the global `fetch`. */
  liveProbe: LiveProbe = freshLiveProbe(),
): Promise<LapIrasok> {
  const nyelvek = await draftNyelvek(store, page, locales);
  if (nyelvek.length === 0) return lapHiba('nincs_draft', resolveCopy('studio.save.noDraftToPublish', { lap: page }, lang));
  const irasok: ContentWrite[] = [];
  const elo = await eloBlokkTipusok(store);
  for (const l of nyelvek) {
    const draft = (await olvasDraft(store, page, l))!;
    const publikalt = await olvasPublikalt(store, page, l);
    const { publishAt: _draftAllapot, ...tartalom } = draft;
    const uj: PageDocument =
      publikalt === null
        ? draft
        : ({ ...tartalom, ...('publishAt' in publikalt ? { publishAt: publikalt.publishAt } : {}) } as PageDocument);
    const refused = await publishGateRefusal(store, uj, publikalt, page, l, { override, lang, liveProbe, liveTypes: elo });
    if (refused !== null) {
      return refused.overridable ? overridableRefusal(refused.gate as OverridableGate, refused.sentence) : lapHiba('nem_tamogatott', refused.sentence);
    }
    irasok.push({ op: 'put', path: lapKulcs(page, l), bytes: bajtok(uj) });
    irasok.push({ op: 'delete', path: draftKulcs(page, l) });
  }
  return { ok: true, irasok, dependentPaths: [], nyelvek, menupontok: [] };
}

/**
 * A PUBLIKÁLÁS + ÉLESÍTÉS írásai: nyelvenként a draft (ha van, különben a publikált), `publishAt`
 * nélkül (látható), a draft törlésével. A SEO-kapu a KELETKEZŐ dokumentumon mér.
 */
export async function kozzetetelElesitesIrasok(
  store: ContentStore,
  page: string,
  lang?: CopyLang,
  /** `live-block-types` D3: the plan's probe seat; absent, a fresh one asking through the global `fetch`. */
  liveProbe: LiveProbe = freshLiveProbe(),
): Promise<LapIrasok> {
  const draftosak = await draftNyelvek(store, page);
  if (draftosak.length === 0) {
    return lapHiba('nincs_draft', resolveCopy('studio.save.noDraftToGolive', { lap: page }, lang));
  }
  // a language that exists only as a draft is carried too: the one-step path leaves no draft behind
  const nyelvek = [...new Set([...(await existingLocales(store, page)), ...draftosak])];
  const irasok: ContentWrite[] = [];
  const elo = await eloBlokkTipusok(store);
  for (const l of nyelvek) {
    const draft = await olvasDraft(store, page, l);
    const publikalt = await olvasPublikalt(store, page, l);
    const alap = draft ?? publikalt;
    if (alap === null) continue;
    const { publishAt: _elhagyott, ...lathato } = alap;
    const uj = lathato as PageDocument;
    // no override on this path, and the document carries no `publishAt`, so the newsletter and SEO gates always run
    const refused = await publishGateRefusal(store, uj, publikalt, page, l, { lang, liveProbe, liveTypes: elo });
    if (refused !== null) return lapHiba('nem_tamogatott', refused.sentence);
    irasok.push({ op: 'put', path: lapKulcs(page, l), bytes: bajtok(uj) });
    if (draft !== null) irasok.push({ op: 'delete', path: draftKulcs(page, l) });
  }
  return { ok: true, irasok, dependentPaths: [], nyelvek, menupontok: [] };
}

/**
 * THE LIVE-TYPE GATE AT THE PLAN PHASE of the two single-page draft publishes (`live-block-types` D3). Their plans
 * only list paths, so without this the refusal would come after the person's yes. It looks at the same documents the
 * builders would write (the draft; for `kozzetetel-elesites` the published one where a language has no draft) and
 * asks only the live-type gate: every other gate still answers at the confirm, as before. A document that cannot be
 * read is left to the builder, which names the fault.
 */
export async function publishLiveTypeRefusal(
  store: ContentStore,
  page: string,
  fajta: 'kozzetetel' | 'kozzetetel-elesites',
  lang?: CopyLang,
  liveProbe: LiveProbe = freshLiveProbe(),
): Promise<string | null> {
  const drafted = await draftNyelvek(store, page);
  if (drafted.length === 0) return null;
  const nyelvek = fajta === 'kozzetetel' ? drafted : [...new Set([...(await existingLocales(store, page)), ...drafted])];
  const elo = await eloBlokkTipusok(store);
  for (const l of nyelvek) {
    let doc: PageDocument | null;
    try {
      doc = (await olvasDraft(store, page, l)) ?? (fajta === 'kozzetetel' ? null : await olvasPublikalt(store, page, l));
    } catch {
      continue;
    }
    if (doc === null || !Array.isArray(doc.blocks)) continue;
    const refusal = await liveTypeRefusal(doc, elo, page, l, lang, liveProbe);
    if (refusal !== null) return refusal;
  }
  return null;
}

/**
 * KÖZZÉTÉTEL — draft → publikált, és a draft megszűnik; MINDEN draftos nyelv, EGY commitban
 * (D6), a hívó horgonyával (az a tár-fej, amin a változáslistát látta).
 *
 * ⚠ A `publishAt` a PUBLIKÁLT dokumentum tengelye (D5): a meglévő publikált értéke marad, a
 * draft nem írja vissza. Különben egy draft, ami egy Láthatóvá tétel ELŐTT készült, a
 * közzététellel visszavonná a lapot.
 */
export async function kozzeteszDraftot(
  f: MentesFuggosegek,
  input: {
    page: string;
    expectedVersion: ContentVersion;
    locales?: readonly Locale[];
    /** ⚠ Gép-eredetű alanytól KÖTELEZŐ — l. `requireConfirmedDestructive`. */
    tervAzonosito?: string;
    /** the refusals the PERSON overrides on the Publish button; a machine subject is refused. */
    override?: readonly OverridableGate[];
  },
): Promise<MentesValasz> {
  try {
    requireCapability(f.subject, 'content.publish');
    requireConfirmedDestructive(f.subject, 'lap.draft-kozzetetel', input.tervAzonosito);
    const override = overrideList(input.override);
    if (override.length > 0 && f.subject.origin === 'machine') {
      console.warn(`[studio:publish-override] refused: machine subject asked to override ${override.join('+')} on ${input.page}`);
      return hiba('nincs_jogosultsag', resolveCopy('studio.save.overrideHumanOnly', {}, f.lang));
    }
    const action = override.length > 0 ? `lap.draft-kozzetetel.override:${override.join('+')}` : 'lap.draft-kozzetetel';
    return await withAudit(
      f.subject,
      { action, resource: input.page, tervAzonosito: input.tervAzonosito },
      f.audit,
      async () => {
        const r = await kozzetetelIrasok(f.store, input.page, input.locales, override, f.lang, f.liveProbe);
        if (!r.ok) return r;
        const { irasok, nyelvek } = r;
        assertContentWriteScope(irasok.map((i) => i.path));
        const verzio = await f.store.commit(irasok, {
          message: `studio: draft KÖZZÉTÉVE — ${input.page} (${nyelvek.join(', ')})`,
          expectedVersion: input.expectedVersion,
        });
        const sd = await jsonLdFigyelmeztetes(f, irasok, f.lang);
        const kep = uresKepFigyelmeztetes(irasok, f.lang);
        return {
          ok: true as const,
          uzenet:
            resolveCopy('studio.save.published', { nyelvek: nyelvek.join(', ') }, f.lang) + `${sd?.mondat ?? ''}${kep?.mondat ?? ''}`,
          verzio: verzio.oid,
          nyelvek,
          ...(sd ? { jsonLdFigyelmeztetesek: sd.leletek } : {}),
        };
      },
    );
  } catch (err) {
    return valaszHibabol(err, f.lang);
  }
}

/**
 * PUBLIKÁLÁS + ÉLESÍTÉS EGY COMMITBAN — `studio-door-1-7` D2.
 *
 * ⚠ MIÉRT NEM a két meglévő mag egymás után: a második a saját CAS-horgonyával a köztes állapotot
 * látná, és egy közbeeső hiba félig publikált, rejtett lapot hagyna — pont azt, amit a szerkesztő
 * nem kért. És a különálló Élesítés-terv a Publikálás után mindig ELAVULT (ugyanazokat a
 * dokumentumokat írja), ezért „publikáld és élesítsd" három kört kért (mérve 2026-09-27).
 *
 * Nyelvenként: az alap a draft, ha van, különben a publikált; a keletkező dokumentumból a
 * `publishAt` KIKERÜL (a lap-modellben ez a látható), a draft törlődik. A SEO-kapu a KELETKEZŐ
 * dokumentumon mér — a draft SEO-ja számít, nem a mostani publikálté.
 */
export async function kozzeteszEsElesit(
  f: MentesFuggosegek,
  input: { page: string; expectedVersion: ContentVersion; tervAzonosito?: string },
): Promise<MentesValasz> {
  try {
    requireCapability(f.subject, 'content.publish');
    requireConfirmedDestructive(f.subject, 'lap.kozzetetel-elesites', input.tervAzonosito);
    return await withAudit(
      f.subject,
      { action: 'lap.kozzetetel-elesites', resource: input.page, tervAzonosito: input.tervAzonosito },
      f.audit,
      async () => {
        await assertElhelyezve(f.store, [input.page]);
        const r = await kozzetetelElesitesIrasok(f.store, input.page, f.lang, f.liveProbe);
        if (!r.ok) return r;
        const { irasok, nyelvek } = r;
        assertContentWriteScope(irasok.map((i) => i.path));
        const verzio = await f.store.commit(irasok, {
          message: `studio: draft KÖZZÉTÉVE és ÉLESÍTVE — ${input.page} (${nyelvek.join(', ')})`,
          expectedVersion: input.expectedVersion,
        });
        const sd = await jsonLdFigyelmeztetes(f, irasok, f.lang);
        const kep = uresKepFigyelmeztetes(irasok, f.lang);
        return {
          ok: true as const,
          uzenet:
            (await goLiveMessage(f.store, 'studio.save.publishedAndLive', { nyelvek: nyelvek.join(', ') }, f.lang)) + `${sd?.mondat ?? ''}${kep?.mondat ?? ''}`,
          verzio: verzio.oid,
          nyelvek,
          ...(sd ? { jsonLdFigyelmeztetesek: sd.leletek } : {}),
        };
      },
    );
  } catch (err) {
    return valaszHibabol(err, f.lang);
  }
}

/**
 * ELVETÉS — a draft törlése, minden draftos nyelven, egy commitban. ⚠ Munkát semmisít meg: a
 * felület megerősítést kér, és ez a mag `content.publish`-t kíván — a gép-alany draftot nem dob el.
 */
export async function elvetDraftot(
  f: MentesFuggosegek,
  input: {
    page: string;
    expectedVersion: ContentVersion;
    locales?: readonly Locale[];
    /** ⚠ Gép-eredetű alanytól KÖTELEZŐ — l. lent, miért az ELVETÉS is destruktív. */
    tervAzonosito?: string;
  },
): Promise<MentesValasz> {
  try {
    requireCapability(f.subject, 'content.publish');
    // ⚠⚠ AZ ELVETÉS IS DESTRUKTÍV, és ezt a `MACHINE_DENIED` kiürítése hozta elő (2026-09-26).
    // Amíg a tábla tiltott, ez az út a gépnek zárva volt — a tiltás megszűnésével CSENDBEN
    // kinyílt volna, pedig a tulajdonos NEM kérte az ajtóra. Amit elvisz, az a szerkesztő
    // MENTETT munkája; visszaút nincs, mert a draft törlődik. Ezért ugyanaz a kapu áll rá.
    requireConfirmedDestructive(f.subject, 'lap.draft-elvetes', input.tervAzonosito);
    return await withAudit(
      f.subject,
      { action: 'lap.draft-elvetes', resource: input.page, tervAzonosito: input.tervAzonosito },
      f.audit,
      async () => {
        const nyelvek = await draftNyelvek(f.store, input.page, input.locales);
        if (nyelvek.length === 0) return hiba('nincs_draft', resolveCopy('studio.save.noDraftToDiscard', { lap: input.page }, f.lang));
        const irasok: ContentWrite[] = nyelvek.map((l) => ({ op: 'delete', path: draftKulcs(input.page, l) }));
        assertContentWriteScope(irasok.map((i) => i.path));
        const verzio = await f.store.commit(irasok, {
          message: `studio: draft ELVETVE — ${input.page} (${nyelvek.join(', ')})`,
          expectedVersion: input.expectedVersion,
        });
        return {
          ok: true as const,
          uzenet: resolveCopy('studio.save.discarded', { nyelvek: nyelvek.join(', ') }, f.lang),
          verzio: verzio.oid,
          nyelvek,
        };
      },
    );
  } catch (err) {
    return valaszHibabol(err, f.lang);
  }
}

// ══════════════════════════════════════════════════════════════════════════
// A KÖTEGES ÉLETCIKLUS — `batch-lifecycle-mezomutat` D1–D3
// ══════════════════════════════════════════════════════════════════════════

export type KotegesFajta = 'lathatova' | 'visszavonas' | 'kozzetetel' | 'kozzetetel-elesites' | 'archivalas';
export const KOTEGES_FAJTAK: readonly KotegesFajta[] = ['lathatova', 'visszavonas', 'kozzetetel', 'kozzetetel-elesites', 'archivalas'];

/** A napló-sor neve — az EGYLAPOS művelet neve, hogy egy lap története ne két szótárból álljon. */
const KOTEGES_AKCIO: Record<KotegesFajta, string> = {
  lathatova: 'lap.lathatova',
  visszavonas: 'lap.visszavonas',
  kozzetetel: 'lap.draft-kozzetetel',
  'kozzetetel-elesites': 'lap.kozzetetel-elesites',
  archivalas: 'lap.torles',
};

/** The result word of each batch kind, as a catalogue key (`studio-i18n-en` D3): `studio.save.batchKind.<fajta>`. */
const KOTEGES_KESZ: Record<KotegesFajta, `studio.save.batchKind.${KotegesFajta}`> = {
  lathatova: 'studio.save.batchKind.lathatova',
  visszavonas: 'studio.save.batchKind.visszavonas',
  kozzetetel: 'studio.save.batchKind.kozzetetel',
  'kozzetetel-elesites': 'studio.save.batchKind.kozzetetel-elesites',
  archivalas: 'studio.save.batchKind.archivalas',
};

/**
 * EGY lap írásai egy fajtára — ugyanazok az építők, mint az egylapos végrehajtóké (`planPublish`,
 * `planWithdraw`, `planArchive`, a két draft-építő). A tervezési hiba (`PageOpError`: nincs lap, hiányzó
 * SEO, főoldal) NEVESÍTETT válasz, nem dobás.
 */
export async function lapIrasai(
  store: ContentStore,
  fajta: KotegesFajta,
  lap: string,
  lang?: CopyLang,
  /** `live-block-types` D3: the batch passes ONE seat for all its pages, so it asks once per distinct type set. */
  liveProbe: LiveProbe = freshLiveProbe(),
): Promise<LapIrasok> {
  try {
    if (fajta === 'kozzetetel') return await kozzetetelIrasok(store, lap, undefined, [], lang, liveProbe);
    if (fajta === 'kozzetetel-elesites') return await kozzetetelElesitesIrasok(store, lap, lang, liveProbe);
    const terv =
      fajta === 'lathatova'
        ? await planPublish(store, lap, undefined, undefined, lang, liveProbe)
        : fajta === 'visszavonas'
          ? await planWithdraw(store, lap)
          : await planArchive(store, lap);
    return { ok: true, irasok: [...terv.writes], dependentPaths: [...terv.dependentPaths], nyelvek: [...terv.locales], menupontok: [...terv.menuEntries], menuOnlySub: terv.menuOnlySub };
  } catch (err) {
    if (err instanceof PageOpError) return lapHiba('ervenytelen_ut', err.message.replace(/^\[page\] /, ''));
    throw err;
  }
}

/**
 * A KÖTEGES VÉGREHAJTÓ — a publikáló-mag része (`check:authz` 2/e): EGY commit a teljes halmazra, a
 * terv horgonyával; ha bármely lap építője nemet mond, SEMMI nem íródik (részleges siker nincs).
 *
 * ⚠ A kapuk ugyanazok, mint az egylapos végrehajtókéi: `content.publish` + a gép-kapu (terv-azonosító
 * nélkül a gép nem jut át). A napló LAPONKÉNT egy sort kap: a `withAudit` hívások egymásba ágyazva
 * ölelik a commitot, tehát minden lap sora ugyanazt a kimenetet kapja.
 */
export async function kotegesAlkalmaz(
  f: MentesFuggosegek,
  input: { fajta: KotegesFajta; lapok: readonly string[]; horgony: string; tervAzonosito?: string },
): Promise<MentesValasz> {
  try {
    requireCapability(f.subject, 'content.publish');
    requireConfirmedDestructive(f.subject, `lap.koteges-${input.fajta}`, input.tervAzonosito);

    const vegrehajt = async (): Promise<MentesValasz> => {
      // ⚠ A MENÜ-KAPU a köteg EGÉSZÉRE (D3): egyetlen hiba, ami minden elhelyezetlen lapot sorol.
      if (input.fajta === 'lathatova' || input.fajta === 'kozzetetel-elesites') {
        await assertElhelyezve(f.store, input.lapok);
      }
      const irasok: ContentWrite[] = [];
      const fuggo = new Set<string>();
      const nyelvek = new Set<string>();
      const liveProbe = f.liveProbe ?? freshLiveProbe();
      for (const lap of input.lapok) {
        const r = await lapIrasai(f.store, input.fajta, lap, f.lang, liveProbe);
        if (!r.ok) return hiba(r.hiba, resolveCopy('studio.save.batchItemFailed', { lap, uzenet: r.uzenet }, f.lang));
        irasok.push(...r.irasok);
        for (const d of r.dependentPaths) fuggo.add(d);
        for (const n of r.nyelvek) nyelvek.add(n);
      }
      const utak = irasok.map((i) => i.path);
      if (new Set(utak).size !== utak.length) {
        return hiba('rossz_argumentum', resolveCopy('studio.save.batchDuplicatePath', {}, f.lang));
      }
      assertContentWriteScope([...utak, ...fuggo]);
      const verzio = await f.store.commit(irasok, {
        message: `studio: KÖTEGES ${input.fajta} — ${input.lapok.join(', ')}`,
        expectedVersion: { oid: input.horgony },
        ...(fuggo.size > 0 ? { dependentPaths: [...fuggo] } : {}),
      });
      const note = input.fajta === 'lathatova' || input.fajta === 'kozzetetel-elesites' ? await goLiveNote(f.store, f.lang) : '';
      return {
        ok: true as const,
        uzenet:
          resolveCopy(
            'studio.save.batchDone',
            {
              eredmeny: resolveCopy(KOTEGES_KESZ[input.fajta], {}, f.lang),
              szam: input.lapok.length,
              lapok: input.lapok.map((l) => `/${l}`).join(', '),
            },
            f.lang,
          ) + note,
        verzio: verzio.oid,
        nyelvek: [...nyelvek],
      };
    };

    const lanc = (i: number): Promise<MentesValasz> =>
      i === input.lapok.length
        ? vegrehajt()
        : withAudit(
            f.subject,
            { action: KOTEGES_AKCIO[input.fajta], resource: input.lapok[i], tervAzonosito: input.tervAzonosito },
            f.audit,
            () => lanc(i + 1),
          );
    return await lanc(0);
  } catch (err) {
    return valaszHibabol(err, f.lang);
  }
}

// ══════════════════════════════════════════════════════════════════════════
// A MENÜ-KIVÉTEL — `publish-menu-placement` 2.5, D2
// ══════════════════════════════════════════════════════════════════════════

/**
 * A kivétel írásai: a lap MINDEN meglévő dokumentuma (publikált és draft, minden nyelv) megkapja vagy
 * elveszíti a `menuKivetel` mezőt. ⚠ Mindegyikre, mert a közzététel a draftot másolja a publikált
 * helyére: ha csak a publikált viselné, a következő közzététel némán letörölné.
 */
async function menuKivetelIrasok(
  store: ContentStore,
  page: string,
  ertek: PageDocument['menuKivetel'],
): Promise<{ irasok: ContentWrite[]; horgony: ContentVersion }> {
  // ⚠ A horgony az OLVASÁS ELŐTT: a commit erre a fejre áll (CAS), így a közben történt mentést
  // nem írja felül vakon a régi tartalommal.
  const horgony = await store.head();
  const irasok: ContentWrite[] = [];
  for (const l of routing.locales) {
    for (const kulcs of [lapKulcs(page, l), draftKulcs(page, l)]) {
      const raw = await store.read(kulcs);
      if (raw === null) continue;
      const { menuKivetel: _regi, ...tobbi } = dekod(raw.bytes);
      const uj = (ertek === undefined ? tobbi : { ...tobbi, menuKivetel: ertek }) as PageDocument;
      validateStoredDocument(uj, page, l);
      irasok.push({ op: 'put', path: kulcs, bytes: bajtok(uj) });
    }
  }
  return { irasok, horgony };
}

/**
 * KIVÉTEL RÖGZÍTÉSE — „menü nélkül: kampány-lap". `content.publish` (ugyanaz a jog, ami az élesítéshez
 * kell — a kivétel az élesítés kapujának kerülőútja), a gépnek terv + igen, napló, EGY commit.
 */
export async function menuKivetelRogzit(
  f: MentesFuggosegek,
  input: { page: string; indok: MenuKivetelIndok; tervAzonosito?: string; most?: Date },
): Promise<MentesValasz> {
  try {
    requireCapability(f.subject, 'content.publish');
    requireConfirmedDestructive(f.subject, 'lap.menu-kivetel', input.tervAzonosito);
    return await withAudit(
      f.subject,
      { action: 'lap.menu-kivetel', resource: input.page, tervAzonosito: input.tervAzonosito },
      f.audit,
      async () => {
        const kivetel = { indok: input.indok, ki: f.subject.editor.id, mikor: (input.most ?? new Date()).toISOString() };
        const { irasok, horgony } = await menuKivetelIrasok(f.store, input.page, kivetel);
        if (irasok.length === 0) return hiba('ervenytelen_ut', resolveCopy('studio.save.noSuchPage', { lap: input.page }, f.lang));
        assertContentWriteScope(irasok.map((i) => i.path));
        const verzio = await f.store.commit(irasok, {
          message: `studio: menü-kivétel (${input.indok}) — ${input.page}, döntött: ${kivetel.ki}`,
          expectedVersion: horgony,
        });
        return {
          ok: true as const,
          uzenet: resolveCopy('studio.save.menuExemptionSet', { lap: input.page, ki: kivetel.ki, mikor: kivetel.mikor }, f.lang),
          verzio: verzio.oid,
        };
      },
    );
  } catch (err) {
    return valaszHibabol(err, f.lang);
  }
}

/** KIVÉTEL VISSZAVONÁSA — utána a kapu újra mér (a már élő lapot nem rejti el). */
export async function menuKivetelVisszavon(
  f: MentesFuggosegek,
  input: { page: string; tervAzonosito?: string },
): Promise<MentesValasz> {
  try {
    requireCapability(f.subject, 'content.publish');
    requireConfirmedDestructive(f.subject, 'lap.menu-kivetel-vissza', input.tervAzonosito);
    return await withAudit(
      f.subject,
      { action: 'lap.menu-kivetel-vissza', resource: input.page, tervAzonosito: input.tervAzonosito },
      f.audit,
      async () => {
        const { irasok, horgony } = await menuKivetelIrasok(f.store, input.page, undefined);
        if (irasok.length === 0) return hiba('ervenytelen_ut', resolveCopy('studio.save.noSuchPage', { lap: input.page }, f.lang));
        assertContentWriteScope(irasok.map((i) => i.path));
        const verzio = await f.store.commit(irasok, { message: `studio: menü-kivétel VISSZAVONVA — ${input.page}`, expectedVersion: horgony });
        return {
          ok: true as const,
          uzenet: resolveCopy('studio.save.menuExemptionRemoved', { lap: input.page }, f.lang),
          verzio: verzio.oid,
        };
      },
    );
  } catch (err) {
    return valaszHibabol(err, f.lang);
  }
}
