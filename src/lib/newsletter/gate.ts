/**
 * A SIGNUP GOES PUBLIC ONLY WITH A READY NEWSLETTER — `studio-newsletter` D6, spec `newsletter`
 * („A page with a signup goes public only with its privacy link and a ready newsletter module").
 *
 * Run where a page becomes PUBLIC, never on a draft save: the publish builders (`kozzetetelIrasok` for a visible
 * result, `kozzetetelElesitesIrasok`) and the go-live of a hidden or scheduled page (`planPublishState`). Each of those
 * takes only the store, so the state is read here from that store and `process.env` (`newsletterState`'s `env` is
 * required): no optional dependency that could fail open. No override: a visitor's address would meet `unavailable`.
 *
 * The integrations document is read only when the document carries a signup, so a page without one costs nothing.
 *
 * ⚠ RELATIVE imports with extensions: Node tests load it.
 */
import type { PageDocument } from '../blocks/block-model.ts';
import type { ContentStore } from '../content-store/contract.ts';
import { resolveCopy, type CopyLang } from '../copy-resolver.ts';
import { readIntegrations } from '../integrations/document.ts';
import { hasNewsletter } from './block.ts';
import { newsletterState } from './state.ts';

const LABEL = '[newsletter:gate]';

/** The refusal's catalogue keys (`messages/mag/*.json`). */
export const NOT_READY_KEY = 'studio.publishGate.newsletterNotReady';
export const OFF_KEY = 'studio.publishGate.newsletterOff';

/** The fixed refusal when the document carries a signup and the newsletter is not ready, otherwise `null`. */
export async function newsletterReadinessRefusal(
  store: ContentStore,
  doc: PageDocument,
  page: string,
  locale: string,
  env: Readonly<Record<string, string | undefined>>,
  lang: CopyLang = 'hu',
): Promise<string | null> {
  const blocks = doc.blocks.filter((b) => hasNewsletter(b.type, b.props)).map((b) => b.id);
  if (blocks.length === 0) return null;
  const st = newsletterState(await readIntegrations(store), env);
  if (st.state === 'ready') return null;
  console.warn(`${LABEL} publish refused: ${page} (${locale}) has ${blocks.length} signup(s) and the newsletter is ${st.state}`);
  return st.state === 'off' ? resolveCopy(OFF_KEY, {}, lang) : resolveCopy(NOT_READY_KEY, { missing: st.missing.join(', ') }, lang);
}
