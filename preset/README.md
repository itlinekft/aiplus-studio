# preset — a bérlő kiinduló layoutja (mag-tulajdon)

`hosted-tenants` M1.3, tulajdonosi döntés 2026-10-04 (AskUserQuestion): **külön preset a magban**,
nem a referencia-bérlő layoutjának pillanatképe. A preset szándékosan, önállóan változik; a bérlő saját
layoutja (`src/tenant/layout/**`) tőle függetlenül eltérhet.

- `preset/layout/**` → a `berlo:init` ide másolja: `<bérlő>/src/tenant/layout/**` (egyszer; utána
  a bérlőé, a preset-javítás nem ér el hozzá magától — design D2, kiviteli út: M7.2).
- A fájlok a TELEPÍTETT helyükről nézve importálnak (`@/tenant/layout/...`), ezért itt nem
  fordulnak (a `tsconfig` csak a `src/**`-et nézi); a fordítást az 1.5 méri a kiemelt studio-coreon.
- Kapu: `check:mag` M9 (márka-literál a presetben) és M10 (a preset minden layout-belépőt hordoz).
- Kiinduló állapot: a referencia-bérlő layoutja 2026-10-04-én (`6041595`), a márka-tartalék nélkül
  (`Difference.tsx`: csak a `sajatJelveny` kulcs).
