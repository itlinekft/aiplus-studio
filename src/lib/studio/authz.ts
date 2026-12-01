/**
 * SZEREP → KÉPESSÉG — EGYETLEN TÁBLA — `studio-editor-identity` 2.1–2.3, D4.
 *
 * ## ⚠⚠ A PRODUKCIÓS KÓDBAN NINCS SZEREP-HASONLÍTÁS
 *
 * Sem `if (role === 'admin')`, sem ezzel egyenértékű alak. Az EGYETLEN belépő a `can()`
 * és a `requireCapability()`. Ezt a `check:authz` kapu MÉRI a forráson.
 *
 * Miért kapu és nem konvenció: négy szerep × öt képesség = HÚSZ döntés. Szétszórt
 * `role ===` hasonlításokból egyik sem auditálható, és a huszadik elfelejtése nem
 * látszik — a hiányzó ellenőrzés ugyanúgy néma, mint a rossz.
 *
 * ## A tábla ADAT
 *
 * Egy új képesség felvétele a táblát bővíti, nem a hívókat. Ha egy szerep egy képességet
 * nem kap meg, az itt LÁTSZIK — nem egy elfelejtett `if`-ben.
 */
import { resolveCopy } from '../copy-resolver.ts';
import type { Capability, EditorRole, Subject } from './types.ts';

/**
 * A TÁBLA. Ez a jogosultsági modell teljes egésze.
 *
 * ⚠ `olvaso` szándékosan üres halmaz helyett `content.read`-et kap: a „megtekint" is
 * képesség, és egy üres sor azt sugallná, hogy a szerep felesleges.
 */
export const ROLE_CAPABILITIES: Readonly<Record<EditorRole, readonly Capability[]>> = {
  admin: ['content.read', 'content.write', 'content.publish', 'editors.manage', 'audit.read'],
  publikalo: ['content.read', 'content.write', 'content.publish'],
  szerkeszto: ['content.read', 'content.write'],
  olvaso: ['content.read'],
} as const;

/**
 * Amit a GÉP EREDETŰ alany SOHA nem kap meg, semmilyen szerepkörrel.
 *
 * ⚠⚠ **ÜRES — 2026-09-26, `studio-destructive-ops`. A KORLÁT NEM SZŰNT MEG, HANEM KÖLTÖZÖTT.**
 *
 * Itt korábban a `content.publish` állt, ezzel az indoklással: „így egy ADMIN EMBER agentje sem
 * publikálhat; a delegálás nem tágít — a Publish emberi gomb marad." Amit ez a MÉRÉS felülírt:
 * a megbízók többsége Claude Coworkből dolgozik, ahol az AJTÓ az elsődleges felület, nem a
 * gombsor — egy csak gombbal elérhető művelet ott gyakorlatilag NEM LÉTEZIK, és az agent a
 * lapot létrehozni tudta, befejezni nem (mérve kétszer ugyanaznap).
 *
 * ⚠ A korlát új helye: `requireConfirmedDestructive()` (l. lent), a MŰVELET szintjén. A gép nem
 * azért nem publikál vakon, mert nincs joga, hanem mert terv és megerősítés nélkül egyetlen
 * destruktív út sem nyílik meg neki. A KÉT RÉTEG megmaradt: a képesség-tábla + a művelet-kapu.
 *
 * ⚠ Ez a halmaz SZÁNDÉKOSAN megmarad üresen, nem törlődik: ha holnap egy képesség tényleg
 * abszolút tiltást kíván a gépre, ide kerül — és a `capabilitiesOf` ága már itt van hozzá.
 */
const MACHINE_DENIED: readonly Capability[] = [];

/**
 * Az alany képességei.
 *
 * Három szűrő, ebben a sorrendben: a státusz, a szerep táblája, és a gép-eredet tiltása.
 *
 * ⚠ A nem `active` státusz ÜRES halmazt ad — a meghívott (még nem fogadta el) és a
 * visszavont egyaránt. Fail-closed: aki nincs aktív állapotban, az nem tehet semmit.
 */
export function capabilitiesOf(subject: Subject): ReadonlySet<Capability> {
  if (subject.editor.status !== 'active') return new Set();

  const granted = ROLE_CAPABILITIES[subject.editor.role];
  // ⚠ Ismeretlen szerep ⇒ üres halmaz, nem dobás és nem alapértelmezés. Egy tárból
  // érkező, elgépelt szerep NEM kaphat jogot, de nem is boríthatja a kérést.
  if (granted === undefined) return new Set();

  if (subject.origin === 'machine') {
    return new Set(granted.filter((c) => !MACHINE_DENIED.includes(c)));
  }
  return new Set(granted);
}

/** Megteheti-e. Ez az EGYIK megengedett belépő. */
export function can(subject: Subject, capability: Capability): boolean {
  return capabilitiesOf(subject).has(capability);
}

/**
 * Hiba, ha nem teheti meg. A MÁSIK megengedett belépő.
 *
 * ⚠ A `capability` szerepel az üzenetben, az alany azonosítója NEM: a hibaüzenet a
 * hívóhoz megy, és nem szivárogtathat szerkesztő-adatot. Az alany az audit-naplóba megy.
 */
export class MissingCapabilityError extends Error {
  readonly capability: Capability;

  constructor(capability: Capability) {
    super(resolveCopy('studio.authz.missingCapability', { capability }, 'hu'));
    this.name = 'MissingCapabilityError';
    this.capability = capability;
  }
}

export function requireCapability(subject: Subject, capability: Capability): void {
  if (!can(subject, capability)) throw new MissingCapabilityError(capability);
}

/**
 * ⚠⚠ A MEGERŐSÍTETLEN DESTRUKTÍV MŰVELET HIBÁJA — a `MACHINE_DENIED` helyére lépő korlát.
 *
 * Külön osztály a `MissingCapabilityError`-tól, mert a hívó következő lépése MÁS: nem más
 * alany kell, hanem TERV és megerősítés. Egy közös hibaosztály itt arra tanítaná az agentet,
 * hogy „nincs jogom" — és feladná ahelyett, hogy tervet kérne.
 */
export class UnconfirmedDestructiveError extends Error {
  /** ⚠ KÜLÖN mező, nem konstruktor-paraméter-property: a `node --experimental-strip-types`
   *  (a selftestek futtatója) a parameter propertyt NEM ismeri, a `tsc` viszont elfogadja —
   *  ez pontosan az a fajta eltérés, amit csak a FUTÁS mutat meg, a típusellenőrzés nem. */
  readonly muvelet: string;

  constructor(muvelet: string) {
    super(resolveCopy('studio.authz.destructiveUnconfirmed', { muvelet }, 'hu'));
    this.name = 'UnconfirmedDestructiveError';
    this.muvelet = muvelet;
  }
}

/**
 * A DESTRUKTÍV MŰVELET KAPUJA — `studio-destructive-ops` D1.
 *
 * Ember-eredetű alanyra átenged (a felület gombja a saját megerősítését hozza); gép-eredetűre
 * CSAK érvényes, már ellenőrzött terv-azonosítóval.
 *
 * ⚠ AMIT EZ NEM BIZONYÍT, és ki kell mondani: azt, hogy a szerkesztő TÉNYLEG igent mondott. A
 * szerver csak annyit lát, hogy a hívó ismert egy terv-azonosítót, amit egy korábbi, írás
 * nélküli hívás adott. A kapu a VÉLETLEN és a félrehívás ellen véd (elgépelt út, félreértett
 * kérés, ismételt tool-hívás), a SZÁNDÉK ellen nem — l. az `editor-identity` MODIFIED
 * követelményét. Aki ezt üzemelteti, ezzel a tudással üzemelteti.
 */
export function requireConfirmedDestructive(
  subject: Subject,
  muvelet: string,
  tervAzonosito: string | undefined,
): void {
  if (subject.origin !== 'machine') return;
  if (typeof tervAzonosito === 'string' && tervAzonosito.length > 0) return;
  throw new UnconfirmedDestructiveError(muvelet);
}
