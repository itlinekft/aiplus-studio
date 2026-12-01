/**
 * JELSZÓ — scrypt, `node:crypto`-val — `studio-editor-identity` 4.3.
 *
 * ## ⚠⚠ EZ A MODUL SOHA NEM FUTHAT EDGE-EN
 *
 * `node:crypto`-t importál. A `src/proxy.ts` EDGE runtime-on fut, ott ez nincs. Aki ezt a
 * modult egy edge-en futó útba húzza, build- vagy futásidejű hibát kap — és ez a JOBBIK
 * eset. A belépési route-nak kifejezetten Node runtime-ot kell kérnie.
 *
 * ## ⚠ Miért scrypt, és miért NEM SHA-256
 *
 * A jelszó ALACSONY entrópiájú és szótárazható, ezért lassú, memória-igényes hash kell.
 * Az agent-TITOK ezzel szemben magas entrópiájú véletlen érték, ott a SHA-256 a helyes
 * (`api-auth.ts`).
 *
 * A kettő felcserélése KÉT KÜLÖNBÖZŐ hiba, és csak az egyik ártalmatlan: scrypt egy
 * tokenre csak lassú; SHA-256 egy jelszóra viszont sebezhetőség.
 *
 * ## Miért nem argon2
 *
 * Az argon2 új FÜGGŐSÉG volna (`pnpm add -w` + `pnpm install --frozen-lockfile`, mert a
 * `npm run build` a lockfile-sodródást nem látja), natív binárissal. A scrypt a Node
 * szabványos könyvtárában van, és a jelszó-ág tulajdonosi döntéssel másodlagos út a magic
 * link mellett. Az argon2 KÉSŐBBI frissítés lehet — a tárolt alak (`scrypt$…`) hordozza az
 * algoritmus nevét, tehát a váltás nem igényel adatmigrációt.
 */
import { randomBytes, scrypt as scryptCb, timingSafeEqual } from 'node:crypto';

import { NEVEK } from '../tenant-nevek.ts';
import { resolveCopy, type CopyLang } from '../copy-resolver.ts';

/** ⚠ A paraméterek a TÁROLT alakban is benne vannak — a szigorításuk így nem töri a régit. */
const SCRYPT = { N: 16_384, r: 8, p: 1, keylen: 64 } as const;

function scrypt(password: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scryptCb(password.normalize('NFKC'), salt, SCRYPT.keylen, { N: SCRYPT.N, r: SCRYPT.r, p: SCRYPT.p }, (err, key) =>
      err ? reject(err) : resolve(key),
    );
  });
}

/** Tárolt alak: `scrypt$N$r$p$salt$hash` — önleíró, tehát a paraméterek szigoríthatók. */
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await scrypt(password, salt);
  return `scrypt$${SCRYPT.N}$${SCRYPT.r}$${SCRYPT.p}$${salt.toString('base64')}$${key.toString('base64')}`;
}

/**
 * Ellenőrzés. `false` MINDEN hibára — rossz jelszó, rossz alak, ismeretlen algoritmus.
 *
 * ⚠ Egyetlen `false`, szándékosan: a „hibás tárolt alak" és a „rossz jelszó"
 * megkülönböztetése a hívón át a támadóhoz jutna.
 */
export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parts = stored.split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt') return false;

  const [, nRaw, rRaw, pRaw, saltRaw, hashRaw] = parts;
  const N = Number(nRaw);
  const r = Number(rRaw);
  const p = Number(pRaw);
  if (!Number.isInteger(N) || !Number.isInteger(r) || !Number.isInteger(p)) return false;

  let salt: Buffer;
  let expected: Buffer;
  try {
    salt = Buffer.from(saltRaw ?? '', 'base64');
    expected = Buffer.from(hashRaw ?? '', 'base64');
  } catch {
    return false;
  }
  if (salt.length === 0 || expected.length === 0) return false;

  const actual = await new Promise<Buffer | null>((resolve) => {
    scryptCb(password.normalize('NFKC'), salt, expected.length, { N, r, p }, (err, key) => resolve(err ? null : key));
  });
  if (actual === null || actual.length !== expected.length) return false;

  return timingSafeEqual(actual, expected);
}

/**
 * AZ ERŐSSÉGI SZABÁLY — `studio-password-login` 0.2, a referenciából MÉRVE.
 *
 * Forrás: a referencia-implementáció `src/lib/studio/editors/password.ts` (`passwordProblems`),
 * `origin/dev` @ `09915752`. Átvéve: 12 karakteres minimum, összetétel-szabály NÉLKÜL
 * (NIST SP 800-63B — a kikényszerített összetétel `Jelszo1!`-mintákat szül), szóköz a
 * szélén tilos, legalább 3 különböző karakter, és a saját adatok tilalma.
 *
 * ⚠ NEM átvéve: a 72 bájtos felső korlát. Az a bcrypt CSENDES CSONKOLÁSA ellen van; a
 * scrypt nem csonkol, tehát itt a korlátnak nem volna oka.
 *
 * ⚠ SZÁNDÉKOSAN NEM a `hashPassword`-ben él: a hash-elés alacsony szintű primitív (és a
 * selftestjei rövid jelszóval mérnek). A szabályt az ÚJ jelszót beállító út hívja —
 * `hashNewPassword` —, és a régi, már tárolt hash ellenőrzésére nem vonatkozik.
 */
const MIN_HOSSZ = 12;

/** A cégnév(ek) a bérlő-azonosítóból. Az első, amit egy támadó kipróbál. */
const CEGNEVEK = NEVEK.cegnevTiltott;

export const PASSWORD_LIMITS = { MIN_HOSSZ } as const;

/**
 * A jelszó kifogásai. Üres tömb = elfogadható.
 *
 * ⚠ A kifogások SEMMIT nem árulnak el a rendszerről, csak a beírt jelszóról — és a
 * jelszót magát sem idézik. A hívó így kiírhatja őket.
 */
export function passwordProblems(
  plain: string,
  context: { readonly email?: string | null; readonly displayName?: string | null } = {},
  lang: CopyLang = 'hu',
): string[] {
  const t = (key: string, vars: Record<string, string | number> = {}) => resolveCopy(`studio.password.${key}`, vars, lang);
  const problems: string[] = [];
  // ⚠ Kódpontot számolunk, nem UTF-16 egységet: egy emoji ne számítson két karakternek.
  const hossz = [...plain].length;

  if (hossz < MIN_HOSSZ) problems.push(t('tooShort', { min: MIN_HOSSZ, hossz }));
  if (plain.trim() !== plain) problems.push(t('noLeadingSpace'));
  if (new Set(plain).size <= 2) problems.push(t('tooFewUnique'));

  const kicsi = plain.toLowerCase();
  const sajat = [context.email?.split('@')[0], context.displayName, ...CEGNEVEK].filter(
    (x): x is string => typeof x === 'string' && x.length >= 4,
  );
  if (sajat.some((x) => kicsi.includes(x.toLowerCase()))) {
    problems.push(t('personalData'));
  }
  return problems;
}

/** A hívó ebből tudja, MI a baj a jelszóval. ⚠ Az üzenet a jelszót nem tartalmazza. */
export class WeakPasswordError extends Error {
  readonly problems: readonly string[];

  constructor(problems: readonly string[]) {
    super(`[studio/password] password too weak: ${problems.join(' ')}`);
    this.name = 'WeakPasswordError';
    this.problems = problems;
  }
}

/**
 * ÚJ jelszó tárolható alakja — a szabály ELLENŐRZÉSÉVEL.
 *
 * ⚠ DOB gyenge jelszóra. A csendes elfogadás azt jelentené, hogy a szabály csak ott él,
 * ahol a hívó eszébe jut meghívni.
 */
export async function hashNewPassword(
  plain: string,
  context: { readonly email?: string | null; readonly displayName?: string | null } = {},
  lang: CopyLang = 'hu',
): Promise<string> {
  const problems = passwordProblems(plain, context, lang);
  if (problems.length > 0) throw new WeakPasswordError(problems);
  return hashPassword(plain);
}
