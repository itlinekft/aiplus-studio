'use client';

/**
 * One link of the page picker. A picked page opens on the tab it was picked from: the full view's tab row switches
 * without a reload, so the link follows the row's own event. With no tab row (the agent view) the link stays as given.
 */
import { useEffect, useState, type ReactNode } from 'react';

import { LAP_TABOK, TAB_AKTIV_ESEMENY, TAB_KULCS, type StudioTab } from '@/lib/studio/studio-tab';

export default function PickerLink({ href, path, className, children }: { href: string; path: string; className: string; children: ReactNode }) {
  const [tab, setTab] = useState<StudioTab | null>(null);
  useEffect(() => {
    const follow = (e: Event) => {
      const id = (e as CustomEvent<{ id?: StudioTab }>).detail?.id;
      // only the page tabs show the picker; another tab keeps the last one it was shown on
      if (id !== undefined && LAP_TABOK.includes(id)) setTab(id);
    };
    window.addEventListener(TAB_AKTIV_ESEMENY, follow);
    return () => window.removeEventListener(TAB_AKTIV_ESEMENY, follow);
  }, []);
  return (
    <a className={className} href={tab === null ? href : `${href}&${TAB_KULCS}=${tab}`} data-studio-lapvalaszto-ut={path}>
      {children}
    </a>
  );
}
