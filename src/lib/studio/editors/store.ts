/**
 * A SZERKESZTŐ-TÁR — `studio-editor-identity` 1.2–1.4, D1.
 *
 * ## Nincs adatbázis, és ez döntés
 *
 * A szerkesztő-rekordok a TARTALOM-TÁRON élnek, a lapokkal azonos absztrakción
 * (`read`/`head`/`commit`). Tulajdonosi döntés 2026-09-24: a tár-repó gyökerébe,
 * nem külön repóba.
 *
 * ⚠⚠ A döntés a `content-scope.ts`-en ÁLL. A közös tár azért védhető, mert a
 * `content.write` képesség nem éri el az `editors.json`-t. Aki ezt a fájlt olvassa és a
 * hatókör-zárást nem, a modell felét látja.
 *
 * ## ⚠ Ez a telepítés ott KEZD, ahova a referencia költözik
 *
 * A referencia produkciós alakja ma a deploy-bundle read-only `editors.json`-ja, és EZÉRT
 * van nála deploy-ablak a visszavonásnál. Nekünk nincs ilyen örökségünk: futásidejű
 * `commit()` + CAS, tehát a visszavonás a KÖVETKEZŐ KÉRÉSTŐL hat.
 *
 * ## A HIÁNYZÓ tár HIBA, nem üres tár (fail-closed)
 *
 * Ha az `editors.json` nincs a tárban, ez a modul DOB. Az üres listával visszatérés azt
 * jelentené, hogy „nincs egyetlen admin sem" — és egy „nincs admin" állapotra épülő
 * bootstrap-ág pontosan az önregisztráció, amit a spec tilt.
 */
import { ContentStoreConflictError, type ContentStore, type ContentVersion } from '../../content-store/contract.ts';
import { EDITORS_KEY } from '../content-scope.ts';
import { STUDIO_UI_LANGS, type StudioUiLang } from '../ui-lang.ts';
import type { Editor, EditorRole, EditorStatus, EditorKind, EmaSeenEntry } from '../types.ts';

/** A dokumentum alakja. A `schema` azért van, hogy a következő alak ne némán törjön. */
export type EditorsDoc = {
  readonly schema: 1;
  readonly editors: readonly Editor[];
};

export class EditorStoreMissingError extends Error {
  constructor(key: string) {
    super(
      `[studio] the editor store is missing from the content store: ${key}. ` +
        'This is an ERROR, not an empty store: returning an empty list would mean a ' +
        '"there is not a single admin" state, and a bootstrap built on that state is exactly the ' +
        'self-registration the spec forbids. Fix: add the editor store out of band (script + commit).',
    );
    this.name = 'EditorStoreMissingError';
  }
}

export class EditorStoreInvalidError extends Error {
  constructor(reason: string) {
    super(`[studio] the editor store document is invalid: ${reason}`);
    this.name = 'EditorStoreInvalidError';
  }
}

const ROLES: readonly EditorRole[] = ['admin', 'publikalo', 'szerkeszto', 'olvaso'];
const STATUSES: readonly EditorStatus[] = ['invited', 'active', 'revoked'];
const KINDS: readonly EditorKind[] = ['human', 'machine'];

/** ISO 8601 időpont, kötelező időzónával (`Z` vagy `±hh:mm`) — a felállító `toISOString()`-et ír. */
/** `studio-auto-connect` D5: the replay ledger's bounds. A longer `jti` is refused by the grant before it is written. */
export const EMA_SEEN_MAX = 16;
export const EMA_JTI_MAX_LENGTH = 256;

const ISO_IDOPONT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,9})?)?(Z|[+-]\d{2}:\d{2})$/;

/**
 * A VALIDÁCIÓ a betöltőben marad.
 *
 * ⚠ Ugyanaz az elv, mint a lap-dokumentumoknál: a kapu a FÁT méri, a betöltő a FUTÁST.
 * Ha valaki a kapu megkerülésével ír be törött rekordot, itt dobjon — ne a jogosultsági
 * döntésnél, `undefined` szereppel.
 */
export function parseEditorsDoc(bytes: Uint8Array): EditorsDoc {
  let raw: unknown;
  try {
    raw = JSON.parse(new TextDecoder().decode(bytes));
  } catch (err) {
    throw new EditorStoreInvalidError(`invalid JSON (${(err as Error).message})`);
  }
  // ⚠ A tömb is `typeof 'object'`, ezért külön kizárva. Enélkül egy `[...]` gyökér
  // „ismeretlen schema: undefined"-ként jelentődne — igaz, de félrevezető: az olvasó a
  // schema-mezőt keresné, miközben a dokumentum ALAKJA a hibás.
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    throw new EditorStoreInvalidError('the root is not an object');
  }

  const doc = raw as Record<string, unknown>;
  if (doc.schema !== 1) throw new EditorStoreInvalidError(`unknown schema: ${JSON.stringify(doc.schema)}`);
  if (!Array.isArray(doc.editors)) throw new EditorStoreInvalidError('the "editors" field is not an array');

  const seen = new Set<string>();
  const editors = doc.editors.map((e, i): Editor => {
    if (typeof e !== 'object' || e === null) throw new EditorStoreInvalidError(`element ${i} is not an object`);
    const r = e as Record<string, unknown>;
    const at = (f: string) => `editor ${i} field "${f}"`;

    if (typeof r.id !== 'string' || r.id === '') throw new EditorStoreInvalidError(`${at('id')} is missing`);
    // ⚠ Az ÜTKÖZŐ azonosító némán felülírna egy rekordot a feloldásnál — és pont az a
    // rekord tűnne el, amelyik a szigorúbb jogot hordozza.
    if (seen.has(r.id)) throw new EditorStoreInvalidError(`duplicate id: ${r.id}`);
    seen.add(r.id);

    if (typeof r.email !== 'string') throw new EditorStoreInvalidError(`${at('email')} is missing`);
    if (typeof r.displayName !== 'string') throw new EditorStoreInvalidError(`${at('displayName')} is missing`);
    if (!KINDS.includes(r.kind as EditorKind)) throw new EditorStoreInvalidError(`${at('kind')} is unknown: ${String(r.kind)}`);
    if (!ROLES.includes(r.role as EditorRole)) throw new EditorStoreInvalidError(`${at('role')} is unknown: ${String(r.role)}`);
    if (!STATUSES.includes(r.status as EditorStatus)) throw new EditorStoreInvalidError(`${at('status')} is unknown: ${String(r.status)}`);
    if (typeof r.tokenVersion !== 'number' || !Number.isInteger(r.tokenVersion) || r.tokenVersion < 0) {
      throw new EditorStoreInvalidError(`${at('tokenVersion')} must be a non-negative integer`);
    }
    if (!Array.isArray(r.secrets)) throw new EditorStoreInvalidError(`${at('secrets')} is not an array`);

    // ⚠ A két jelszó-mező OPCIONÁLIS (`studio-password-login` D2): a hiány „nincs jelszó",
    // nem hiba. De ha JELEN VAN, validálódik — egy törött hash-mező különben a belépésnél
    // derülne ki, némán, „rossz jelszó"-ként.
    // ⚠ Az ÜRES string is bukik: a `loginWithPassword` a `''`-t nem cserélné ál-hash-re, és
    // az azonnali `false` az adott cím válaszidejét elválasztaná a többiétől.
    const jelszo: Pick<Editor, 'passwordHash' | 'passwordSetAt'> = {};
    for (const f of ['passwordHash', 'passwordSetAt'] as const) {
      if (!(f in r)) continue;
      const v = r[f];
      if (v !== null && (typeof v !== 'string' || v === '')) {
        // ⚠ Az ÉRTÉKET nem írjuk ki, csak a típusát: a mező hash-t hordoz.
        throw new EditorStoreInvalidError(`${at(f)} must be a non-empty string or null (got: ${v === '' ? 'empty string' : typeof v})`);
      }
      (jelszo as Record<string, string | null>)[f] = v;
    }

    // ⚠⚠ A MEGHÍVÓ (`hosted-tenants` D20, 6.4b). Korábban az ismeretlen mező NÉMÁN kiesett —
    // és mivel a `mutate()` a betöltött alakot írja vissza, az első akármilyen szerkesztő-írás
    // a felállító meghívóját is kitörölte volna. Ezért megtartjuk, és VALIDÁLJUK.
    //
    // DÖNTÉS: a törött meghívó DOB (nem esik ki csendben). Ugyanaz az elv, mint a jelszó-
    // mezőknél: jelen van ⇒ érvényes. Egy kiszűrt meghívó a következő írással eltűnne, és a
    // „miért érvénytelen a link?" kérdésre a tárban már nyom sem maradna. A dobás fail-closed:
    // a hibát a felállító írta, ott kell javítani.
    // ⚠ A hash ÉRTÉKÉT a hiba nem idézi.
    const meghivo: { invite?: Editor['invite'] } = {};
    if ('invite' in r) {
      const v = r.invite;
      if (typeof v !== 'object' || v === null || Array.isArray(v)) {
        throw new EditorStoreInvalidError(`${at('invite')} is not an object`);
      }
      const inv = v as Record<string, unknown>;
      const kulcsok = Object.keys(inv).sort().join(',');
      if (kulcsok !== 'expiresAt,hash') {
        throw new EditorStoreInvalidError(`${at('invite')} keys must be only hash and expiresAt (got: ${kulcsok})`);
      }
      if (typeof inv.hash !== 'string' || !/^[0-9a-f]{64}$/.test(inv.hash)) {
        throw new EditorStoreInvalidError(`${at('invite.hash')} is not 64 lowercase hex chars`);
      }
      if (typeof inv.expiresAt !== 'string' || !ISO_IDOPONT.test(inv.expiresAt) || Number.isNaN(Date.parse(inv.expiresAt))) {
        throw new EditorStoreInvalidError(`${at('invite.expiresAt')} is not a valid ISO timestamp`);
      }
      meghivo.invite = { hash: inv.hash, expiresAt: inv.expiresAt };
    }

    // The editor's Studio language: optional, but a present value must be a known one.
    const lang: { uiLang?: StudioUiLang } = {};
    if ('uiLang' in r) {
      if (!(STUDIO_UI_LANGS as readonly unknown[]).includes(r.uiLang)) {
        throw new EditorStoreInvalidError(`${at('uiLang')} is unknown (allowed: ${STUDIO_UI_LANGS.join(', ')})`);
      }
      lang.uiLang = r.uiLang as StudioUiLang;
    }

    // `studio-sign-in-code` D4: optional; a present value must be a non-negative integer. Kept, so a write by any
    // other path does not reset it (a reset would revive a used code for the rest of its lifetime).
    const kod: { signInCodeUses?: number } = {};
    if ('signInCodeUses' in r) {
      const v = r.signInCodeUses;
      if (typeof v !== 'number' || !Number.isInteger(v) || v < 0) {
        throw new EditorStoreInvalidError(`${at('signInCodeUses')} must be a non-negative integer`);
      }
      kod.signInCodeUses = v;
    }

    // `studio-auto-connect` D5: optional; a present ledger must be at most 16 `{jti, exp}` entries. Kept, so a write by
    // any other path (a role change, an invitation) does not reset it: a reset would let a used assertion in again.
    const ema: { emaSeen?: readonly EmaSeenEntry[] } = {};
    if ('emaSeen' in r) {
      const v = r.emaSeen;
      if (!Array.isArray(v) || v.length > EMA_SEEN_MAX) {
        throw new EditorStoreInvalidError(`${at('emaSeen')} must be a list of at most ${EMA_SEEN_MAX} entries`);
      }
      ema.emaSeen = v.map((x, j): EmaSeenEntry => {
        const ok =
          typeof x === 'object' && x !== null && !Array.isArray(x) &&
          Object.keys(x).sort().join(',') === 'exp,jti' &&
          typeof (x as Record<string, unknown>).jti === 'string' &&
          ((x as Record<string, unknown>).jti as string).length > 0 &&
          ((x as Record<string, unknown>).jti as string).length <= EMA_JTI_MAX_LENGTH &&
          Number.isSafeInteger((x as Record<string, unknown>).exp);
        // The value is not quoted: an assertion id is no secret, but the error names the shape, not the content.
        if (!ok) throw new EditorStoreInvalidError(`${at('emaSeen')} entry ${j} must be {jti: text, exp: integer}`);
        const e = x as { jti: string; exp: number };
        return { jti: e.jti, exp: e.exp };
      });
    }

    return {
      id: r.id,
      kind: r.kind as EditorKind,
      email: r.email,
      displayName: r.displayName,
      role: r.role as EditorRole,
      status: r.status as EditorStatus,
      tokenVersion: r.tokenVersion,
      secrets: r.secrets as Editor['secrets'],
      // ⚠ Csak a JELEN LÉVŐ mező kerül vissza: egy `passwordHash: undefined` kulcs a
      // szerializálásnál nem látszana, de a `mutate()` utáni diffben a korábbi alakú
      // rekordok akkor sem kapnak új mezőt, ha senki nem nyúlt hozzájuk (1.4).
      ...jelszo,
      ...meghivo,
      ...lang,
      ...kod,
      ...ema,
    };
  });

  return { schema: 1, editors };
}

export function serializeEditorsDoc(doc: EditorsDoc): Uint8Array {
  return new TextEncoder().encode(`${JSON.stringify(doc, null, 2)}\n`);
}

export type EditorStore = {
  /** Minden rekord, a tár MAI fejéből. */
  list(): Promise<readonly Editor[]>;
  get(id: string): Promise<Editor | null>;
  /**
   * OLVASÁS → ÁTALAKÍTÁS → EGY COMMIT, CAS-horgonnyal.
   *
   * ⚠ Ütközésnél FRISS olvasással újrapróbál — korlátozott számban. A `mutate` függvénye
   * ezért TISZTA kell legyen: mellékhatás nélkül, mert többször is lefuthat.
   */
  mutate(message: string, fn: (editors: readonly Editor[]) => readonly Editor[], options?: MutateOptions): Promise<ContentVersion>;
};

/**
 * A writer's own conflict budget (`studio-auto-connect` D5): the token exchange writes on every sign-in, so a team
 * starting its day contends on one anchor. Absent: the default three attempts, no pause.
 */
export type MutateOptions = {
  /** Attempts in all, at least 1. */
  readonly maxAttempts?: number;
  /** A random pause between attempts, in ms, `[min, max]`. */
  readonly pauseMs?: readonly [number, number];
};

/**
 * ⚠ Három újrapróbálás, nem végtelen. Egy végtelen ciklus egy forgalmas táron livelockba
 * fut; a megnevezett hiba a szerkesztő előtt jobb, mint egy soha véget nem érő mentés.
 */
const MAX_RETRIES = 3;

export function createEditorStore(store: ContentStore, key: string = EDITORS_KEY): EditorStore {
  async function readDoc(): Promise<{ doc: EditorsDoc; version: ContentVersion }> {
    const found = await store.read(key);
    // ⚠ A `null` a szerződés szerint KIZÁRÓLAG „nincs ilyen útvonal" — minden más dobott
    // volna már a tárban. Tehát ez tényleg hiányzó tár, nem hiba-elnyelés.
    if (found === null) throw new EditorStoreMissingError(key);
    return { doc: parseEditorsDoc(found.bytes), version: found.version };
  }

  return {
    async list() {
      return (await readDoc()).doc.editors;
    },

    async get(id) {
      const { doc } = await readDoc();
      return doc.editors.find((e) => e.id === id) ?? null;
    },

    async mutate(message, fn, options) {
      let lastConflict: ContentStoreConflictError | null = null;
      const attempts = Math.max(1, Math.floor(options?.maxAttempts ?? MAX_RETRIES));

      for (let attempt = 1; attempt <= attempts; attempt += 1) {
        if (attempt > 1 && options?.pauseMs !== undefined) {
          const [min, max] = options.pauseMs;
          await new Promise((resolve) => setTimeout(resolve, min + Math.random() * Math.max(0, max - min)));
        }
        const { doc, version } = await readDoc();
        const next: EditorsDoc = { schema: 1, editors: fn(doc.editors) };

        try {
          return await store.commit(
            [{ op: 'put', path: key, bytes: serializeEditorsDoc(next) }],
            { message, expectedVersion: version },
          );
        } catch (err) {
          if (!(err instanceof ContentStoreConflictError)) throw err;
          lastConflict = err;
          // Friss olvasással újra — a `fn` a MÁR MÓDOSULT listára fut.
        }
      }

      throw new ContentStoreConflictError(lastConflict?.contendedPaths ?? [key], {
        truncated: lastConflict?.truncated ?? false,
      });
    },
  };
}
