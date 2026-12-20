'use client';

/**
 * A LAP KORÁBBI VÁLTOZATAI — `studio-ui-gaps` D2, D4 (the pattern of `torles-parbeszed.tsx`).
 *
 * A floating panel over the action bar, one column (the agent view's side pane is about 420 px wide): a row per
 * version (local time, last editor, a draft or published badge, the operation line), „Megnézem” for what the version
 * differs in, „Visszaállítom a piszkozatba” with the confirm of D2, and „Régebbiek” for the next page.
 *
 * ⚠ This file calls NO server module. Its helpers are `page-history-view.ts` (types and pure functions only: both
 * `page-history.ts` and `site-snapshot.ts` reach the server-only copy resolver, which `copy-resolver.test.ts` keeps out of
 * every `'use client'` file), and the three actions come in as props, bound by the editor.
 *
 * A restore always lands in the DRAFT; the live page changes only through „Publikálás…”. The restore button is held
 * while the editor has unsaved work (`restoreBlocked`): the editor reloads the page after a restore and the work would go.
 */
import { useTranslations } from 'next-intl';
import { useEffect, useMemo, useRef, useState } from 'react';

import { routing } from '@/i18n/routing';
import type { PageVersionKind } from '@/lib/studio/page-history';
import {
  diffKindKey,
  formatVersionRow,
  hasOlder,
  restoreConfirmParts,
  type PageHistoryAnswer,
  type PageVersionDiffAnswer,
  type PageVersionRow,
} from '@/lib/studio/page-history-view';

export type PageHistoryDialogProps = {
  /** The page's path, as the editor has it. */
  lap: string;
  locale: string;
  /** The editor holds unsaved work: the restore is disabled, and its title says why. */
  restoreBlocked: boolean;
  list: (page: number) => Promise<PageHistoryAnswer>;
  diff: (oid: string, kind: PageVersionKind) => Promise<PageVersionDiffAnswer>;
  /** The confirmed restore. The bar runs it (its running line, its notice) and closes this dialog. */
  restore: (oid: string, kind: PageVersionKind) => void;
  close: () => void;
  /** The holder's class: the bar knows whether its dialogs float. */
  osztaly?: string;
};

type DiffState = 'loading' | PageVersionDiffAnswer;

/** The browser's own zone; the helpers take it as an argument, so tests never read the machine's. */
const browserZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

/** Whether a node can take focus now: connected, and not inside a `hidden` holder. */
const focusable = (el: Element | null): el is HTMLElement => el instanceof HTMLElement && el.isConnected && el.closest('[hidden]') === null;

export default function PageHistoryDialog({ lap, locale, restoreBlocked, list, diff, restore, close, osztaly }: PageHistoryDialogProps) {
  const t = useTranslations();
  // the key is built from a closed list (`diffKindKey`, `versionActionLabel`), so it is not part of the typed key union
  const dynamicText = t as unknown as (key: string, values?: Record<string, string | number>) => string;
  const timeZone = useMemo(browserZone, []);
  const [rows, setRows] = useState<readonly PageVersionRow[]>([]);
  const [page, setPage] = useState(0);
  const [limit, setLimit] = useState(10);
  const [more, setMore] = useState(false);
  const [today, setToday] = useState<PageVersionKind | null>(null);
  /** `true` while a page is being fetched; `error` is the server's sentence of a failed list. */
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [diffs, setDiffs] = useState<Record<string, DiffState | undefined>>({});
  const [shown, setShown] = useState<readonly string[]>([]);
  const [confirming, setConfirming] = useState<string | null>(null);
  const titleRef = useRef<HTMLParagraphElement>(null);

  /*
   * Focus (`page-version-history`, the dialog grammar of the family's accessibility notes): on open it moves to the title,
   * on close back to „Korábbi változatok…”. The pane behind stays reachable, so the dialog carries no `aria-modal`.
   * The agent view closes its „Továbbiak” menu when the dialog opens, which hides the entry; then focus goes to the
   * „Továbbiak” button that held it.
   */
  useEffect(() => {
    const opener = document.activeElement;
    titleRef.current?.focus();
    return () => {
      const entry = focusable(opener) ? opener : Array.from(document.querySelectorAll('[data-valtozatok-gomb]')).find(focusable);
      const target = entry ?? Array.from(document.querySelectorAll('[data-tovabbiak]')).find(focusable);
      target?.focus();
    };
  }, []);

  const load = (next: number) => {
    setLoading(true);
    setError(null);
    list(next)
      .then((a) => {
        if (!a.ok) {
          setError(a.message);
          return;
        }
        setRows((cur) => (next === 1 ? a.versions : [...cur, ...a.versions]));
        setPage(a.page);
        setLimit(a.limit);
        setMore(a.more);
        setToday(a.today);
      })
      .catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)))
      .finally(() => setLoading(false));
  };
  useEffect(() => {
    load(1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lap, locale]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [close]);

  const toggleDiff = (row: PageVersionRow) => {
    if (shown.includes(row.oid)) {
      setShown((s) => s.filter((o) => o !== row.oid));
      return;
    }
    setShown((s) => [...s, row.oid]);
    if (diffs[row.oid] !== undefined) return;
    setDiffs((d) => ({ ...d, [row.oid]: 'loading' }));
    diff(row.oid, row.kind)
      .then((a) => setDiffs((d) => ({ ...d, [row.oid]: a })))
      .catch((e: unknown) =>
        setDiffs((d) => ({ ...d, [row.oid]: { ok: false, error: 'mentes_sikertelen', message: e instanceof Error ? e.message : String(e) } })),
      );
  };

  // a restore of the default language can also write the page's other languages
  const languageCount = locale === routing.defaultLocale ? routing.locales.length : 1;
  const parts = restoreConfirmParts(today, languageCount);

  return (
    <div
      className={`studio-box max-h-[70vh] overflow-y-auto ${osztaly ?? 'text-xs'}`}
      data-lap-valtozatok=""
      role="dialog"
      aria-label={t('studio.pageHistory.title', { page: lap })}
    >
      <div className="flex items-start justify-between gap-2">
        <p ref={titleRef} tabIndex={-1} className="studio-heading" data-valtozatok-cim="">
          {t('studio.pageHistory.title', { page: lap })}
        </p>
        <button type="button" className="studio-button" data-variant="quiet" data-valtozatok-bezar="" onClick={close}>
          {t('studio.pageHistory.close')}
        </button>
      </div>
      <p className="studio-label mt-1">{t('studio.pageHistory.intro')}</p>

      {error !== null ? (
        <p className="mt-2 border-l-2 border-amber-500 pl-2 text-amber-200" role="alert" data-valtozatok-hiba="">
          {t('studio.pageHistory.listFailed', { message: error })}
        </p>
      ) : null}
      {rows.length === 0 && loading ? <p className="studio-empty mt-2">{t('studio.pageHistory.loading')}</p> : null}
      {rows.length === 0 && !loading && error === null ? <p className="studio-empty mt-2">{t('studio.pageHistory.empty')}</p> : null}

      <ul className="mt-2" data-valtozatok-lista="">
        {rows.map((v) => {
          const row = formatVersionRow(v, v.authorName, timeZone);
          const open = shown.includes(v.oid);
          const d = diffs[v.oid];
          return (
            <li key={`${v.oid}-${v.kind}`} className="studio-row" data-valtozat={v.oid}>
              <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5">
                <dt className="studio-label">{t('studio.pageHistory.columnTime')}</dt>
                <dd className="font-semibold text-neutral-100">{row.time}</dd>
                <dt className="studio-label">{t('studio.pageHistory.columnEditor')}</dt>
                <dd data-valtozat-szerzo="">{row.authorName ?? t('studio.pageHistory.editorUnknown')}</dd>
                <dt className="studio-label">{t('studio.pageHistory.columnState')}</dt>
                <dd>
                  <span
                    className={`rounded border px-1.5 py-0.5 ${row.kind === 'draft' ? 'border-amber-500/60 text-amber-200' : 'border-success text-success'}`}
                    data-valtozat-jelveny={row.kind}
                  >
                    {t(row.kind === 'draft' ? 'studio.pageHistory.badgeDraft' : 'studio.pageHistory.badgePublished')}
                  </span>
                </dd>
                <dt className="studio-label">{t('studio.pageHistory.columnOperation')}</dt>
                <dd className="break-words text-neutral-300" data-valtozat-muvelet={row.action}>
                  {dynamicText(`studio.pageHistory.${row.action}`)}
                </dd>
              </dl>

              <div className="mt-2 flex flex-wrap gap-2">
                <button
                  type="button"
                  className="studio-button"
                  data-variant="quiet"
                  aria-expanded={open}
                  aria-label={`${open ? t('studio.pageHistory.viewHide') : t('studio.pageHistory.view')} – ${row.time}`}
                  data-valtozat-nez=""
                  onClick={() => toggleDiff(v)}
                >
                  {open ? t('studio.pageHistory.viewHide') : t('studio.pageHistory.view')}
                </button>
                <button
                  type="button"
                  className="studio-button"
                  disabled={restoreBlocked}
                  title={restoreBlocked ? t('studio.pageHistory.restoreBlockedTitle') : undefined}
                  aria-label={`${t('studio.pageHistory.restore')} – ${row.time}`}
                  data-valtozat-visszaallit=""
                  onClick={() => setConfirming(v.oid)}
                >
                  {t('studio.pageHistory.restore')}
                </button>
              </div>

              {open ? (
                <div className="mt-2" data-valtozat-kulonbseg="">
                  {d === undefined || d === 'loading' ? (
                    <p className="studio-label">{t('studio.pageHistory.diffLoading')}</p>
                  ) : !d.ok ? (
                    <p className="border-l-2 border-amber-500 pl-2 text-amber-200" role="alert">
                      {t('studio.pageHistory.diffFailed', { message: d.message })}
                    </p>
                  ) : d.changes.length === 0 ? (
                    <p className="studio-label">{t('studio.pageHistory.diffEmpty')}</p>
                  ) : (
                    <>
                      <p className="studio-label">{t('studio.pageHistory.diffTitle')}</p>
                      <ul className="mt-1 flex flex-col gap-1.5">
                        {d.changes.map((c, i) => (
                          <li key={i} data-diff-fajta={c.kind}>
                            <p className="font-mono text-xs text-neutral-500">
                              {[c.block, c.field].filter((x) => x !== undefined && x !== '').join(' · ')}
                            </p>
                            <p>{dynamicText(`studio.pageHistory.${diffKindKey(c.kind)}`, { type: c.version ?? c.today ?? '' })}</p>
                            {c.today !== undefined && c.kind !== 'blokk-torolt' ? (
                              <p className="whitespace-pre-wrap break-words border-l-2 border-accent bg-accent/10 px-2 py-0.5 font-mono text-xs text-accent">
                                {t('studio.pageHistory.diffToday', { value: c.today })}
                              </p>
                            ) : null}
                            {c.version !== undefined && c.kind !== 'blokk-uj' ? (
                              <p className="whitespace-pre-wrap break-words border-l-2 border-success bg-success/10 px-2 py-0.5 font-mono text-xs text-success">
                                {t('studio.pageHistory.diffVersion', { value: c.version })}
                              </p>
                            ) : null}
                          </li>
                        ))}
                      </ul>
                    </>
                  )}
                </div>
              ) : null}

              {confirming === v.oid ? (
                <div className="studio-box mt-2" role="group" data-valtozat-megerosites="">
                  <p className="font-semibold">{t('studio.pageHistory.confirmBase', { time: row.time })}</p>
                  {parts.replacesDraft ? <p className="mt-1">{t('studio.pageHistory.confirmReplaced')}</p> : null}
                  {parts.otherLanguages ? <p className="mt-1">{t('studio.pageHistory.confirmLanguages')}</p> : null}
                  <div className="mt-3 flex gap-2">
                    <button
                      type="button"
                      className="studio-button"
                      data-variant="primary"
                      disabled={restoreBlocked}
                      data-valtozat-igen=""
                      onClick={() => restore(v.oid, v.kind)}
                    >
                      {t('studio.pageHistory.confirmYes')}
                    </button>
                    <button type="button" className="studio-button" data-variant="quiet" onClick={() => setConfirming(null)}>
                      {t('studio.pageHistory.cancel')}
                    </button>
                  </div>
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>

      {rows.length > 0 && more && hasOlder(page, limit) ? (
        <button
          type="button"
          className="studio-button mt-2"
          data-variant="quiet"
          disabled={loading}
          data-valtozatok-regebbiek=""
          onClick={() => load(page + 1)}
        >
          {loading ? t('studio.pageHistory.olderLoading') : t('studio.pageHistory.older')}
        </button>
      ) : null}
    </div>
  );
}
