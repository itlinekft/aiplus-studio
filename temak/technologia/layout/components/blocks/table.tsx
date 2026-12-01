import type { ReactNode } from 'react';

// A táblázat-primitívek — a tár `table` blokkja (`contentBlocks.tsx`) és a termék-lapok
// (`eoi/`) közös chrome-ja. `tenant-seams` 2.2: az `eoi/shared.tsx`-ből emelve ki, mert a
// mag blokkja nem ülhet egy termék-lap modulján (az a `data/emailOrderIntake` típusait húzza).

/** Horizontally scrollable wrapper — wide tables must never scroll the page. */
export function TableScroll({ children }: { children: ReactNode }) {
  return (
    <div className="overflow-x-auto -mx-4 px-4 sm:mx-0 sm:px-0">
      <div className="min-w-[34rem]">{children}</div>
    </div>
  );
}

/** Shared table chrome so every table on the page reads the same. */
export function Table({
  head,
  children,
}: {
  head: string[];
  children: ReactNode;
}) {
  return (
    <table className="w-full text-sm border-collapse">
      <thead>
        <tr className="bg-bg-card">
          {head.map((h) => (
            <th
              key={h}
              scope="col"
              className="text-left font-semibold text-text-primary px-4 py-3 border-b border-border"
            >
              {h}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>{children}</tbody>
    </table>
  );
}

export function Td({
  children,
  strong = false,
}: {
  children: ReactNode;
  strong?: boolean;
}) {
  return (
    <td
      className={`px-4 py-3 border-b border-border align-top leading-relaxed ${
        strong ? 'text-text-primary font-medium' : 'text-text-secondary'
      }`}
    >
      {children}
    </td>
  );
}
