'use client';

/**
 * A SITE'S SNAPSHOTS — `studio-ui-gaps` D5.
 *
 * The list of the whole site's named snapshots, „Pillanatkép most”, and the restore through the SAME two-phase
 * `restoreSiteSnapshot` the MCP tool calls: the first call (no plan id) shows the server's plan and warning UNCHANGED
 * and writes nothing; only the person's „Visszaállítom” sends the stored plan id and applies it. A stale plan comes
 * back with a fresh one: it replaces the stored id, so the next confirm cannot send the old one.
 *
 * ⚠ The restore changes the LIVE site at once, with no publish step. The card says so in a fixed line beside the
 * server's own warning; it never rewrites the warning (`ajto-terv.ts` D3: one sentence, two surfaces).
 *
 * ⚠ This file calls no server module. The helpers are `site-snapshot-view.ts` (types and pure functions only: `site-
 * snapshot.ts` reaches the server-only copy resolver, which `copy-resolver.test.ts` keeps out of every `'use client'`
 * file) and the actions. The buttons follow `content.write` / `content.publish`; the server checks again.
 */
import { useTranslations } from 'next-intl';
import { useEffect, useMemo, useState } from 'react';

import { createSiteSnapshotAction, listSiteSnapshotsAction, restoreSiteSnapshotAction } from '@/app/[locale]/(studio)/studio/actions';
import { formatLocalTime } from '@/lib/studio/page-history-view';
import {
  EMPTY_RESTORE_STATE,
  VIEW_SNAPSHOT_NAME_MAX,
  documentLabel,
  documentLabelText,
  nextPlanState,
  planView,
  type RestoreState,
} from '@/lib/studio/site-snapshot-view';
import { RestoreIcon, SnapshotIcon } from './muvelet-ikonok';

type Row = { readonly id: string; readonly name: string; readonly at: string; readonly kind: 'manual' | 'before-restore'; readonly oid: string };

export type SiteSnapshotsPanelProps = {
  /** `can(subject, 'content.write')`: the „Pillanatkép most” button. */
  canCreate: boolean;
  /** `can(subject, 'content.publish')`: the „Visszaállítás…” buttons. */
  canRestore: boolean;
  /** Inside a `studio-kartya` card (the agent overview): the card is the frame, so the panel draws none of its own. */
  card?: boolean;
  /** The site has more than one language: a per-language document's line also names its language. */
  multiLocale?: boolean;
};

const message = (e: unknown): string => (e instanceof Error ? e.message : String(e));

export default function SiteSnapshotsPanel({ canCreate, canRestore, card = false, multiLocale = false }: SiteSnapshotsPanelProps) {
  const t = useTranslations();
  // the document names' keys come from a closed list (`documentLabel`), so they are not part of the typed key union
  const dynamicText = t as unknown as (key: string, values?: Record<string, string>) => string;
  const timeZone = useMemo(() => Intl.DateTimeFormat().resolvedOptions().timeZone, []);
  const [rows, setRows] = useState<readonly Row[] | null>(null);
  const [listError, setListError] = useState<string | null>(null);
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  /** The server's sentence of the last create (or its refusal). */
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  /** The one snapshot whose restore is open, and its state (the plan, the stored plan id, the answer). */
  const [open, setOpen] = useState<{ id: string; state: RestoreState } | null>(null);

  const load = () => {
    listSiteSnapshotsAction()
      .then((a) => {
        if (!a.ok) {
          setListError(a.message);
          return;
        }
        setListError(null);
        setRows(a.snapshots);
      })
      .catch((e: unknown) => setListError(message(e)));
  };
  useEffect(load, []);

  const create = async () => {
    setBusy(true);
    setNotice(null);
    try {
      const a = await createSiteSnapshotAction(name);
      if (a.ok) {
        setNotice({ ok: true, text: a.message });
        setName('');
        setNaming(false);
        load();
      } else {
        // the form keeps its value: the person fixes the name, not retypes it
        setNotice({ ok: false, text: a.message });
      }
    } catch (e) {
      setNotice({ ok: false, text: message(e) });
    } finally {
      setBusy(false);
    }
  };

  /** First call: no plan id, the server plans and writes nothing. */
  const plan = async (id: string) => {
    setBusy(true);
    setNotice(null);
    setOpen({ id, state: EMPTY_RESTORE_STATE });
    try {
      const a = await restoreSiteSnapshotAction(id);
      setOpen({ id, state: nextPlanState(EMPTY_RESTORE_STATE, a) });
    } catch (e) {
      setOpen({ id, state: { ...EMPTY_RESTORE_STATE, refusal: message(e) } });
    } finally {
      setBusy(false);
    }
  };

  /** Second call: the stored plan id, after the person's „Visszaállítom”. */
  const confirm = async (id: string, state: RestoreState) => {
    if (state.planId === null) return;
    setBusy(true);
    try {
      const a = await restoreSiteSnapshotAction(id, state.planId);
      const next = nextPlanState(state, a);
      setOpen({ id, state: next });
      // an applied restore adds its before-restore snapshot to the list
      if (next.applied !== null) load();
    } catch (e) {
      setOpen({ id, state: { ...state, refusal: message(e) } });
    } finally {
      setBusy(false);
    }
  };

  const kindText = (kind: Row['kind']) => t(kind === 'manual' ? 'studio.snapshots.kindManual' : 'studio.snapshots.kindBeforeRestore');
  // the keys come from closed lists (the server's change, layer and visibility values)
  const changeText = {
    restore: 'studio.snapshots.changeRestore',
    addBack: 'studio.snapshots.changeAddBack',
    remove: 'studio.snapshots.changeRemove',
  } as const;
  const layerText = {
    live: 'studio.snapshots.layerLive',
    draft: 'studio.snapshots.layerDraft',
    archive: 'studio.snapshots.layerArchive',
  } as const;

  return (
    <div className={card ? undefined : 'studio-box mt-4'} data-site-snapshots="">
      <p className="studio-heading">{t('studio.snapshots.title')}</p>
      <p className="studio-label mt-1">{t('studio.snapshots.hint')}</p>

      {canCreate ? (
        <div className="mt-2">
          {naming ? (
            <div className="flex flex-col gap-2" data-snapshot-form="">
              <label className="studio-label" htmlFor="site-snapshot-name">
                {t('studio.snapshots.nameLabel')}
              </label>
              <input
                id="site-snapshot-name"
                className="studio-field w-full"
                type="text"
                value={name}
                maxLength={VIEW_SNAPSHOT_NAME_MAX}
                placeholder={t('studio.snapshots.namePlaceholder')}
                aria-describedby="site-snapshot-name-hint"
                onChange={(e) => setName(e.target.value)}
              />
              <p id="site-snapshot-name-hint" className="studio-label">
                {t('studio.snapshots.nameHint', { max: VIEW_SNAPSHOT_NAME_MAX })}
              </p>
              <div className="flex gap-2">
                <button type="button" className="studio-button" data-variant="primary" disabled={busy || name.trim() === ''} data-snapshot-create-yes="" onClick={create}>
                  {busy ? t('studio.snapshots.working') : t('studio.snapshots.createYes')}
                </button>
                <button type="button" className="studio-button" data-variant="quiet" disabled={busy} onClick={() => setNaming(false)}>
                  {t('studio.snapshots.cancel')}
                </button>
              </div>
            </div>
          ) : (
            <button type="button" className="studio-button" data-snapshot-create="" onClick={() => setNaming(true)}>
              <span className="inline-flex items-center gap-1.5">
                <SnapshotIcon />
                {t('studio.snapshots.create')}
              </span>
            </button>
          )}
        </div>
      ) : null}

      {notice === null ? null : (
        <p
          role={notice.ok ? 'status' : 'alert'}
          className={`mt-2 ${notice.ok ? 'text-neutral-200' : 'border-l-2 border-amber-500 pl-2 text-amber-200'}`}
          data-snapshot-notice=""
        >
          {notice.text}
        </p>
      )}

      {listError !== null ? (
        <p className="mt-2 border-l-2 border-amber-500 pl-2 text-amber-200" role="alert">
          {t('studio.snapshots.listFailed', { message: listError })}
        </p>
      ) : rows === null ? (
        <p className="studio-empty mt-2">{t('studio.snapshots.loading')}</p>
      ) : rows.length === 0 ? (
        <p className="studio-empty mt-2">{t('studio.snapshots.empty')}</p>
      ) : (
        <ul className="mt-2" data-snapshot-list="">
          {rows.map((r) => {
            const state = open !== null && open.id === r.id ? open.state : null;
            const view = state?.plan == null ? null : planView(state.plan);
            return (
              <li key={r.id} className="studio-row" data-snapshot={r.id}>
                <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                  <span className="font-semibold text-neutral-100 break-words">{r.name}</span>
                  <span className="studio-label">{kindText(r.kind)}</span>
                </div>
                <p className="studio-label">{formatLocalTime(r.at, timeZone)}</p>

                {canRestore && state === null ? (
                  <button type="button" className="studio-button mt-2" data-variant="quiet" disabled={busy} data-snapshot-restore="" onClick={() => plan(r.id)}>
                    <span className="inline-flex items-center gap-1.5">
                      <RestoreIcon />
                      {t('studio.snapshots.restore')}
                    </span>
                  </button>
                ) : null}

                {state === null ? null : (
                  <div className="studio-box mt-2" role="group" aria-label={t('studio.snapshots.planTitle', { name: r.name })} data-snapshot-plan="">
                    <p className="font-semibold">{t('studio.snapshots.planTitle', { name: r.name })}</p>

                    {state.stale === null ? null : (
                      <div className="mt-2 border-l-2 border-amber-500 pl-2 text-amber-200" role="alert" data-snapshot-stale="">
                        <p className="font-semibold">{t('studio.snapshots.staleHeading')}</p>
                        <p>{state.stale}</p>
                      </div>
                    )}

                    {view === null ? null : (
                      <>
                        {/* ⚠ The server's sentences, verbatim: the same words the agent shows (`ajto-terv.ts` D3). */}
                        <p className="mt-2 whitespace-pre-wrap" data-snapshot-warning="">
                          {view.warning}
                        </p>
                        <p className="mt-1" data-snapshot-message="">
                          {view.message}
                        </p>
                        <p className="mt-2 font-semibold" data-snapshot-live-at-once="">
                          {t('studio.snapshots.liveAtOnce')}
                        </p>
                        <p className="mt-1">
                          {t('studio.snapshots.planCounts', {
                            restore: view.counts.restore,
                            addBack: view.counts.addBack,
                            remove: view.counts.remove,
                          })}
                        </p>
                        <ul className="mt-2 flex flex-col gap-1" data-snapshot-changes="">
                          {view.shown.map((c) => (
                            <li key={`${c.change}:${c.key}`} className="break-words">
                              <span className="text-neutral-100" data-snapshot-document="">
                                {documentLabelText(documentLabel(c, multiLocale), dynamicText)}
                              </span>{' '}
                              <span className="studio-label">
                                {t(changeText[c.change])} · {t(layerText[c.layer])}
                                {c.visibility === undefined
                                  ? ''
                                  : ` · ${t(c.visibility === 'goesLive' ? 'studio.snapshots.visibilityGoesLive' : 'studio.snapshots.visibilityGoesHidden')}`}
                              </span>
                            </li>
                          ))}
                        </ul>
                        {view.rest > 0 ? (
                          <p className="studio-label mt-1" data-snapshot-rest="">
                            {t('studio.snapshots.more', { n: view.rest })}
                          </p>
                        ) : null}
                      </>
                    )}

                    {state.unchanged === null ? null : <p className="mt-2">{state.unchanged}</p>}
                    {state.refusal === null ? null : (
                      <p className="mt-2 border-l-2 border-amber-500 pl-2 text-amber-200" role="alert" data-snapshot-refusal="">
                        {state.refusal}
                      </p>
                    )}
                    {state.applied === null ? null : (
                      <p className="mt-2" role="status" data-snapshot-applied="">
                        {t('studio.snapshots.applied', {
                          restore: state.applied.restore,
                          addBack: state.applied.addBack,
                          remove: state.applied.remove,
                          beforeName: state.applied.beforeName,
                        })}
                      </p>
                    )}

                    <div className="mt-3 flex gap-2">
                      {state.plan === null ? null : (
                        <button
                          type="button"
                          className="studio-button"
                          data-variant="danger"
                          disabled={busy || state.planId === null}
                          data-snapshot-confirm=""
                          onClick={() => confirm(r.id, state)}
                        >
                          {busy ? t('studio.snapshots.working') : t('studio.snapshots.confirm')}
                        </button>
                      )}
                      <button type="button" className="studio-button" data-variant="quiet" disabled={busy} data-snapshot-cancel="" onClick={() => setOpen(null)}>
                        {t(state.applied === null ? 'studio.snapshots.cancel' : 'studio.snapshots.close')}
                      </button>
                    </div>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
