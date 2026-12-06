'use client';

/**
 * The sign-in page's submit button: it shows at once that the press was taken, so nobody reloads or presses again.
 *
 * - A server-action form (password, code) reports its own pending state through `useFormStatus`.
 * - The link form is a plain POST to an API route (`nativePost`): `useFormStatus` does not see it, so the button marks
 *   itself busy on the form's `submit` event; the browser then loads the answer page, which starts fresh. A page
 *   restored from the back-forward cache clears the mark (`pageshow`).
 * - `rememberAddress` keeps the typed address in `sessionStorage`, so the "link sent" notice can show where the mail
 *   went (`sign-in-feedback.ts`).
 *
 * Without JavaScript the forms still work as before; the button is then a plain button.
 */
import { useEffect, useRef, useState } from 'react';
import { useFormStatus } from 'react-dom';

import { SENT_TO_KEY, SLOW_PENDING_AFTER_MS, sentAddress } from '@/lib/studio/sign-in-feedback';

export default function SignInSubmit({
  label,
  pendingLabel,
  slowLabel,
  nativePost = false,
  rememberAddress = false,
}: {
  label: string;
  pendingLabel: string;
  /** Shown after `SLOW_PENDING_AFTER_MS` of pending: names what is happening, so a long wait is not a silent one. */
  slowLabel?: string;
  nativePost?: boolean;
  rememberAddress?: boolean;
}) {
  const { pending } = useFormStatus();
  const [posted, setPosted] = useState(false);
  const ref = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const form = ref.current?.form;
    if (!form) return;
    const onSubmit = () => {
      if (rememberAddress) {
        const address = sentAddress(new FormData(form).get('email'));
        try {
          if (address !== null) sessionStorage.setItem(SENT_TO_KEY, address);
          else sessionStorage.removeItem(SENT_TO_KEY);
        } catch {
          // Storage off (private mode, policy): the notice simply shows no address.
        }
      }
      if (nativePost) setPosted(true);
    };
    const onPageShow = (e: PageTransitionEvent) => {
      if (e.persisted) setPosted(false);
    };
    form.addEventListener('submit', onSubmit);
    window.addEventListener('pageshow', onPageShow);
    return () => {
      form.removeEventListener('submit', onSubmit);
      window.removeEventListener('pageshow', onPageShow);
    };
  }, [nativePost, rememberAddress]);

  const busy = pending || posted;
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (!busy) {
      setSlow(false);
      return;
    }
    const t = setTimeout(() => setSlow(true), SLOW_PENDING_AFTER_MS);
    return () => clearTimeout(t);
  }, [busy]);
  return (
    <button
      ref={ref}
      type="submit"
      disabled={busy}
      aria-busy={busy}
      className="inline-flex items-center gap-2 rounded bg-neutral-100 px-4 py-2 text-sm font-medium text-neutral-900 disabled:opacity-80"
    >
      {busy && (
        <span
          aria-hidden="true"
          className="inline-block h-3.5 w-3.5 rounded-full border-2 border-current border-t-transparent motion-safe:animate-spin"
        />
      )}
      <span role={busy ? 'status' : undefined}>{busy ? (slow && slowLabel ? slowLabel : pendingLabel) : label}</span>
    </button>
  );
}
