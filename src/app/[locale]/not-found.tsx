import { getLocale, getTranslations } from 'next-intl/server';
import { Link } from '@/i18n/navigation';
import type { Locale } from '@/i18n/routing';
import { notFoundAdat } from '@/lib/oldal-keret/layout';
import Logo from '@/tenant/layout/Logo';

// Localized 404 (task 5.6) — new surface, Astro had none. Rendered within the
// [locale] layout, so the locale context from its setRequestLocale() is active.
// `editable-404` D2: the title, text and links come from the published site frame; each falls back to the catalogue,
// the home button always stays, and a store failure renders the catalogue text.
export default async function NotFound() {
  const t = await getTranslations('notFound');
  const sajat = await notFoundAdat((await getLocale()) as Locale);

  return (
    <main className="min-h-screen flex flex-col items-center justify-center px-6 text-center gap-8">
      <Logo size="lg" />
      <div className="space-y-3">
        <p className="font-mono text-6xl sm:text-7xl font-bold text-accent">404</p>
        <h1 className="text-2xl sm:text-3xl font-bold text-text-primary">{sajat.title ?? t('title')}</h1>
        <p className="text-text-secondary max-w-md mx-auto">{sajat.text ?? t('description')}</p>
      </div>
      <Link
        href="/"
        className="inline-block px-6 py-3 bg-accent hover:bg-accent-hover text-bg-primary font-semibold rounded-lg transition-colors"
      >
        {t('home')}
      </Link>
      {sajat.links.length > 0 && (
        <nav aria-label={t('linksLabel')} className="flex flex-wrap justify-center gap-x-6 gap-y-2">
          {sajat.links.map((l) =>
            l.kulso ? (
              <a key={l.key} href={l.href} target="_blank" rel="noopener" className="text-accent hover:underline">
                {l.cimke}
              </a>
            ) : (
              <a key={l.key} href={l.href} className="text-accent hover:underline">
                {l.cimke}
              </a>
            ),
          )}
        </nav>
      )}
    </main>
  );
}
