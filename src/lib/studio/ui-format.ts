/**
 * THE STUDIO UI'S OWN FORMATTING — `studio-i18n-en` 6.4 and 6.7.
 *
 * Pure and client-safe: no catalogue, no tenant file, no `copy-resolver.ts` (which is server-only). A client panel
 * passes the UI language (`useLocale()` under the Studio's nested provider) and its own translator.
 *
 * ⚠ Imports none: Node `--experimental-strip-types` loads it in the tests.
 */

/** The `Intl` locale of a Studio UI language: Hungarian, or British English (day-month order, 24-hour clock). */
export function uiDateLocale(lang: string): string {
  return lang === 'hu' ? 'hu-HU' : 'en-GB';
}

/**
 * A stored instant (UTC ISO string) in the Studio UI language. `timeZone` is passed where the server render and the
 * browser must agree (the social-post panel names Budapest time).
 */
export function uiDateTime(
  iso: string,
  lang: string,
  opts: Intl.DateTimeFormatOptions = { dateStyle: 'medium', timeStyle: 'short' },
): string {
  return new Date(iso).toLocaleString(uiDateLocale(lang), opts);
}

/** The AI-surface setting's values, as the Indulás tab shows them. */
export type AiSurfaceSetting = 'hu' | 'en' | 'both';

/** A translator of the `studio.*` catalogue: `useTranslations()` in a panel, a `resolveCopy` wrapper in a test. */
export type StudioTranslate = (key: string, vars?: Record<string, string>) => string;

/**
 * The Indulás tab's line naming the site's AI-surface language (`studio.launch.aiSurfaceLanguage`, an ICU select
 * over `hu`, `en` and `both`), in the translator's UI language.
 */
export function aiSurfaceLanguageLine(t: StudioTranslate, setting: AiSurfaceSetting): string {
  return t('studio.launch.aiSurfaceLanguage', { lang: setting });
}
