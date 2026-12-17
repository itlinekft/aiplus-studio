/**
 * The person's sentence for a failed store write — `selfhost-design-handover-fixes` D2.
 *
 * Every store-writing save path asks this before its raw `err.message` fallback, so GitHub's English text never reaches
 * the person. It answers two cases only; a token, permission or rate-limit failure, a conflict and a planner's refusal
 * give `null`, and the caller's own sentence stays.
 *
 * ⚠ The log line carries codes only (principle 8): the status, the GraphQL error type and GitHub's request id, never the
 * message text.
 *
 * ⚠ The imports are RELATIVE (the studio modules are loaded by Node tests).
 */
import { ContentStoreOutcomeUnknownError } from '../content-store/contract.ts';
import { isHostInternalError } from '../content-store/store-git.ts';
import { resolveCopy, type CopyLang } from '../copy-resolver.ts';

/** GitHub's request id as its message quotes it: 2 to 8 hex groups between backticks (`C746:3A2B1C:…`). */
const GITHUB_REQUEST_ID = /`([0-9A-F]{1,16}(?::[0-9A-F]{1,16}){1,7})`/i;

export function storeErrorSentence(err: unknown, lang?: CopyLang): string | null {
  if (err instanceof ContentStoreOutcomeUnknownError) return resolveCopy('studio.save.storeOutcomeUnknown', null, lang);
  if (!isHostInternalError(err)) return null;
  const { status, graphqlType, message } = err as Error & { status?: number; graphqlType?: string };
  console.warn('[save] store_failed', {
    status: status ?? null,
    graphqlType: graphqlType ?? null,
    ghId: GITHUB_REQUEST_ID.exec(message)?.[1] ?? null,
  });
  return resolveCopy('studio.save.storeFailed', null, lang);
}
