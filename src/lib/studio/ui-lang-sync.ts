/**
 * The client side of the Studio's language write: one request in flight per instance, and the last pick wins.
 *
 * Two requests side by side could land out of order and store the earlier pick. So a pick made while a request runs
 * only remembers what is wanted; when the request ends and the wanted language differs from the one sent, exactly one
 * more request goes out with it. `onResult` hears the answer to the latest pick only, and a rejected request counts as
 * `{ok: false}`. One instance lives in one tab: two tabs are not ordered.
 *
 * Client-safe and pure: the request itself is the caller's `send`.
 */
import type { UiLangStoreReply } from './ui-lang-store.ts';
import type { StudioUiLang } from './ui-lang.ts';

export type UiLangSync = { readonly pick: (lang: StudioUiLang) => void };

export function createUiLangSync(
  send: (lang: StudioUiLang) => Promise<UiLangStoreReply>,
  onResult: (r: { ok: boolean }) => void,
): UiLangSync {
  let inFlight = false;
  let wanted: StudioUiLang;

  const run = async (sent: StudioUiLang): Promise<void> => {
    inFlight = true;
    let ok = false;
    try {
      ok = (await send(sent)).ok;
    } catch {
      ok = false;
    }
    if (wanted !== sent) return run(wanted);
    inFlight = false;
    onResult({ ok });
  };

  return {
    pick(lang) {
      wanted = lang;
      if (!inFlight) void run(lang);
    },
  };
}
