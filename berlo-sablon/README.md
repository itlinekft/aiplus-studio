# Bérlő-sablon (`studio-packaging` 4.1)

A `berlo:init` ebből rendereli egy új bérlő rétegét (`src/tenant/**`, `messages/berlo/*.json`) a
bérlő-leíróból (`berlo.json`, séma: `berlo.schema.json`). A minta-leíró: `pelda.berlo.json`.

    npm run berlo:init -- --leiro berlo.json --cel <a bérlő repójának gyökere>

A sablon jelölői: `⟦j:út⟧` a leíró (vagy egy származtatott) értéke JSON-literálként, `⟦r:út⟧`
nyers szövegként (CSS, kommentek). A származtatott értékek listája a `scripts/berlo/init.mjs`
`szarmaztat()` függvényében áll. Ami `MINTA:` előtagot visel, azt a bérlő élesítés előtt
lecseréli — a `check:telepites` S10-je figyeli.

A renderelt fájlok bérlő-tulajdonúak (`tulajdon.json` → `berlo`, `merge=ours`): a mag egy
későbbi kiadása nem írja felül őket. A sablon maga a magé.

The tenant's custom code (its own block types, templates, pages, endpoints, gates and editor skills) is
declared in `src/tenant/bovitmenyek.ts` (rendered empty from `bovitmenyek.ts.sablon`); `berlo:init` writes
`docs/bovitesi-pontok.md` from it, and `check:bovitmenyek` keeps the two and the tree in agreement.
