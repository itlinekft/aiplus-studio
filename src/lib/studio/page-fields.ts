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
import { csereljUt } from './mezo-fa.ts';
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

/**
 * Judges every key against the page (D2) and applies the accepted ones to a copy. Nothing is written here; the caller
 * saves only when `rejected` is empty (D3).
 */
export function judgePageFields(input: PageDocument, fields: Readonly<Record<string, string>>, lang?: CopyLang): FieldJudgement {
  const t = (key: string, vars: Record<string, string | number> = {}) => resolveCopy(key, vars, lang);
  let doc = input;
  const written: string[] = [];
  const unchanged: string[] = [];
  const rejected: PageFieldRejection[] = [];
  const texts: { key: string; text: string }[] = [];
  const editable = new Set<string>();
  const refuse = (field: string, reason: string, keys: readonly string[]) => {
    rejected.push({ field, reason });
    for (const k of keys) editable.add(k);
  };

  for (const [key, value] of Object.entries(fields)) {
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
    const block = doc.blocks[index];
    const field = mezoketGyujt(block.props, block.type).find((m) => m.ut === rest);
    if (field === undefined) {
      refuse(key, t('mcp.pageCreate.noSuchEditableField'), blockKeys(doc, head));
      continue;
    }
    if (field.ertekek && !field.ertekek.includes(value)) {
      refuse(key, t('mcp.pageCreate.enumField', { values: field.ertekek.join(' | ') }), []);
      continue;
    }
    if (field.ertek === value) {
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

  // 2.–3.
  const j = judgePageFields(page, req.fields, lang);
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
