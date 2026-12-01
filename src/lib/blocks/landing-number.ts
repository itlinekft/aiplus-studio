/**
 * A főoldal SZÖVEGKÉNT tárolt számai (`landing-page-blocks` 1.1, l. `landing-blocks.ts`
 * fejléce) — egyetlen parszoló, hogy a hibaüzenet mindenhol ugyanazt mondja.
 *
 * ⚠ HANGOS HIBA, nem tartalék: egy elgépelt érték (`"1O82"`) a számlálóban `NaN`-ként
 * festődne, és a build zölden menne ki. Itt a build bukik, az útvonallal.
 */
export function landingNumber(value: string, where: string): number {
  const n = Number(value);
  if (value.trim() === '' || !Number.isInteger(n) || n < 0) {
    throw new Error(`[landing] nem nemnegatív egész szám: ${JSON.stringify(value)} — ${where}`);
  }
  return n;
}
