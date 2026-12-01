'use client';

/**
 * The agent view's theme switch — `studio-agent-view-light` D3.
 *
 * It holds the theme in its own state, seeded from the server's value, writes the cookie and sets the attribute on its
 * `[data-studio-tema]` ancestor: no reload, no remount (the door registers from mounted panels, `studio-keret.tsx`).
 * The server renders the same value on the next request.
 */
import { useTranslations } from 'next-intl';
import { useRef, useState } from 'react';

import { masikTema, temaSutiSor, type StudioTema } from '@/lib/studio/tema';

export default function TemaValto({ kezdo }: { kezdo: StudioTema }) {
  const [tema, setTema] = useState<StudioTema>(kezdo);
  const gomb = useRef<HTMLButtonElement>(null);
  const cel = masikTema(tema);
  const t = useTranslations();
  const cimke = (tema: StudioTema) => (tema === 'vilagos' ? t('studio.theme.light') : t('studio.theme.dark'));

  const valt = () => {
    document.cookie = temaSutiSor(cel);
    gomb.current?.closest('[data-studio-tema]')?.setAttribute('data-studio-tema', cel);
    setTema(cel);
  };

  return (
    <button
      ref={gomb}
      type="button"
      onClick={valt}
      data-tema-valto={tema}
      aria-label={t('studio.theme.switchOn', { tema: cimke(cel) })}
      title={cimke(cel)}
      className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-neutral-800 text-neutral-400 hover:border-neutral-600 hover:text-neutral-100"
    >
      {tema === 'vilagos' ? (
        <svg aria-hidden viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" />
        </svg>
      ) : (
        <svg aria-hidden viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="12" cy="12" r="4" />
          <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
        </svg>
      )}
    </button>
  );
}
