'use client';

import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { copyText } from './copy-text';

/**
 * A small copy button — `kereso-konzol` D8: the service account's e-mail the person pastes into Search Console. When
 * the clipboard is not available (an embedded panel may refuse it), the text stays selectable beside it.
 */
export default function MasolGomb({ szoveg, felirat }: { szoveg: string; felirat?: string }) {
  const [allapot, setAllapot] = useState<'alap' | 'kesz' | 'nem-ment'>('alap');
  const t = useTranslations();
  return (
    <button
      type="button"
      className="ml-2 border border-neutral-700 px-2 py-0.5 text-[11px] text-neutral-200 hover:border-neutral-500"
      data-masol-gomb=""
      onClick={async () => {
        setAllapot((await copyText(szoveg)) ? 'kesz' : 'nem-ment');
      }}
    >
      {allapot === 'kesz'
        ? t('studio.copyButton.copied')
        : allapot === 'nem-ment'
          ? t('studio.copyButton.selectAndCopy')
          : (felirat ?? t('studio.copyButton.copy'))}
    </button>
  );
}
