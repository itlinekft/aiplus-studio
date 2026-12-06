'use client';

/**
 * The "link sent" notice's address line: the address the person typed into the link form in this tab, kept by
 * `SignInSubmit` in `sessionStorage`. The server never echoes it (`sign-in-feedback.ts`); with no stored address, or
 * without JavaScript, the line is simply absent.
 */
import { useSyncExternalStore } from 'react';

import { SENT_TO_KEY, sentAddress } from '@/lib/studio/sign-in-feedback';

const noSubscription = () => () => {};

function readAddress(): string | null {
  try {
    return sentAddress(sessionStorage.getItem(SENT_TO_KEY));
  } catch {
    return null;
  }
}

export default function SignInSentTo({ label }: { label: string }) {
  const address = useSyncExternalStore(noSubscription, readAddress, () => null);
  if (address === null) return null;
  return (
    <span className="mt-1 block">
      {label} <strong className="font-medium text-neutral-100">{address}</strong>
    </span>
  );
}
