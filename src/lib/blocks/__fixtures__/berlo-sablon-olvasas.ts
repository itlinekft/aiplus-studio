/**
 * The child of `berlo-tipusok.test.ts` BT-10: installs a manifest shaped like a real tenant import (a tenant
 * template + a tenant type on a core template) in place of the tenant entry point (`mock.module`), and runs the
 * REAL read path (`validateStoredDocument`: `allowForBerlo` → `allowIgazitas` → `validatePage`). Prints one JSON line.
 */
import { mock } from 'node:test';

const integraciok = { gaMeasurementId: null, siteVerification: { google: [] }, csp: { script: [], connect: [], frame: [], formAction: [] } };
mock.module(new URL('../../../tenant/bovitmenyek.ts', import.meta.url).href, {
  namedExports: {
    bovitmenyek: {
      integraciok,
      hosztok: [],
      blokkTipusok: [
        // a tenant type on a CORE template (the home page) AND on a tenant template
        { tipus: 'berlo-landing-family', cimke: 'Termékcsalád (főoldal)', sablonok: ['l1-landing', 'berlo-l6-family'] },
        { tipus: 'berlo-family-intro', cimke: 'Család-bevezető', sablonok: [] },
      ],
      sablonok: [{ kulcs: 'berlo-l6-family', cimke: 'Termékcsalád', allow: ['berlo-family-intro', 'solution-faq'] }],
    },
  },
});

const { validateStoredDocument } = await import('../read.ts');
const { allowFor } = await import('../templates.ts');
const { berloSablonCimkek, berloTipusCimkek, osszesSablonKulcs } = await import('../berlo-tipusok.ts');

const eredmeny: Record<string, unknown> = { sablonok: osszesSablonKulcs(), sablonCimkek: berloSablonCimkek(), tipusCimkek: berloTipusCimkek() };
const proba = (nev: string, doc: unknown) => {
  try {
    const v = validateStoredDocument(doc as never, 'proba', 'hu');
    eredmeny[nev] = { ok: true, allow: v.allow };
  } catch (e) {
    eredmeny[nev] = { ok: false, hiba: (e as Error).message };
  }
};
const blokk = (id: string, type: string, props: unknown = {}) => ({ id, type, props });
proba('csalad', { path: 'ai-plus/iroda', locale: 'hu', template: 'berlo-l6-family', allow: ['berlo-family-intro', 'solution-faq', 'berlo-landing-family'], blocks: [blokk('b1', 'berlo-family-intro'), blokk('b2', 'berlo-landing-family')] });
proba('fooldal', { path: 'landing', locale: 'hu', template: 'l1-landing', allow: [...allowFor('l1-landing'), 'berlo-landing-family'], blocks: [blokk('c1', 'berlo-landing-family')] });
proba('nemEngedett', { path: 'ai-plus/iroda', locale: 'hu', template: 'berlo-l6-family', allow: ['berlo-family-intro', 'solution-faq', 'berlo-landing-family', 'content-section'], blocks: [] });
proba('ismeretlenSablon', { path: 'x', locale: 'hu', template: 'berlo-l4-training', allow: [], blocks: [] });
console.log(JSON.stringify(eredmeny));
