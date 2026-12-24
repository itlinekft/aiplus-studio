/**
 * A MŰVELET-SÁV IKONJAI — saját rajz, 24×24, `currentColor` vonallal (a gomb színét öröklik).
 *
 * ⚠ AZ IKON A MŰVELETET MONDJA, nem a gomb nevét:
 *   Mentés          nyíl LE a tálcába  — a munka a draftba kerül, a látogatóhoz nem
 *   Publikálás      papírrepülő        — a draft kimegy a publikált lapra
 *   Elvetés         kuka               — a draft megszűnik
 *   Élesítés        ADÁS (pont + hullámok) — a lap „adásban van”: a látogató eléri
 *   Elrejtés        az adás, áthúzva   — a lap lekerül az adásból
 *
 * ⚠ Az Élesítés NEM szem: a szem „megnézni”-t is jelent (előnézet), az adás-jel viszont a
 * „LIVE”-ot — és a párja ugyanaz a jel áthúzva, tehát a két állapot egy ikoncsaládból jön.
 *   Beállítások     fogaskerék
 *   Szerkesztés     ceruza             — a lap vagy cikk szerkesztője nyílik (family: pencil = edit)
 *
 * ⚠ `aria-hidden`: a gomb hozzáférhető NEVE a felirat (vagy csak-ikon módban az `aria-label`) —
 * az e2e is erre a névre keres, tehát az ikon nem változtathatja meg.
 */
import type { ReactNode } from 'react';

function Ikon({ children }: { children: ReactNode }) {
  return (
    <svg
      aria-hidden
      focusable="false"
      viewBox="0 0 24 24"
      width="16"
      height="16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="shrink-0"
    >
      {children}
    </svg>
  );
}

export const MentesIkon = () => (
  <Ikon>
    <path d="M12 3.5v10" />
    <path d="m7.5 9.5 4.5 4.5 4.5-4.5" />
    <path d="M4 15v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3" />
  </Ikon>
);

export const PublikalasIkon = () => (
  <Ikon>
    <path d="M21 3 10.5 13.5" />
    <path d="M21 3 14.5 21l-4-7.5L3 9.5 21 3z" />
  </Ikon>
);

export const ElvetesIkon = () => (
  <Ikon>
    <path d="M4 7h16" />
    <path d="M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" />
    <path d="m6 7 1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12" />
    <path d="M10 11v6M14 11v6" />
  </Ikon>
);

export const ElesitesIkon = () => (
  <Ikon>
    <circle cx="12" cy="12" r="2" />
    <path d="M8.5 8.5a5 5 0 0 0 0 7" />
    <path d="M15.5 8.5a5 5 0 0 1 0 7" />
    <path d="M5.6 5.6a9 9 0 0 0 0 12.8" />
    <path d="M18.4 5.6a9 9 0 0 1 0 12.8" />
  </Ikon>
);

export const ElrejtesIkon = () => (
  <Ikon>
    <circle cx="12" cy="12" r="2" />
    <path d="M8.5 8.5a5 5 0 0 0 0 7" />
    <path d="M15.5 8.5a5 5 0 0 1 0 7" />
    <path d="M5.6 5.6a9 9 0 0 0 0 12.8" />
    <path d="M18.4 5.6a9 9 0 0 1 0 12.8" />
    <path d="M3 3l18 18" />
  </Ikon>
);

export const FigyelmeztetesIkon = () => (
  <Ikon>
    <path d="M10.3 4.2 2.6 17.5A2 2 0 0 0 4.3 20.5h15.4a2 2 0 0 0 1.7-3L13.7 4.2a2 2 0 0 0-3.4 0z" />
    <path d="M12 9.5v4.5" />
    <path d="M12 17.2v.3" />
  </Ikon>
);

/**
 * Archiválás — ARCHÍV LÁDA (fedél + nyíl BE), nem kuka.
 *
 * ⚠ A kuka az `ElvetesIkon`-é, és ott igaz: a draft tényleg megszűnik. A lap „törlése" ezzel
 * szemben MOZGATÁS (`pages-archive/`), visszaállítási úttal — egy kuka-ikon itt azt ígérné, hogy
 * a tartalom elvész, és a szerkesztő ezért nem nyomná meg. Az ikon a MŰVELETET mondja.
 */
export const ArchivalasIkon = () => (
  <Ikon>
    <path d="M3 7h18v3H3z" />
    <path d="M5 10v9a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-9" />
    <path d="M12 13v5" />
    <path d="m9.5 15.5 2.5 2.5 2.5-2.5" />
  </Ikon>
);

export const BeallitasIkon = () => (
  <Ikon>
    <path d="M19.27 10.6 21.93 10.8 21.93 13.2 19.27 13.4 18.13 16.15 19.87 18.17 18.17 19.87 16.15 18.13 13.4 19.27 13.2 21.93 10.8 21.93 10.6 19.27 7.85 18.13 5.83 19.87 4.13 18.17 5.87 16.15 4.73 13.4 2.07 13.2 2.07 10.8 4.73 10.6 5.87 7.85 4.13 5.83 5.83 4.13 7.85 5.87 10.6 4.73 10.8 2.07 13.2 2.07 13.4 4.73 16.15 5.87 18.17 4.13 19.87 5.83 18.13 7.85Z" />
    <circle cx="12" cy="12" r="3" />
  </Ikon>
);

/** Szerkesztés — CERUZA, the family's edit mark (the business block's views-design rule 2: pencil = edit). */
export const SzerkesztesIkon = () => (
  <Ikon>
    <path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16v4z" />
    <path d="m13.5 6.5 4 4" />
  </Ikon>
);

/** Back — a left arrow: the control leads to the Studio home. */
export const BackIcon = () => (
  <Ikon>
    <path d="M19 12H5" />
    <path d="m12 19-7-7 7-7" />
  </Ikon>
);

/** Megnyitás új lapon — a box with an arrow leaving it: the page opens outside the Studio, in a new tab. */
export const MegnyitasIkon = () => (
  <Ikon>
    <path d="M14 4h6v6" />
    <path d="M20 4 11 13" />
    <path d="M18 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4" />
  </Ikon>
);

/** Earlier versions — a clock face with a counter-clockwise arrow: the page as it was. */
export const HistoryIcon = () => (
  <Ikon>
    <path d="M3.5 12a8.5 8.5 0 1 0 2.6-6.1" />
    <path d="M3.5 4.5v4h4" />
    <path d="M12 7.5V12l3 2" />
  </Ikon>
);

/** A site snapshot — a camera: the whole site, as it is now. */
export const SnapshotIcon = () => (
  <Ikon>
    <path d="M4 8a2 2 0 0 1 2-2h2l1.2-2h5.6L16 6h2a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8z" />
    <circle cx="12" cy="12.5" r="3.2" />
  </Ikon>
);

/** Restore — an arrow bending back to the left: something comes back. */
export const RestoreIcon = () => (
  <Ikon>
    <path d="M9 14 4 9l5-5" />
    <path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" />
  </Ikon>
);

/** Menu row: one level in — a bar on the left and an arrow pointing right, under the entry above. */
export const IndentIcon = () => (
  <Ikon>
    <path d="M4 4v16" />
    <path d="M9 12h11" />
    <path d="m16 8 4 4-4 4" />
  </Ikon>
);

/** Menu row: one level out — the arrow points left, towards the bar. */
export const OutdentIcon = () => (
  <Ikon>
    <path d="M4 4v16" />
    <path d="M20 12H9" />
    <path d="m13 8-4 4 4 4" />
  </Ikon>
);

/** Menu row: up one place among the siblings. */
export const ArrowUpIcon = () => (
  <Ikon>
    <path d="M12 20V5" />
    <path d="m6 11 6-6 6 6" />
  </Ikon>
);

/** Menu row: down one place among the siblings. */
export const ArrowDownIcon = () => (
  <Ikon>
    <path d="M12 4v15" />
    <path d="m6 13 6 6 6-6" />
  </Ikon>
);

/** Menu row: take the entry out of the menu — a cross (the page itself stays). */
export const RemoveIcon = () => (
  <Ikon>
    <path d="M6 6l12 12" />
    <path d="M18 6 6 18" />
  </Ikon>
);

/** New page: a plus. */
export const PlusIcon = () => (
  <Ikon>
    <path d="M12 5v14" />
    <path d="M5 12h14" />
  </Ikon>
);
