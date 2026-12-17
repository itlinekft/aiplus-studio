/** A store whose writes GitHub fails with an internal error — `selfhost-design-handover-fixes` 1.5. Invented ids. */
import type { ContentStore } from '../../content-store/contract.ts';

export const GITHUB_ID = 'C746:1A2B3C:4D5E6F:7A8B9C:67612345';

export const githubInternalError = (): Error =>
  new Error(
    `Something went wrong while executing your query on 2026-12-17T10:11:12Z. Please include \`${GITHUB_ID}\` when reporting this issue.`,
  );

/** The same store, but every write fails with `error`. */
export const failingWrites = (store: ContentStore, error: Error): ContentStore => ({ ...store, commit: () => Promise.reject(error) });
