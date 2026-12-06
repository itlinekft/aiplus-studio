/**
 * THE TEXT OF THE TWO LEGAL PAGES — `legal-pages-and-registration-number` D3.
 *
 * One generator for the Impresszum and the privacy notice, used by the hosted design job (`design-telepit.ts`
 * `writeImprint`, `writePrivacyNotice`) and by the content-line tool (`create_legal_page`, `create.ts`), so the two lines
 * never carry two copies of the text. Pure: the caller resolves the company data, the article and the line; this
 * returns the page's header, SEO and sections, and the company fields the text lacks.
 *
 * The wording is the templates' (`templates/*.json`): the hosted design job's imprint and its measured privacy notice, with the
 * `privacy-visitor-statistics` section for a site that counts visits. The English templates are translations of the
 * Hungarian text with nothing added (principle 15). Ekertv. § 4 is summarised in the corpus page
 * `wiki/studio/legal-notice-impresszum-hu.md`.
 *
 * ⚠ Imports are RELATIVE with extensions: Node `--experimental-strip-types` loads it.
 */
import imprintEn from './templates/imprint.en.json' with { type: 'json' };
import imprintHu from './templates/imprint.hu.json' with { type: 'json' };
import privacyEn from './templates/privacy-notice.en.json' with { type: 'json' };
import privacyHu from './templates/privacy-notice.hu.json' with { type: 'json' };
import visitsEn from './templates/privacy-visitor-statistics.en.json' with { type: 'json' };
import visitsHu from './templates/privacy-visitor-statistics.hu.json' with { type: 'json' };

import type { LegalPageKind } from './paths.ts';
import { checkRegistrationNumber } from './registration-number.ts';

export type LegalSection = { readonly id: string; readonly title: string; readonly paragraphs: readonly string[] };

/** The company fields a legal page reads, by their `ceg.json` names (`contact` = an e-mail or a phone). */
export type LegalField = 'contact' | 'email' | 'szekhely' | 'adoszam' | 'registrationNumber' | 'hostingProvider';

export type LegalCompany = {
  readonly email?: string;
  readonly telefon?: string;
  /** `''`: the person said the business has no tax number; absent: not given yet. */
  readonly adoszam?: string;
  readonly szekhely?: { readonly iranyitoszam?: string; readonly telepules?: string; readonly utca?: string };
  readonly registrationNumber?: string | null;
};

export type LegalInput = {
  readonly kind: LegalPageKind;
  readonly locale: string;
  /** The site's name (`displayName`): the SEO title and the privacy notice's lede. */
  readonly displayName: string;
  /** The registered name (`legalName`): the operator and the controller. */
  readonly legalName: string;
  /** The Hungarian definite article for a name (`a` / `az`); English templates do not use it. */
  readonly article: (name: string) => string;
  /** The company's values; a sample (`MINTA:`) is the caller's to leave out, as if absent. */
  readonly company: LegalCompany;
  /** An invented demo company: the imprint says so instead of a seat and a tax number. */
  readonly demo: boolean;
  /**
   * A sentence the caller adds after the hosting provider's line, in the page's locale: the hosted design job names
   * the editor's provider there. The core writes no provider of its own.
   */
  readonly editorLine?: string;
  /** Where the site runs: `vercel` is named in the imprint; `other` (an own server) leaves a line to fill. */
  readonly host: 'vercel' | 'other';
  /**
   * The hosted design job runs before the person has given the details, so a missing tax number becomes a
   * `[KITÖLTENDŐ: adószám]` line, as it always has. The content line passes `false`: the line is left out and
   * named in `advice`, because Ekertv. § 4 (f) asks for it only from an áfa subject.
   */
  readonly taxNumberPlaceholder: boolean;
  /**
   * The site counts visits (Vercel Web Analytics): the privacy notice names the counting. Its text names Vercel as the
   * host, so the section is written only with `host: 'vercel'`; the script itself loads only on Vercel.
   */
  readonly countsVisits: boolean;
};

export type LegalPageText = {
  readonly header: Readonly<Record<string, string>>;
  readonly seo: { readonly title: string; readonly description: string };
  readonly sections: readonly LegalSection[];
  /**
   * The fields the page cannot do without (the seat, a contact, an e-mail address: Ekertv. § 4 (b), (c)). A missing
   * seat or contact is a `[KITÖLTENDŐ: …]` line in the text, which the publish gate refuses; the content line refuses to
   * create the page instead.
   */
  readonly missing: readonly LegalField[];
  /**
   * What the page left to the person: a conditional field not given (the tax number, the registration number), and on
   * an own server the hosting provider's line, a `[KITÖLTENDŐ: …]` to fill by hand.
   */
  readonly advice: readonly LegalField[];
};

type TemplateBlock = { readonly id: string; readonly props: { readonly title?: string; readonly paragraphs?: readonly string[] } };
type PageTemplate = {
  readonly header: Readonly<Record<string, string>>;
  readonly seo: { readonly title: string; readonly description: string };
  readonly lines?: Readonly<Record<string, string>>;
  readonly blocks: readonly TemplateBlock[];
};

const TEMPLATES: Readonly<Record<string, Readonly<Record<LegalPageKind, PageTemplate>>>> = {
  hu: { imprint: imprintHu, privacy: privacyHu },
  en: { imprint: imprintEn, privacy: privacyEn },
};
const VISITS: Readonly<Record<string, TemplateBlock>> = { hu: visitsHu, en: visitsEn };

/** The locales a legal page can be written in. */
export const LEGAL_LOCALES: readonly string[] = Object.keys(TEMPLATES);

/**
 * The template's `{{NAME}}` placeholders filled. A value that ends in a period before the template's own period
 * („Minta utca 1." + „.", „Minta Kft." + „.") leaves one period, never „..", and never touches an ellipsis.
 */
const fill = (s: string, vars: Readonly<Record<string, string>>): string =>
  s.replace(/\{\{([A-Z]+)\}\}/g, (m, k: string) => vars[k] ?? m).replace(/(?<!\.)\.\.(?=\s|$)/g, '.');

/** The seat as one line, as the hosted imprint has always written it; `null` without a town. */
export function seatText(s: LegalCompany['szekhely']): string | null {
  if (!s?.telepules) return null;
  return `${s.iranyitoszam ?? ''} ${s.telepules}, ${s.utca ?? ''}`.replace(/\s+/g, ' ').replace(/,\s*$/, '').trim();
}

/** The contact sentences: e-mail, then phone; empty when neither is given. */
function contactLines(c: LegalCompany, lines: Readonly<Record<string, string>>): string {
  return [c.email ? fill(lines.email, { ERTEK: c.email }) : '', c.telefon ? fill(lines.phone, { ERTEK: c.telefon }) : ''].filter(Boolean).join(' ');
}

type Operator = { paragraphs: string[]; missing: LegalField[]; advice: LegalField[] };

function imprintOperator(i: LegalInput, lines: Readonly<Record<string, string>>): Operator {
  const c = i.company;
  const operator = fill(lines.operator, { NEVELO: i.article(i.legalName), CEGNEV: i.legalName });
  const contact = contactLines(c, lines);
  if (i.demo) return { paragraphs: [operator, lines.demo, contact].filter(Boolean), missing: [], advice: [] };
  const missing: LegalField[] = [];
  const advice: LegalField[] = [];
  const seat = seatText(c.szekhely);
  if (seat === null) missing.push('szekhely');
  if (!contact) missing.push('contact');
  // Ekertv. § 4 (c) names an e-mail address in every case: a phone alone is shown, and the e-mail is missing
  else if (!c.email) missing.push('email');
  // (f) only for an áfa subject, (d) only when the law makes registration a condition: conditional, never a placeholder
  // on the content line
  // `adoszam: ""` is the person's answer "the business has no tax number" (as `telefon: ""`): no line, no fill-in mark,
  // no advice. Only an ABSENT tax number is a fill-in mark (hosted) or advice (content line).
  let tax: string | null = c.adoszam ? fill(lines.taxNumber, { ERTEK: c.adoszam }) : null;
  if (c.adoszam === undefined) {
    if (i.taxNumberPlaceholder) tax = fill(lines.taxNumber, { ERTEK: lines.taxNumberMissing });
    else advice.push('adoszam');
  }
  const reg = checkRegistrationNumber(c.registrationNumber ?? null);
  if (!reg.valid) advice.push('registrationNumber');
  const registration = reg.valid ? fill(reg.kind === 'company' ? lines.registrationCompany : lines.registrationSoleTrader, { ERTEK: reg.normalized }) : null;
  return {
    paragraphs: [operator, fill(lines.seat, { ERTEK: seat ?? lines.seatMissing }), tax, registration, contact || lines.contactMissing].filter(
      (x): x is string => typeof x === 'string',
    ),
    missing,
    advice,
  };
}

/**
 * The page's text, or `null` when the locale has no template. Placeholders that the company details fill: the
 * operator lines (`{{UZEMELTETO}}`), the hosting provider (`{{TARHELY}}`), the caller's editor sentence
 * (`{{SZERKESZTO}}`, `editorLine`), the names (`{{NEV}}`,
 * `{{CEGNEV}}`, `{{NEVELO}}`) and the contact (`{{ELERHETOSEG}}`).
 */
export function legalPageText(i: LegalInput): LegalPageText | null {
  const tpl = TEMPLATES[i.locale]?.[i.kind];
  if (!tpl) return null;
  const names = { NEV: i.displayName, CEGNEV: i.legalName, NEVELO: i.article(i.displayName) };
  const header = Object.fromEntries(Object.entries(tpl.header).map(([k, v]) => [k, fill(v, names)]));
  const seo = { title: fill(tpl.seo.title, names), description: fill(tpl.seo.description, names) };
  if (i.kind === 'imprint') {
    const lines = tpl.lines ?? {};
    const op = imprintOperator(i, lines);
    // Ekertv. § 4 (h): the hosting provider. Named only where it is known (a site on Vercel).
    if (i.host !== 'vercel') op.advice.push('hostingProvider');
    const token = (p: string): string[] => {
      if (p === '{{UZEMELTETO}}') return op.paragraphs;
      if (p === '{{TARHELY}}') return [i.host === 'vercel' ? lines.hostingVercel : lines.hostingOther];
      if (p === '{{SZERKESZTO}}') return i.editorLine ? [i.editorLine] : [];
      return [fill(p, names)];
    };
    const sections = tpl.blocks.map((b) => ({ id: b.id, title: b.props.title ?? '', paragraphs: (b.props.paragraphs ?? []).flatMap(token) }));
    return { header, seo, sections, missing: op.missing, advice: op.advice };
  }
  // the contact sentences are the imprint template's, so both pages write them alike
  const contact = contactLines(i.company, TEMPLATES[i.locale].imprint.lines ?? {});
  const fillPrivacy = (p: string) => (contact ? fill(p, { ...names, ELERHETOSEG: contact }) : fill(p.replace(' {{ELERHETOSEG}}', '').replace('{{ELERHETOSEG}}', ''), names));
  const sections: LegalSection[] = tpl.blocks.map((b) => ({ id: b.id, title: b.props.title ?? '', paragraphs: (b.props.paragraphs ?? []).map(fillPrivacy) }));
  // `privacy-visitor-statistics` D2: a site that counts visits names the counting, before the rights section
  const visits = VISITS[i.locale];
  if (i.countsVisits && i.host === 'vercel' && visits) {
    const at = sections.findIndex((s) => s.id === 'jogok');
    sections.splice(at >= 0 ? at : sections.length, 0, { id: visits.id, title: visits.props.title ?? '', paragraphs: [...(visits.props.paragraphs ?? [])] });
  }
  return { header, seo, sections, missing: i.company.email || i.company.telefon ? [] : ['contact'], advice: [] };
}

/** The visitor-statistics section of a locale (the operator step `privacy-section.ts` adds it to an existing notice). */
export function visitorStatisticsSection(locale: string): LegalSection | null {
  const v = VISITS[locale];
  return v ? { id: v.id, title: v.props.title ?? '', paragraphs: [...(v.props.paragraphs ?? [])] } : null;
}

/**
 * Paragraphs that fit a field limit, split at sentence ends (`. ! ?` before whitespace, so „naih.hu" or „9-11.,"
 * stay whole); `null` when one sentence alone is over the limit. No limit (or 0): unchanged. Lifted from `design-telepit.ts`.
 */
export function fitParagraphs(paragraphs: readonly string[], limit: number | undefined): string[] | null {
  if (!limit) return [...paragraphs];
  const len = (s: string) => [...s].length;
  const out: string[] = [];
  for (const p of paragraphs) {
    let current = '';
    for (const sentence of p.split(/(?<=[.!?])\s+/)) {
      const s = sentence.trim();
      if (!s) continue;
      if (len(s) > limit) return null;
      const joined = current ? `${current} ${s}` : s;
      if (len(joined) <= limit) current = joined;
      else {
        out.push(current);
        current = s;
      }
    }
    if (current) out.push(current);
  }
  return out;
}
