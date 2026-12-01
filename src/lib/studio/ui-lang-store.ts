/**
 * The editor's stored Studio language, the server side — `studio-editor-ui-lang` D2, D4 and review group 5.
 *
 * `storeOwnUiLang` is the switch's action without the Next.js wiring, so its branches are testable;
 * `restoreUiLangCookie` is what the three sign-in points call. Both fail open: a preference never fails a sign-in or a
 * switch (principle 2), and a log line names the editor id and the error name only, never the address.
 */
import { setOwnUiLang, type OperationDeps } from './editors/operations.ts';
import type { Throttle } from './login-throttle.ts';
import type { Editor, Subject } from './types.ts';
import { parseUiLang, restoredUiLangCookie } from './ui-lang.ts';

export type UiLangStoreReply = { readonly ok: boolean; readonly stored: boolean };

export type StoreOwnUiLangDeps = {
  readonly subject: () => Promise<Subject | null>;
  readonly operationDeps: () => OperationDeps;
  /** Per editor id: a signed-in editor cannot turn the switch into a commit loop (security review, Medium). */
  readonly throttle: Throttle;
  readonly log: (line: string) => void;
};

export async function storeOwnUiLang(raw: unknown, deps: StoreOwnUiLangDeps): Promise<UiLangStoreReply> {
  const lang = parseUiLang(raw);
  if (lang === null) return { ok: false, stored: false };

  const subject = await deps.subject();
  // Without a session the cookie the switch already wrote is the whole effect (sign-in and invite pages).
  if (subject === null) return { ok: true, stored: false };

  if (!deps.throttle.tryConsume(`ui-lang:${subject.editor.id}`)) {
    deps.log(`[studio.uiLang] not stored — ${subject.editor.id} throttled`);
    return { ok: false, stored: false };
  }

  try {
    await setOwnUiLang(subject, lang, deps.operationDeps());
    return { ok: true, stored: true };
  } catch (e) {
    deps.log(`[studio.uiLang] not stored — ${subject.editor.id} ${e instanceof Error ? e.name : 'unknown'}`);
    return { ok: false, stored: false };
  }
}

/**
 * The language cookie a sign-in sets from the editor's stored `uiLang`, or `null` (none stored, or the read failed).
 * A failed read is logged and skipped: the sign-in itself goes on.
 */
export async function restoreUiLangCookie(
  editorId: string,
  get: (id: string) => Promise<Editor | null>,
  log: (line: string) => void,
): Promise<ReturnType<typeof restoredUiLangCookie>> {
  try {
    return restoredUiLangCookie((await get(editorId))?.uiLang);
  } catch (e) {
    log(`[studio.login] uiLang not restored — ${editorId} ${e instanceof Error ? e.name : 'unknown'}`);
    return null;
  }
}
