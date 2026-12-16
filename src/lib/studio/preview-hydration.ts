/**
 * Post-hydration coordination between the Studio preview iframe and its parent `Elonezet` wrapper (`BH-16`).
 *
 * The preview document is a Next.js App Router SSR page that hydrates with React after `iframe.onLoad`.
 * Mutating the iframe's DOM (`--studio-vh`, `data-studio-horgony`, agent header/footer hiding) before React
 * finishes hydrating causes a React hydration mismatch error on every preview load.
 *
 * `PreviewHydrated` (`src/components/studio/preview-hydrated.tsx`) sets `PREVIEW_HYDRATED_FLAG` and dispatches
 * `PREVIEW_HYDRATED_EVENT` inside `useEffect` once hydration commits. `afterIframeHydrated` waits for that signal
 * (or runs immediately if already set), with a short fallback timer for preview pages that do not mount the beacon.
 */

export const PREVIEW_HYDRATED_EVENT = 'studio:preview-hydrated';
export const PREVIEW_HYDRATED_FLAG = '__studioPreviewHydrated';

export type PreviewHydrationWindow = {
  readonly [PREVIEW_HYDRATED_FLAG]?: unknown;
  addEventListener(type: string, listener: () => void, options?: { once?: boolean }): void;
  removeEventListener(type: string, listener: () => void): void;
  setTimeout(callback: () => void, ms: number): ReturnType<typeof setTimeout>;
  clearTimeout(id: ReturnType<typeof setTimeout>): void;
};

/**
 * Invoke `onReady` once the preview iframe's React tree has hydrated, and return a cancel function.
 * Runs synchronously when the iframe already signalled hydration; otherwise waits for `PREVIEW_HYDRATED_EVENT`
 * with a fallback timer (`fallbackMs`) so pages without the beacon still attach reliably.
 */
export function afterIframeHydrated(
  win: PreviewHydrationWindow | null | undefined,
  onReady: () => void,
  fallbackMs = 250,
): () => void {
  if (!win) return () => {};
  if (win[PREVIEW_HYDRATED_FLAG] === true) {
    onReady();
    return () => {};
  }

  let done = false;
  const finish = () => {
    if (done) return;
    done = true;
    win.removeEventListener(PREVIEW_HYDRATED_EVENT, finish);
    win.clearTimeout(timer);
    onReady();
  };

  win.addEventListener(PREVIEW_HYDRATED_EVENT, finish, { once: true });
  const timer = win.setTimeout(finish, fallbackMs);

  return () => {
    if (done) return;
    done = true;
    win.removeEventListener(PREVIEW_HYDRATED_EVENT, finish);
    win.clearTimeout(timer);
  };
}
