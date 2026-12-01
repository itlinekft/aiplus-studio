/**
 * LEMEZES BACKEND — fejlesztés és teszt. Hálózat nélkül.
 *
 * Tézis: `openspec/changes/content-store-interface/` 1.3–1.5, D2.
 *
 * ## Hogyan lesz ATOMI egy több-fájlos írás lemezen (D2)
 *
 * A `rename` fájlonként atomi, TÖBB fájlra viszont nem. Ezért két fázis:
 *
 *   1. **Előkészítés** — minden `put` egy staging-fájlba megy, minden `delete`
 *      célpontját feloldjuk. Bármi hiba itt: a staging törlődik, a tárhoz HOZZÁ SEM
 *      ÉRTÜNK. A hibák TÖBBSÉGE ide esik (rossz útvonal, írhatatlan könyvtár).
 *   2. **Alkalmazás** — a meglévő célpontokról BIZTONSÁGI MÁSOLAT készül, aztán
 *      jönnek a rename-ek és a törlések. Ha bármelyik elhasal, a már elvégzetteket
 *      VISSZAÁLLÍTJUK a másolatokból, és dobunk.
 *
 * ⚠ AMIT EZ NEM AD, kimondva: kemény összeomlás (kill -9, áramszünet) a 2. fázis
 * közepén részleges állapotot hagyhat. Igazi több-fájlos atomisághoz a teljes fa
 * cseréje kellene egy mutatóval — ez a backend fejlesztői, egy-írós út, ezért az ára
 * nem áll arányban. A produkciós út a `store-git`, ahol a commit MAGA atomi.
 *
 * ## A `version` a fa TARTALMÁBÓL képzett ujjlenyomat
 *
 * Nem mtime: az mp-felbontású tud lenni, és egy gyors teszt két írása ugyanabba a
 * bélyegbe eshet — a CAS ilyenkor NÉMÁN átengedne egy elavult horgonyt.
 *
 * ## ⚠ A CAS itt FAIL-CLOSED, osztályozás nélkül
 *
 * A `store-git` a GitHub `compare`-jével eldönti, hogy a közbeeső írás VÉDETT
 * útvonalat érintett-e (D4) — technikai konfliktusnál magától újrapróbál. Lemezen
 * nincs mihez hasonlítani: a tár nem visz historyt, tehát két ujjlenyomatból nem
 * derül ki, MI változott. Ezért minden elmozdult horgony érdemi konfliktus.
 *
 * Ez szigorúbb a kelleténél, és szándékosan ebbe az irányba téved: a „nem tudjuk"
 * itt sem tippelés. Egy-írós fejlesztői úton nem is fordul elő.
 */
import { createHash } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join, posix, relative, resolve, sep } from 'node:path';

import {
  ContentStoreConflictError,
  type CommitOptions,
  type ContentDoc,
  type ContentStore,
  type ContentVersion,
  type ContentWrite,
} from './contract.ts';

/**
 * Útvonal-ŐR. A tár útvonalai POSIX-alakúak és RELATÍVAK a gyökérre.
 *
 * ⚠ Nem paranoia: a tár útvonala később a Studio-ból, tehát hálózatról jön. Egy
 * `../../.env` vagy egy absztolút út a gyökér ALÓL írna — a kapu itt van, mert ez az
 * egyetlen hely, ahol minden írás átmegy.
 */
function safeJoin(root: string, path: string): string {
  if (path.length === 0) throw new Error('[content-store] üres útvonal');
  if (path.startsWith('/') || /^[a-zA-Z]:/.test(path)) {
    throw new Error(`[content-store] az útvonal nem lehet absztolút: ${path}`);
  }
  const full = resolve(root, path);
  const rel = relative(root, full);
  if (rel.startsWith('..') || rel.startsWith(`..${sep}`)) {
    throw new Error(`[content-store] az útvonal kilép a tárból: ${path}`);
  }
  return full;
}

/** Minden fájl a gyökér alatt, POSIX-útvonalként, RENDEZVE. */
function walk(root: string): string[] {
  const out: string[] = [];
  const visit = (dir: string) => {
    if (!existsSync(dir)) return;
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      // A `.git` és a staging nem TARTALOM — a fejbe sem számítanak bele.
      // ⚠ Az `.assets` sem (`studio-images`, mérve 2026-09-29): a lemezes BINÁRIS tár a tartalom-gyökér
      // alatt él (`backend-resolve.ts`), de külön tengely (D5). Beszámítva minden képfeltöltés
      // elmozdította a fejet, és a nyitott szerkesztő következő mentése CAS-ütközésbe futott.
      if (entry.name === '.git' || entry.name === '.content-store-staging' || entry.name === '.assets') continue;
      const full = join(dir, entry.name);
      if (entry.isDirectory()) visit(full);
      else if (entry.isFile()) out.push(relative(root, full).split(sep).join(posix.sep));
    }
  };
  visit(root);
  return out.sort();
}

export function createFileStore(root: string): ContentStore {
  const abs = resolve(root);

  const computeHead = (): ContentVersion => {
    const h = createHash('sha256');
    for (const p of walk(abs)) {
      // Az útvonal ÉS a tartalom is benne van: a puszta átnevezés is fej-váltás.
      h.update(p);
      h.update('\0');
      h.update(createHash('sha256').update(readFileSync(join(abs, p))).digest());
      h.update('\0');
    }
    return { oid: h.digest('hex') };
  };

  return {
    async read(path: string): Promise<ContentDoc | null> {
      const full = safeJoin(abs, path);
      // ⚠ A `null` CSAK a nem-létezés. Minden más hiba (jog, könyvtár a fájl helyén)
      // felszáll — l. a `contract.ts` `read` jegyzetét.
      if (!existsSync(full)) return null;
      if (!statSync(full).isFile()) {
        throw new Error(`[content-store] az útvonal nem fájl: ${path}`);
      }
      return { bytes: new Uint8Array(readFileSync(full)), version: computeHead() };
    },

    async list(prefix: string): Promise<readonly string[]> {
      return walk(abs).filter((p) => p.startsWith(prefix));
    },

    async head(): Promise<ContentVersion> {
      return computeHead();
    },

    async commit(
      writes: readonly ContentWrite[],
      options: CommitOptions,
    ): Promise<ContentVersion> {
      if (writes.length === 0) {
        throw new Error('[content-store] üres commit — egy művelet legalább egy írás');
      }
      if (!options.message || options.message.trim().length === 0) {
        throw new Error('[content-store] a commit üzenete kötelező');
      }

      // ── CAS. Fail-closed, l. a fejlécet. ──────────────────────────────────
      if (options.expectedVersion) {
        const now = computeHead();
        if (now.oid !== options.expectedVersion.oid) {
          const protectedPaths = [
            ...new Set([...writes.map((w) => w.path), ...(options.dependentPaths ?? [])]),
          ].sort();
          throw new ContentStoreConflictError(protectedPaths);
        }
      }

      // ── 1. fázis: ELŐKÉSZÍTÉS. A tárhoz nem érünk hozzá. ──────────────────
      const staging = join(abs, '.content-store-staging', `${Date.now()}-${process.pid}`);
      const staged: { target: string; temp: string }[] = [];
      const deletions: string[] = [];
      try {
        mkdirSync(staging, { recursive: true });
        for (const [i, w] of writes.entries()) {
          const target = safeJoin(abs, w.path);
          if (w.op === 'put') {
            const temp = join(staging, `${i}`);
            writeFileSync(temp, w.bytes);
            staged.push({ target, temp });
          } else {
            deletions.push(target);
          }
        }
      } catch (err) {
        rmSync(staging, { recursive: true, force: true });
        throw err;
      }

      // ── 2. fázis: ALKALMAZÁS, visszaállítható módon. ──────────────────────
      const backups: { target: string; bytes: Uint8Array | null }[] = [];
      const applied: string[] = [];
      try {
        for (const { target, temp } of staged) {
          backups.push({
            target,
            bytes: existsSync(target) ? new Uint8Array(readFileSync(target)) : null,
          });
          mkdirSync(dirname(target), { recursive: true });
          renameSync(temp, target);
          applied.push(target);
        }
        for (const target of deletions) {
          if (!existsSync(target)) continue;
          backups.push({ target, bytes: new Uint8Array(readFileSync(target)) });
          rmSync(target);
          applied.push(target);
        }
      } catch (err) {
        // VISSZAÁLLÍTÁS: a részleges commit ne legyen megfigyelhető.
        for (const b of backups.reverse()) {
          if (b.bytes === null) rmSync(b.target, { force: true });
          else {
            mkdirSync(dirname(b.target), { recursive: true });
            writeFileSync(b.target, b.bytes);
          }
        }
        rmSync(staging, { recursive: true, force: true });
        throw err;
      }

      rmSync(staging, { recursive: true, force: true });
      void applied;
      return computeHead();
    },
  };
}
