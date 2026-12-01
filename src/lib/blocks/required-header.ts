// REQUIRED HEADER FIELDS: what a template's renderer refuses to render without.
//
// The renderers under `src/tenant/layout/components/blocks/` throw when a document lacks these
// (`ContentPage`: `header.title` and `header.backdrop`; `ExplainerPage`: a `header` at all), and a
// thrown render is a live HTTP 500. Measured 2026-11-14 on the test tenant: a `l4-content` page without
// `header.backdrop` passed publishing and the live page answered 500. This is the one measurer, shared by
// publishing (`lap-mentes.ts`) and the rollout gate (`check:lap-szerkezet` H7), so the two cannot drift.
// ⚠ A renderer that adds a new required field adds it here in the same change.

/** Per template: `true` = the header object must exist; a list = these header fields must be non-empty strings. */
export const REQUIRED_HEADER: Readonly<Record<string, true | readonly string[]>> = {
  'l4-content': ['title', 'backdrop'],
  'l5-explainer': true,
};

const LABEL = '[required-header]';

type HeaderDoc = { template: string; header?: unknown };

/**
 * The header fields the document's template needs and the document lacks: `null` when nothing is missing,
 * `['header']` when the whole header is missing, else the missing field names.
 */
export function missingHeaderFields(doc: HeaderDoc): string[] | null {
  const need = REQUIRED_HEADER[doc.template];
  if (need === undefined) return null;
  const header = doc.header;
  if (typeof header !== 'object' || header === null || Array.isArray(header)) return ['header'];
  if (need === true) return null;
  const h = header as Record<string, unknown>;
  const missing = need.filter((f) => typeof h[f] !== 'string' || (h[f] as string).trim() === '');
  return missing.length === 0 ? null : missing;
}

/** The fixed refusal (principle 6: names the field and the way out, echoes no content), or `null`. */
export function requiredHeaderRefusal(doc: HeaderDoc, page: string, locale: string): string | null {
  const missing = missingHeaderFields(doc);
  if (missing === null) return null;
  console.warn(`${LABEL} publish refused: ${page} (${locale}), template ${doc.template}, missing: ${missing.join(', ')}`);
  const fields = missing.map((f) => (f === 'header' ? 'header' : `header.${f}`)).join(', ');
  return (
    `A(z) /${page} (${locale}) lap fejlécéből hiányzik, ami nélkül az oldal nem jelenik meg: ${fields}. ` +
    'Töltsd ki a lap fejlécében, és utána a lap közzétehető.'
  );
}
