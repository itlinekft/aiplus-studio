/**
 * FEJLESZTŐI STUDIO-MUNKAMENET — sávon kívül.
 *
 * ══════════════════════════════════════════════════════════════════════════
 * MIÉRT KELL EZ A SCRIPT
 * ══════════════════════════════════════════════════════════════════════════
 * A Studióba MA nem lehet a felületen belépni, és ez nem hiányosság, hanem két
 * kimondott döntés következménye:
 *
 * 1. A belépési VÉGPONT (magic link kérése, jelszó-ellenőrzés) route handlert kíván,
 *    és az a `studio-mcp-surface` API-fájába tartozik. A `/studio/belepes` lap ma ezt
 *    ki is mondja.
 * 2. ÖNREGISZTRÁCIÓ NINCS (`studio-editor-identity`): az első szerkesztőt sávon kívül
 *    kell felvenni. Egy „üres tár ⇒ mindenki admin" bootstrap pontosan az önregisztráció
 *    volna, amit a spec tilt — ezért az `editors.json` HIÁNYA hiba, nem üres lista.
 *
 * Ez a script tehát nem megkerüli a kaput, hanem elvégzi azt, amit a kapu szerint
 * sávon kívül kell: ad egy eldobható tárat, egy szerkesztő-rekordot és egy aláírt
 * munkamenetet — CSAK fejlesztéshez.
 *
 * ⚠ ELDOBHATÓ TÁRBA dolgozik (`.set/studio-dev/`), NEM a repó `content/` könyvtárába.
 * A `content/` GENERÁLT TÜKÖR: ha a Studio beleírna, a `check:content-mirror` azonnal
 * piros lenne, és a következő `npm run content:sync` csendben visszaírná a munkát.
 *
 * Futtatás:  npm run studio:dev
 */
import { mkdirSync, cpSync, writeFileSync, existsSync, readFileSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';

import { parsePageDocument } from '../src/lib/blocks/parse-page.ts';
import { validateStoredDocument } from '../src/lib/blocks/read.ts';
import { legalBlocks } from '../src/lib/legal-pages/create.ts';
import { legalPageText } from '../src/lib/legal-pages/generate.ts';
import { LEGAL_PAGE_PATH } from '../src/lib/legal-pages/paths.ts';
import { SESSION_COOKIE, signSession } from '../src/lib/studio/session.ts';
import type { Editor } from '../src/lib/studio/types.ts';
import { azonossag } from '../src/tenant/identity.ts';
import { proba } from '../src/tenant/proba.ts';

const GYOKER = resolve(import.meta.dirname, '..');
const DEV_TAR = join(GYOKER, '.set', 'studio-dev');
const TARTALOM = join(DEV_TAR, 'content');
const SZERKESZTO_ID = 'dev-admin';
const PUBLIKALO_ID = 'dev-publikalo';

/** A titok a környezetből, vagy egy stabil fejlesztői alapérték. */
const TITOK = process.env.STUDIO_SESSION_SECRET?.trim() || 'dev-only-studio-secret-change-me';

function tarSeed(): void {
  // ⚠ FRISS tár minden futáskor. A `cpSync` a meglévő könyvtárba MÁSOLT, így egy korábbi futás
  // `pages-draft/`-ja megmaradt — mérve 2026-10-04: egy 2026-10-03 előtti draft a `solution-video`
  // nélküli `allow`-listával a Studio-lapot hibára vitte, és a Studio-e2e 40+ tesztje bukott úgy,
  // mintha a Studio lenne rossz.
  if (existsSync(DEV_TAR)) {
    // ⚠ A címke darabokból: a Tailwind a scripts/-et is olvassa, és a szögletes zárójeles,
    // kettőspontos szóból CSS-szabályt gyárt (mérve 2026-10-04, a közös CSS-ben; l. check-mag.mjs).
    console.log(`  [${'studio'}:dev] a korábbi eldobható tár törölve: ${DEV_TAR}`);
    rmSync(DEV_TAR, { recursive: true, force: true });
  }
  mkdirSync(TARTALOM, { recursive: true });

  // A lapok a repó tükréből — hogy legyen mit szerkeszteni.
  const forras = join(GYOKER, 'content');
  if (existsSync(forras)) cpSync(forras, TARTALOM, { recursive: true });
  // A content snapshot (`npm run tenant:snapshot`, `tenant-extension-points` 3.9) also carries what the mirror
  // does not: the company data and the copy rules. Already sanitised there (no editors.json, no secrets).
  const snapshot = join(GYOKER, '.set', 'berlo-snapshot', 'content');
  for (const f of ['ceg.json', 'szabalyok']) {
    if (!existsSync(join(snapshot, f))) continue;
    cpSync(join(snapshot, f), join(TARTALOM, f), { recursive: true });
    console.log(`  [${'studio'}:dev] from the content snapshot: ${f}`);
  }

  // ⚠ A szerkesztő-tár a tartalom-gyökérben áll (tulajdonosi döntés, 2026-09-24), és a
  // `content.write` képesség SZERKEZETILEG nem éri el — l. `content-scope.ts`.
  const szerkeszto: Editor = {
    id: SZERKESZTO_ID,
    kind: 'human',
    email: `dev@${azonossag.id}.local`,
    displayName: 'Fejlesztői admin',
    role: 'admin',
    status: 'active',
    tokenVersion: 1,
    secrets: [],
  };
  // A second invented editor with the publisher role (studio-screen-polish D3/D5c): the header's role line is checked
  // signed in as it. Invented, local only.
  const publikalo: Editor = {
    id: PUBLIKALO_ID,
    kind: 'human',
    email: `publikalo@${azonossag.id}.local`,
    displayName: 'Fejlesztői publikáló',
    role: 'publikalo',
    status: 'active',
    tokenVersion: 1,
    secrets: [],
  };
  writeFileSync(
    join(TARTALOM, 'editors.json'),
    `${JSON.stringify({ schema: 1, editors: [szerkeszto, publikalo] }, null, 2)}\n`,
  );

  adatkezelesSeed();
}

/**
 * A published sample privacy notice (studio-screen-polish D5c): the mirror in `content/` has none, and the contact form
 * case (URLAP-PANEL-001) needs the site's privacy-notice link. Built with the content line's own generator and block
 * builder (`legal-pages/create.ts`), so it is the page `create_legal_page` writes; written only when absent, its titles
 * marked `MINTA:` as sample content, and checked with the store's own parse and validation before it is written.
 */
function adatkezelesSeed(): void {
  const ut = LEGAL_PAGE_PATH.privacy;
  const kulcs = join(TARTALOM, 'pages', `${ut}.hu.json`);
  if (existsSync(kulcs)) return;
  const szoveg = legalPageText({
    kind: 'privacy',
    locale: 'hu',
    displayName: 'Minta Kft.',
    legalName: 'Minta Kft.',
    article: () => 'a',
    company: { email: 'info@minta.invalid' },
    demo: true,
    host: 'vercel',
    taxNumberPlaceholder: false,
    countsVisits: false,
  });
  if (!szoveg) throw new Error('studio:dev: no Hungarian privacy template');
  const blokk = legalBlocks('explainer-section', new Map([['hu', szoveg]]), () => undefined);
  if ('over' in blokk) throw new Error('studio:dev: the sample privacy notice does not fit');
  const forras = join(TARTALOM, 'pages', 'mcp.hu.json');
  const forrasAllow = existsSync(forras)
    ? [...(parsePageDocument(readFileSync(forras)).allow ?? ['explainer-section'])]
    : ['explainer-section'];
  const minta = (s: string) => (s.startsWith('MINTA:') ? s : `MINTA: ${s}`);
  const doc = {
    path: ut,
    template: 'l5-explainer',
    // the source explainer page's allow list, as `createLegalPage` takes it (the store checks it against the template)
    allow: forrasAllow,
    header: { ...szoveg.header, title: minta(szoveg.header.title ?? 'Adatkezelési tájékoztató') },
    seo: { title: minta(szoveg.seo.title), description: szoveg.seo.description },
    blocks: blokk.blocks.get('hu'),
  };
  const bajtok = new TextEncoder().encode(`${JSON.stringify(doc, null, 2)}\n`);
  validateStoredDocument(parsePageDocument(bajtok), ut, 'hu');
  mkdirSync(join(TARTALOM, 'pages'), { recursive: true });
  writeFileSync(kulcs, bajtok);
  console.log(`  [${'studio'}:dev] sample privacy notice: pages/${ut}.hu.json`);
}

async function main(): Promise<void> {
  tarSeed();

  const token = await signSession(
    {
      purpose: 'session',
      editorId: SZERKESZTO_ID,
      tokenVersion: 1,
      // Unix-MÁSODPERC, nem ezredmásodperc.
      expiresAt: Math.floor(Date.now() / 1000) + 8 * 3600,
    },
    TITOK,
  );

  const env = [
    'STUDIO_ENABLED=true',
    `STUDIO_SESSION_SECRET=${TITOK}`,
    'STUDIO_CONTENT_BACKEND=file',
    `STUDIO_CONTENT_DIR=${TARTALOM}`,
  ];

  console.log('');
  console.log('  A fejlesztői Studio-munkamenet kész.');
  console.log('');
  console.log('  1) INDÍTSD a szervert ezzel a sorral:');
  console.log('');
  console.log(`     ${env.join(' \\\n     ')} \\\n     npm run dev`);
  console.log('');
  console.log('  2) TEDD BE a munkamenet-sütit. A böngésző konzoljában, a lapon:');
  console.log('');
  console.log(`     document.cookie = '${SESSION_COOKIE}=${token}; path=/; secure; samesite=lax'`);
  console.log('');
  console.log('     ⚠ A süti neve `__Host-` előtagú, ezért KÖTELEZŐ a `secure` és a `path=/`,');
  console.log('     és tilos a `domain`. Http-n a böngészők a localhostot biztonságos');
  console.log('     kontextusnak veszik, tehát ez localhoston működik — más gépnévre NEM.');
  console.log('');
  console.log('  3) NYISD MEG:');
  console.log('');
  console.log('     http://localhost:3000/studio                          — a belépő lap');
  console.log(`     http://localhost:3000/studio?lap=${proba.studioLap}`);
  console.log(`     http://localhost:3000/studio?lap=${proba.studioLap}&mod=agent`);
  console.log('');
  console.log(`  A tár: ${TARTALOM}`);
  console.log('  ⚠ Eldobható. A repó content/ könyvtárát ez NEM érinti.');
  console.log('');
}

await main();
