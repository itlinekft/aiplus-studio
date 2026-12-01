'use client';

import { useState } from 'react';

import { mapEmbed } from '@/lib/embed/map-embed';

// THE MAP, LOADED ON CLICK (`map-embed` D3). Until the visitor presses the button the page holds no iframe and makes
// no request to the map provider: only the poster (the block's own picture) or a neutral box, the provider's name and
// the button. The address is checked again here, so a value written around the page save never becomes a frame
// (fail closed). The copy comes from the server wrapper (`TerkepBlokk.tsx`) in the page's language.

export type TerkepBetoltoProps = {
  src: string;
  title: string;
  loadLabel: string;
  notice: string;
  poster?: { url: string; width: number; height: number };
  ratio?: string;
  className?: string;
  /** The picture slot's Studio anchor (`data-kep-blokk` / `data-kep-ut`), so the preview can still replace the poster (D5). */
  slot?: { blokk: string; ut: string };
};

export default function TerkepBetolto({ src, title, loadLabel, notice, poster, ratio = '16 / 9', className = '', slot }: TerkepBetoltoProps) {
  const [on, setOn] = useState(false);
  const checked = mapEmbed(src);
  if (!checked.ok) return null;
  const frame = `relative block w-full overflow-hidden rounded-md border border-border bg-bg-secondary ${className}`;
  if (on) {
    return (
      <iframe
        src={checked.src}
        title={title}
        loading="lazy"
        allowFullScreen
        referrerPolicy="strict-origin-when-cross-origin"
        className={frame}
        style={{ aspectRatio: ratio, border: 0 }}
      />
    );
  }
  return (
    <div className={frame} style={{ aspectRatio: ratio }} data-terkep-betolto={checked.provider} {...(slot ? { 'data-kep-blokk': slot.blokk, 'data-kep-ut': slot.ut } : {})}>
      {poster ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={poster.url} width={poster.width} height={poster.height} alt="" loading="lazy" decoding="async" className="absolute inset-0 h-full w-full object-cover opacity-60" />
      ) : null}
      <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-4 text-center">
        <button
          type="button"
          onClick={() => setOn(true)}
          className="rounded-md bg-accent px-4 py-2 font-medium text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          {loadLabel}
        </button>
        <p className="max-w-prose text-sm">{notice}</p>
      </div>
    </div>
  );
}
