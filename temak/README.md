# temak — a téma-katalógus (mag-tulajdon)

`hosted-tenants` 5.9, D23 (tulajdonosi döntés 2026-10-04): a bérlő a felálláskor **témát választ**.
A preset (`preset/`) az `alap` téma; a többi itt áll, mappánként egy.

    npm run berlo:init -- --leiro <berlo.json> --cel <repó-gyökér> --tema <azonosító>

## Egy téma mappája

| Út | Hova kerül a bérlőnél | Mi |
|---|---|---|
| `tema.json` | — (a katalógusé) | `id` (= a mappa neve), `nev`, `agazat`, `leiras`, `elonezet`, `forras` |
| `elonezet.png` | — | a választó előnézete (1440 × 900, a katalógusból telepített téma renderje) |
| `layout/**` | `src/tenant/layout/**` | a téma layoutja (a preset `layout/`-jának megfelelője) |
| `tenant/**` | `src/tenant/**` | `tema.ts` (saját blokktípusok, keretek — a renderelt `index.ts` kiteríti), és felülírhatja a `brand.css`-t és a `fonts.ts`-t |
| `public/**` | `public/**` | a téma statikus fájljai (helyőrző képek) |
| `seed/**` | `seed/**` | a minta-lapok: a 6.2 ebből hozza létre a bérlő tárát, egyszer |

Csak FRISS bérlőre települ: meglévő layoutot a `berlo:init` nem ír felül (a témaváltás az 5.8,
halasztva). A sablonból renderelt fájllal csak a `brand.css` és a `fonts.ts` ütközhet; minden más
ütközés hiba (`TEMA_FELULIRHATJA`, `scripts/berlo/init.mjs`).

## A választó adatai — `katalogus.json` (5.10, D23)

A `licensing-portal` regisztrációja és a felállító (6.8 aktiválási esemény) ezt olvassa: a témák
(`id`, `nev`, `agazat`, `leiras`, `elonezet` a repó-gyökérhez képest) és a bemenetek — a `tema`
választható, a meglévő weboldal és a Claude Design `elerheto: false` (Figma nincs), `jeloles: "Hamarosan"`.
GENERÁLT a `tema.json`-okból; új téma vagy átnevezés után:

    npm run berlo:katalogus -- --ir

## Kapuk

- `check:mag` M9: márka-literál egy témában sem állhat (a minta-tartalomban sem) — a téma más
  bérlőké lesz. M10: minden téma hordozza a bérlő minden layout-belépőjét.
- `check:berlo` (`scripts/berlo/init.test.mjs` TM-01..04): a katalógus, a telepítés, az ütközés.
- `check:berlo` (`scripts/berlo/katalogus.test.mjs` KT-01..04 + `berlo:katalogus`): a `katalogus.json` bájtra
  a témákból generált, minden téma előnézete létezik, csak a téma választható.
- A téma-futtató katalógus-módja: `node services/design/src/tema/futtat.ts --korpusz <terv> --tema <név>
  --katalogus <azonosító>` — a magból telepített téma a T1–T7 kapukon, a forrás-terve ellen.

## A témák

| Azonosító | Név | Forrás | Saját blokk |
|---|---|---|---|
| `alap` | Alap | a preset (kézi) | — |
| `asztalos` | Műhely | K1-terv, Opus 5.5, `notes/m5.6-kapu-meres.md` | `tenant-galeria` |
| `technologia` | Rács | K6-terv, Opus 5.5; a minta-szöveg kitalált cégé (nem a referencia-bérlőé) | — |
