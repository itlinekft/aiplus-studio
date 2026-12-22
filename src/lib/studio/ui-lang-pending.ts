/**
 * What the language switch leaves for the next page of the same tab, when a full load replaces the page before a press
 * has ended (box 77): the pressed language, and the write that was still running.
 *
 * Two short records in the tab's `sessionStorage`, each a language and a timestamp. The press is read once. A browser
 * that refuses storage means "no marker": the load then shows no status line, never an error.
 *
 * Client-safe and pure: the store and the clock are the caller's.
 */
import { parseUiLang, type StudioUiLang } from './ui-lang.ts';

export const PENDING_SWITCH_KEY = 'studio.uiLang.pendingSwitch';
export const WRITE_IN_FLIGHT_KEY = 'studio.uiLang.writeInFlight';

/** A record older than this is of no press the person is still waiting for. */
const FRESH_MS = 60_000;

/** How long a write is given to commit or fail, from the moment its request left (measured writes take 1.5–3 s). */
const WRITE_WINDOW_MS = 8_000;

type MarkerStore = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
type Mark = { readonly lang: StudioUiLang; readonly at: number };

export type PendingSwitch = { readonly lang: StudioUiLang; readonly inFlight: Mark | null };

function keep(store: () => MarkerStore, key: string, mark: Mark): void {
  try {
    store().setItem(key, JSON.stringify(mark));
  } catch {
    // no storage: a page load shows no end of this press
  }
}

function drop(store: () => MarkerStore, key: string): void {
  try {
    store().removeItem(key);
  } catch {
    // no storage: nothing was kept
  }
}

/** A record that parses and is fresh; a timestamp in the future is not. */
function readMark(raw: string | null, now: number): Mark | null {
  if (raw === null) return null;
  try {
    const v = JSON.parse(raw) as { lang?: unknown; at?: unknown } | null;
    const lang = parseUiLang(v?.lang);
    const at = v?.at;
    if (lang === null || typeof at !== 'number') return null;
    const age = now - at;
    return age >= 0 && age <= FRESH_MS ? { lang, at } : null;
  } catch {
    return null;
  }
}

/** A press not yet ended; a later one overwrites it, so it holds the last pick. */
export function keepPendingSwitch(store: () => MarkerStore, lang: StudioUiLang, now: number): void {
  keep(store, PENDING_SWITCH_KEY, { lang, at: now });
}

export function clearPendingSwitch(store: () => MarkerStore): void {
  drop(store, PENDING_SWITCH_KEY);
}

/**
 * Records the write that just left, unless an earlier one is still unanswered: the record holds the earliest write the
 * server may still commit. Measured (case (c) of REQ-STUDIO-UI-LANG-008): a page load cuts the old page's request off,
 * its queue at once starts the wanted language, and overwriting here made the loaded page see that one and not wait.
 */
export function markWriteStarted(store: () => MarkerStore, lang: StudioUiLang, now: number): void {
  try {
    const earlier = readMark(store().getItem(WRITE_IN_FLIGHT_KEY), now);
    // Past its write window an unanswered record (a real network failure) holds nothing back: the new write replaces it.
    if (earlier !== null && now - earlier.at <= WRITE_WINDOW_MS) return;
  } catch {
    // a store that cannot be read cannot be written either: no record
    return;
  }
  keep(store, WRITE_IN_FLIGHT_KEY, { lang, at: now });
}

export function markWriteEnded(store: () => MarkerStore): void {
  drop(store, WRITE_IN_FLIGHT_KEY);
}

/** The pending press of the replaced page, once: both records are removed before either is judged. */
export function takePendingSwitch(store: () => MarkerStore, now: number): PendingSwitch | null {
  try {
    const kept = store();
    const press = kept.getItem(PENDING_SWITCH_KEY);
    const write = kept.getItem(WRITE_IN_FLIGHT_KEY);
    kept.removeItem(PENDING_SWITCH_KEY);
    kept.removeItem(WRITE_IN_FLIGHT_KEY);
    const found = readMark(press, now);
    return found === null ? null : { lang: found.lang, inFlight: readMark(write, now) };
  } catch {
    return null;
  }
}

/**
 * How long the re-send of the last pick waits. A write of another language still running at the load could otherwise
 * commit after it and leave the earlier pick stored; the server has no way to order the two requests.
 */
export function resendDelay(found: PendingSwitch, now: number): number {
  const { inFlight } = found;
  if (inFlight === null || inFlight.lang === found.lang) return 0;
  return Math.max(0, inFlight.at + WRITE_WINDOW_MS - now);
}
