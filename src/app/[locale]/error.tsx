'use client';

import { useEffect } from 'react';
import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { legalName } from '@/tenant/szomarka';

// Segment error boundary (task 5.7). Client component (required by Next). Lives
// under the [locale] layout, so NextIntlClientProvider is available.
export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const t = useTranslations('error');

  useEffect(() => {
    // eslint-disable-next-line no-console
    console.error(error);
  }, [error]);

  return (
    <main className="min-h-screen flex flex-col items-center justify-center px-6 text-center gap-8">
      <div className="space-y-3">
        <p className="font-mono text-5xl sm:text-6xl font-bold text-accent">!</p>
        <h1 className="text-2xl sm:text-3xl font-bold text-text-primary">{t('title')}</h1>
        <p className="text-text-secondary max-w-md mx-auto">{t('description')}</p>
      </div>
      <div className="flex flex-col sm:flex-row items-center gap-3">
        <button
          type="button"
          onClick={reset}
          className="inline-block px-6 py-3 bg-accent hover:bg-accent-hover text-bg-primary font-semibold rounded-lg transition-colors"
        >
          {t('retry')}
        </button>
        <Link
          href="/"
          className="inline-block px-6 py-3 border border-border text-text-secondary hover:text-text-primary hover:border-accent rounded-lg transition-colors"
        >
          {legalName}
        </Link>
      </div>
    </main>
  );
}
