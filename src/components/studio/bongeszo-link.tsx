'use client';

import { copyText } from './copy-text';
import { useTranslations } from 'next-intl';
import { useState, type ReactNode } from 'react';

/**
 * A BÖNGÉSZŐBE NYÍLÓ LINK — szabály 2026-09-25: a „Teljes nézet" gomb a böngészőben
 * nyitja fel az előnézetet, hogy Publish után meg lehessen nézni, milyen kint az oldalon menüvel.
 *
 * ══════════════════════════════════════════════════════════════════════════
 * ⚠⚠ A COWORK-PANEL NEM NYIT ÚJ ABLAKOT — ÉS NEM IS SZÓL ÉRTE
 * ══════════════════════════════════════════════════════════════════════════
 * Mérve a referencián (a referencia-implementáció `docs/knowledge/architecture/cowork-bongeszo-panel.md`,
 * 2026-09-10): a beépített panelen a `target="_blank"` és a `window.open` NÉMÁN elnyelődik —
 * toast sincs. A lap nem is tudja, hogy Coworkben fut (a User-Agent sima Chrome). Az egyetlen
 * mért jel: a panelen a `window.open` `null`-t ad.
 *
 * Ezért a kattintás `window.open`-t hív, és `null`-ra a link HELYÉN kiírja a címet egy
 * másolás-gombbal. A némán semmit nem csináló gomb rosszabb a hiányzónál: a szerkesztő azt
 * hinné, a lap nem töltött be. ⚠ A `noopener` feature-t NEM adjuk át: vele a `window.open`
 * mindig `null`-t ad, és a jel elveszne — az `opener`-t utólag vágjuk le.
 *
 * A valódi `href` megmarad: a középső klikk és a „megnyitás új lapon" a böngészőben ugyanazt
 * teszi, amit vár.
 */
export default function BongeszoLink({
  href,
  className,
  variant,
  label,
  children,
}: {
  href: string;
  className?: string;
  /** The `studio-button` variant, when `className` is that role class. */
  variant?: 'quiet';
  /** The link's accessible name and tooltip, for an icon-only link. */
  label?: string;
  children: ReactNode;
}) {
  const [elnyelve, setElnyelve] = useState<string | null>(null);
  const [masolva, setMasolva] = useState(false);
  const t = useTranslations();

  return (
    <span className="relative">
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        className={className}
        data-variant={variant}
        aria-label={label}
        title={label}
        data-bongeszo-link=""
        onClick={(e) => {
          if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
          e.preventDefault();
          const cel = new URL(href, window.location.href).href;
          const ablak = window.open(cel, '_blank');
          if (ablak === null) {
            setMasolva(false);
            setElnyelve(cel);
            return;
          }
          ablak.opener = null;
          setElnyelve(null);
        }}
      >
        {children}
      </a>
      {elnyelve === null ? null : (
        <span
          role="status"
          className="absolute right-0 top-full z-40 mt-1 block w-80 rounded-lg border border-amber-500/60 bg-neutral-950 p-3 text-left text-xs text-neutral-300 shadow-lg"
        >
          {t('studio.browser.panelNote')}
          <span className="mt-1 flex items-center gap-2">
            <code className="min-w-0 flex-1 truncate font-mono text-neutral-100" title={elnyelve}>
              {elnyelve}
            </code>
            <button
              type="button"
              className="studio-button"
              onClick={() => {
                void copyText(elnyelve).then(setMasolva);
              }}
            >
              {masolva ? t('studio.copyButton.copied') : t('studio.copyButton.copy')}
            </button>
            <button
              type="button"
              aria-label={t('studio.browser.close')}
              className="studio-button"
              data-variant="quiet"
              onClick={() => setElnyelve(null)}
            >
              ×
            </button>
          </span>
        </span>
      )}
    </span>
  );
}
