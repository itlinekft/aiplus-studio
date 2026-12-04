# Bérlő-sablon (`studio-packaging` 4.1)

A `tenant:init` ebből rendereli egy új bérlő rétegét (`src/tenant/**`, `messages/tenant/*.json`) a
bérlő-leíróból (`berlo.json`, séma: `berlo.schema.json`). A minta-leíró: `pelda.berlo.json`.

    npm run tenant:init -- --leiro berlo.json --cel <a bérlő repójának gyökere>

A sablon jelölői: `⟦j:út⟧` a leíró (vagy egy származtatott) értéke JSON-literálként, `⟦r:út⟧`
nyers szövegként (CSS, kommentek). A származtatott értékek listája a `scripts/berlo/init.mjs`
`szarmaztat()` függvényében áll. Ami `MINTA:` előtagot visel, azt a bérlő élesítés előtt
lecseréli — az élesítés előtti ellenőrzés `minta_…` találatai figyelik (L-csoport a
[TROUBLESHOOTING.md](../TROUBLESHOOTING.md)-ben).

A renderelt fájlok bérlő-tulajdonúak (`ownership.json` → `tenant`, `merge=ours`): a mag egy
későbbi kiadása nem írja felül őket. A sablon maga a magé.

The tenant's custom code (its own block types, templates, pages, endpoints, gates and editor skills) is
declared in `src/tenant/extensions.ts` (rendered empty from `extensions.ts.sablon`); `tenant:init` writes
`docs/extension-points.md` from it, and `check:extensions` keeps the two and the tree in agreement.
