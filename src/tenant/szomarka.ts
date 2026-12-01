/** A bérlő szómárkája, jogi neve és opcionális SVG-logója (renderelve: `berlo:init`). */
export const wordmark = {"accent":"Pél","rest":"da"} as const;

/** A jogi / címben szereplő név — a hibalap vissza-gombja is ezt írja ki. */
export const legalName = "Példa Kft.";

/** A `logo.svg` tartalma, ha a leíró megadta (a `check:berlo` B1-jén átment), különben `null`. */
export const logoSvg: string | null = null;
