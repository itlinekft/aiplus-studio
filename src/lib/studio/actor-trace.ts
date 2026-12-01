/**
 * SZEREPLŐ-NYOM A LAP-DOKUMENTUMBAN — `studio-editor-identity` 6.1, 6.2.
 *
 * ## ⚠ A DOKUMENTUM a KI-t hordozza, a NAPLÓ a HOGYAN-t
 *
 * A `createdBy`/`updatedBy` MINDIG a megbízó EMBER azonosítója — akkor is, ha az írást
 * az agentje végezte. A delegálás nem homályosíthatja el a felelősséget.
 *
 * Az EREDET (`human` | `machine`) ezzel szemben NEM a dokumentumba megy, hanem az
 * audit-naplóba. Két külön tény, két külön helyen:
 *
 *   • „ki felel ezért a tartalomért" → a dokumentum, a JELEN állapotra
 *   • „ki mit csinált és hogyan, mikor" → a napló, a TÖRTÉNETRE
 *
 * A kettő összevonása mindkét kérdést elrontaná: egy dokumentum, ami az eredetet is
 * viszi, a legutóbbi írás módját mutatná a felelős helyett.
 *
 * ## ⚠⚠ KITALÁLT SZERZŐ SOHA
 *
 * A nyom nélküli, korábbi dokumentum ÉRVÉNYES marad, és a hiányzó mező `legacy`-ként
 * értendő. Egy visszamenőleg odaírt név ROSSZABB a hiánynál: a hiány LÁTSZIK, a hamis
 * név nem — és attól kezdve a napló és a dokumentum egymásnak mond ellent, anélkül hogy
 * bárki észrevenné.
 */
import type { Subject } from './types.ts';

/** Egy szereplő-mező feloldott alakja. */
export type Actor = { readonly kind: 'known'; readonly editorId: string } | { readonly kind: 'legacy' };

export const LEGACY: Actor = { kind: 'legacy' };

/**
 * Egy `createdBy`/`updatedBy` mező feloldása.
 *
 * ⚠ Az üres és a csak-whitespace érték is `legacy`: egy üres string nem „ismert
 * szerkesztő üres névvel", hanem hiányzó adat.
 */
export function actorOf(field: string | undefined): Actor {
  if (field === undefined) return LEGACY;
  const trimmed = field.trim();
  if (trimmed === '') return LEGACY;
  return { kind: 'known', editorId: trimmed };
}

/** A szereplő-mezők egy dokumentumon. Csak ezt a kettőt érintjük. */
export type ActorTrace = {
  readonly createdBy?: string;
  readonly updatedBy?: string;
};

/**
 * A nyom alkalmazása egy íráskor.
 *
 * - `updatedBy` MINDIG a megbízó ember.
 * - `createdBy` CSAK akkor íródik, ha még nincs — a létrehozó nem változhat.
 *
 * ⚠ A `legacy` dokumentum `createdBy`-ja NEM töltődik ki utólag. Aki ma ír egy 2024-es
 * dokumentumba, az nem a létrehozója — és odaírni a nevét pont a kitalált szerző esete
 * volna. A `createdBy` `legacy` marad, az `updatedBy` viszont az új szerkesztő lesz.
 */
export function applyActorTrace(existing: ActorTrace, subject: Subject): ActorTrace {
  const editorId = subject.editor.id;
  const created = actorOf(existing.createdBy);

  return {
    // ⚠ `known` esetén változatlanul átvesszük (a létrehozó megmarad), `legacy` esetén
    // NEM írjuk be az új szerkesztőt — a mező kimarad, és `legacy` is marad.
    ...(created.kind === 'known' ? { createdBy: created.editorId } : {}),
    updatedBy: editorId,
  };
}

/**
 * ÚJ dokumentum nyoma. Itt — és csak itt — kap a `createdBy` értéket.
 */
export function initialActorTrace(subject: Subject): ActorTrace {
  return { createdBy: subject.editor.id, updatedBy: subject.editor.id };
}

/**
 * Ember-olvasható alak a felületnek.
 *
 * ⚠ A `legacy` KIMONDOTT, nem üres string: a szerkesztőnek látnia kell, hogy nincs adat,
 * nem azt, hogy valaki névtelen.
 */
export function describeActor(actor: Actor): string {
  return actor.kind === 'legacy' ? 'legacy (nincs rögzített szerkesztő)' : actor.editorId;
}
