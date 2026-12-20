'use client';

import { useEffect, useRef, type ReactNode } from 'react';

const focusable = (el: Element | null): el is HTMLElement =>
  el instanceof HTMLElement && el.isConnected && el.closest('[hidden]') === null;

/**
 * The question line of a confirmation (Archive, Discard, Hide). On mount focus moves to the question; when the
 * confirmation goes away („Mégsem” or a finished apply) it returns to the opener, or, when that is hidden (the agent
 * view's „Továbbiak” list closes when a confirmation opens), to the „Továbbiak” trigger.
 */
export default function MegerositesKerdes({ children, className = '' }: { children: ReactNode; className?: string }) {
  const questionRef = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    const opener = document.activeElement;
    questionRef.current?.focus();
    return () => {
      const target = focusable(opener) ? opener : Array.from(document.querySelectorAll('[data-tovabbiak]')).find(focusable);
      target?.focus();
    };
  }, []);
  return (
    <p ref={questionRef} tabIndex={-1} className={`font-semibold ${className}`.trim()}>
      {children}
    </p>
  );
}
