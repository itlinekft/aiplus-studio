/**
 * AUDIT-NAPLÓ — APPEND-ONLY, SZÁRMAZTATOTT EREDETTEL — `studio-editor-identity` 6.3–6.5.
 *
 * ## ⚠⚠ A SIKERTELEN NAPLÓZÁS MEGÁLLÍTJA A MŰVELETET
 *
 * Ez szigorítás, és szándékos. Egy naplózatlan írás pontosan az a művelet, amiről utólag
 * nem lehet megmondani, ki tette — tehát ha választani kell a naplózatlan írás és az
 * elutasítás között, az ELUTASÍTÁS a helyes.
 *
 * ### A sorrend, és miért ez
 *
 * A `withAudit` ELŐBB ír naplóbejegyzést (`pending`), és CSAK UTÁNA futtatja a műveletet.
 *
 * A fordított sorrend nem tudná teljesíteni a követelményt: ha a művelet lefut, és a
 * naplózás bukik, a művelet MÁR MEGTÖRTÉNT — nincs mit elutasítani. Így viszont a
 * naplózás bukása a műveletet MEG SEM INDÍTJA.
 *
 * ⚠ Az ár vállalt és kimondott: létezhet `pending` bejegyzés olyan műveletről, ami aztán
 * elbukott. Ezt a kimenet-bejegyzés (`ok` / `failed`) oldja fel. A csere — naplózatlan
 * írás — sokkal rosszabb: az elbukott művelet naplóbejegyzése ZAJ, a naplózatlan írás
 * viszont VAKFOLT.
 *
 * ## A napló nem a tartalom-tárba megy
 *
 * MCP-hívásonként egy commit elviselhetetlen zajt adna a tartalom-tár történetében —
 * ugyanaz az ok, amiért a volatilis írások sem commitolnak (`editors/store.ts` 1.4).
 */
import type { SubjectOrigin } from '../types.ts';

/** Egy bejegyzés állapota. A `pending` a művelet ELŐTT íródik. */
export type AuditOutcome = 'pending' | 'ok' | 'failed';

export type AuditEntry = {
  /** ISO időbélyeg. */
  readonly at: string;
  /** A MEGBÍZÓ szerkesztő azonosítója — agent-írásnál is az ember. */
  readonly subjectId: string;
  /**
   * ⚠ A BELÉPÉSI PONTBÓL származtatva (`api-auth.ts` D3). A hívó nem állíthatja.
   * Ez az a mező, amiért a napló egyáltalán megkülönböztethetővé teszi az agent-írást.
   */
  readonly origin: SubjectOrigin;
  /** Mi történt — pl. `page.write`, `editor.invite`, `secret.revoke`. */
  readonly action: string;
  /** Mire — dokumentum-kulcs, szerkesztő-azonosító. A napló erre SZŰRHETŐ. */
  readonly resource: string;
  readonly outcome: AuditOutcome;
  /** Az azonos művelethez tartozó `pending` és kimenet-bejegyzés összekötője. */
  readonly correlationId: string;
  /**
   * A KÉTFÁZISÚ megerősítés terv-azonosítója — `studio-destructive-ops` 4.5.
   *
   * ⚠ CSAK akkor van itt, ha a művelet TERVVEL jött. A hiánya önmagában nem szabálytalan
   * (az emberi gomb nem ad tervet), de `origin: 'machine'` MELLETT a hiánya az: a
   * `requireConfirmedDestructive` épp azt nem engedi át. A naplóban a kettő EGYÜTT áll,
   * mert az utólagos kérdés mindig az, hogy egy GÉP-írás mire hivatkozva történt.
   */
  readonly tervAzonosito?: string;
  /**
   * `scheduled-publish` 2.2: the UTC time a go-live was scheduled for. Present only on a scheduled go-live; a plain
   * go-live has none. The later question it answers: who set this page to appear at that time.
   */
  readonly scheduledFor?: string;
  /**
   * `shared-studio-plugin` D4: the codes a check recorded on this call (for example `named_client`, `banned_phrase`,
   * `rule_lists_skipped`), on the outcome entry only. Codes, never a matched value (principle 8). Absent when none.
   */
  readonly codes?: readonly string[];
};

/** A napló háttere. Append-only: nincs `update`, nincs `delete`. */
export type AuditBackend = {
  append(entry: AuditEntry): Promise<void>;
  /** ⚠ Erőforrásra szűrhető — enélkül a napló olvashatatlan lenne. */
  list(filter?: { resource?: string; subjectId?: string }): Promise<readonly AuditEntry[]>;
};

export class AuditWriteError extends Error {
  constructor(cause: unknown) {
    super(
      '[studio/audit] writing the audit entry failed, so the operation did NOT start. ' +
        'An unaudited write is an operation nobody can later attribute — ' +
        `so refusing is right. Cause: ${cause instanceof Error ? cause.message : String(cause)}`,
    );
    this.name = 'AuditWriteError';
  }
}
