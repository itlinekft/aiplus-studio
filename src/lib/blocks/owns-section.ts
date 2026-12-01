// A SAJÁT SZAKASZT VIVŐ TÍPUSOK — `solution-page-blocks` 2.x/4.x.
//
// ⚠ MIÉRT KÜLÖN, PICI FÁJL. A halmazt két oldal olvassa: a renderelő (`.tsx`) és a
// szekció-számoló (`.ts`, amit `node --test` mér JSX nélkül). Ha a komponens-fájlban
// állna, a selftest nem tudná importálni — a `node --test` a JSX-et nem értelmezi.
// Ezért a TÉNY itt lakik, és a `.tsx` innen olvassa, nem fordítva.
//
// ⚠ MÉRVE, nem választva. A `Proof` és a `Faq` primitív MA is maga írja ki a
// `<PageSection alt={alt} title=…>`-t (`src/tenant/layout/components/solutions/{Proof,Faq}.tsx`), és
// mind a hat lap `<Proof block=… />`-ként hívja, szakasz nélkül. Átírni őket azt
// jelentené, hogy a primitívek minden MÁS hívási helye is változik — a 2.1 taszk
// viszont kimondja: „ezeket NE írd újra, csomagold".
//
// A `solution-definition` is itt van, más okból: az nem szakasz, hanem a HERO belseje
// (a H1 után, a `div.measure`-ben). A renderelő a hero-ba teszi, nem a szakasz-folyamba.
export const OWNS_SECTION_TYPES: ReadonlySet<string> = new Set([
  'solution-proof',
  'solution-faq',
  'solution-definition',
]);
