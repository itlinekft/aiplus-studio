'use client';

import { useEffect } from 'react';

import { PREVIEW_HYDRATED_EVENT, PREVIEW_HYDRATED_FLAG } from '@/lib/studio/preview-hydration';

/**
 * Signals to the parent Studio `Elonezet` wrapper that React hydration inside the preview iframe
 * has committed (`BH-16`), preventing pre-hydration DOM mutations (`--studio-vh`, `data-studio-horgony`).
 */
export default function PreviewHydrated() {
  useEffect(() => {
    const win = window as unknown as Record<string, unknown>;
    win[PREVIEW_HYDRATED_FLAG] = true;
    window.dispatchEvent(new Event(PREVIEW_HYDRATED_EVENT));
  }, []);
  return null;
}
