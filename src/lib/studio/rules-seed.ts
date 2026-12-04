/**
 * THE OWN LINE'S STARTING RULES DOCUMENTS — `shared-studio-plugin` 3.4 (design D3).
 *
 * On a hosted site the provisioner writes the four `szabalyok/` documents at setup (`services/provisioner/src/
 * szabalyok.ts`). A self-hosted site has no provisioner, so the Studio writes the absent ones itself on the first
 * authenticated MCP call (`route.ts`, beside `elsoKapcsolat`): the three lists empty, and the default direction.
 *
 * - Create-if-absent: only a document that is absent is written; an existing one, valid or not, is left alone.
 * - The write carries the head read before it (`expectedVersion`), so two cold instances cannot both write. On a
 *   conflict it reads again and retries only while a document is still absent.
 * - It never breaks the call (principle 2: a seed that fails costs availability, not safety); the route logs and goes on.
 *
 * ⚠ Imports are RELATIVE with extensions; nothing here reads `services/` (it never ships in the core).
 */
import { ContentStoreConflictError, type ContentStore } from '../content-store/contract.ts';
import { assertContentWriteScope } from './content-scope.ts';
import { DIRECTION_KEY, RULE_LIST_KINDS, ruleListKey } from './rule-lists.ts';
import defaultDirection from './default-direction.json' with { type: 'json' };

/**
 * The default direction (`default-direction.json`, data, not code): the provisioner's `alap` starting kit
 * (`services/provisioner/szabalyok/alap.json`) with the „te” form of address, the provisioner's own default. A
 * provisioner test checks the two stay equal.
 */
export const DEFAULT_DIRECTION: Readonly<Record<string, unknown>> = defaultDirection;

/** The four starting documents, key → JSON text. */
export function startingRuleDocuments(): ReadonlyMap<string, string> {
  const docs = new Map<string, string>();
  for (const kind of RULE_LIST_KINDS) docs.set(ruleListKey(kind), `${JSON.stringify({ lista: kind, bejegyzesek: [] }, null, 2)}\n`);
  docs.set(DIRECTION_KEY, `${JSON.stringify(DEFAULT_DIRECTION, null, 2)}\n`);
  return docs;
}

export type RulesSeedResult = 'written' | 'present';

/** How many times a conflict is retried while a document is still absent. */
const MAX_ATTEMPTS = 3;

/** Writes the absent starting documents once. `present` when nothing was absent (or another call wrote them). */
export async function seedRuleDocuments(store: Pick<ContentStore, 'read' | 'head' | 'commit'>): Promise<RulesSeedResult> {
  const docs = startingRuleDocuments();
  for (let attempt = 1; ; attempt++) {
    const version = await store.head();
    const absent: string[] = [];
    for (const key of docs.keys()) if ((await store.read(key)) === null) absent.push(key);
    if (absent.length === 0) return 'present';
    assertContentWriteScope(absent);
    try {
      await store.commit(
        absent.map((path) => ({ op: 'put' as const, path, bytes: new TextEncoder().encode(docs.get(path)!) })),
        { message: `szabalyok: starting documents (own line, ${absent.length})`, expectedVersion: version },
      );
      console.info(`[szabalyok] own line: ${absent.length} starting rules document(s) written`);
      return 'written';
    } catch (err) {
      if (!(err instanceof ContentStoreConflictError) || attempt >= MAX_ATTEMPTS) throw err;
      console.info(`[szabalyok] own line: seed conflict (attempt ${attempt}) — reading again`);
    }
  }
}
