// A hero háttér-jelenete — a „technologia" témában NINCS. A terv heroi sík földön állnak
// (a preset rajzolt gráf-hátterei — network, streams, circuit … — a `./scenes/` alatt
// maradnak, de nem renderelődnek). Az API változatlan, hogy a hívók és a dokumentumok
// `backdrop` mezője érintetlen maradjon.

type Variant = 'network' | 'streams' | 'circuit' | 'dashboard' | 'lattice' | 'stations';

export default function HeroBackdrop(_props: {
  variant: Variant;
  /** A `.section-backdrop` alap-átlátszatlansága. */
  opacity?: number;
  /** `preserveAspectRatio` igazítás. */
  align?: string;
}) {
  return null;
}
