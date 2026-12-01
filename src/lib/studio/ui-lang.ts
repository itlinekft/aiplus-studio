/**
 * The Studio's UI language — `studio-i18n-en` D1.
 *
 * A per-browser preference, like the agent view's theme (`tema.ts`): `hu` (the default, C12 rule 1) or `en`. Only the
 * Studio reads it (`StudioHatter`, the Studio's server components and its server actions); no public page reads it and
 * no public response sets it. It holds one of two words: no personal data, not a secret, so not `httpOnly` (the switch
 * writes it from the client).
 *
 * `Path=/`, because a `/studio` path would not reach `/en/studio`. The browser's language is never consulted, so
 * nothing flips for an existing editor.
 *
 * ⚠ Client-safe: the switch imports it. No catalogue here (`copy-resolver.ts` is server-only).
 */

export const STUDIO_UI_LANG_COOKIE = 'studio_ui_lang';

export const STUDIO_UI_LANGS = ['hu', 'en'] as const;
export type StudioUiLang = (typeof STUDIO_UI_LANGS)[number];

export const DEFAULT_UI_LANG: StudioUiLang = 'hu';

/** One year, in seconds. */
export const UI_LANG_COOKIE_MAX_AGE = 60 * 60 * 24 * 365;

/** The cookie's value to a language, through the closed whitelist; anything else is the Hungarian default. */
export function resolveUiLang(raw: string | null | undefined): StudioUiLang {
  const v = (raw ?? '').trim();
  return (STUDIO_UI_LANGS as readonly string[]).includes(v) ? (v as StudioUiLang) : DEFAULT_UI_LANG;
}

/** A strict membership check: an unknown value is `null`, never the default (unlike `resolveUiLang`). */
export function parseUiLang(raw: unknown): StudioUiLang | null {
  return typeof raw === 'string' && (STUDIO_UI_LANGS as readonly string[]).includes(raw) ? (raw as StudioUiLang) : null;
}

/** The cookie's attributes, in one place: the client line, the `Set-Cookie` line and `cookies().set` share them. */
export function uiLangCookieOptions(): {
  readonly path: '/';
  readonly sameSite: 'lax';
  readonly maxAge: number;
} {
  return { path: '/', sameSite: 'lax', maxAge: UI_LANG_COOKIE_MAX_AGE };
}

/** The `document.cookie` line that stores a language. */
export function uiLangCookieLine(lang: StudioUiLang): string {
  const o = uiLangCookieOptions();
  return `${STUDIO_UI_LANG_COOKIE}=${lang}; Path=${o.path}; SameSite=Lax; Max-Age=${o.maxAge}`;
}

/**
 * The cookie a sign-in sets from the editor's stored language (`studio-editor-ui-lang` D2): the `Set-Cookie` line and
 * the `cookies().set` arguments from one place. `null` when the record has none: the cookie is then left alone.
 */
export function restoredUiLangCookie(stored: StudioUiLang | undefined | null): {
  readonly line: string;
  readonly name: string;
  readonly value: StudioUiLang;
  readonly options: ReturnType<typeof uiLangCookieOptions>;
} | null {
  if (stored === undefined || stored === null) return null;
  return { line: uiLangCookieLine(stored), name: STUDIO_UI_LANG_COOKIE, value: stored, options: uiLangCookieOptions() };
}
