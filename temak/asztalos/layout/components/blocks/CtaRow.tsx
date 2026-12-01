import type { ReactNode } from 'react';

/**
 * „B · Vonal-sor" — a következő lépés (tulajdonosi döntés 2026-09-30). A stílus a
 * `src/tenant/layout/styles/links.css` `.cta-row` családja; a mondat `**…**` része piros.
 */
export function CtaRow({ href, eyebrow, children }: { href: string; eyebrow: string; children: ReactNode }) {
  return (
    <a href={href} className="cta-row">
      <span>
        <span className="cta-row__eyebrow font-mono">{eyebrow}</span>
        <span className="cta-row__main">{children}</span>
      </span>
      <span className="cta-row__arrow" aria-hidden="true">
        <svg
          viewBox="0 0 24 24"
          width="22"
          height="22"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M4 12h15" />
          <path d="M13 6l6 6-6 6" />
        </svg>
      </span>
    </a>
  );
}
