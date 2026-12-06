#!/usr/bin/env node
/**
 * KÖRNYEZETI LELTÁR — `studio-packaging` 1.1 (design D12).
 *
 *   node scripts/env-leltar.mjs            # név → olvasási helyek, mag/bérlő besorolással
 *   node scripts/env-leltar.mjs --json
 *
 * Minden környezeti változó, amit az alkalmazás, a scriptjei vagy a tesztjei olvasnak. Három alak:
 *
 * - közvetlen:  `process.env.X`, `process.env?.X`, `process.env['X']`, `const { X } = process.env`
 * - átadott:    `env.X`, `env?.X`, `env['X']` — a `process.env`-et kapó függvényekben
 *               (`readStudioLoginConfig`, `readStudioAuthConfig`, `studioApiKapu`,
 *               `resolveAdminMode`, `studioGate`, `content-store/server.ts:44`, `audit/resolve.ts`).
 *               ⚠ Az `env` nevű azonosító NAGYBETŰS mezője mindig olvasásnak számít: a kódban
 *               minden ilyen `env` a `process.env` álneve (mérve 2026-10-04, 67 előfordulás, nincs
 *               kivétel). Egy naiv `process.env.` grep ezeket nem látja — ezért kell ez a leltár.
 *
 * A besorolás: egy név MAG, ha legalább egy mag-tulajdonú fájl olvassa (az `ownership.json` `core` és
 * `coreOther` globjai — a studio-core mindkettőt viszi), különben BÉRLŐ.
 * A `packages/` önálló csomag (pályázat-scraper), a `.claude/` a munkamenet-hookoké — egyik sem a
 * webalkalmazás része, kimaradnak. A komment-sor (`//`, ` * `) nem olvasás.
 * A `services/ops-console/` külön app, SAJÁT Vercel-projekttel (`tenant-ops-console` 1.1): az `OPS_*`
 * változói a fő oldal projektjébe nem kerülhetnek, ezért a szerződésük a saját README-jében áll.
 */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

export const ROOT = resolve(import.meta.dirname, '..');
// A kapu saját mutációs tesztje szándékosan kitalált neveket hordoz (STUDIO_UJ, …) — nem olvasás.
export const KIHAGY = [
  /^packages\//,
  /^services\/ops-console\//,
  // A felállító szolgáltatás (`hosted-tenants` M6) operátori hitelesítőket olvas (GitHub App,
  // Vercel-token), nem az app env-jét — saját szerződése a `services/provisioner/README.md`-ben.
  /^services\/provisioner\//,
  // The sign-up check script (`portal-signup-handoff` 4.2) is an operator tool on the provisioner's operator env
  // (ledger, receiving key), like the provisioner itself; its contract is `services/provisioner/README.md`.
  /^scripts\/e2e\/regisztracio-ellenor\.mjs$/,
  // The token service (`content-token-service`) runs on the box's host, not in a tenant's env; its own contract
  // is `services/token-service/README.md`.
  /^services\/token-service\//,
  // The social gateway (`meta-kapu` D2) runs on the CLIENT's machine, inside the editor plugin, never in a tenant's env:
  // it reads only where the user's config folder is (`META_KAPU_DIR`, `APPDATA`, `XDG_CONFIG_HOME`); its contract is
  // `storeDir()` in `services/meta-kapu/src/token-store.mjs`.
  /^services\/meta-kapu\//,
  // The box's design service (`design-upload` D4) runs on the box's Railway, not in a tenant's env; its own contract
  // is `services/design/README.md`.
  /^services\/design\/src\/fo\.ts$/,
  // Its optional fallback DC runtime (`design-utod` D6) is box and operator-machine configuration too, read in one place;
  // same contract, `services/design/README.md`.
  /^services\/design\/src\/futtato\.ts$/,
  // The operator's IndexNow step (`kereshetoseg-uzem` D2) signs with the console's key on the operator machine
  // (`OPS_KONZOL_*` and the provisioner's public-key file variable), never in a tenant's env; its contract is the header of
  // `scripts/operator/indexnow.ts` and the ops console README.
  /^scripts\/operator\/indexnow-operator\.ts$/,
  // The operator's Web Analytics switch (`visitor-numbers` D8) runs on the operator machine with the provisioner's
  // operator env (its Vercel token file, tenant team and tenant org), never in a tenant's env; its contract is
  // `services/provisioner/env.example` and the script's header.
  /^scripts\/operator\/web-analytics\.mjs$/,
  // The site-switch gate (`visual-diff-gate`) runs on the machine of whoever moves a site; its two preview-bypass names
  // never reach a deployment's env. Its contract is the tool's header and `docs/runbooks/site-switch.md`.
  /^scripts\/operator\/visual-diff(\.test)?\.mjs$/,
  // The VPS container proof (`studio-vps-mode` D7) runs on the operator machine with the content org's provisioner App
  // from the operator env; it is not core and never reaches a deployment's env.
  /^scripts\/operator\/vps-proof\//,
  // Tervezési jegyzetek (openspec/changes/*/notes): operátori próba-szkriptek, nem az app olvasása —
  // a felállító szolgáltatás saját szerződést kap, ha megépül (hosted-tenants M6).
  /^openspec\//,
  /^v0-export\//,
  /^node_modules\//,
  /^\.claude\//,
  /^scripts\/check-env\.test\.mjs$/,
];
const KITERJ = /\.(ts|tsx|mjs|cjs|js)$/;

const MINTAK = [
  /process\.env\??\.([A-Za-z_][A-Za-z0-9_]*)/g,
  /process\.env\[\s*['"]([A-Za-z_][A-Za-z0-9_]*)['"]\s*\]/g,
  /\benv\??\.([A-Z][A-Z0-9_]+)\b/g,
  /\benv\[\s*['"]([A-Z][A-Z0-9_]+)['"]\s*\]/g,
];
const DESTR = /(?:const|let|var)\s*\{([^}]*)\}\s*=\s*process\.env\b/g;

export function globRe(glob) {
  let re = '';
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i];
    if (c === '*' && glob[i + 1] === '*') {
      re += glob[i + 2] === '/' ? '(?:.*/)?' : '.*';
      i += glob[i + 2] === '/' ? 2 : 1;
    } else if (c === '*') re += '[^/]*';
    else if (c === '{') {
      const zar = glob.indexOf('}', i);
      re += `(?:${glob.slice(i + 1, zar).split(',').map((x) => x.replace(/[.+^$()|[\]\\]/g, '\\$&')).join('|')})`;
      i = zar;
    } else re += c.replace(/[.+?^$()|[\]\\]/g, '\\$&');
  }
  return new RegExp(`^${re}$`);
}

/** A mag-tulajdonú fájl felismerője az `ownership.json` `core` + `coreOther` globjaiból. */
export function magFelismero(root = ROOT) {
  const t = JSON.parse(readFileSync(join(root, 'ownership.json'), 'utf8'));
  const res = [...t.core, ...(t.coreOther ?? [])].map(globRe);
  return (f) => res.some((r) => r.test(f));
}

/** Egy forrásszöveg env-olvasásai: [{ nev, sor }]. */
export function olvasasok(szoveg) {
  const ki = [];
  const sorok = szoveg.split('\n');
  const sorAt = (i) => szoveg.slice(0, i).split('\n').length;
  const komment = (sor) => /^\s*(\/\/|\*|\/\*)/.test(sorok[sor - 1]);
  for (const re of MINTAK) {
    for (const m of szoveg.matchAll(re)) {
      const sor = sorAt(m.index);
      if (!komment(sor)) ki.push({ nev: m[1], sor });
    }
  }
  for (const m of szoveg.matchAll(DESTR)) {
    if (komment(sorAt(m.index))) continue;
    for (const resz of m[1].split(',')) {
      const nev = resz.split(/[:=]/)[0].trim();
      if (/^[A-Za-z_][A-Za-z0-9_]*$/.test(nev)) ki.push({ nev, sor: sorAt(m.index) });
    }
  }
  return ki;
}

/**
 * A leltár: Map<név, { helyek: string[], mag: boolean }>.
 * `fajlok` megadható (a mutációs tesztnek); alapból a git által követett ÉS az új, nem ignorált fájlok.
 */
export function leltar({ root = ROOT, fajlok, olvas } = {}) {
  const lista =
    fajlok ??
    execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], { cwd: root, encoding: 'utf8' })
      .split('\n')
      .filter((f) => KITERJ.test(f) && !KIHAGY.some((r) => r.test(f)));
  const olvasd = olvas ?? ((f) => readFileSync(join(root, f), 'utf8'));
  const isMag = magFelismero(root);
  const nevek = new Map();
  for (const f of lista) {
    let szoveg;
    try {
      szoveg = olvasd(f);
    } catch {
      continue; // törölt, de még indexelt fájl
    }
    for (const { nev, sor } of olvasasok(szoveg)) {
      const e = nevek.get(nev) ?? { helyek: [], mag: false };
      e.helyek.push(`${f}:${sor}`);
      if (isMag(f)) e.mag = true;
      nevek.set(nev, e);
    }
  }
  return nevek;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const l = leltar();
  const nevek = [...l.keys()].sort();
  if (process.argv.includes('--json')) {
    console.log(JSON.stringify(Object.fromEntries(nevek.map((n) => [n, l.get(n)])), null, 2));
  } else {
    for (const n of nevek) {
      const e = l.get(n);
      console.log(`${e.mag ? 'mag  ' : 'bérlő'} ${n.padEnd(34)} ${e.helyek[0]}${e.helyek.length > 1 ? ` (+${e.helyek.length - 1})` : ''}`);
    }
    const mag = nevek.filter((n) => l.get(n).mag).length;
    console.log(`[env-leltar] ${nevek.length} név · mag ${mag} · bérlő ${nevek.length - mag}`);
  }
}
