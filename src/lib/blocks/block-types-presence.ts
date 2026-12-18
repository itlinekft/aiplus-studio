/**
 * THE PRESENCE ANSWER OF `GET /api/block-types/?types=` — `live-block-types` design D1.
 *
 * The Studio asks the live build which of a page's tenant block types it registers, before a page that uses one is
 * published (the live build may be an older commit than the Studio's). Presence only, for the asked names: nothing is
 * listed that the caller did not name, no content, and a refusal is one fixed body that never echoes the request.
 *
 * Pure: the route passes the query string and the registered type names.
 */
import { mapLegacyTenantName } from './tenant-names.ts';

/** At most this many names per request. */
export const MAX_ASKED_TYPES = 20;

/** The names the route takes; the Studio's probe asks only these (`elo-tipusok.ts`). */
export const ASKABLE_TYPE_NAME = /^tenant-[a-z0-9-]{1,60}$/;
const NAME = ASKABLE_TYPE_NAME;

export type PresenceAnswer =
  | { status: 200; body: { schema: 1; present: string[] } }
  | { status: 400; body: { schema: 1; error: 'bad-types' } };

const BAD: PresenceAnswer = { status: 400, body: { schema: 1, error: 'bad-types' } };

/** `raw`: the value of the `types` query parameter (comma separated), or `null` when absent. */
export function presenceAnswer(raw: string | null, registered: readonly string[]): PresenceAnswer {
  if (raw === null || raw === '') return BAD;
  const asked = raw.split(',').map(mapLegacyTenantName);
  if (asked.length > MAX_ASKED_TYPES || !asked.every((n) => NAME.test(n))) return BAD;
  const have = new Set(registered);
  const present = [...new Set(asked)].filter((n) => have.has(n));
  return { status: 200, body: { schema: 1, present } };
}
