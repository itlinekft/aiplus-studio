/**
 * THE SITE'S FORMS — `form-enquiries` 2.2, design D2. Every contact block with a form, on the published and the draft
 * page documents, in every language, so the person's Claude knows which forms exist and how their enquiries arrive
 * (the mailbox: the site keeps no copy, `site-contact` „stored nowhere”). Read only; no enquiry content is read here.
 *
 * ⚠ The imports are RELATIVE (the studio modules are loaded by Node tests).
 */
import { routing } from '../../i18n/routing.ts';
import type { PageDocument } from '../blocks/block-model.ts';
import { PAGES_DRAFT_PREFIX, PAGES_PREFIX } from '../blocks/document-key.ts';
import type { ContentStore } from '../content-store/contract.ts';
import { resolveCopy, type CopyLang } from '../copy-resolver.ts';
import { utNormal } from '../pages/ut-or.ts';
import { erdeklodesKereses, erdeklodesTargy, mezoCimke } from '../urlap/kuldes.ts';
import { adatkezelesHianyzik, KAPCSOLAT_TIPUSOK, urlapHibak, urlapMezoi, type MezoFajta, type Urlap } from '../urlap/mezok.ts';
import type { ApiHibaKod } from './error-codes.ts';
import { parsePageDocument } from '../blocks/parse-page.ts';

/** Answer cap (design D2): a product limit, the same for every company profile. */
export const MAX_FORMS = 100;

/** `label` is the effective one the mail uses too (the block's own, else the catalogue's), `ownLabel` whether the block set it. */
export type FormField = {
  readonly kind: MezoFajta;
  readonly label: string;
  readonly ownLabel: boolean;
  readonly required: boolean;
  /** `form-field-types` D2a: what `studio_set_form_fields` needs to rewrite the list without losing anything. */
  readonly key?: string;
  readonly options?: readonly string[];
  readonly placeholder?: string;
};

export type SiteForm = {
  readonly path: string;
  readonly locale: string;
  readonly in: 'published' | 'draft';
  readonly block: string;
  readonly blockType: string;
  readonly valid: boolean;
  /** The first problem of a malformed form definition (the shape check's own sentence), else absent. */
  readonly problem?: string;
  readonly fields: readonly FormField[];
  /** The submit button's own text, when the block sets one (`urlap.gomb`). */
  readonly button?: string;
  readonly privacyLink: boolean;
  /** The stored privacy notice link, when present. */
  readonly privacy?: { readonly href: string; readonly label: string };
};

export type FormMail = {
  readonly subject: string;
  readonly search: string;
  readonly replyTo: 'visitor';
  readonly storedOnSite: false;
  readonly deliveryVerifiedByStudio: false;
};

export type FormRefusal = { readonly ok: false; readonly error: ApiHibaKod; readonly message: string };

const KEY = /^(pages|pages-draft)\/(.+)\.([a-z]{2})\.json$/;
const dec = new TextDecoder();
const t = (key: string, vars: Record<string, string | number>, lang?: CopyLang) => resolveCopy(`mcp.forms.${key}`, vars, lang);

/** How the enquiries arrive (design D3): the subject and the search come from the mail's own functions. */
export function formMail(siteName: string): FormMail {
  return {
    subject: erdeklodesTargy(siteName),
    search: erdeklodesKereses(siteName),
    replyTo: 'visitor',
    storedOnSite: false,
    deliveryVerifiedByStudio: false,
  };
}

/** The site's forms (design D2). */
export async function listSiteForms(
  store: ContentStore,
  k: { siteName: string; path?: string; locale?: string; formMail?: () => Promise<boolean | null> },
  lang?: CopyLang,
): Promise<
  | { ok: true; forms: SiteForm[]; mail: FormMail; mailConfigured?: boolean | null; pages: number; skipped: number; truncated: boolean; scope: string }
  | FormRefusal
> {
  if (k.locale !== undefined && !routing.locales.includes(k.locale as (typeof routing.locales)[number])) {
    return { ok: false, error: 'ismeretlen_nyelv', message: t('unknownLocale', { locale: k.locale, known: routing.locales.join(', ') }, lang) };
  }
  const onlyPath = k.path === undefined ? undefined : utNormal(k.path);
  const keys = [...(await store.list(PAGES_PREFIX)), ...(await store.list(PAGES_DRAFT_PREFIX))].sort();

  const forms: SiteForm[] = [];
  const pages = new Set<string>();
  let skipped = 0;
  let truncated = false;

  for (const key of keys) {
    const m = KEY.exec(key);
    if (!m) continue;
    const kind = m[1] === 'pages' ? 'published' : 'draft';
    const path = m[2].replaceAll('__', '/');
    const locale = m[3];
    if (onlyPath !== undefined && path !== onlyPath) continue;
    if (k.locale !== undefined && locale !== k.locale) continue;
    const doc = await store.read(key);
    if (doc === null) continue;
    let page: PageDocument;
    try {
      page = parsePageDocument(doc.bytes);
      if (!Array.isArray(page.blocks)) throw new Error('no blocks');
    } catch {
      skipped += 1;
      console.warn(`[form-list] WARNING unreadable page document ${key}: skipped`);
      continue;
    }
    pages.add(`${path}\u0000${locale}`);
    for (const b of page.blocks) {
      if (!b || typeof b !== 'object' || !KAPCSOLAT_TIPUSOK.includes(b.type)) continue;
      const props = (b as { props?: unknown }).props;
      const urlap = props && typeof props === 'object' ? (props as { urlap?: unknown }).urlap : undefined;
      if (urlap === undefined) continue;
      if (forms.length >= MAX_FORMS) {
        truncated = true;
        continue;
      }
      const problems = urlapHibak(urlap);
      const fields: FormField[] =
        problems.length === 0
          ? urlapMezoi(urlap as Urlap).map((f) => ({
              kind: f.fajta,
              label: mezoCimke(f),
              ownLabel: Boolean(f.cimke?.trim()),
              required: f.kotelezo === true,
              ...(f.key ? { key: f.key } : {}),
              ...(f.opciok ? { options: [...f.opciok] } : {}),
              ...(f.placeholder ? { placeholder: f.placeholder } : {}),
            }))
          : [];
      const adatkezeles =
        problems.length === 0 &&
        (urlap as Urlap).adatkezeles &&
        typeof (urlap as Urlap).adatkezeles?.href === 'string' &&
        typeof (urlap as Urlap).adatkezeles?.cimke === 'string'
          ? { href: (urlap as Urlap).adatkezeles!.href, label: (urlap as Urlap).adatkezeles!.cimke }
          : undefined;
      forms.push({
        path,
        locale,
        in: kind,
        block: String(b.id),
        blockType: b.type,
        valid: problems.length === 0,
        ...(problems.length > 0 ? { problem: problems[0] } : {}),
        fields,
        ...(problems.length === 0 && typeof (urlap as Urlap).gomb === 'string' && (urlap as Urlap).gomb ? { button: (urlap as Urlap).gomb } : {}),
        privacyLink: !adatkezelesHianyzik(b.type, props),
        ...(adatkezeles ? { privacy: adatkezeles } : {}),
      });
    }
  }
  const mailConfigured = k.formMail ? await k.formMail() : undefined;
  return {
    ok: true,
    forms,
    mail: formMail(k.siteName),
    ...(mailConfigured !== undefined ? { mailConfigured } : {}),
    pages: pages.size,
    skipped,
    truncated,
    scope: t('scope', {}, lang),
  };
}
