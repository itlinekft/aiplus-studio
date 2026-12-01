/**
 * The client catalogue's namespaces — split out of `clientMessages.ts` (`studio-i18n-en` D2) so a Node test can load
 * them without `next-intl/server`.
 *
 * ⚠ The Studio's own namespace (`studio`) is never global: `StudioHatter` gives it to its nested provider only, so it
 * never reaches a public page's payload. `mcp` reaches no client at all.
 */

/** What EVERY page needs on the client. Extend only with a reason. */
export const GLOBAL_CLIENT_NAMESPACES = ['nav', 'error'] as const;

/** Picks the named namespaces out of the catalogue; a missing one is skipped. */
export function pickNamespaces<M extends Record<string, unknown>>(messages: M, keys: readonly string[]): M {
  const out: Record<string, unknown> = {};
  for (const key of keys) {
    if (Object.hasOwn(messages, key)) out[key] = messages[key];
  }
  return out as M;
}
