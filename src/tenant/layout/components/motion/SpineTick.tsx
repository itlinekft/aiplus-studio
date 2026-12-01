// SpineTick — a szakaszjelölő. A gerinc anchorának MÁSODIK actora.
//
// Tézis:  a mozgás-tézis (docs/knowledge/) → anchors[primitive: "spine"]
//         („actor: a kitöltés ÉS a szakasz-pontok") — eddig csak a kitöltés élt.
// Szótár: docs/knowledge/mozgaskatalogus.html → 02 · „A gerinc"
// CSS:    src/tenant/layout/styles/motion.css · 02 (`.spine-anchor`, `.spine-tick`)
//
// MIT TUD A LÁTOGATÓ UTÁNA, amit előtte nem tudott: hogy a bal margón futó
// vonal ehhez a szakaszhoz tartozik. A kitöltés azt mondja meg, HOL tart; a
// tick azt, hogy MIHEZ képest. Enélkül a gerinc egy díszcsík a lap szélén —
// és a díszcsík pont az, amit a brief §7 kizár.
//
// MIÉRT VONAL, NEM PÖTTY (katalógus 02 pöttyöt rajzol): (1) a szignatúra egy
// VONAL — egy pöttysor a lap bal szélén felsorolásjelnek olvasódik; (2) a tick
// fizikailag ÖSSZEKÖTI a gerincet a szakaszcímmel, tehát kimondja, amit a
// brief §3 állít: a vonal a szakaszok között folytatódik.
//
// ⚠ HOVA KERÜL. A szekció PADDINGOLT konténerén BELÜLRE, első gyerekként. Nem
// a szekcióra és nem a padded konténerre magára: abszolút pozicionálásnál az
// igazodási pont a szülő PADDING-doboza, tehát egy padded gazdán a tick pont a
// paddingnyit (16/24/32px) csúszna el a gerinctől, NÉMÁN. A `.spine-anchor`
// ezért csupasz relatív burok. A geometriát a `MOTION-SPINE-006` méri.
//
// ⚠ A MAGASSÁGA 0. Csak abszolút pozicionált gyereke van, tehát a szekció
// függőleges ritmusát nem mozdítja el — a beillesztés előtti és utáni
// szekció-magasságok azonosak.

/**
 * @param top A tick függőleges helye a gazdán belül. Alapból a gazda teteje,
 *   ami a szekció padding utáni első sora, tehát a CÍM magassága — a jelölő a
 *   címhez tartozik, nem a szakasz dobozának éléhez (katalógus 02). Csak akkor
 *   add meg, ha a cím nem a konténer első eleme.
 */
export default function SpineTick({ top }: { top?: string }) {
  return (
    <div
      className="spine-anchor"
      aria-hidden
      style={top ? ({ '--spine-tick-top': top } as React.CSSProperties) : undefined}
    >
      <span className="spine-tick" />
    </div>
  );
}
