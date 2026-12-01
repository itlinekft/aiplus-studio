/**
 * The page pane's store and its CAS anchor: one snapshot, one owner (the lost update of a trimmed gallery).
 *
 * Invariant: a store's baseline document and its CAS anchor come from ONE snapshot (a committed server prop, or a
 * re-read answer), and only that store's own successful save moves its anchor. A stale store can then at worst get a
 * `konfliktus`; it can never write an older document over a newer one, whatever the timing of renders and answers.
 * Retiring a replaced store is noise control on top of that, not what keeps the data safe.
 *
 * The component only wires this module: `storeSession` sits inside each built store, the `on…` functions decide when a
 * new store is built and from which snapshot. Everything here is pure or owns only its own closure, so a test drives it
 * with the real editor store and a CAS server, not with a copy of the component.
 */
import type { ContentVersion } from '@/lib/content-store/contract';
import { RETIRED_STORE_REFUSAL } from './reload-anchor.ts';

/** A document and the CAS anchor it was read at. A store is built only from a whole one. */
export type Snapshot<D> = { readonly doc: D; readonly anchor: ContentVersion };

/** What a save answers; `verzio` is the new head after a successful save. */
type SaveAnswerLike = { ok: boolean; verzio?: string };

/** How many of the pane's own save oids are remembered (an echo older than that is a rebuild at worst). */
export const OWN_SAVES_KEPT = 32;

export type StoreSession<D, V extends SaveAnswerLike> = {
  /**
   * Queues a save. Saves run one after the other, each sent with the anchor the previous one returned. A save of a
   * retired store is refused without being sent; one already in flight when the store is retired comes back with
   * `stale: true`, and its version moves nothing.
   */
  save: (doc: D) => Promise<(V & { stale?: true }) | typeof RETIRED_STORE_REFUSAL>;
  /** The anchor this store's next save is sent with. */
  anchor: () => ContentVersion;
  retire: () => void;
  retired: () => boolean;
};

/**
 * One store's save path: its own anchor, from the snapshot it was built from, and one serialised queue. Nothing but
 * this store's own successful save writes the anchor. `onOwnSave` hears each such oid (not a retired store's).
 */
export function storeSession<D, V extends SaveAnswerLike>(o: {
  anchor: ContentVersion;
  send: (doc: D, anchor: ContentVersion) => Promise<V>;
  onOwnSave?: (oid: string) => void;
}): StoreSession<D, V> {
  let anchor = o.anchor;
  let retired = false;
  let tail: Promise<unknown> = Promise.resolve();
  return {
    save: (doc) => {
      const run = tail.then(async () => {
        if (retired) return RETIRED_STORE_REFUSAL;
        const v = await o.send(doc, anchor);
        if (retired) return { ...v, stale: true as const };
        if (v.ok && typeof v.verzio === 'string') {
          anchor = { oid: v.verzio };
          o.onOwnSave?.(v.verzio);
        }
        return v;
      });
      // a failed send must not stop the queue; the caller still gets its rejection
      tail = run.catch(() => undefined);
      return run;
    },
    anchor: () => anchor,
    retire: () => {
      retired = true;
    },
    retired: () => retired,
  };
}

/** The pane's memory between commits. */
export type PaneState = {
  /** The oid of the last committed server prop (`door-reload-after-conflict` D3: only a CHANGED prop counts). */
  readonly lastPropOid: string;
  /** Oids the pane's own stores saved, newest last, at most `OWN_SAVES_KEPT`. */
  readonly ownSaves: readonly string[];
  /** A publish, discard, withdraw, visibility change or revert of the open page succeeded; its re-read is running. */
  readonly resolving: boolean;
};

export function initialPane(propOid: string): PaneState {
  return { lastPropOid: propOid, ownSaves: [], resolving: false };
}

/** A successful save of the committed store: remembered, so its echo in a later prop rebuilds nothing. */
export function onSaveAnswer(s: PaneState, oid: string): PaneState {
  const ownSaves = [...s.ownSaves.filter((x) => x !== oid), oid].slice(-OWN_SAVES_KEPT);
  return { ...s, ownSaves };
}

/** What the committed store says about itself when a prop is weighed. */
export type StoreView = { readonly anchor: ContentVersion; readonly unsaved: boolean };

/**
 * A server prop was committed. A new store is built from it only when the prop CHANGED, is not the echo of one of the
 * pane's own saves, is not already the store's anchor, and the store has no unsaved work. With unsaved work the store
 * stays: its next save conflicts, and the conflict banner offers the re-read (no silent loss, no silent rebuild).
 * While a resolved action's re-read runs, the re-read builds the store, so a prop only moves `lastPropOid`.
 */
export function onCommittedProp<D>(
  s: PaneState,
  prop: Snapshot<D>,
  store: StoreView,
): { state: PaneState; build: Snapshot<D> | null } {
  if (prop.anchor.oid === s.lastPropOid) return { state: s, build: null };
  const state = { ...s, lastPropOid: prop.anchor.oid };
  if (s.resolving) return { state, build: null };
  if (s.ownSaves.includes(prop.anchor.oid) || store.anchor.oid === prop.anchor.oid || store.unsaved) {
    return { state, build: null };
  }
  return { state, build: prop };
}

/**
 * A publish, discard, withdraw, visibility change or door revert of the open page answered ok. The caller retires the
 * committed store at once (its anchor is behind the server now) and re-reads the page; `onReread` builds from that.
 */
export function onResolved(s: PaneState): PaneState {
  return { ...s, resolving: true };
}

/**
 * A re-read answered. The store is built from the answer, document and anchor together. A failed re-read after a
 * resolved action falls back to the last committed prop, so the pane is never left with a retired store only.
 */
export function onReread<D>(
  s: PaneState,
  answer: Snapshot<D> | null,
  lastProp: Snapshot<D>,
): { state: PaneState; build: Snapshot<D> | null } {
  const state = { ...s, resolving: false };
  if (answer !== null) return { state, build: answer };
  return { state, build: s.resolving ? lastProp : null };
}

/** The door's applied writes that move the OPEN page's head (the menu exception is a menu record, not the page). */
const OPEN_PAGE_WRITES: ReadonlySet<string> = new Set([
  'archivalas',
  'lathatova',
  'kozzetetel',
  'visszavonas',
  'visszaallitas',
  'kozzetetel-elesites',
]);

/** Whether an applied door write of `kind` on `target` changed the page open in the pane (`open`). */
export function writesOpenPage(kind: string, target: string, open: string): boolean {
  const norm = (p: string) => p.replace(/^\/+|\/+$/g, '');
  return OPEN_PAGE_WRITES.has(kind) && norm(target) === norm(open);
}
