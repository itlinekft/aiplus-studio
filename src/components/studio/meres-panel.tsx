'use client';

/**
 * THE „MÉRÉS” SECTION on the „Indulás” tab — `port-integrations` D8, D9. Shows the site's measurement as the MCP's
 * `get_integrations` does (the same rows), and edits it through the same core as `set_integration`: a plan first with
 * the reminder, then the person's own „Mentés” applies it (the person's act, principle 9). Refusals show the person's
 * sentence only, never the agent's next step.
 */
import { useTranslations } from 'next-intl';
import { useState } from 'react';

import { integrationApplyAction, integrationPlanAction } from '@/app/[locale]/(studio)/studio/actions';
import type { FieldChange, IntegrationChangeResult } from '@/lib/integrations/change';
import type { IntegrationRows } from '@/lib/integrations/rows';

type Plan = { readonly tervAzonosito: string; readonly changes: readonly FieldChange[]; readonly reminder: string };
type ActionResult = Awaited<ReturnType<typeof integrationPlanAction>>;

const FIELD_KEY = { on: 'studio.measurement.fieldOn', measurementId: 'studio.measurement.fieldMeasurementId' } as const;

type Translate = (
  key: 'studio.measurement.failed' | 'studio.measurement.staleSettings' | 'studio.measurement.privacyMissing' | 'studio.measurement.fieldMeasurementId',
  values?: Record<string, string>,
) => string;

/** The person's sentence for a refusal: fixed where the core's next step speaks to the agent. */
function refusalText(v: ActionResult, t: Translate): string {
  const failed = t('studio.measurement.failed');
  if (v.ok) return failed;
  const r = v as Extract<IntegrationChangeResult, { ok: false }> | { ok: false; uzenet?: string };
  if ('hiba' in r && r.hiba === 'elavult-terv') return t('studio.measurement.staleSettings');
  if ('hiba' in r && r.hiba === 'privacy_notice_missing') return t('studio.measurement.privacyMissing', { message: r.uzenet ?? '' });
  return (r.uzenet ?? failed).replace(/\bmeasurementId\b/g, t('studio.measurement.fieldMeasurementId'));
}

export default function MeresPanel({ data, canPublish }: { data: IntegrationRows; canPublish: boolean }) {
  const t = useTranslations();
  const FAILED = t('studio.measurement.failed');
  const show = (v: string | null) => (v === null ? '–' : v === 'true' ? t('studio.measurement.yes') : v === 'false' ? t('studio.measurement.no') : v);
  // by id, not by position: the registry also lists the newsletter (`studio-newsletter` D4)
  const row = data.rows.find((r) => r.module === 'ga4')!;
  const newsletter = data.rows.find((r) => r.module === 'newsletter');
  const field = row.fields[0];
  const leadEvents = row.fields.find((f) => f.key === 'leadEvents')?.value;
  const [on, setOn] = useState(row.on);
  const [measurementId, setMeasurementId] = useState(field?.value ?? '');
  const [plan, setPlan] = useState<Plan | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const request = () => ({ module: row.module, on, settings: { measurementId: measurementId.trim() === '' ? null : measurementId.trim() } });

  const review = async () => {
    setBusy(true);
    setMessage(null);
    try {
      const v = await integrationPlanAction(request());
      if (v.ok && 'fazis' in v && v.fazis === 'terv') {
        if (v.changes.length === 0) {
          setPlan(null);
          setMessage(t('studio.measurement.nothingToChange'));
        } else setPlan({ tervAzonosito: v.tervAzonosito, changes: v.changes, reminder: v.reminder });
      } else {
        setPlan(null);
        setMessage(refusalText(v, t));
      }
    } catch {
      setMessage(FAILED);
    } finally {
      setBusy(false);
    }
  };

  const save = async () => {
    if (plan === null) return;
    setBusy(true);
    try {
      const v = await integrationApplyAction(request(), plan.tervAzonosito);
      setPlan(null);
      setMessage(v.ok && 'fazis' in v && v.fazis === 'alkalmazva' ? v.uzenet : refusalText(v, t));
    } catch {
      setMessage(FAILED);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mt-4 border border-neutral-800 bg-neutral-950 p-3" data-measurement-panel data-measurement-on={row.on ? 'yes' : 'no'}>
      <p className="text-sm text-neutral-100">{t('studio.measurement.title')}</p>
      <p className="mt-1 text-xs text-neutral-400">
        {t('studio.measurement.statusLine', { label: row.label, state: row.on ? 'on' : 'off', source: row.source === 'tenant' ? 'tenant' : 'studio' })}{' '}
        {t('studio.measurement.consentNote')}
      </p>
      {row.on ? (
        // read-only: the person's Claude switches it through set_integration (`analytics-lead-event` D4)
        <p className="mt-1 text-xs text-neutral-300" data-lead-events={leadEvents === 'off' ? 'off' : 'on'}>
          {t('studio.measurement.leadEvents', { state: leadEvents === 'off' ? 'off' : 'on' })}
        </p>
      ) : null}
      {data.unreadable ? (
        <p className="mt-2 text-xs text-amber-300" data-measurement-unreadable>
          {t('studio.measurement.unreadable')}
        </p>
      ) : null}
      <p className="mt-1 text-[11px] text-neutral-500">{t('studio.measurement.webAnalytics', { state: data.vercelWebAnalytics ? 'on' : 'off' })}</p>
      {newsletter ? (
        // read-only: the person's Claude sets the newsletter through set_integration (`studio-newsletter` D4)
        <p className="mt-2 text-xs text-neutral-300" data-newsletter-row data-newsletter-on={newsletter.on ? 'yes' : 'no'}>
          {t('studio.measurement.newsletterRow')}:{' '}
          {!newsletter.on
            ? t('studio.measurement.newsletterOff')
            : newsletter.missing && newsletter.missing.length > 0
              ? t('studio.measurement.newsletterMissing', { missing: newsletter.missing.join(', ') })
              : t('studio.measurement.newsletterReady')}{' '}
          <span className="text-neutral-500">{t('studio.measurement.newsletterHow')}</span>
        </p>
      ) : null}
      {canPublish ? (
        <div className="mt-3 space-y-2">
          <label className="flex items-center gap-2 text-xs text-neutral-300">
            <input type="checkbox" checked={on} onChange={(e) => { setOn(e.target.checked); setPlan(null); }} data-measurement-toggle />
            {t('studio.measurement.ga4Toggle')}
          </label>
          <label className="block text-xs text-neutral-300">
            {t('studio.measurement.fieldMeasurementId')}
            <input
              className="mt-1 block w-full border border-neutral-700 bg-neutral-900 px-2 py-1 font-mono text-xs text-neutral-100"
              value={measurementId}
              placeholder="G-ABC123XYZ"
              onChange={(e) => { setMeasurementId(e.target.value); setPlan(null); }}
              data-measurement-id
            />
            <span className="mt-1 block text-[11px] text-neutral-500">{t('studio.measurement.fieldMeasurementIdHelp')}</span>
          </label>
          <button type="button" disabled={busy} onClick={review} className="border border-neutral-600 px-3 py-1 text-xs text-neutral-100 hover:border-neutral-300" data-measurement-review>
            {t('studio.measurement.review')}
          </button>
          {plan ? (
            <div className="border border-neutral-700 p-2 text-xs text-neutral-200" data-measurement-plan>
              <ul className="list-disc pl-4">
                {plan.changes.map((c) => (
                  <li key={c.field}>
                    {c.field === 'on' || c.field === 'measurementId' ? t(FIELD_KEY[c.field]) : c.field}: {show(c.from)} → {show(c.to)}
                  </li>
                ))}
              </ul>
              <p className="mt-2 text-neutral-400">{plan.reminder}</p>
              <div className="mt-2 flex gap-2">
                <button type="button" disabled={busy} onClick={save} className="border border-neutral-300 px-3 py-1 text-neutral-100" data-measurement-save>
                  {t('studio.measurement.save')}
                </button>
                <button type="button" disabled={busy} onClick={() => setPlan(null)} className="border border-neutral-700 px-3 py-1 text-neutral-400">
                  {t('studio.measurement.cancel')}
                </button>
              </div>
            </div>
          ) : null}
        </div>
      ) : (
        <p className="mt-2 text-[11px] text-neutral-500">{t('studio.measurement.needsPublishRight')}</p>
      )}
      {message ? <p role="status" className="mt-2 text-xs text-neutral-300" data-measurement-message>{message}</p> : null}
    </div>
  );
}
