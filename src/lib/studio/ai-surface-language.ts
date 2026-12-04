/**
 * THE AI-SURFACE LANGUAGE — `studio-i18n-en` D6 (C12 rule 3, `aiplus-ux-language v1`).
 *
 * The site setting `aiSurfaceLanguage` (`berlo.json`, rendered by `tenant:init` into `src/tenant/nyelvek.ts`) chooses
 * the language of the Studio's model-facing text: tool descriptions, server instructions, `nextStep` sentences and
 * parameter descriptions. `hu` (the default), `en`, or `both` (Hungarian first, then English).
 *
 * ⚠ The read goes through a namespace import and a typed cast, never `ny.aiSurfaceLanguage`: an older tenant's
 * `nyelvek.ts` has no such export, and a plain property access fails `tsc` there (TS2339, measured).
 * `ai-surface-language.test.ts` typechecks this module against an old-shape fixture, and runs it against a module mock
 * that exports only `locales` and `defaultLocale`.
 *
 * ⚠ Only the Studio route reads the setting. The catalogue builders take the language as an explicit parameter, so a
 * core test reads no tenant setting and passes in a tenant tree whose setting is `both`.
 *
 * ⚠ Imports are RELATIVE with extensions: Node `--experimental-strip-types` loads it.
 */
import * as ny from '../../tenant/nyelvek.ts';

import type { CopyLang } from '../copy-resolver.ts';

export const AI_SURFACE_LANGUAGES = ['hu', 'en', 'both'] as const;
export type AiSurfaceLanguage = (typeof AI_SURFACE_LANGUAGES)[number];

/** A value from outside, through the closed set: anything else is the default, `hu`. */
export function parseAiSurfaceLanguage(v: unknown): AiSurfaceLanguage {
  return (AI_SURFACE_LANGUAGES as readonly unknown[]).includes(v) ? (v as AiSurfaceLanguage) : 'hu';
}

/** The tenant's setting; `hu` when the tenant's `nyelvek.ts` does not export it. */
export function aiSurfaceLanguage(): AiSurfaceLanguage {
  return parseAiSurfaceLanguage((ny as { aiSurfaceLanguage?: 'hu' | 'en' | 'both' }).aiSurfaceLanguage ?? 'hu');
}

/** The languages a description or the instructions carry, in order: `both` is Hungarian first, then English. */
export function descriptionLangs(lang: AiSurfaceLanguage): readonly CopyLang[] {
  return lang === 'both' ? ['hu', 'en'] : [lang];
}

/**
 * The one language of tool results (`nextStep`, findings): `both` uses Hungarian, the first language. The model
 * answers the person in the person's language anyway.
 */
export function resultLang(lang: AiSurfaceLanguage): CopyLang {
  return lang === 'en' ? 'en' : 'hu';
}
