/**
 * A MEGHÍVÓ BEVÁLTÁSA — `hosted-tenants` D20, 6.4b.
 *
 * A felállító (`services/provisioner`, `lepesek/elso-admin.ts`) 32 véletlen bájtos tokent ver,
 * a `content/editors.json`-ba az `invited` állapotú szerkesztő mellé a sha256-át és a
 * lejáratot írja (`invite`), a nyers token pedig CSAK a levélben megy ki:
 * `https://<studioHost>/studio/meghivo/?token=<token>`.
 *
 * Ez a modul a Studio oldala: a lap (`studio/meghivo/page.tsx`) és a server action
 * (`studio/meghivo/actions.ts`) hívja. Tiszta, keretrendszer nélküli modul, hogy a
 * biztonsági állítások (egy válasz minden kudarcra, egyszer használható, lejárat, a jelszó-
 * szabály megtartja a meghívót) a Next NÉLKÜL mérhetők legyenek.
 *
 * ## ⚠⚠ Ez a `studio-password-login` D5-jének TUDATOS, SZŰK kivétele (D20, a D7 szerint)
 *
 * „Hálózatról elérhető jelszó-út nincs" — kivéve ezt az egyet: jelszót CSAK az állíthat be,
 * aki a levélben kapott, egyszer használható, lejáró tokent birtokolja, és CSAK `invited`
 * állapotú szerkesztőnek. A `check:authz` a kivételt NÉV SZERINT engedi (2/c).
 *
 * ## ⚠ A token és a hash SOHA nem kerül naplóba
 *
 * A `naplo` mezők legfeljebb a szerkesztő AZONOSÍTÓJÁT nevezik meg. A felhasználó egyetlen
 * kódot kap (`ervenytelen`) minden meghívó-kudarcra: ismeretlen, lejárt, már felhasznált,
 * rossz állapotú vagy formailag hibás token — a megkülönböztetés a támadónak információ.
 */
import crypto from 'node:crypto';

import type { EditorStore } from './editors/store.ts';
import type { Throttle } from './login-throttle.ts';
import { SESSION_TTL_SECONDS } from './login.ts';
import { hashNewPassword, passwordProblems } from './password.ts';
import type { SessionClaims } from './session.ts';
import type { Editor } from './types.ts';

/** A token alakja: 32 bájt base64url-ben, kitöltés nélkül = 43 karakter. */
const TOKEN_MINTA = /^[A-Za-z0-9_-]{43}$/;

// A hibakódok a kliens-űrlap miatt külön, `node:crypto` nélküli modulban élnek.
export { MEGHIVO_HIBAK, meghivoHibaKod, type MeghivoHiba } from './meghivo-hiba.ts';
import type { MeghivoHiba } from './meghivo-hiba.ts';

/** A token tárolt alakja: sha256, 64 kisbetűs hex — UGYANÚGY, ahogy a felállító számolja. */
export function meghivoHash(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

/**
 * ÁLLANDÓ IDEJŰ összevetés két hex-hash között.
 *
 * ⚠ `crypto.timingSafeEqual` EGYENLŐ hosszú puffereken — eltérő hossznál dobna, ezért előtte
 * hossz-próba. A tárolt hash alakját a betöltő már kikényszerítette (64 hex), tehát élesben a
 * két hossz mindig egyenlő; a próba a hibás bemenet elleni öv.
 * ⚠ A `crypto.` minősített hívás SZÁNDÉKOS: a selftest így tudja mérni, hogy ez az út fut.
 */
export function azonosHash(a: string, b: string): boolean {
  const x = Buffer.from(a, 'hex');
  const y = Buffer.from(b, 'hex');
  if (x.length !== y.length || x.length === 0) return false;
  return crypto.timingSafeEqual(x, y);
}

export type MeghivoKeresEredmeny =
  | { readonly ok: true; readonly editor: Editor }
  /** ⚠ A `naplo` a szerver-naplóba megy, a felhasználó csak `ervenytelen`-t lát. */
  | { readonly ok: false; readonly naplo: string };

/**
 * Az érvényes meghívó szerkesztője, vagy kudarc.
 *
 * Érvényes, ha: a token alakja helyes, a sha256-a egyezik egy szerkesztő `invite.hash`-ével
 * (állandó idejű összevetés, MINDEN meghívón végigmegy), a lejárat a jövőben van, és az
 * állapot `invited`.
 */
export function meghivotKeres(editors: readonly Editor[], token: unknown, now: Date): MeghivoKeresEredmeny {
  if (typeof token !== 'string' || !TOKEN_MINTA.test(token)) return { ok: false, naplo: 'malformed token' };

  const hash = meghivoHash(token);
  let talalat: Editor | null = null;
  // ⚠ Nincs korai kilépés: a válaszidő ne függjön attól, hányadik rekord a találat.
  for (const e of editors) {
    if (e.invite !== undefined && azonosHash(hash, e.invite.hash) && talalat === null) talalat = e;
  }

  if (talalat === null || talalat.invite === undefined) return { ok: false, naplo: 'unknown token' };
  if (talalat.status !== 'invited') return { ok: false, naplo: `${talalat.id}: status is ${talalat.status}` };
  // ⚠ A LEJÁRAT-PRÓBA. A betöltő garantálja, hogy az `expiresAt` érvényes ISO időpont.
  if (Date.parse(talalat.invite.expiresAt) <= now.getTime()) return { ok: false, naplo: `${talalat.id}: expired` };

  return { ok: true, editor: talalat };
}

/** A `mutate()` átalakítójából dobott kudarc — a friss tár-állapotban a meghívó már nem érvényes. */
export class MeghivoErvenytelenError extends Error {
  readonly naplo: string;

  constructor(naplo: string) {
    super(`[studio/meghivo] the invitation is not valid: ${naplo}`);
    this.name = 'MeghivoErvenytelenError';
    this.naplo = naplo;
  }
}

/**
 * Az ÚJ lista — TISZTA, a `EditorStore.mutate()` átalakítójának.
 *
 * ⚠⚠ ÚJRA ellenőriz a FRISS listán: ütközésnél a `mutate` újraolvas és újrafuttatja, és
 * közben a meghívót más már beválthatta. EGY írásban: jelszó-hash, `active`, `invite` TÖRÖLVE
 * (egyszer használható), és a `tokenVersion` léptetve — ugyanaz a D6-szabály, mint a
 * `jelszotAllit`-ban: jelszó-beállítás után korábbi token (pl. egy élő magic link) nem él tovább.
 */
export function meghivotBevaltLista(
  list: readonly Editor[],
  token: string,
  passwordHash: string,
  now: Date,
): readonly Editor[] {
  const v = meghivotKeres(list, token, now);
  if (!v.ok) throw new MeghivoErvenytelenError(v.naplo);
  return list.map((e) => {
    if (e.id !== v.editor.id) return e;
    const { invite: _felhasznalt, ...tobbi } = e;
    void _felhasznalt;
    return {
      ...tobbi,
      status: 'active' as const,
      passwordHash,
      passwordSetAt: now.toISOString(),
      tokenVersion: e.tokenVersion + 1,
    };
  });
}

export type MeghivoDeps = {
  readonly editors: EditorStore;
  /** ⚠ A belépéssel KÖZÖS fék-példány (`sharedThrottle`) — új fék nem keletkezik. */
  readonly throttle: Throttle;
  readonly now?: () => Date;
  /** The new session's lifetime in seconds, as in `LoginDeps` (`studio-session-sliding-renewal` D6). Absent means 43200. */
  readonly sessionLifetimeSeconds?: number;
};

export type MeghivoBevaltEredmeny =
  | { readonly ok: true; readonly claims: SessionClaims; readonly editorId: string }
  | { readonly ok: false; readonly hiba: MeghivoHiba; readonly naplo: string };

/** A fék kulcsa: meghívónként (a szerkesztő azonosítójával), nem a tokennel — az nem mehet sehova. */
export function meghivoFekKulcs(editorId: string): string {
  return `meghivo:${editorId}`;
}

/**
 * A meghívó beváltása: ellenőrzés → jelszó-szabály → EGY tár-írás → munkamenet-állítások.
 *
 * ⚠ A fék CSAK érvényes token után fogy. Ismeretlen tokenre nincs scrypt és nincs írás, tehát
 * nincs mit fékezni — és egy közös, token nélküli kulcs egy idegennek megengedné, hogy a
 * meghívott admint percekre kizárja. A 256 bites tokent találgatni amúgy sem lehet.
 */
export async function meghivotBevalt(
  input: { readonly token: unknown; readonly jelszo: unknown; readonly jelszoUjra: unknown },
  deps: MeghivoDeps,
): Promise<MeghivoBevaltEredmeny> {
  const now = deps.now?.() ?? new Date();

  const v = meghivotKeres(await deps.editors.list(), input.token, now);
  if (!v.ok) return { ok: false, hiba: 'ervenytelen', naplo: v.naplo };
  const editor = v.editor;
  const token = input.token as string;

  if (!deps.throttle.tryConsume(meghivoFekKulcs(editor.id), now)) {
    return { ok: false, hiba: 'tul-sok', naplo: `${editor.id}: throttled` };
  }

  const jelszo = typeof input.jelszo === 'string' ? input.jelszo : '';
  const jelszoUjra = typeof input.jelszoUjra === 'string' ? input.jelszoUjra : '';
  if (jelszo === '' || jelszoUjra === '') return { ok: false, hiba: 'hianyzo-mezo', naplo: `${editor.id}: missing field` };
  if (jelszo !== jelszoUjra) return { ok: false, hiba: 'nem-egyezik', naplo: `${editor.id}: the two passwords differ` };

  // ⚠ A MEGLÉVŐ szabály (`passwordProblems`), a szerkesztő saját adataival — és a
  // `hashNewPassword` ezt még egyszer kikényszeríti. A meghívó ilyenkor ÉRINTETLEN marad.
  const ctx = { email: editor.email, displayName: editor.displayName };
  if (passwordProblems(jelszo, ctx).length > 0) {
    return { ok: false, hiba: 'gyenge-jelszo', naplo: `${editor.id}: the password fails the rule` };
  }
  const passwordHash = await hashNewPassword(jelszo, ctx);

  // ⚠ Az átalakító többször is lefuthat (ütközés ⇒ friss olvasás); a ténylegesen elkötelezett
  // futás az UTOLSÓ, ezért az új `tokenVersion` onnan jön.
  let tokenVersion = -1;
  try {
    await deps.editors.mutate(`studio: meghívó beváltva (${editor.id})`, (list) => {
      const uj = meghivotBevaltLista(list, token, passwordHash, now);
      tokenVersion = uj.find((e) => e.id === editor.id)?.tokenVersion ?? -1;
      return uj;
    });
  } catch (err) {
    if (err instanceof MeghivoErvenytelenError) {
      return { ok: false, hiba: 'ervenytelen', naplo: `while writing: ${err.naplo}` };
    }
    throw err;
  }

  // An accepted invitation is a sign-in: `authAt` is now, the lifetime the configured one (as in `login.ts`).
  const authAt = Math.floor(now.getTime() / 1000);
  return {
    ok: true,
    editorId: editor.id,
    claims: {
      purpose: 'session',
      editorId: editor.id,
      tokenVersion,
      authAt,
      expiresAt: authAt + (deps.sessionLifetimeSeconds ?? SESSION_TTL_SECONDS),
    },
  };
}
