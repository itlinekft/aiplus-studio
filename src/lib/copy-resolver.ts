/**
 * THE COPY RESOLVER — `studio-i18n-en` D2. One resolver for the Studio's person-facing and model-facing text: the UI,
 * the library and MCP read the same merged catalogue, so a tenant's override reads the same everywhere.
 *
 * - `studioMessages(lang)`: `messages/mag/<lang>.json` merged with `messages/tenant/<lang>.json`, the tenant winning
 *   (studio-packaging D3, the same merge next-intl gets in `src/i18n/katalogus/`).
 * - `resolveCopy(code, vars, lang)`: `use-intl/core`'s `createTranslator` over that merge, so every surface shares one
 *   ICU syntax.
 *
 * It never goes through `src/i18n/request.ts`: the route locale falls back to the site's default, so a Hungarian-only
 * site would get Hungarian for `en`. The language is always the caller's explicit choice.
 *
 * Fallback: a key missing in `lang`, or any `onError` (an unparsable tenant override, a missing variable), falls back to
 * `hu`, and then to the code itself in brackets, visible rather than blank. Both are logged with the code only.
 *
 * ⚠ `mcp.*` and `studio.door.*` never show a key path (tasks 6.5, 7.1; the list is `copy-strict-prefixes.json`): the
 * model's instructions and tool text, and the door's warnings, the safety sentences among them. When it fails in `lang` (a broken tenant override), it falls back to the CORE entry of `lang`, then to the
 * core `hu`, never to the merged `hu` again and never to `[code]` while the core has the key. `check:studio-language`
 * (SL5, run by `check:tenant` too) refuses such an override before it ships.
 *
 * ⚠ SERVER-ONLY. It bundles both catalogues and the ICU parser. No client component may import it, directly or
 * through a library module (`copy-resolver.test.ts` walks the `'use client'` files' imports). A module a client
 * component imports at runtime returns codes, and the client resolves them with `useTranslations` under the Studio's
 * nested provider (`StudioHatter`).
 *
 * ⚠ Imports are RELATIVE with extensions: Node `--experimental-strip-types` loads it (the pattern of `sajat-vonal.ts`).
 */
import { createTranslator, type Locale } from 'use-intl/core';

import magHu from '../../messages/mag/hu.json' with { type: 'json' };
import magEn from '../../messages/mag/en.json' with { type: 'json' };
import berloHu from '../../messages/tenant/hu.json' with { type: 'json' };
import berloEn from '../../messages/tenant/en.json' with { type: 'json' };
import { egyesit } from '../i18n/egyesit.ts';
import strictList from './copy-strict-prefixes.json' with { type: 'json' };

export const COPY_LANGS = ['hu', 'en'] as const;
export type CopyLang = (typeof COPY_LANGS)[number];

/**
 * A copy language as next-intl's `Locale`. The Studio's UI and copy languages are deliberately not the site's locales
 * (`studio-i18n-en` D1), but `Locale` is narrowed to the site's (`src/global.d.ts`): on a Hungarian-only site it is `'hu'`,
 * and passing `'en'` failed the type check, so a Hungarian-only site did not build (measured in the self-install person
 * walk, 2026-11-22). next-intl takes any locale string at run time.
 */
export const intlLocale = (lang: CopyLang): Locale => lang as Locale;

export type CopyVars = Readonly<Record<string, string | number>>;

/** A coded text: what library code returns instead of a sentence; the edge resolves it. */
export type CopyCode = { readonly kod: string; readonly vars?: CopyVars };

export type CopyMessages = { readonly [key: string]: unknown };

/**
 * The strict subtrees (`mcp`, `studio.door`): one list with `check:studio-language` SL5 (`copy-strict-prefixes.json`).
 */
export const STRICT_PREFIXES: readonly string[] = strictList.prefixes;

/** Whether `code` lies in a strict subtree: its failure falls back to the core entry, never to a key path (6.5, 7.1). */
export function isStrictCode(code: string): boolean {
  return STRICT_PREFIXES.some((p) => code.startsWith(`${p}.`));
}

const CORE: Record<CopyLang, CopyMessages> = { hu: magHu, en: magEn };
const TENANT: Record<CopyLang, CopyMessages> = { hu: berloHu, en: berloEn };

const cache = new Map<CopyLang, CopyMessages>();

/**
 * The merged catalogue for `lang`. `tenant` replaces the tenant catalogue (a test injects one); without it the
 * tenant's own `messages/tenant/<lang>.json` is used, and the result is cached.
 */
export function studioMessages(lang: CopyLang, tenant?: CopyMessages): CopyMessages {
  if (tenant !== undefined) return egyesit({ ...CORE[lang] }, { ...tenant });
  let m = cache.get(lang);
  if (m === undefined) {
    m = egyesit({ ...CORE[lang] }, { ...TENANT[lang] });
    cache.set(lang, m);
  }
  return m;
}

export type ResolveOptions = {
  /** Replaces the tenant catalogue of both languages (tests). */
  readonly tenant?: Partial<Record<CopyLang, CopyMessages>>;
};

/**
 * One attempt: the text, or `null` when the key is missing or `use-intl` reported any error. `coreOnly` reads the core
 * catalogue alone, without the tenant's overrides.
 */
function attempt(
  code: string,
  vars: CopyVars,
  lang: CopyLang,
  opts: ResolveOptions | undefined,
  coreOnly = false,
): { text: string | null; reason: string } {
  // An injected tenant replaces the tenant catalogue of both languages; a language it leaves out has none.
  const messages = coreOnly
    ? CORE[lang]
    : studioMessages(lang, opts?.tenant === undefined ? undefined : (opts.tenant[lang] ?? {}));
  let reason = '';
  const t = createTranslator({
    locale: intlLocale(lang),
    messages: messages as Record<string, never>,
    onError: (e) => {
      if (reason === '') reason = e.code;
    },
  });
  // ⚠ Always a values object: without one `createTranslator` takes a fast path that returns an unparsable message
  // or a missing variable raw, with no `onError` (measured on use-intl 4.14.9).
  const text = (t as unknown as (k: string, v: CopyVars) => unknown)(code, vars);
  if (reason !== '') return { text: null, reason };
  if (typeof text !== 'string') return { text: null, reason: 'NOT_A_STRING' };
  return { text, reason: '' };
}

/**
 * The text of `code` in `lang`, with `vars` interpolated. Falls back to `hu`, then to `[code]`; never throws.
 */
export function resolveCopy(code: string, vars?: CopyVars | null, lang: CopyLang = 'hu', opts?: ResolveOptions): string {
  const values = vars ?? {};
  const first = attempt(code, values, lang, opts);
  if (first.text !== null) return first.text;
  if (isStrictCode(code)) {
    // The model-facing text and the door's warnings: the core entry of the same language, then the core `hu` (6.5, 7.1).
    const core = attempt(code, values, lang, opts, true);
    console.warn(`[copy] ${code}: ${first.reason} in ${lang}, falling back to the core ${lang}`);
    if (core.text !== null) return core.text;
    const reasons = [`${core.reason} in the core ${lang}`];
    if (lang !== 'hu') {
      const coreHu = attempt(code, values, 'hu', opts, true);
      console.warn(`[copy] ${code}: ${core.reason} in the core ${lang}, falling back to the core hu`);
      if (coreHu.text !== null) return coreHu.text;
      reasons.push(`${coreHu.reason} in the core hu`);
    }
    console.warn(`[copy] ${code}: ${reasons.join(', ')}, showing the code`);
    return `[${code}]`;
  }
  if (lang !== 'hu') {
    const hu = attempt(code, values, 'hu', opts);
    console.warn(`[copy] ${code}: ${first.reason} in ${lang}, falling back to hu`);
    if (hu.text !== null) return hu.text;
    console.warn(`[copy] ${code}: ${hu.reason} in hu, showing the code`);
    return `[${code}]`;
  }
  console.warn(`[copy] ${code}: ${first.reason} in hu, showing the code`);
  return `[${code}]`;
}

/** A coded text resolved; the edge's one call. */
export function resolveCode(c: CopyCode, lang: CopyLang = 'hu', opts?: ResolveOptions): string {
  return resolveCopy(c.kod, c.vars, lang, opts);
}

/**
 * The messages of the Studio's nested client provider (`StudioHatter`): the site's global client namespaces (`nav`,
 * `error`, in the site's locale) plus the `studio` namespace in the UI language. Never `mcp`: the model-facing text
 * is not sent to a client.
 */
export function studioProviderMessages(site: CopyMessages, lang: CopyLang, tenant?: CopyMessages): CopyMessages {
  return { ...site, studio: studioMessages(lang, tenant).studio ?? {} };
}
