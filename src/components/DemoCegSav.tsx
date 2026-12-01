import { demoSav } from '@/lib/demo-ceg';

/**
 * Demó-cég sáv (`demo-tenant-mode`): minden lap tetején, ha a bérlő `demoCeg`. Rendes bérlőn
 * semmit nem renderel. A szöveg és a link a bérlő adata.
 */
export default function DemoCegSav({ locale, sajatStilus = false }: { locale: string; sajatStilus?: boolean }) {
  const sav = demoSav(locale);
  if (!sav) return null;
  // A cikkek (`/articles`) nem töltik a Tailwind-et: ott a sáv saját, beírt stílussal jelenik meg.
  const stilus = sajatStilus
    ? { style: { padding: '8px 16px', textAlign: 'center' as const, fontSize: '14px', borderBottom: '1px solid currentColor' } }
    : { className: 'border-b border-border bg-bg-secondary px-4 py-2 text-center text-sm text-text-primary' };
  return (
    <div role="note" data-demo-ceg="" {...stilus}>
      {sav.szoveg}
      {sav.link ? (
        <>
          {' '}
          <a href={sav.link.href} className="underline underline-offset-2">
            {sav.link.cimke}
          </a>
        </>
      ) : null}
    </div>
  );
}
