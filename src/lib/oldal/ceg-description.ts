/**
 * The description as the Cégadatok tab sends it. Each language stands alone: emptying one box removes that language
 * only, and both empty removes the field.
 *
 * ⚠ PURE MODULE: the client panel imports it.
 */
export function descriptionFromForm(hu: string, en: string | undefined): { hu?: string; en?: string } | null {
  const description = { ...(en?.trim() ? { en: en.trim() } : {}), ...(hu.trim() ? { hu } : {}) };
  return Object.keys(description).length ? description : null;
}
