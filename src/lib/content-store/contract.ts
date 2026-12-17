/**
 * TARTALOM-TÁR SZERZŐDÉS — négy metódus, útvonal és bájtok.
 *
 * Tézis: `openspec/changes/content-store-interface/` D1–D4.
 *
 * ## Miért ilyen KICSI (D1)
 *
 * A tár útvonalat és bájtokat ismer. NEM tud lapról, cikkről, menüről. A séma-tudás
 * a hívó oldalán marad, mert a domain-szintű adapter (`readArticle`, `writePage`)
 * minden új tartalomtípusnál új metódust kívánna — és a backend-váltás (file ↔ git)
 * mindegyiket DUPLÁN implementálná.
 *
 * ## ⚠ Amit ez a szerződés SZÁNDÉKOSAN NEM tud, mért okokból
 *
 * Ez a lista nem szerénység, hanem két megbukott kísérlet eredménye. Aki új metódust
 * vesz fel, előbb ezt olvassa el.
 *
 * ### Nincs `draft()`
 *
 * A referencia-implementáción a branch-alapú draft MÉRÉSRE bukott meg: a GitHub
 * content-creation limitje 80/perc és **500/óra**, egy szerkesztő pedig
 * **360 commit/óra**-t termelt. Két szerkesztő kimerítette a tenant kvótáját, és
 * onnantól a MENTÉS is elhasalt — nem csak a draft.
 *
 * A draft ezért NEM tár-művelet, hanem **külön könyvtár** (`pages-draft/`): ugyanaz
 * a négy metódus, más útvonal-prefix. Így a draft nem visz külön commit-költséget.
 *
 * ✅ MEGÉPÜLT 2026-09-25 (`page-draft-layer`): a kulcs `pages-draft/<base>.<locale>.json`
 * (`src/lib/blocks/document-key.ts`), a mentés oda ír (`lap-mentes.ts` `mentLapot`), a
 * közzététel egy commitban `put pages/…` + `delete pages-draft/…`. A tükör (`content:sync`) a
 * `pages-draft/`-ot nem viszi.
 *
 * ### Nincs `history()` / `readAt()` — over APP snapshots (narrowed by `page-version-history` D1, 2026-11-27)
 *
 * Három INKOMPATIBILIS history-konvenció él egyszerre (cikk, lap, overlay), külön
 * pillanatkép-alakkal és külön útvonal-sémával. Egy általános `history(path)`
 * szerkezetileg hibás lenne: vagy a legszűkebb konvencióra szűkít, vagy a hívónak
 * vissza kell fejtenie, melyiket kapta. A pillanatkép ÍRÁSA ezért közönséges `put`
 * a `commit()` listájában — l. D2.
 *
 * What is exempt, and why: the optional `history` capability below reads the BACKEND's own per-path log (git's
 * commits), which is one convention, not three. It only reads; it never writes and never replaces an app snapshot.
 * Still banned: a generic `history(path)` over app snapshots, and any write through `history`.
 *
 * ## A `version` a TÁR feje, nem a fájlé (D3)
 *
 * A CAS-horgony tár-szintű (git: branch-fej commit-oid). Ez TÖBB ütközést ad, mint
 * a fájl-szintű — cserébe **nincs zár**, és a „ki nyert" egyetlen atomi művelettel
 * eldől. A többlet-ütközést a D4 osztályozása fogja fel, nem a hívó.
 */

/** A tár ÁLLAPOTA egy pillanatban. Opak: a hívó ne értelmezze, csak visszaadja. */
export type ContentVersion = {
  /**
   * A tár feje. Git-backenden commit-oid, lemezen a fa tartalmából képzett ujjlenyomat.
   * ⚠ NE parse-old, és ne hasonlíts rendezéssel — csak EGYENLŐSÉGRE való.
   */
  readonly oid: string;
};

/** Egy beolvasott dokumentum: bájtok, és az a tár-állapot, amiből jött. */
export type ContentDoc = {
  readonly bytes: Uint8Array;
  /** Melyik tár-fejből olvastuk. Ez lesz a `commit` horgonya, ha a hívó ír. */
  readonly version: ContentVersion;
};

/**
 * EGY írás a commit-listában.
 *
 * Diszkriminált unió, nem `{ path, bytes?: … }`: a törlést a HIÁNYZÓ `bytes` jelölni
 * kétértelmű lenne — az „írj üres fájlt" és a „töröld" két különböző művelet, és a
 * kettő összemosása némán tartalmat veszít.
 */
export type ContentWrite =
  | { readonly op: 'put'; readonly path: string; readonly bytes: Uint8Array }
  | { readonly op: 'delete'; readonly path: string };

export type CommitOptions = {
  /** A commit üzenete. Kötelező: a tár historyja szerkesztői napló is. */
  readonly message: string;
  /**
   * A horgony, amire a hívó épít. Ha megvan, és a tár feje közben elmozdult, a
   * `commit` OSZTÁLYOZ (D4), nem vakon ír.
   *
   * ⚠ Elhagyása azt jelenti: „nem érdekel, mi volt". Csak olyan írásnál helyes,
   * ami nem olvasott előtte.
   */
  readonly expectedVersion?: ContentVersion;
  /**
   * További VÉDETT útvonalak az írtakon túl. A védett halmaz = írt útvonalak ∪ ez.
   *
   * Erre azért van szükség, mert egy mentés olyan fájlra is TÁMASZKODHAT, amit nem
   * ír: ha közben azt módosították, az írásunk elavult feltevésre épül. Példa: egy
   * lap mentése a menü-dokumentumból vett útvonalra hivatkozik.
   */
  readonly dependentPaths?: readonly string[];
  /**
   * `r2-site-snapshot` D5: ANY movement of the head since `expectedVersion` is a conflict, with no technical retry.
   * For a write whose correctness rests on the whole tree it read (a whole-site restore), not only on named paths: a
   * file CREATED meanwhile has no name to protect. The file store is strict anyway; the git store skips its retry.
   */
  readonly strict?: boolean;
};

/**
 * ÉRDEMI konfliktus: ugyanazt a tartalmat közben más is módosította.
 *
 * ⚠ Ez a hiba a SZERKESZTŐ elé megy, nem a logba. A technikai konfliktust (idegen
 * útvonal mozdult) a tár magától újrapróbálja, és a hívó nem is látja — l. D4.
 */
export class ContentStoreConflictError extends Error {
  /** A védett útvonalak, amiket közben más írt. Ezt kell a szerkesztőnek megmutatni. */
  readonly contendedPaths: readonly string[];
  /**
   * `true`, ha a compare-válasz CSONKOLT volt, tehát nem tudhatjuk, mi változott.
   * Fail-closed: a nem-tudás érdemi konfliktus, nem újrapróbálás (D4).
   */
  readonly truncated: boolean;

  constructor(contendedPaths: readonly string[], options?: { truncated?: boolean }) {
    const truncated = options?.truncated ?? false;
    super(
      truncated
        ? 'A tár feje elmozdult, és az összehasonlítás CSONKOLT — nem állapítható meg, ' +
          'hogy a változás érintetlen hagyta-e a védett útvonalakat. Fail-closed: érdemi konfliktus.'
        : `A tár feje elmozdult, és védett útvonal változott: ${contendedPaths.join(', ')}`,
    );
    this.name = 'ContentStoreConflictError';
    this.contendedPaths = contendedPaths;
    this.truncated = truncated;
  }
}

/**
 * The write may or may not have landed (`selfhost-design-handover-fixes` D1): the host answered with an internal error,
 * and the head then moved, could not be read, or refused the retry as stale. Not a conflict: the movement may be our own
 * commit. The caller tells the person to reload and look, and never resends by itself.
 */
export class ContentStoreOutcomeUnknownError extends Error {
  constructor(options?: { cause?: unknown }) {
    super('[content-store] the host failed the write with an internal error, and whether it landed is unknown', options);
    this.name = 'ContentStoreOutcomeUnknownError';
  }
}

/**
 * `history.treeAt` could not give the WHOLE tree at a commit: the backend truncated it or left out blob ids
 * (`r2-site-snapshot` D3). A caller tells this apart from a network or token failure with `instanceof`, never by the
 * message's wording.
 */
export class ContentHistoryTruncatedError extends Error {
  constructor() {
    super('[content-store] history: the tree at that commit is truncated or has no blob ids');
    this.name = 'ContentHistoryTruncatedError';
  }
}

/** One commit of the backend's own log that touched at least one of the asked keys (`page-version-history` D2). */
export type ContentHistoryEntry = {
  /** The commit. Opaque, like `ContentVersion.oid`; pass it back to `readAt`. */
  readonly oid: string;
  /** Commit time, ISO 8601. */
  readonly at: string;
  /** The commit's first line (the Studio writes the operation there). */
  readonly message: string;
  /** Which of the asked keys this commit touched (added, changed or deleted), in the order asked. */
  readonly touched: readonly string[];
  /** Which of the touched keys exist in the tree at this commit. A touched key missing here was deleted by it. */
  readonly present: readonly string[];
};

/**
 * The OPTIONAL history capability: the backend's own per-path log, read only. A store without one leaves the field
 * out, and the caller answers with a named reason; it never invents versions.
 */
export type ContentHistory = {
  /**
   * The commits that touched any of `keys`, newest first, merged by oid: at most `first` per key are fetched, so the
   * merged list holds the newest `first` commits of their union. `more` is true when either key has older commits.
   */
  versionsOf(
    keys: readonly string[],
    first: number,
  ): Promise<{ readonly entries: readonly ContentHistoryEntry[]; readonly more: boolean }>;
  /**
   * A document's bytes at a commit. `null` means only "no such path at that commit"; every other failure throws.
   * ⚠ Returns bytes, not a `ContentDoc`: an old commit is never a write anchor.
   */
  readAt(key: string, oid: string): Promise<Uint8Array | null>;
  /**
   * Every file key under the content root at a commit, with its blob id (`r2-site-snapshot` D3): the whole-site
   * snapshot diffs two commits by blob id without reading a byte. Throws when the backend cannot give the WHOLE tree
   * (truncated, or blob ids missing) with `ContentHistoryTruncatedError`: a partial tree would plan the deletion of what
   * it did not see.
   * ⚠ Read only, like the rest of `history`.
   */
  treeAt(oid: string): Promise<ReadonlyMap<string, string>>;
};

/**
 * A TÁR. Négy metódus, és egyik sem tud a tartalom jelentéséről. Plus the optional, read-only `history`.
 */
export type ContentStore = {
  /**
   * Egy dokumentum bájtjai.
   *
   * ⚠ A `null` KIZÁRÓLAG azt jelenti: „nincs ilyen útvonal". Minden más baj — hálózat,
   * jogosultság, hibás válasz — DOB. A kettő összemosása („hiba esetén null") az a
   * hibaosztály, amiben a szerkesztő üres lapot lát, és azt hiszi, törölte valaki.
   */
  read(path: string): Promise<ContentDoc | null>;
  /** A prefixszel kezdődő útvonalak. Rendezett, hogy a hívó ne rendezzen újra. */
  list(prefix: string): Promise<readonly string[]>;
  /** A tár mai feje, horgonyként. */
  head(): Promise<ContentVersion>;
  /**
   * Optional (`content-store-rate-limit` D2): `read` at a head the caller already holds, without asking for the head
   * again. Same `null` rule as `read`. A store that lacks it is read with `read`, and the caller checks the version.
   */
  readAtVersion?(path: string, version: ContentVersion): Promise<ContentDoc | null>;
  /** Optional (`content-store-rate-limit` D2): `list` at a head the caller already holds. */
  listAtVersion?(prefix: string, version: ContentVersion): Promise<readonly string[]>;
  /**
   * ATOMI, több-fájlos írás (D2). Egy logikai művelet EGY commit — akkor is, ha
   * dokumentumot, history-pillanatképet és nyelvi párt is ír.
   *
   * Dob `ContentStoreConflictError`-t érdemi konfliktusnál.
   */
  commit(writes: readonly ContentWrite[], options: CommitOptions): Promise<ContentVersion>;
  /** The backend's own per-path log (`page-version-history` D1). Absent on stores that keep no history. */
  readonly history?: ContentHistory;
};

/** A bináris tár. Külön tengely, de UGYANAHHOZ a kapcsolóhoz kötve (D5). */
export type AssetStore = {
  read(name: string): Promise<Uint8Array | null>;
  /**
   * Bájtok be, TARTALOM-HASH név ki. Ugyanazok a bájtok ugyanazt a nevet adják,
   * tehát az újratöltés önmagától no-op — l. `store-blob.ts`.
   */
  put(bytes: Uint8Array, contentType: string): Promise<string>;
  exists(name: string): Promise<boolean>;
};
