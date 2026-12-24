/**
 * The frame panel's save: the changed fields one by one, each on the version the one before it left.
 *
 * A refused VALUE (`rossz_argumentum`) does not stop the rest. Anything else does (a conflict, a missing right, no
 * answer at all), since the fields after it would meet the same. The returned version is always the last one written,
 * so a second save of the same form is not read as a colleague's change.
 *
 * ⚠ PURE MODULE: the client panel imports it.
 */
export type FrameFieldAnswer = { readonly ok: boolean; readonly hiba?: string; readonly verzio?: string; readonly irva?: boolean };

export type FrameSaveResult<P extends string, A> = {
  readonly version: string;
  readonly written: readonly P[];
  readonly refused: readonly { readonly path: P; readonly answer: A }[];
  /** `'unanswered'` = the request failed; an answer = it ended the run; `null` = every field was tried. */
  readonly stopped: { readonly path: P; readonly answer: A } | 'unanswered' | null;
};

export async function saveFrameFields<P extends string, A extends FrameFieldAnswer>(
  changes: readonly (readonly [P, unknown])[],
  version: string,
  save: (path: P, value: unknown, version: string) => Promise<A | null>,
): Promise<FrameSaveResult<P, A>> {
  let current = version;
  const written: P[] = [];
  const refused: { path: P; answer: A }[] = [];
  for (const [path, value] of changes) {
    const answer = await save(path, value, current);
    if (answer === null) return { version: current, written, refused, stopped: 'unanswered' };
    if (!answer.ok) {
      if (answer.hiba === 'rossz_argumentum') {
        refused.push({ path, answer });
        continue;
      }
      return { version: current, written, refused, stopped: { path, answer } };
    }
    if (answer.verzio) current = answer.verzio;
    if (answer.irva) written.push(path);
  }
  return { version: current, written, refused, stopped: null };
}
