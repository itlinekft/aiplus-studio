/** The branch head, or the named refusal for a content repo with no commit yet (exit 4). */
import { AdminError, EXIT } from './exit.mjs';
import { msg } from './messages.mjs';

export async function headOrRefuse(store, branch) {
  try {
    return await store.head();
  } catch (e) {
    // the git store's named error for a branch with no head (`store-git.ts`, „seedelt-e a repó?”)
    if (/seedelt-e a rep/.test(String(e?.message))) throw new AdminError(EXIT.REFUSED, msg('emptyRepo', { branch: branch ?? '?' }));
    throw e;
  }
}
