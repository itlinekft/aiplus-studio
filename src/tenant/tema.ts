/**
 * A téma adata (`hosted-tenants` 5.9): az `alap` téma (a preset) nem hoz saját blokkot és keretet.
 *
 * It brings one image slot, on the front page's contact section (its `Contact.tsx` draws it after the
 * contact rows). A site on this theme (every self-installed site: the own line has no design service) otherwise had no
 * image place on its front page.
 */
import type { TemaAdat } from '../lib/tenant-szerzodes.ts';

export const tema = {
  kepMintak: { 'landing-contact': ['kep'] },
} satisfies TemaAdat;
