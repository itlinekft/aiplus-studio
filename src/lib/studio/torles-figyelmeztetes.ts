/**
 * THE ARCHIVE AND RESTORE DIALOG'S WARNING — `studio-i18n-en` D3, task 6.6.
 *
 * The dialog (`torles-parbeszed.tsx`) shows the server's warning in the editor's UI language by resolving the plan's
 * coded parts (`figyelmeztetesReszek`). If ANY part fails to resolve (a missing key, a formatting error), the joined
 * parts would carry a key path or lose a clause, and the person would confirm without the full warning. Then the
 * dialog shows the server's own composed `figyelmeztetes` (the AI-surface language) instead: complete, if perhaps in
 * the other language.
 *
 * Pure and client-safe: no catalogue import. ⚠ Its only imports are the pure `site-doc-kind.ts` (imports none) and
 * `site-snapshot-view.ts` (only types from `site-snapshot.ts` plus `document-key.ts`): Node
 * `--experimental-strip-types` loads it.
 */
import { classifyDocKey } from './site-doc-kind.ts';
import { documentLabel, type DocumentLabel } from './site-snapshot-view.ts';

export type WarningPart = { readonly kod: string; readonly vars?: Readonly<Record<string, string | number>> };

export type WarningPlan = { readonly figyelmeztetes: string; readonly figyelmeztetesReszek: readonly WarningPart[] };

/** One part's text, or `null` when it did not resolve. */
export type PartResolver = (kod: string, vars: Readonly<Record<string, string | number>>) => string | null;

/** The translator shape both `next-intl`'s `useTranslations()` and `use-intl`'s `createTranslator` give. */
export type HasTranslator = ((key: string, values: Record<string, string | number>) => string) & {
  has: (key: string) => boolean;
};

/**
 * A part resolver over a `use-intl` / `next-intl` translator: a key the catalogue lacks, a throw, or the translator's
 * fallback (`getMessageFallback` returns the key path when formatting fails) are all a failed part.
 */
export function partResolver(t: HasTranslator): PartResolver {
  return (kod, vars) => {
    try {
      if (!t.has(kod)) return null;
      const s = t(kod, { ...vars });
      return typeof s === 'string' && s !== kod && !s.endsWith(`.${kod}`) ? s : null;
    } catch {
      return null;
    }
  };
}

/** The text the dialog shows: the parts joined, or the server's composed warning if any part failed or none came. */
export function paneWarning(terv: WarningPlan, resolve: PartResolver): string {
  if (terv.figyelmeztetesReszek.length === 0) return terv.figyelmeztetes;
  const texts: string[] = [];
  for (const r of terv.figyelmeztetesReszek) {
    const s = resolve(r.kod, r.vars ?? {});
    if (s === null) return terv.figyelmeztetes;
    texts.push(s);
  }
  return texts.join('');
}

/** The label of a key whose kind no table tells: „egy dokumentum”, never the key itself. */
const UNKNOWN_DOCUMENT: DocumentLabel = { key: 'studio.deleteDialog.docUnknown', vars: {}, locale: null };

/**
 * The affected documents of an archive plan, named in words (`studio-pane-leftovers` 3.3, SM-8): each store key is
 * classified (`classifyDocKey`) and named by `documentLabel`; a key with no kind becomes „egy dokumentum”. Names are
 * de-duplicated, so a page and its draft (both „a lap /rolunk/csapat”) show once, and the count is of distinct names.
 */
export function documentNamesOf(keys: readonly string[], multiLocale: boolean): DocumentLabel[] {
  const seen = new Set<string>();
  const out: DocumentLabel[] = [];
  for (const key of keys) {
    const kind = classifyDocKey(key);
    const label = kind === null ? UNKNOWN_DOCUMENT : documentLabel({ key, kind }, multiLocale);
    const id = JSON.stringify([label.key, label.vars, label.locale]);
    if (seen.has(id)) continue;
    seen.add(id);
    out.push(label);
  }
  return out;
}
