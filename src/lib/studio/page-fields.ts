/**
 * A PAGE'S TEXT FIELDS, WRITTEN FROM THE CONNECTOR — `page-text-fields-tool`, the core of
 * `studio_set_page_fields`.
 *
 * The order is part of being correct:
 *   1. the language, then the store head, THEN the draft-first read (D5): the head read after the page would hide a
 *      write that landed in between, and the save would overwrite it;
 *   2. every key judged against the page's own document, under the Studio editor's rule (D2): the block fields come
 *      from the door's own collector (`mezoketGyujt`), the one `get_page_layout` lists, so the read and the write
 *      cannot drift; the header and SEO keys follow the editor's `fejIr` / `seoIr`;
 *   3. all or nothing (D3): one refused key, and nothing is written;
 *   4. the text gate of public text (D7), for a caller who may write;
 *   5. the editor's own draft save (`mentLapot`): capability, audit, validation, link and embed checks, structure lock.
 *
 * ⚠ It never publishes (principle 9): the draft is the person's to publish in the Studio.
 */
import { routing, type Locale } from '../../i18n/routing.ts';
import type { PageDocument } from '../blocks/block-model.ts';
import { utNormal } from '../pages/ut-or.ts';
import { resolveCopy, type CopyLang } from '../copy-resolver.ts';
import { FEJ_SZOVEG_MEZOK, utFeloldas } from './ajto.ts';
import { mezoketGyujt } from './ajto-allapot.ts';
import { csereljUt, klonozKartyaElemet, LINK_MEZOK, MEGTARTOTT_CIMEK, NEM_SZERKESZTHETO_MEZOK, rogzitettUton, tombFajta } from './mezo-fa.ts';
import { KEP_MEZO } from '../blocks/kep.ts';
import { mentLapot, olvasSzerkesztoi, type MentesFuggosegek } from './lap-mentes.ts';
import { checkArticleTexts, noteGate, readGateLists, type AuditNotes, type GateAuditCode, type GateWarning } from './article-gate.ts';
import type { ApiHibaKod } from './error-codes.ts';
import { can } from './authz.ts';
import { SEO_TEXT_KEYS } from './lap-olvasas.ts';

export { SEO_TEXT_KEYS };

/** Protocol bounds of one call (D1), the same for every company profile. */
export const MAX_FIELDS_PER_CALL = 60;
export const MAX_VALUE_CHARS = 5000;
/** Maximum new array items a single `studio_set_page_fields` call may append on the base locale (`BH-26b`). */
export const MAX_APPENDED_ITEMS = 20;

export type PageFieldsRequest = {
  path: string;
  locale?: string;
  /** `<blockId>/<field path>`, `header/<field>` or `seo/title` | `seo/description` → the new text. */
  fields: Readonly<Record<string, string>>;
};

export type PageFieldRejection = { field: string; reason: string };

export type PageFieldsResult =
  | {
      ok: true;
      path: string;
      locale: Locale;
      written: string[];
      unchanged: string[];
      /** The commit, when something was written. */
      version?: string;
      /** The languages the save wrote (the default language's save aligns the others' structure). */
      languages?: string[];
      /** A named client or a banned phrase on a tenant's own plugin: the key and a count, never the entry. */
      warnings?: readonly (GateWarning & { key: string })[];
      /** The save's own sentence (saved to the draft, link warnings, embed normalised). */
      saveMessage?: string;
      linkWarnings?: readonly { mezo: string; ertek: string; ok: string; uzenet: string }[];
      /** The `embed` fields whose pasted snippet was stored as its canonical map address. */
      embedNormalized?: readonly { mezo: string }[];
    }
  | {
      ok: false;
      error: ApiHibaKod;
      message: string;
      nextStep?: string;
      rejected?: PageFieldRejection[];
      /** The editable keys of the refused keys' blocks (or the header / SEO keys), so Claude can pick the right one. */
      editableFields?: string[];
    };

/** The outcome of judging the keys against one page document. Pure. */
export type FieldJudgement = {
  doc: PageDocument;
  written: string[];
  unchanged: string[];
  rejected: PageFieldRejection[];
  /** Per written key, its text for the gate (D7). */
  texts: { key: string; text: string }[];
  editableFields: string[];
};

const seoKeys = (): string[] => SEO_TEXT_KEYS.map((k) => `seo/${k}`);

function headerKeys(doc: PageDocument): string[] {
  const header = (doc.header ?? {}) as Record<string, unknown>;
  return FEJ_SZOVEG_MEZOK.filter((m) => typeof header[m] === 'string').map((m) => `header/${m}`);
}

function blockKeys(doc: PageDocument, blockId: string): string[] {
  const block = doc.blocks.find((b) => b.id === blockId);
  return block === undefined ? [] : mezoketGyujt(block.props, block.type).map((m) => `${block.id}/${m.ut}`);
}

/** Every block key the door's collector lists, the ones a translation leaves alone included. */
export const collectedKeys = (doc: PageDocument): string[] => doc.blocks.flatMap((block) => blockKeys(doc, block.id));

/** One text a new language has to bring, with its place in the document. */
export type TranslatableField = {
  readonly key: string;
  /** The document's own text; `''` for an SEO field it does not carry. */
  readonly text: string;
  readonly at:
    | { readonly part: 'header' | 'seo'; readonly name: string }
    | { readonly part: 'block'; readonly index: number; readonly path: string };
};

/** A collected field that is text: not a link, not under an image, not a kept address, not a closed choice. */
function isText(field: { readonly ut: string; readonly ertekek?: readonly string[] }): boolean {
  if (field.ertekek !== undefined) return false;
  const names = utFeloldas(field.ut).filter((s): s is string => typeof s === 'string');
  if (names.includes(KEP_MEZO)) return false;
  // an item of a string list answers to the list's own name
  const name = names.at(-1);
  return name === undefined || (!LINK_MEZOK.has(name) && !MEGTARTOTT_CIMEK.has(name));
}

/**
 * The translatable fields of a page (`site-second-language-guided` D2): the door's collector plus the header and SEO
 * keys as above, minus what is not text. There is no second collector, so the read and the write cannot drift.
 */
export function translatableFields(doc: PageDocument): TranslatableField[] {
  const header = (doc.header ?? {}) as Record<string, unknown>;
  const seo = (doc.seo ?? {}) as Record<string, unknown>;
  const text = (value: unknown) => (typeof value === 'string' ? value : '');
  return [
    ...headerKeys(doc).map((key) => {
      const name = key.slice('header/'.length);
      return { key, text: text(header[name]), at: { part: 'header' as const, name } };
    }),
    ...SEO_TEXT_KEYS.map((name) => ({ key: `seo/${name}`, text: text(seo[name]), at: { part: 'seo' as const, name } })),
    ...doc.blocks.flatMap((block, index) =>
      mezoketGyujt(block.props, block.type)
        .filter(isText)
        .map((m) => ({ key: `${block.id}/${m.ut}`, text: m.ertek, at: { part: 'block' as const, index, path: m.ut } })),
    ),
  ];
}

export const translatableKeys = (doc: PageDocument): string[] => translatableFields(doc).map((field) => field.key);

/** Orders indexed keys within each `block/arrayPrefix` ascending so `rows/1/*`, `rows/2/*` grow sequentially. */
function orderForAppend(entries: readonly [string, string][]): [string, string][] {
  const numRe = /^([^/]+\/(?:[^/]+\/)*?)(\d+)(?:\/|$)/;
  const byPrefix = new Map<string, { idx: number; entry: [string, string]; pos: number }[]>();
  const slots: ([string, string] | { prefix: string })[] = [];
  for (let pos = 0; pos < entries.length; pos++) {
    const m = numRe.exec(entries[pos]![0]);
    if (!m) {
      slots.push(entries[pos]!);
    } else {
      const prefix = m[1]!;
      let group = byPrefix.get(prefix);
      if (!group) {
        group = [];
        byPrefix.set(prefix, group);
      }
      group.push({ idx: Number(m[2]), entry: entries[pos]!, pos });
      slots.push({ prefix });
    }
  }
  const cursors = new Map<string, number>();
  for (const group of byPrefix.values()) group.sort((a, b) => a.idx - b.idx || a.pos - b.pos);
  return slots.map((s) => {
    if (Array.isArray(s)) return s;
    const c = cursors.get(s.prefix) ?? 0;
    cursors.set(s.prefix, c + 1);
    return byPrefix.get(s.prefix)![c]!.entry;
  });
}

/**
 * When `rest` targets the exact next free index (`arr.length`) of a non-fixed, non-forbidden card array or string
 * list, returns a copy of `props` with one cloned item appended — ONLY if `rest` then resolves to an editable field.
 */
function tryAppendArrayItem(
  props: Record<string, unknown>,
  blockType: string,
  rest: string,
  appended: number,
): Record<string, unknown> | null {
  if (appended >= MAX_APPENDED_ITEMS) return null;
  const segs = utFeloldas(rest);
  let cur: unknown = props;
  const prefix: (string | number)[] = [];
  for (let s = 0; s < segs.length; s++) {
    const seg = segs[s]!;
    if (typeof seg === 'number') {
      if (!Array.isArray(cur)) return null;
      const arr: readonly unknown[] = cur;
      if (seg < arr.length) {
        cur = arr[seg];
        prefix.push(seg);
        continue;
      }
      if (seg !== arr.length) return null;
      const arrayKey = prefix[prefix.length - 1];
      if (typeof arrayKey !== 'string' || NEM_SZERKESZTHETO_MEZOK.has(arrayKey) || rogzitettUton(prefix)) return null;
      const fajta = tombFajta(arr);
      if (fajta === 'kartyak' && arr.length > 0) {
        const nextProps = csereljUt(props, prefix, () => [...arr, klonozKartyaElemet(arr)]) as Record<string, unknown>;
        return mezoketGyujt(nextProps, blockType).some((m) => m.ut === rest) ? nextProps : null;
      }
      if (fajta === 'lista' && arr.length > 0 && s === segs.length - 1) {
        const nextProps = csereljUt(props, prefix, () => [...arr, '']) as Record<string, unknown>;
        return mezoketGyujt(nextProps, blockType).some((m) => m.ut === rest) ? nextProps : null;
      }
      return null;
    }
    if (cur === null || typeof cur !== 'object' || Array.isArray(cur) || !Object.hasOwn(cur, seg)) return null;
    cur = (cur as Record<string, unknown>)[seg];
    prefix.push(seg);
  }
  return null;
}

/**
 * Judges every key against the page (D2) and applies the accepted ones to a copy. Nothing is written here; the caller
 * saves only when `rejected` is empty (D3). On the base locale (`allowAppend: true`), sequential next array indices
 * (`rows/1/name`, `items/2/q`) append cloned items cleanly so MCP can populate multi-row tables/lists in one call.
 */
export function judgePageFields(
  input: PageDocument,
  fields: Readonly<Record<string, string>>,
  lang?: CopyLang,
  opts?: { allowAppend?: boolean },
): FieldJudgement {
  const t = (key: string, vars: Record<string, string | number> = {}) => resolveCopy(key, vars, lang);
  let doc = input;
  const written: string[] = [];
  const unchanged: string[] = [];
  const rejected: PageFieldRejection[] = [];
  const texts: { key: string; text: string }[] = [];
  const editable = new Set<string>();
  let appended = 0;
  const allowAppend = opts?.allowAppend === true;
  const refuse = (field: string, reason: string, keys: readonly string[]) => {
    rejected.push({ field, reason });
    for (const k of keys) editable.add(k);
  };

  const entries = allowAppend ? orderForAppend(Object.entries(fields)) : Object.entries(fields);
  for (const [key, value] of entries) {
    if (typeof value !== 'string') {
      refuse(key, t('mcp.pageCreate.notString'), []);
      continue;
    }
    const slash = key.indexOf('/');
    const head = slash < 0 ? key : key.slice(0, slash);
    const rest = slash < 0 ? '' : key.slice(slash + 1);

    if (head === 'seo') {
      if (!(SEO_TEXT_KEYS as readonly string[]).includes(rest)) {
        refuse(key, t('mcp.pageFields.noSuchSeoField'), seoKeys());
        continue;
      }
      const seo: Record<string, unknown> = { ...(doc.seo ?? {}) };
      const now = typeof seo[rest] === 'string' ? (seo[rest] as string) : '';
      if (now === value) {
        unchanged.push(key);
        continue;
      }
      // The editor's `seoIr`: an empty text is the field's absence, never a stored empty value.
      if (value === '') delete seo[rest];
      else seo[rest] = value;
      doc = { ...doc, seo: seo as PageDocument['seo'] };
      written.push(key);
      if (value !== '') texts.push({ key, text: value });
      continue;
    }

    if (head === 'header') {
      const header = (doc.header ?? {}) as Record<string, unknown>;
      if (!(FEJ_SZOVEG_MEZOK as readonly string[]).includes(rest) || typeof header[rest] !== 'string') {
        refuse(key, t('mcp.pageCreate.noSuchHeaderField'), headerKeys(doc));
        continue;
      }
      // The editor's `fejIr`: the header's fields decide the hero's shape, so an empty one is refused.
      if (value.trim() === '') {
        refuse(key, t('mcp.pageFields.headerEmpty'), []);
        continue;
      }
      if (header[rest] === value) {
        unchanged.push(key);
        continue;
      }
      doc = { ...doc, header: { ...header, [rest]: value } as PageDocument['header'] };
      written.push(key);
      texts.push({ key, text: value });
      continue;
    }

    const index = doc.blocks.findIndex((b) => b.id === head);
    if (index < 0) {
      refuse(key, t('mcp.pageCreate.noSuchBlock', { id: head }), []);
      continue;
    }
    if (rest === '') {
      refuse(key, t('mcp.pageCreate.missingFieldPath'), blockKeys(doc, head));
      continue;
    }
    // An image's url, alt and provenance are listed by the collector, but they are the image tools' (plan review):
    // `set_block_image` measures the size and checks the alt, `studio_set_image_alt` keeps the image's own alt.
    if (rest.split('/').includes(KEP_MEZO)) {
      refuse(key, t('mcp.pageFields.imageField'), []);
      continue;
    }
    let block = doc.blocks[index];
    let field = mezoketGyujt(block.props, block.type).find((m) => m.ut === rest);
    let wasAppended = false;
    if (field === undefined && allowAppend) {
      const grown = tryAppendArrayItem(block.props, block.type, rest, appended);
      if (grown !== null) {
        block = { ...block, props: grown };
        field = mezoketGyujt(block.props, block.type).find((m) => m.ut === rest);
        appended += 1;
        wasAppended = true;
      }
    }
    if (field === undefined) {
      refuse(key, t('mcp.pageCreate.noSuchEditableField'), blockKeys(doc, head));
      continue;
    }
    if (field.ertekek && !field.ertekek.includes(value)) {
      refuse(key, t('mcp.pageCreate.enumField', { values: field.ertekek.join(' | ') }), []);
      continue;
    }
    if (!wasAppended && field.ertek === value) {
      unchanged.push(key);
      continue;
    }
    // A link field (`href`) is accepted as text here; `mentLapot` judges its form and target (`link-target-edit` D2).
    const blocks = [...doc.blocks];
    blocks[index] = { ...block, props: csereljUt(block.props, utFeloldas(rest), () => value) as Record<string, unknown> };
    doc = { ...doc, blocks };
    written.push(key);
    texts.push({ key, text: value });
  }

  return { doc, written, unchanged, rejected, texts, editableFields: [...editable] };
}

/** Writes the fields into the page's draft (D1–D8). Never publishes. */
export async function setPageFields(
  f: MentesFuggosegek & { notes?: AuditNotes; selfHosted?: boolean },
  req: PageFieldsRequest,
): Promise<PageFieldsResult> {
  const lang = f.lang;
  const fail = (error: ApiHibaKod, message: string, extra: Omit<Extract<PageFieldsResult, { ok: false }>, 'ok' | 'error' | 'message'> = {}): PageFieldsResult => ({
    ok: false,
    error,
    message,
    ...extra,
  });

  const locale = (req.locale ?? routing.defaultLocale) as Locale;
  if (!(routing.locales as readonly string[]).includes(locale)) {
    return fail('bad_request', resolveCopy('mcp.pageFields.badLocale', { locale: req.locale ?? '', locales: routing.locales.join(', ') }, lang));
  }
  const keys = Object.keys(req.fields);
  if (keys.length === 0) return fail('bad_request', resolveCopy('mcp.pageFields.noFields', {}, lang));
  if (keys.length > MAX_FIELDS_PER_CALL) {
    return fail('bad_request', resolveCopy('mcp.pageFields.tooMany', { max: MAX_FIELDS_PER_CALL }, lang));
  }
  // Both bounds sit in the core (merge review): a caller that skips the MCP schema still meets the value bound.
  if (Object.values(req.fields).some((v) => typeof v === 'string' && v.length > MAX_VALUE_CHARS)) {
    return fail('bad_request', resolveCopy('mcp.pageFields.tooLong', { max: MAX_VALUE_CHARS }, lang));
  }
  const path = utNormal(req.path);

  // 1. — the head BEFORE the page (D5).
  const expectedVersion = await f.store.head();
  const page = await olvasSzerkesztoi(f.store, path, locale);
  if (page === null) return fail('no_such_page', resolveCopy('mcp.pageFields.noPage', { path, locale }, lang));

  // 2.–3. Base locale may append sequential array items (`rows/1/name`, `items/2/q`); `mentLapot` aligns other locales.
  const j = judgePageFields(page, req.fields, lang, { allowAppend: locale === routing.defaultLocale });
  if (j.rejected.length > 0) {
    return fail('nem_szerkesztheto_mezo', resolveCopy('mcp.pageFields.rejected', { count: j.rejected.length }, lang), {
      rejected: j.rejected,
      editableFields: j.editableFields,
    });
  }
  if (j.written.length === 0) return { ok: true, path, locale, written: [], unchanged: j.unchanged };

  // 4. — only for a caller who may write: the save refuses the others, and a refusal must not tell a reader the list.
  // Judged per key (plan review), so a refusal and every warning name the key that holds the text.
  const warnings: (GateWarning & { key: string })[] = [];
  if (can(f.subject, 'content.write') && j.texts.length > 0) {
    const lists = await readGateLists(f.store, f.selfHosted);
    const codes = new Set<GateAuditCode>();
    for (const { key, text } of j.texts) {
      const gate = checkArticleTexts(lists, [{ field: 'pageField', text }], lang);
      for (const c of gate.auditCodes) codes.add(c);
      if (gate.refusal) {
        noteGate(f.notes, [...codes], true);
        return fail(gate.refusal.error, gate.refusal.message, {
          nextStep: gate.refusal.nextStep,
          rejected: [{ field: key, reason: gate.refusal.message }],
        });
      }
      for (const w of gate.warnings) warnings.push({ ...w, key });
    }
    noteGate(f.notes, [...codes], false);
  }

  // 5.
  const saved = await mentLapot(f, { lap: j.doc, locale, expectedVersion });
  if (!saved.ok) {
    return saved.hiba === 'konfliktus'
      ? fail('draft_conflict', `${saved.uzenet} ${resolveCopy('mcp.pageFields.draftConflict', {}, lang)}`)
      : fail(saved.hiba, saved.uzenet);
  }
  return {
    ok: true,
    path,
    locale,
    written: j.written,
    unchanged: j.unchanged,
    ...(saved.verzio === undefined ? {} : { version: saved.verzio }),
    ...(saved.nyelvek === undefined ? {} : { languages: saved.nyelvek }),
    ...(warnings.length > 0 ? { warnings } : {}),
    ...(saved.uzenet === undefined ? {} : { saveMessage: saved.uzenet }),
    ...(saved.linkFigyelmeztetes === undefined ? {} : { linkWarnings: saved.linkFigyelmeztetes }),
    ...(saved.embedNormalizalva === undefined ? {} : { embedNormalized: saved.embedNormalizalva }),
  };
}
