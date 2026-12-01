/**
 * The Google verification tokens a page emits — `kereso-konzol` D6. A module of its own, with no import, because
 * `src/lib/seo.ts` is imported widely and must not pull the store or the Studio's authorisation in with it.
 */

/**
 * The descriptor's committed tokens, the deployment's `GOOGLE_SITE_VERIFICATION`, and the content repo's
 * (`kereso.json`), in that order, deduplicated; an empty value is no token.
 */
export function googleTokenek(rogzitett: readonly string[], env: string | undefined, futasideju: string | null | undefined): string[] {
  return [...new Set([...rogzitett, env?.trim(), futasideju?.trim()].filter((t): t is string => typeof t === 'string' && t !== ''))];
}
