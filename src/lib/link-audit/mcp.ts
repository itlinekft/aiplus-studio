/**
 * AZ `audit_links` MCP-TOOL BEMENETE ÉS VÁLASZA — `port-audits` 3.2.
 *
 * A route csak regisztrál; a hatókör-szabály, az elutasítások és a válasz-alak ITT áll, hogy a teszt
 * Next nélkül hajtsa. ⚠ CSAK OLVAS: a tárba, az asset-tárba és a naplóba nem ír, és nem publikál.
 * Minden elutasítás megnevezi a kiutat (`nextStep`, 6. elv), és nem visszhangozza a kérést.
 */
import { z } from 'zod';

import type { AssetStore, ContentStore } from '../content-store/contract.ts';
import { csoportositLeleteket } from './audit.ts';
import { linkAuditFuttat, vanCikk, vanLap, type FuttatKornyezet } from './futtat.ts';
import { KULSO_MAX_URL, type KulsoEredmeny } from './kulso.ts';

export const AuditLinksSchema = {
  path: z.string().min(1).optional().describe('Egy lap útja (`/x`, `x` vagy `landing`): csak annak a linkjei, minden nyelven (vagy `locale`).'),
  slug: z.string().min(1).optional().describe('Egy cikk szlugja, kiterjesztés NÉLKÜL: csak a törzse, bármely állapotban.'),
  frame: z.boolean().optional().describe('Csak a menü (a lábléc-pontokkal együtt).'),
  locale: z.string().min(2).max(2).optional().describe('Csak ennek a nyelvnek a forrásai.'),
  draft: z.boolean().optional().describe('`path`/`slug` mellett: a DRAFT, ahol van (a még nem élesített szerkesztésed).'),
  kulso: z
    .boolean()
    .optional()
    .describe(`A hatókör külső URL-jeit is ellenőrzi a szerverről (≤ ${KULSO_MAX_URL}). Csak \`path\`, \`slug\` vagy \`frame\` mellett.`),
};

export type AuditLinksBemenet = {
  path?: string;
  slug?: string;
  frame?: boolean;
  locale?: string;
  draft?: boolean;
  kulso?: boolean;
};

const elutasit = (error: string, message: string, nextStep: string) => ({ ok: false as const, error, message, nextStep });

export async function auditLinksValasz(
  tar: { store: ContentStore; assets: AssetStore },
  be: AuditLinksBemenet,
  kor: FuttatKornyezet,
  kulsoEllenor: (urlok: readonly string[]) => Promise<KulsoEredmeny[]>,
  most?: Date,
): Promise<Record<string, unknown>> {
  const hatokorok = [be.path !== undefined, be.slug !== undefined, be.frame === true].filter(Boolean).length;
  if (hatokorok > 1) {
    return elutasit('invalid_scope', 'Legfeljebb EGY hatókör adható meg: `path`, `slug` vagy `frame: true`.', 'Hívd újra egy hatókörrel, vagy hatókör nélkül a teljes látható oldalra.');
  }
  if (be.kulso === true && hatokorok === 0) {
    return elutasit(
      'invalid_scope',
      'A `kulso: true` egy hatókör külső URL-jeit ellenőrzi; a teljes oldal egy hívásra túl sok.',
      'Add meg mellé a `path`-ot, a `slug`-ot vagy a `frame: true`-t — a teljes oldalhoz lapról lapra kérdezz.',
    );
  }
  if (be.draft === true && be.path === undefined && be.slug === undefined) {
    return elutasit('invalid_scope', 'A `draft: true` egy lap vagy egy cikk draftját nézi.', 'Add meg mellé a `path`-ot vagy a `slug`-ot.');
  }
  if (be.locale !== undefined && !kor.nyelvek.includes(be.locale)) {
    return elutasit('bad_request', `Ismeretlen nyelv. Ismert: ${kor.nyelvek.join(', ')}.`, 'Hívd újra egy ismert nyelvvel, vagy `locale` nélkül.');
  }
  if (be.path !== undefined && !(await vanLap(tar.store, be.path, kor.nyelvek))) {
    return elutasit(
      'unknown_page',
      'Nincs ilyen lap a tárban (se publikált, se draft).',
      'Az utat a get_page_layout (path nélkül) vagy a get_site_structure listájából vedd. A kódban élő lapok linkjei kódban vannak — azokat ez a tool nem nézi.',
    );
  }
  if (be.slug !== undefined && !(await vanCikk(tar.store, be.slug))) {
    return elutasit('unknown_article', 'Nincs ilyen cikk a tárban.', 'A szlugot kiterjesztés NÉLKÜL add meg; a cikkeket a get_site_structure `articles` része sorolja.');
  }

  const e = await linkAuditFuttat(tar, { ...be, ...(most ? { most } : {}) }, kor);
  const csoport = csoportositLeleteket(e.leletek, 200);

  let kulso: Record<string, unknown> | undefined;
  if (be.kulso === true) {
    const vizsgalt = e.kulsoUrlok.slice(0, KULSO_MAX_URL);
    const eredmenyek = await kulsoEllenor(vizsgalt.map((u) => u.url));
    kulso = {
      checked: eredmenyek.length,
      skipped: Math.max(0, e.kulsoUrlok.length - vizsgalt.length),
      failing: eredmenyek.map((r, i) => ({ ...r, usedAt: vizsgalt[i].helyek })).filter((r) => r.allapot !== 'ok'),
      redirected: eredmenyek
        .filter((r) => r.allapot === 'ok' && r.atiranyitasok.length > 0)
        .map((r) => ({ url: r.url, vegsoUrl: r.vegsoUrl, status: r.status })),
      note: 'A külső válasznak van hamis pozitívja (bot-fal, letiltott HEAD): a státuszt jelentsd, ne vonj le belőle következtetést.',
    };
  }

  return {
    ok: true,
    scope: {
      ...(be.path !== undefined ? { path: be.path } : {}),
      ...(be.slug !== undefined ? { slug: be.slug } : {}),
      ...(be.frame === true ? { frame: true } : {}),
      ...(be.locale !== undefined ? { locale: be.locale } : {}),
      draft: be.draft === true,
    },
    total: csoport.osszesen,
    truncated: csoport.levagva,
    byCode: csoport.kodonkent,
    sources: csoport.forrasok,
    audited: e.auditalt,
    notJudged: e.nemItelt,
    externalUrls: e.kulsoUrlok.length,
    ...(kulso ? { kulso } : {}),
    note:
      'CSAK OLVAS: semmit nem javít. Minden lelet `javitas` mezője a javítás VÁZLATA (a művelet és, ha levezethető, az új érték) — ' +
      'mutasd meg a szerkesztőnek; az írás a megnevezett eszközzel a draftba megy, az élesítés az övé. A `notJudged` darabjai NEM ' +
      'ellenőrzöttek: horgony (#…), `public/` fájl, rendszer-út, és a nyelvi előtagos blokk-link (ahogy írva van ítélve).',
  };
}
