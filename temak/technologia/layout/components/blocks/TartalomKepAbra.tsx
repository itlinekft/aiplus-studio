import { isTartalomKep } from '@/lib/blocks/kep';
import { imageSrcSet, SIZES } from '@/lib/blocks/image-variants';

/**
 * A TARTALOM-KÉP kirajzolása — `studio-images` D1. A deklarált kép-slotú blokkok (a
 * `DEKLARALT_KEP_MINTAK` sorai) ezt hívják, a szakasz szövege UTÁN.
 *
 * - `width`/`height` a MÉRT méret (a layout-shift ellen); a CSS a szélességet a hasábhoz
 *   igazítja, az arány a két attribútumból marad.
 * - Érvénytelen vagy hiányzó `kep` mellett SEMMI — egy félig kitöltött slot nem hagy üres dobozt.
 * - Animáció nincs (a mozgás-katalógus tiltólistája).
 *
 * ⚠ A Studio-horgony SAJÁT attribútum-pár (`data-kep-blokk` / `data-kep-ut`), NEM a szöveg-mezők
 * `data-blokk-id`/`data-mezo-ut`-ja: azokra az előnézet szerkesztő-rétege szöveg-szerkesztőként
 * csatlakozik, és egy képet nem lehet begépelni.
 */
export function TartalomKepAbra({ kep, b, ut = 'kep' }: { kep: unknown; b?: string; ut?: string }) {
  if (!isTartalomKep(kep)) return null;
  return (
    <figure className="mt-8 measure" {...(b === undefined ? {} : { 'data-kep-blokk': b, 'data-kep-ut': ut })}>
      {/* A kép a SAJÁT route-unkról jön (`/api/assets/<hash>`), változtathatatlan névvel — a Next
          képoptimalizálója itt egy második másolatot és egy második gyorsítótárat adna.
          Size variants (`r2-media-variants`): the same route resizes on `?w=`; `src` stays the original. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={kep.url}
        {...imageSrcSet(kep, SIZES.content)}
        width={kep.szelesseg}
        height={kep.magassag}
        alt={kep.alt}
        loading="lazy"
        decoding="async"
        className="h-auto w-full rounded border border-border"
      />
    </figure>
  );
}
