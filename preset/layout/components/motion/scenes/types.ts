// A háttérjelenetek közös szerződése.
//
// Egy jelenet NEM React-komponens: kap egy üres <svg>-t, telerakja geometriával,
// és visszaad egy `draw(t, p)`-t. Ennek két oka van, és mindkettő mérhető:
//
//  · a jelenetek EZRES nagyságrendű elemet mozgatnak (a plexus képkockánként
//    újraépíti az összes élét) — ezt React-elemként leírni azt jelentené, hogy a
//    reconciler fut minden képkockán, olyan fáért, amelynek egyetlen fogyasztója
//    a rajzoló maga;
//  · ugyanez a `draw(t, p)` alak fut a videórenderben is (l.
//    a videó-projekt hero-kompozícióiban), ahol nincs React. Egy alak, két gazda:
//    a lapon rAF hajtja, a renderben egy megállított GSAP-idővonal.

/** A hurok hossza és a mozgás mértéke, plusz amit az adott jelenet még kér. */
export type SceneParams = {
  /** Egy teljes, varrat nélküli kör hossza másodpercben. */
  period: number;
  /** A kitérés mértéke. Jelenetenként mást skáláz, de mindig 0 = mozdulatlan. */
  amount: number;
  [key: string]: number;
};

export type Scene = {
  draw(t: number, p: SceneParams): void;
};

/** A geometriát a kapott gyökérbe építi, és visszaadja a rajzolóját. */
export type SceneFactory = (root: SVGSVGElement) => Scene;
