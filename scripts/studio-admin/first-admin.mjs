/**
 * `first-admin`: the editor list with one active admin, by a conditional first write
 * (studio-self-host-mode D8): `head()`, `read(editors.json) === null` at that head, one commit anchored
 * on it. A list that exists, or appears between the read and the write, is the refusal (exit 4).
 * The editor store's runtime keeps treating a missing list as an error (`EditorStoreMissingError`).
 */
import { randomUUID } from 'node:crypto';

import { ContentStoreConflictError } from '../../src/lib/content-store/contract.ts';
import { EDITORS_KEY } from '../../src/lib/studio/content-scope.ts';
import { serializeEditorsDoc } from '../../src/lib/studio/editors/store.ts';
import { AdminError, EXIT } from './exit.mjs';
import { headOrRefuse } from './head.mjs';
import { msg } from './messages.mjs';

export function firstAdminDoc({ id, email, displayName, passwordHash, now }) {
  return {
    schema: 1,
    editors: [
      {
        id,
        kind: 'human',
        email,
        displayName,
        role: 'admin',
        status: 'active',
        tokenVersion: 1,
        secrets: [],
        passwordHash,
        passwordSetAt: now.toISOString(),
      },
    ],
  };
}

export async function firstAdmin(store, { email, displayName, passwordHash, now = new Date(), newId = randomUUID, branch }) {
  const head = await headOrRefuse(store, branch);
  if ((await store.read(EDITORS_KEY)) !== null) throw new AdminError(EXIT.REFUSED, msg('editorsExist'));
  const id = newId();
  const doc = firstAdminDoc({ id, email: email.trim(), displayName: displayName.trim(), passwordHash, now });
  try {
    await store.commit([{ op: 'put', path: EDITORS_KEY, bytes: serializeEditorsDoc(doc) }], {
      message: `studio:admin — first-admin: ${id}`,
      expectedVersion: head,
    });
  } catch (e) {
    if (e instanceof ContentStoreConflictError) throw new AdminError(EXIT.REFUSED, msg('editorsExist'));
    throw e;
  }
  return { id };
}
