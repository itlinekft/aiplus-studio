/**
 * A `check:mag` MUTÁCIÓS BIZONYÍTÁSA — `tenant-seams` 7.4.
 *
 *   node scripts/check-mag-mutacio.mjs
 *
 * Every error class (M1–M15; M15 and the escaped M6 from `tenant-extension-points` 3.2/3.4; az M5–M8 a `studio-packaging` 3.1-ből és 3.5-ből, az M9–M13 a `hosted-tenants` M1.3–1.5-ből és 2.2-ből) a CÉLZOTT sorra illesztve (`.claude/rules/mutation-proof.md`):
 * a minta illeszkedése `assert`-tel, a piros a konkrét `ERROR M<n> …` sorhoz kötve, nem a
 * kilépési kódhoz. Minden mutáció után visszaállít, és a végén egy zöld futás igazolja.
 *
 * Runs only in the source repo (`services/provisioner/package.json`): the brand literal of the M3, M9 and M12 cases is
 * read from the private brand file at run time, so this shipped file carries none (`studio-open-licence` D7).
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { isSourceRepo, loadBrand } from './check-mag-brand.mjs';

const ROOT = resolve(import.meta.dirname, '..');
if (!isSourceRepo(ROOT)) {
  console.log('NOTE check-mag-mutacio runs only in the source repo (the brand list is private): skipped');
  process.exit(0);
}
const BRAND = loadBrand(ROOT);
if (BRAND.mode !== 'source') {
  console.log(`✗ ${BRAND.message}`);
  process.exit(1);
}
/** A brand literal for the M3, M9 and M12 cases, taken from the brand file at run time. */
const B = BRAND.brand[0];
const CEL = 'src/lib/utils.ts';

const MUTACIOK = [
  { nev: 'M1 — mag-fájl a marketing-adatot importálja', fajl: CEL, hozzafuz: "import '@/data/marketing-pont';\n", celzott: `ERROR M1 ${CEL} → src/data/marketing-pont` },
  { nev: 'M2 — mag-fájl a bérlő belsejébe nyúl', fajl: CEL, hozzafuz: "import '@/tenant/layout/components/About';\n", celzott: `ERROR M2 ${CEL} → src/tenant/layout/components/About.tsx` },
  { nev: 'M3 — márka-literál a magban (kommentben is)', fajl: CEL, hozzafuz: `// mérve: ${B}\n`, celzott: `ERROR M3 ${CEL}:` },
  {
    nev: 'M4 — elavult határ-lista',
    fajl: 'tulajdon.json',
    regi: '"src/proxy.ts",',
    uj: '"src/proxy.ts",\n    "src/nincs-ilyen/**",',
    celzott: 'ERROR M4 src/nincs-ilyen/**',
  },
  {
    nev: 'M5 — egy fájl mag- és bérlő-tulajdonú is',
    fajl: 'tulajdon.json',
    regi: '"vercel.json",',
    uj: '"vercel.json",\n    "tsconfig.json",',
    celzott: 'ERROR M5 tsconfig.json:',
  },
  {
    nev: 'M6 — a .gitattributes nem vetíti a berlo listát',
    fajl: '.gitattributes',
    regi: 'berlo.json merge=ours\n',
    uj: '',
    celzott: 'ERROR M6 hiányzik a .gitattributes-ból: berlo.json merge=ours',
  },
  {
    nev: 'M6 — kapcsos zárójeles bérlő-minta (a git nem érti)',
    fajl: 'tulajdon.json',
    regi: '"src/app/icon.svg",',
    uj: '"src/app/{icon.svg,x.png}",',
    celzott: 'ERROR M6 a berlo lista „src/app/{icon.svg,x.png}" mintája kapcsos zárójeles',
  },
  {
    nev: 'M7 — a mag-lista nem létező csomagot sorol',
    fajl: 'tulajdon.json',
    regi: '      "tailwind-merge",\n      "zod",\n',
    uj: '      "tailwind-merge",\n      "zod",\n      "nincs-ilyen-csomag",\n',
    celzott: 'ERROR M7 nincs-ilyen-csomag:',
  },
  {
    nev: 'M8 — mag által importált csomag, ami nincs a mag-listán',
    fajl: 'tulajdon.json',
    regi: '      "tailwind-merge",\n      "zod",\n',
    uj: '      "tailwind-merge",\n',
    celzott: 'ERROR M8 zod:',
  },
  {
    nev: 'M2 — mag-útvonal a bérlő-layout belsejébe nyúl, a belépő helyett (hosted-tenants M1.3)',
    fajl: 'src/app/[locale]/not-found.tsx',
    regi: "import Logo from '@/tenant/layout/Logo';",
    uj: "import Logo from '@/tenant/layout/components/Logo';",
    celzott: 'ERROR M2 src/app/[locale]/not-found.tsx → src/tenant/layout/components/Logo.tsx',
  },
  { nev: 'M9 — márka-literál a presetben', fajl: 'preset/layout/Logo.ts', hozzafuz: `// mintája: ${B}\n`, celzott: 'ERROR M9 preset/layout/Logo.ts:' },
  {
    nev: 'M14 — mag-segéd a repó nem-kiadott részét importálja (a konzolt)',
    fajl: 'tests/e2e/helpers/tar-push.ts',
    hozzafuz: "import '../../../services/ops-console/src/lib/oldal-allapot.ts';\n",
    celzott: 'ERROR M14 tests/e2e/helpers/tar-push.ts → services/ops-console/src/lib/oldal-allapot.ts',
  },
  { nev: 'M10 — a presetből hiányzik egy layout-belépő', fajl: 'preset/layout/Logo.ts', torol: true, celzott: 'ERROR M10 preset/layout/Logo.ts:' },
  { nev: 'M11 — a bérlő-belépőnek nincs sablonja', fajl: 'berlo-sablon/src/tenant/hosztok.ts.sablon', torol: true, celzott: 'ERROR M11 src/tenant/hosztok.ts:' },
  { nev: 'M12 — márka-literál a mag nem-kód fájljában (új szivárgás)', fajl: 'scripts/katalogus.mjs', hozzafuz: `// mintája: ${B}\n`, celzott: 'ERROR M12 scripts/katalogus.mjs:' },
  { nev: 'M12 — brand literal in a lockfile line that is not an integrity hash', fajl: 'scripts/setup/vercel-cli/package-lock.json', hozzafuz: `"resolved": "${B}"\n`, celzott: 'ERROR M12 scripts/setup/vercel-cli/package-lock.json:' },
  {
    // The baseline counts more lines than the file holds: a stale baseline. Built in the baseline itself, so the case
    // needs no brand line in a shipped file (`studio-open-licence` D7).
    nev: 'M12 — a bázis elavult (a bázis több márka-sort ír, mint ami a fájlban van)',
    fajl: 'scripts/marka-alap.json',
    regi: '"fajlok": {}',
    uj: '"fajlok": { "scripts/katalogus.mjs": { "db": 1, "indok": "mutation" } }',
    celzott: 'ERROR M12 scripts/katalogus.mjs: a bázis 1 sort ír, most 0',
  },
  {
    // hosted-tenants 2.1: a `*.berlo.spec.ts` kivétel nem nyelheti el a KÖZÖNSÉGES mag-e2e-t.
    nev: 'M12 — márka-literál a mag e2e-jében (a bérlő-e2e kivétele nem terjed rá)',
    fajl: 'tests/e2e/studio-koteg.spec.ts',
    hozzafuz: `// mintája: ${B}\n`,
    celzott: 'ERROR M12 tests/e2e/studio-koteg.spec.ts:',
  },
  {
    // hosted-tenants 2.1: a `kivetMag` a `magEgyeb` fáján is számol — egy elavult e2e-kivétel piros.
    nev: 'M4 — elavult kivétel a magEgyeb fáján (kivetMag, uresLehet nélkül)',
    fajl: 'tulajdon.json',
    regi: '"glob": "tests/e2e/**/*.berlo.spec.ts",',
    uj: '"glob": "tests/e2e/**/*.nincs-ilyen.spec.ts",',
    utana: { regi: '"uresLehet": true\n    }\n  ],', uj: '"uresLehet": false\n    }\n  ],' },
    celzott: 'ERROR M4 tests/e2e/**/*.nincs-ilyen.spec.ts:',
  },
  { nev: 'M13 — mag-script a bérlő nem-belépő fájlját importálja', fajl: 'scripts/katalogus.mjs', hozzafuz: "import '../src/tenant/layout/components/About.tsx';\n", celzott: 'ERROR M13 scripts/katalogus.mjs → src/tenant/layout/components/About.tsx' },
  // ── tenant-extension-points 3.2/3.4 ───────────────────────────────────────────────────────────
  {
    nev: 'M6 — an unescaped [locale] in .gitattributes (git reads it as a character class)',
    fajl: '.gitattributes',
    regi: 'src/app/\\[locale\\]/(berlo)/** merge=ours\n',
    uj: 'src/app/[locale]/(berlo)/** merge=ours\n',
    celzott: 'ERROR M6 hiányzik a .gitattributes-ból: src/app/\\[locale\\]/(berlo)/** merge=ours',
  },
  { nev: 'M15 — a tenant entry point imports deeply (not through the tenant API)', fajl: 'src/tenant/sitemap.ts', hozzafuz: "import '@/lib/seo';\n", celzott: 'ERROR M15 src/tenant/sitemap.ts → src/lib/seo.ts' },
  { nev: 'M15 — the layout (theme) imports the core internals', fajl: 'preset/layout/Logo.ts', hozzafuz: "import '@/lib/content-store/index';\n", celzott: 'ERROR M15 preset/layout/Logo.ts → src/lib/content-store/index.ts' },
  {
    nev: 'M15 — a tenant page imports Studio internals',
    letrehoz: 'src/app/[locale]/(berlo)/mutacio-proba/page.tsx',
    tartalom: "import { requireStudioGate } from '@/lib/studio/gate';\nexport default function P() { return null; }\n",
    celzott: 'ERROR M15 src/app/[locale]/(berlo)/mutacio-proba/page.tsx → src/lib/studio/gate.ts',
  },
  {
    nev: 'M15 — a tenant endpoint imports deeply; and NOT M5 (kivetMag takes it out of the core glob)',
    letrehoz: 'src/app/api/berlo/mutacio-proba/route.ts',
    tartalom: "import { readDocument } from '@/lib/blocks/read';\nexport const GET = () => new Response(String(readDocument));\n",
    celzott: 'ERROR M15 src/app/api/berlo/mutacio-proba/route.ts → src/lib/blocks/read.ts',
    nincs: 'ERROR M5 src/app/api/berlo/',
  },
];

function futtat() {
  try {
    execFileSync('node', [join(ROOT, 'scripts/check-mag.mjs')], { cwd: ROOT, encoding: 'utf8', stdio: 'pipe' });
    return { kod: 0, ki: '' };
  } catch (h) {
    return { kod: h.status, ki: `${h.stdout ?? ''}${h.stderr ?? ''}` };
  }
}

let rossz = 0;
const ellenoriz = (m, r) => {
  const sor = r.ki.split('\n').find((s) => s.startsWith(m.celzott));
  const tiltott = m.nincs ? r.ki.split('\n').find((s) => s.startsWith(m.nincs)) : undefined;
  if (r.kod === 1 && sor && !tiltott) console.log(`✓ ${m.nev}: ${sor}`);
  else {
    console.log(`✗ ${m.nev}: a célzott sor (${m.celzott}) ${sor ? 'fired, but the forbidden line appeared too: ' + tiltott : 'did NOT fire'} (kilépés ${r.kod})\n${r.ki.slice(-800)}`);
    rossz++;
  }
};
for (const m of MUTACIOK) {
  if (m.letrehoz) {
    const ut = join(ROOT, m.letrehoz);
    if (existsSync(ut)) throw new Error(`a mutáció fájlja már létezik: ${m.letrehoz}`);
    // The topmost ancestor that does NOT exist yet: removed afterwards (and only it) — the tree stays byte-identical.
    let elso = dirname(ut);
    while (!existsSync(dirname(elso))) elso = dirname(elso);
    mkdirSync(dirname(ut), { recursive: true });
    writeFileSync(ut, m.tartalom);
    if (!existsSync(ut)) throw new Error(`a létrehozás nem történt meg: ${m.letrehoz}`);
    let r;
    try {
      r = futtat();
    } finally {
      rmSync(existsSync(elso) && elso !== ROOT ? elso : ut, { recursive: true, force: true });
    }
    ellenoriz(m, r);
    continue;
  }
  const ut = join(ROOT, m.fajl);
  const eredeti = readFileSync(ut, 'utf8');
  let mutalt;
  if (m.torol) {
    unlinkSync(ut);
    if (existsSync(ut)) throw new Error(`a törlés nem történt meg: ${m.fajl}`);
    let r;
    try {
      r = futtat();
    } finally {
      writeFileSync(ut, eredeti);
    }
    const sor = r.ki.split('\n').find((s) => s.startsWith(m.celzott));
    if (r.kod === 1 && sor) console.log(`✓ ${m.nev}: ${sor}`);
    else {
      console.log(`✗ ${m.nev}: a célzott sor (${m.celzott}) NEM bukott (kilépés ${r.kod})\n${r.ki.slice(-800)}`);
      rossz++;
    }
    continue;
  }
  if (m.hozzafuz) mutalt = eredeti + m.hozzafuz;
  else {
    if (!eredeti.includes(m.regi)) throw new Error(`a minta NEM illeszkedik — a mutáció nem alkalmazódna: ${m.fajl}: ${m.regi}`);
    mutalt = eredeti.replace(m.regi, m.uj);
    if (m.utana) {
      if (!mutalt.includes(m.utana.regi)) throw new Error(`a minta NEM illeszkedik — a mutáció nem alkalmazódna: ${m.fajl}: ${m.utana.regi}`);
      mutalt = mutalt.replace(m.utana.regi, m.utana.uj);
    }
  }
  if (mutalt === eredeti) throw new Error(`a mutáció nem változtatott: ${m.fajl}`);
  writeFileSync(ut, mutalt);
  let r;
  try {
    r = futtat();
  } finally {
    writeFileSync(ut, eredeti);
  }
  const sor = r.ki.split('\n').find((s) => s.startsWith(m.celzott));
  if (r.kod === 1 && sor) console.log(`✓ ${m.nev}: ${sor}`);
  else {
    console.log(`✗ ${m.nev}: a célzott sor (${m.celzott}) NEM bukott (kilépés ${r.kod})\n${r.ki.slice(-800)}`);
    rossz++;
  }
}
const vissza = futtat();
if (vissza.kod === 0) console.log('✓ visszaállítva: a check:mag zöld');
else {
  console.log(`✗ a visszaállítás után nem zöld\n${vissza.ki.slice(-800)}`);
  rossz++;
}
process.exit(rossz === 0 ? 0 : 1);
