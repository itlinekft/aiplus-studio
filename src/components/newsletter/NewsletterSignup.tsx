'use client';

/**
 * THE CORE NEWSLETTER SIGNUP — `studio-newsletter` D5, D7, spec `newsletter`.
 *
 * It owns the behaviour: the e-mail (and, where the block asks, the name), the required consent with the block's own
 * privacy link, the separate unticked open-tracking box when the module asks for it, the honeypot, the submit to
 * `/api/newsletter/`, and the honest answer (`answer.ts`). A theme supplies the look only, as class names; it gets
 * the data from the server-only `newsletterProps` and renders nothing when that is `null`.
 */
import { useState, type FormEvent } from 'react';

import { NEWSLETTER_ENDPOINT, submitNewsletter, type NewsletterAnswer, type NewsletterSignupData } from './answer';

export type { NewsletterSignupData } from './answer';

export type NewsletterClasses = {
  wrapper: string;
  heading: string;
  text: string;
  form: string;
  field: string;
  label: string;
  input: string;
  checkRow: string;
  checkbox: string;
  button: string;
  success: string;
  error: string;
};

const BASE: NewsletterClasses = {
  wrapper: 'space-y-4',
  heading: 'text-xl font-bold',
  text: 'text-sm',
  form: 'space-y-4',
  field: '',
  label: 'block text-sm mb-1.5',
  input: 'w-full border-b-2 border-border bg-transparent px-0 py-3 focus:outline-none focus:border-accent',
  checkRow: 'flex items-start gap-2 text-sm',
  checkbox: 'mt-1 h-4 w-4 flex-shrink-0',
  button: 'w-full px-6 py-3 bg-accent text-bg-primary font-semibold',
  success: 'text-sm',
  error: 'text-sm',
};

// visually hidden, out of the tab order and the accessibility tree: a person never fills it
const TRAP_STYLE = { position: 'absolute', left: '-10000px', width: '1px', height: '1px', overflow: 'hidden' } as const;

export default function NewsletterSignup({ data, classes }: { data: NewsletterSignupData; classes?: Partial<NewsletterClasses> }) {
  const c = { ...BASE, ...classes };
  const t = data.texts;
  const [busy, setBusy] = useState(false);
  const [answer, setAnswer] = useState<NewsletterAnswer | null>(null);
  const prefix = `hirlevel-${data.block}`;

  const onSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (busy) return;
    const form = e.currentTarget;
    const fd = new FormData(form);
    const str = (k: string) => {
      const v = fd.get(k);
      return typeof v === 'string' ? v : '';
    };
    setBusy(true);
    setAnswer(null);
    const r = await submitNewsletter(data, {
      email: str('email'),
      name: str('name'),
      consent: fd.get('consent') === 'on',
      trackingConsent: fd.get('trackingConsent') === 'on',
      trap: str('_trap'),
    });
    setBusy(false);
    setAnswer(r);
    // the input is cleared ONLY on success; on any failure the visitor keeps what they typed
    if (r.kind === 'success') form.reset();
  };

  return (
    <div className={c.wrapper} data-hirlevel={data.block}>
      {data.heading ? <h3 className={c.heading}>{data.heading}</h3> : null}
      {data.text ? <p className={c.text}>{data.text}</p> : null}
      <form action={NEWSLETTER_ENDPOINT} method="post" onSubmit={onSubmit} className={c.form}>
        <div className={c.field || undefined}>
          <label htmlFor={`${prefix}-email`} className={c.label}>
            {t.email}
            <span aria-hidden="true"> *</span>
          </label>
          <input id={`${prefix}-email`} name="email" type="email" required autoComplete="email" maxLength={254} className={c.input} />
        </div>
        {data.nameField ? (
          <div className={c.field || undefined}>
            <label htmlFor={`${prefix}-name`} className={c.label}>
              {t.name} <span className="opacity-70">({t.optional})</span>
            </label>
            <input id={`${prefix}-name`} name="name" type="text" autoComplete="name" maxLength={120} className={c.input} />
          </div>
        ) : null}
        <div className={c.checkRow}>
          <input id={`${prefix}-consent`} name="consent" type="checkbox" required className={c.checkbox} />
          <label htmlFor={`${prefix}-consent`}>
            {t.consent}{' '}
            <a href={data.privacy.href} className="underline">
              {data.privacy.label}
            </a>
          </label>
        </div>
        {data.askTracking ? (
          <div className={c.checkRow}>
            <input id={`${prefix}-tracking`} name="trackingConsent" type="checkbox" className={c.checkbox} />
            <label htmlFor={`${prefix}-tracking`}>{t.trackingConsent}</label>
          </div>
        ) : null}
        <div aria-hidden="true" style={TRAP_STYLE}>
          <label htmlFor={`${prefix}-trap`}>Web</label>
          <input id={`${prefix}-trap`} name="_trap" type="text" tabIndex={-1} autoComplete="off" defaultValue="" />
        </div>
        <button type="submit" disabled={busy} className={c.button}>
          {busy ? t.sending : t.button}
        </button>
        <div aria-live="polite" data-hirlevel-eredmeny={answer?.kind ?? ''}>
          {answer ? (
            <p role={answer.kind === 'error' ? 'alert' : undefined} className={answer.kind === 'success' ? c.success : c.error}>
              {answer.text}
            </p>
          ) : null}
        </div>
      </form>
    </div>
  );
}
