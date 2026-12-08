'use client';

/**
 * THE PAGE AREA WHEN A PAGE'S DRAFT CANNOT BE SHOWN — a draft a discarded design left behind holds block types the
 * registry no longer has (`resolveEditorPage`).
 *
 * Measured 2026-12-08 on a demo tenant: this state answered a server error, so the person had no button to drop the
 * draft and Claude (rightly) would not drop it for them. The card is that button: the Studio's own discard
 * (`elvetDraftAction`, the same one the action bar's „Elvetés…” calls), behind the same confirmation, with the same
 * sentence about what is lost.
 *
 * The editor is not mounted here on purpose: opened on the published version, its next save would overwrite the kept
 * draft without a word.
 */
import { useTranslations } from 'next-intl';
import { useState } from 'react';

import { elvetDraftAction } from '@/app/[locale]/(studio)/studio/actions';
import type { ContentVersion } from '@/lib/content-store/contract';

export type UnreadableDraftCardProps = {
  page: string;
  /** Every language that has a draft of this page: the discard drops them together, and the confirmation says so. */
  draftLocales: readonly string[];
  /** Whether a published version exists; without one the discard removes the page. */
  hasPublished: boolean;
  /** The `content.publish` capability. A convenience: the server decides again. */
  canPublish: boolean;
  /** The store head at render: the discard's compare-and-set anchor. */
  expectedVersion: ContentVersion;
};

export default function UnreadableDraftCard({ page, draftLocales, hasPublished, canPublish, expectedVersion }: UnreadableDraftCardProps) {
  const t = useTranslations();
  const [asking, setAsking] = useState(false);
  const [running, setRunning] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  const discard = async () => {
    setRunning(true);
    setFailure(null);
    try {
      // on success the action revalidates the Studio, and this card gives way to the editor (or to the page list)
      const answer = await elvetDraftAction(page, expectedVersion);
      if (!answer.ok) setFailure(answer.uzenet);
    } finally {
      setRunning(false);
      setAsking(false);
    }
  };

  const button = 'rounded border border-neutral-500 px-3 py-1.5 text-sm text-neutral-100 hover:bg-neutral-800 disabled:opacity-50';
  return (
    <section className="border border-amber-500/60 bg-amber-500/10 px-3 py-3 text-sm text-amber-100" data-studio-draft-unreadable={page}>
      <p className="font-semibold">{t('studio.home.draftUnreadableTitle', { lap: page })}</p>
      <p className="mt-1">{t('studio.home.draftUnreadableWhy')}</p>
      <p className="mt-1">
        {t(hasPublished ? 'studio.home.draftUnreadableLiveKept' : 'studio.home.draftUnreadableOnlyDraft', { button: t('studio.actionBar.discardEllipsis') })}
      </p>
      {!canPublish ? (
        <p className="mt-2">{t('studio.home.draftUnreadableNeedsRight')}</p>
      ) : asking ? (
        <div className="mt-3 border border-neutral-500 bg-neutral-900 p-3 text-neutral-100" role="alertdialog" data-studio-draft-unreadable-confirm="1">
          <p className="font-semibold">{t('studio.actionBar.discardTitle', { page })}</p>
          <p className="mt-1">{t('studio.actionBar.discardLose', { languages: draftLocales.join(', ') })}</p>
          <div className="mt-2 flex gap-2">
            <button type="button" className={button} disabled={running} onClick={() => void discard()} data-studio-draft-unreadable-yes="1">
              {t('studio.actionBar.discardYes')}
            </button>
            <button type="button" className={button} disabled={running} onClick={() => setAsking(false)}>
              {t('studio.actionBar.cancel')}
            </button>
          </div>
        </div>
      ) : (
        <button type="button" className={`mt-3 ${button}`} onClick={() => setAsking(true)} data-studio-draft-unreadable-discard="1">
          {t('studio.actionBar.discardEllipsis')}
        </button>
      )}
      {failure !== null ? (
        <p className="mt-2 text-amber-200" role="alert">
          {failure}
        </p>
      ) : null}
    </section>
  );
}
