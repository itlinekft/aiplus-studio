// Spine — a gerinc fedőrétege. A vonal, ami a heró után lemegy a bal margóra,
// és végigkíséri az olvasót; a kitöltöttsége a görgetés állása.
//
// Tézis:  a mozgás-tézis (docs/knowledge/) → anchors[primitive: "spine"]
//         (fixed: a bal margó sínje · actor: a kitöltés és a szakasz-pontok)
// Szótár: docs/knowledge/mozgaskatalogus.html → 02 · „A gerinc"
// CSS:    src/tenant/layout/styles/motion.css · 02 — itt nincs @keyframes
//
// MIT TUD A LÁTOGATÓ UTÁNA, amit előtte nem tudott: hol tart a lapon, és
// mennyi van hátra. Ez információ, nem dísz — ezért szabad, miközben a
// tiltólista a „mozgás állítás nélkül" osztályt kizárja.
//
// ⚠ MIÉRT KOMPONENS, ÉS NEM MÁSOLT JSX. A geometriának BETŰRE ugyanaznak kell
// lennie, mint a szekciók konténereié: ha elcsúszik, a gerinc nem a szövegoszlop
// margóján fut, hanem valahol. Ez a `page.tsx`-ben bemásolt burkolatként élt, és
// tíz lapra másolva tíz helyen lehetett volna elrontani. A `pad` és a `container`
// most egy helyen van, és a hívó CSAK a saját tartalomdobozát adja meg.
//
// ⚠ A `container` a HÍVÓ dolga, mert a lapok mértéke nem egyforma: a főoldal
// `max-w-6xl`, az aloldalak `measure`. Rossz értéket adva a gerinc a szövegtől
// távol futna — a `tests/motion/spine.spec.ts` pont ezt méri.

type SpineProps = {
  /** A lap tartalomdoboza — pontosan az, amit a szekciói is használnak. */
  container?: string;
};

/** A szekciók vízszintes paddingja. Minden lapon ugyanez, ezért nem prop. */
const PAD = 'px-4 sm:px-6 lg:px-8';

export default function Spine({ container = 'measure mx-auto' }: SpineProps) {
  return (
    // `pointer-events-none`: semmit nem takar el és semmit nem fog el.
    <div className="pointer-events-none absolute inset-0" aria-hidden>
      <div className={`${PAD} h-full`}>
        <div className={`${container} h-full`}>
          <div className="spine-host h-full">
            <div className="spine">
              <span className="spine__rail" />
              <span className="spine__fill" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
