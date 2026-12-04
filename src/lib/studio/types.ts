/**
 * A SZERKESZTŐ-ENTITÁS ÉS AZ ALANY — `studio-editor-identity` 1.1.
 *
 * ## ⚠ A `kind` és az `origin` KÉT KÜLÖN TÉNY, és nem helyettesítik egymást
 *
 * A `kind` a REKORDÉ: gép-fiók (integráció) vagy ember. Ez a tárban áll, és ritkán
 * változik.
 *
 * Az `origin` a KÉRÉSÉ: a hitelesítés belépési pontjából származik, kérésenként —
 * session cookie ⇒ `human`, bearer token ⇒ `machine`. A hívó NEM tudja állítani.
 *
 * Miért kell mind a kettő: egy EMBER szerkesztő az agentjén keresztül is írhat. Ilyenkor
 * a rekord `kind`-ja `human` (ő ember), az írás `origin`-ja viszont `machine` (gép írta a
 * nevében). Aki a kettőt összevonja, vagy az ember jogait adja a gépnek, vagy elveszti,
 * hogy ki a felelős.
 *
 * ⚠ A `content.publish` tiltása az `origin`-hoz kötött, NEM a `kind`-hoz — l. `authz.ts`.
 * Ez szigorúbb: így egy admin ember agentje sem publikálhat.
 */

/** A szerepkörök. A képességeket a `authz.ts` TÁBLÁJA rendeli hozzájuk, nem a kód. */
import type { StudioUiLang } from './ui-lang.ts';

export type EditorRole = 'admin' | 'publikalo' | 'szerkeszto' | 'olvaso';

/**
 * A rekord állapota.
 *
 * ⚠ A `revoked` NEM törlés: a szereplő-nyom és a napló megmarad. A visszavonás a
 * HOZZÁFÉRÉST szünteti meg, nem a történetet.
 */
export type EditorStatus = 'invited' | 'active' | 'revoked';

/** A rekord fajtája — ember vagy gép-fiók. Kérésenként NEM változik. */
export type EditorKind = 'human' | 'machine';

/**
 * AZ ÍRÁS EREDETE — a belépési pontból SZÁRMAZTATVA, kérésenként.
 *
 * ⚠⚠ Ezt az értéket a hívó SOHA nem adhatja meg. Kérés-törzsből, fejlécből vagy
 * paraméterből eredetet átvenni tilos: egy szabály, ami azt mondja „az agent vallja be
 * magát", pontosan attól nem véd, aki nem akarja bevallani.
 */
export type SubjectOrigin = 'human' | 'machine';

/** A képességek. Ez a teljes halmaz — l. `authz.ts` `ROLE_CAPABILITIES`. */
export type Capability =
  | 'content.read'
  | 'content.write'
  | 'content.publish'
  | 'editors.manage'
  | 'audit.read';

/**
 * EGY agent-titok.
 *
 * ⚠ A `hash` van tárolva, sosem a titok. A teljes érték KIZÁRÓLAG a létrehozás
 * pillanatában jeleníthető meg — utána már nem állítható elő.
 */
export type EditorSecret = {
  readonly id: string;
  readonly hash: string;
  readonly createdAt: string;
  readonly expiresAt: string;
  /**
   * ⚠ SZÁNDÉKOSAN opcionális és NEM frissül minden használatkor. A git-backenden
   * minden frissítés egy commit lenne; a használat tényét az audit-napló őrzi.
   */
  readonly lastUsedAt?: string;
  readonly revokedAt?: string;
};

/** A szerkesztő-rekord, ahogy a tárban áll. */
export type Editor = {
  readonly id: string;
  readonly kind: EditorKind;
  readonly email: string;
  readonly displayName: string;
  readonly role: EditorRole;
  readonly status: EditorStatus;
  /**
   * A visszavonás MECHANIZMUSA — külön visszavonási lista NÉLKÜL.
   *
   * ⚠ Minden kiadott token és titok hordozza azt a `tokenVersion`-t, ami a kiadáskor
   * érvényes volt. A léptetése EGYETLEN művelettel érvényteleníti mindet, és csak ezt a
   * szerkesztőt érinti.
   */
  readonly tokenVersion: number;
  readonly secrets: readonly EditorSecret[];
  /**
   * A JELSZÓ scrypt-hash-e — `studio-password-login` D1. A hiány és a `null` UGYANAZT
   * jelenti: a szerkesztőnek nincs jelszava, tehát jelszóval nem léphet be.
   *
   * ⚠ Nem az `secrets` tömbben él, szándékosan: az agent-titoknak lejárata és egyenkénti
   * visszavonása van, a jelszónak nincs. A kettő más életciklus.
   *
   * ⚠ OPCIONÁLIS, hogy a korábbi alakú rekordok érvényesek maradjanak (D2, `schema: 1`).
   */
  readonly passwordHash?: string | null;
  /** Mikor állította be az operátor a jelszót (ISO). A hash nélkül értelmetlen. */
  readonly passwordSetAt?: string | null;
  /**
   * A MEGHÍVÓ — `hosted-tenants` D20, 6.4b. A felállító írja (`invited` állapotú szerkesztő
   * mellé); a nyers token CSAK a levélben él, itt a sha256-a áll.
   *
   * ⚠ EGYSZER használható: a sikeres jelszó-beállítás ugyanabban az írásban TÖRLI.
   */
  readonly invite?: EditorInvite;
  /** The editor's own Studio UI language; absent = never chosen (the default applies). */
  readonly uiLang?: StudioUiLang;
  /**
   * How many mail sign-in codes this editor has used (`studio-sign-in-code` D4); absent = 0. Every code is bound to
   * this value, so stepping it on a successful code sign-in makes that code, and every other code in flight, unusable.
   */
  readonly signInCodeUses?: number;
  /**
   * The replay ledger of auto-connect (`studio-auto-connect` D5): the `jti` and `exp` of every identity assertion this
   * editor was signed in with, until `exp` plus the clock skew; at most 16. Written only by the JWT bearer grant (and
   * the express setup), kept by every other write, and never part of any tool's or panel's editor output.
   */
  readonly emaSeen?: readonly EmaSeenEntry[];
};

/** One accepted identity assertion: its id and its expiry (seconds since the epoch). */
export type EmaSeenEntry = {
  readonly jti: string;
  readonly exp: number;
};

/** A meghívó tárolt alakja: a token sha256-a (64 kisbetűs hex) és a lejárat (ISO). */
export type EditorInvite = {
  readonly hash: string;
  readonly expiresAt: string;
};

/**
 * AZ ALANY — amit a hívási lánc lát.
 *
 * ⚠ A lánc NEM tudja, melyik belépőn érkezett (gép-token, agent-titok, OAuth): a három
 * belépő UGYANERRE az alakra oldódik fel. Csak az eredet és a képességek látszanak.
 */
export type Subject = {
  readonly editor: Editor;
  readonly origin: SubjectOrigin;
};
