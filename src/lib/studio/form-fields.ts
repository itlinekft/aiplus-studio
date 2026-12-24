/**
 * SET A CONTACT FORM'S FIELDS — `form-field-types` D2. The person's Claude writes one contact block's whole field list
 * into the page's DRAFT, one locale per call, through the page save (`mentLapot`: every save check runs, the
 * cross-locale structure lock included). It never publishes.
 *
 * - Keys: a field given with `key` keeps it (it must be a key of the block's current list); without one it gets a
 *   free key. `studio_list_forms` returns each field's key, so a reordered list keeps the other locales' texts.
 * - The base locale sets the structure (kinds, keys, order, required, option count). Another locale may change only
 *   the texts: labels, placeholders, the option texts, the button.
 * - The input names are English (this tool's own contract); the stored form keeps its Hungarian keys (`fajta`,
 *   `cimke`, `kotelezo`, `opciok`, `gomb`), mapped here at the boundary.
 *
 * ⚠ The imports are RELATIVE (loaded by Node tests).
 */
import { routing, type Locale } from '../../i18n/routing.ts';
import { canonicalJson } from '../canonical-json.ts';
import type { Condition } from '../urlap/conditions.ts';
import type { PageDocument } from '../blocks/block-model.ts';
import { freeKey } from '../blocks/item-key.ts';
import { resolveCopy, type CopyLang } from '../copy-resolver.ts';
import { PRIVACY_NOTICE_PAGES, privacyNoticePath } from '../integrations/privacy-page.ts';
import { adatkezelesHianyzik, KAPCSOLAT_TIPUSOK, urlapHibak, urlapMezoi, type Adatkezeles, type MezoFajta, type Urlap, type UrlapMezo } from '../urlap/mezok.ts';
import type { ApiHibaKod } from './error-codes.ts';
import { mentLapot, olvasPublikalt, olvasSzerkesztoi, type MentesFuggosegek } from './lap-mentes.ts';

const CIMKE = '[form-fields]';

export type FormFieldInput = {
  readonly key?: string;
  readonly kind: MezoFajta;
  readonly label?: string;
  readonly required?: boolean;
  readonly options?: readonly string[];
  readonly placeholder?: string;
  /** `form-steps-and-conditions`: absent keeps the stored one, `null` removes it. `field` is another field's key. */
  readonly showWhen?: Condition | null;
  readonly step?: number | null;
};

export type FormPrivacyInput = {
  readonly href: string;
  readonly label: string;
};

export type FormFieldsKeres = {
  readonly path: string;
  readonly locale?: string;
  readonly blockId: string;
  readonly fields: readonly FormFieldInput[];
  /** The submit button's own text; an empty string removes it (the catalogue's „Küldés” then). */
  readonly button?: string;
  /** The privacy notice link shown beside the form (`urlap.adatkezeles`); required before publishing. */
  readonly privacy?: FormPrivacyInput;
};

export type FormFieldsOptions = {
  /** Probe of whether the public site can mail contact forms (`GET /api/urlap/`). */
  readonly formMail?: () => Promise<boolean | null>;
};

/** `same`: the draft's form equals the published one (a restore); `differs`: publishing changes it; `none`: not live yet. */
export type LiveForm = 'same' | 'differs' | 'none';

/** The saved form against the published page's form of the same block and locale. */
export async function compareWithLive(f: MentesFuggosegek, path: string, locale: string, blockId: string, urlap: Urlap): Promise<LiveForm> {
  const elo = await olvasPublikalt(f.store, path, locale);
  const eloUrlap = (elo?.blocks.find((b) => b.id === blockId)?.props as { urlap?: Urlap } | undefined)?.urlap;
  if (eloUrlap === undefined) return 'none';
  return canonicalJson(eloUrlap) === canonicalJson(urlap) ? 'same' : 'differs';
}

export type FormFieldsEredmeny =
  | {
      readonly ok: true;
      readonly path: string;
      readonly locale: string;
      readonly blockId: string;
      readonly fields: readonly FormFieldInput[];
      readonly savedTo: 'draft';
      readonly live: false;
      /** How the saved form compares with the published page's form: so Claude can say whether publishing changes it. */
      readonly liveForm: LiveForm;
      /** Whether the saved form carries a valid privacy notice link required for publishing. */
      readonly privacyLink: boolean;
      /** The saved privacy notice link, when present. */
      readonly privacy?: FormPrivacyInput;
      /** Whether the public site can mail enquiries (`true`), cannot (`false`), or could not be checked (`null`). */
      readonly mailConfigured?: boolean | null;
      /** `golive-waits-for-draft`: a schedule waits, and it shows the published version, not this draft. */
      readonly scheduleNotice?: string;
      /** Set on a base-locale save of a multilingual page: the locales whose texts are still to be written. */
      readonly otherLocales?: readonly string[];
    }
  | { readonly ok: false; readonly error: ApiHibaKod; readonly message: string };

const hiba = (error: ApiHibaKod, message: string): FormFieldsEredmeny => ({ ok: false, error, message });

/** The stored field back in the tool's own names. */
export function mezoBol(m: UrlapMezo): FormFieldInput {
  return {
    ...(m.key ? { key: m.key } : {}),
    kind: m.fajta,
    ...(m.cimke ? { label: m.cimke } : {}),
    required: m.kotelezo === true,
    ...(m.opciok ? { options: [...m.opciok] } : {}),
    ...(m.placeholder ? { placeholder: m.placeholder } : {}),
    ...(m.showWhen ? { showWhen: m.showWhen } : {}),
    ...(m.step ? { step: m.step } : {}),
  };
}

/**
 * A kept condition follows its field's option texts. A text still listed stays (a reorder moves nothing); a text that is
 * gone was renamed (another language), and takes the one at its place.
 */
function renamed(c: Condition, before: readonly UrlapMezo[], after: readonly UrlapMezo[]): Condition {
  const from = before.find((m) => m.key === c.field)?.opciok;
  const to = after.find((m) => m.key === c.field)?.opciok;
  if (!from || !to || from.length !== to.length) return c;
  return { field: c.field, anyOf: c.anyOf.map((v) => (to.includes(v) ? v : (to[from.indexOf(v)] ?? v))) };
}

/** The stored rules in the saved option texts; an option that is gone leaves its rule, an emptied rule goes. */
function keptRules(stored: UrlapMezo, now: UrlapMezo, before: readonly UrlapMezo[], after: readonly UrlapMezo[]): NonNullable<UrlapMezo['optionsWhen']> {
  const from = stored.opciok ?? [];
  const to = now.opciok ?? [];
  const text = (v: string) => (to.includes(v) ? v : from.length === to.length ? to[from.indexOf(v)] : undefined);
  return (stored.optionsWhen ?? []).flatMap((r) => {
    const opciok = r.opciok.map(text).filter((v): v is string => v !== undefined);
    return opciok.length ? [{ ...r, showWhen: renamed(r.showWhen, before, after), opciok }] : [];
  });
}

/** Auto-picks a published privacy notice page for the form when the caller left `privacy` unset and the block had none. */
async function defaultPrivacyLink(f: MentesFuggosegek, locale: Locale): Promise<Adatkezeles | undefined> {
  for (const p of PRIVACY_NOTICE_PAGES) {
    const doc = await olvasPublikalt(f.store, p, locale);
    if (doc !== null && doc.publishAt !== null) {
      // `Locale` narrows to `'hu'` on single-locale sites (src/global.d.ts); widen to `string` so `=== 'en'` compiles.
      const labelLang: CopyLang = (locale as string) === 'en' ? 'en' : 'hu';
      return { href: privacyNoticePath(p), cimke: resolveCopy('studio.form.privacyTitle', {}, labelLang) };
    }
  }
  return undefined;
}

export async function setFormFields(f: MentesFuggosegek, k: FormFieldsKeres, opts?: FormFieldsOptions): Promise<FormFieldsEredmeny> {
  const lang: CopyLang | undefined = f.lang;
  const t = (key: string, vars: Record<string, string | number> = {}) => resolveCopy(`mcp.formFields.${key}`, vars, lang);
  const locale = (k.locale ?? routing.defaultLocale) as Locale;
  if (!routing.locales.includes(locale)) return hiba('bad_request', t('badLocale', { locale: k.locale ?? '', locales: routing.locales.join(', ') }));
  const path = k.path.trim().replace(/^\/+|\/+$/g, '');
  const lap = await olvasSzerkesztoi(f.store, path, locale);
  if (lap === null) return hiba('no_such_page', t('noPage', { path, locale }));
  const expectedVersion = await f.store.head();

  const i = lap.blocks.findIndex((b) => b.id === k.blockId);
  const blokk = i < 0 ? undefined : lap.blocks[i];
  if (blokk === undefined || !KAPCSOLAT_TIPUSOK.includes(blokk.type)) {
    const kapcsolat = lap.blocks.filter((b) => KAPCSOLAT_TIPUSOK.includes(b.type)).map((b) => b.id);
    return hiba('ismeretlen_blokk', t('noContactBlock', { id: k.blockId, blocks: kapcsolat.join(', ') || '—' }));
  }
  const props = (blokk.props ?? {}) as Record<string, unknown> & { urlap?: Urlap };
  const regi = props.urlap ? urlapMezoi(props.urlap) : [];
  const regiKulcsok = new Set(regi.map((m) => m.key).filter((x): x is string => typeof x === 'string'));

  // Keys: kept when given (and known), else a free one; never two fields with one key.
  const foglalt = new Set<string>();
  for (const m of k.fields) {
    if (m.key === undefined) continue;
    if (!regiKulcsok.has(m.key)) return hiba('bad_request', t('unknownKey', { key: m.key }));
    if (foglalt.has(m.key)) return hiba('bad_request', t('duplicateKey', { key: m.key }));
    foglalt.add(m.key);
  }
  // A field without a key takes the first unclaimed old field of the same kind, so a key-less rewrite does not re-key
  // the list and lose the other locales' texts (plan re-check, critical); only a genuinely new field gets a new key.
  const szabad = regi.filter((m) => m.key !== undefined && !foglalt.has(m.key));
  const keyed: UrlapMezo[] = k.fields.map((m) => {
    const parja = m.key === undefined ? szabad.find((r) => r.fajta === m.kind && !foglalt.has(r.key!)) : undefined;
    const key = m.key ?? parja?.key ?? freeKey(m.kind, new Set([...foglalt, ...regiKulcsok]));
    foglalt.add(key);
    return {
      key,
      fajta: m.kind,
      ...(m.label?.trim() ? { cimke: m.label.trim() } : {}),
      ...(m.required ? { kotelezo: true } : {}),
      ...(m.options ? { opciok: m.options.map((o) => o.trim()) } : {}),
      ...(m.placeholder?.trim() ? { placeholder: m.placeholder.trim() } : {}),
    };
  });
  const mezok: UrlapMezo[] = keyed.map((m, n) => {
    const stored = regi.find((r) => r.key === m.key);
    const asked = k.fields[n]!;
    const showWhen = asked.showWhen === undefined ? stored?.showWhen && renamed(stored.showWhen, regi, keyed) : asked.showWhen;
    const step = asked.step === undefined ? stored?.step : asked.step;
    // the tool has no input for the narrowing rules: a save keeps the stored ones, following renamed option texts
    const optionsWhen = m.opciok && stored?.optionsWhen ? keptRules(stored, m, regi, keyed) : [];
    return { ...m, ...(showWhen ? { showWhen: { field: showWhen.field, anyOf: showWhen.anyOf.map((v) => v.trim()) } } : {}), ...(optionsWhen.length ? { optionsWhen } : {}), ...(step ? { step } : {}) };
  });

  // Another locale: texts only. The base locale's block is the measure (its kinds, keys, order, required, option count).
  if (locale !== routing.defaultLocale) {
    const alap = await olvasSzerkesztoi(f.store, path, routing.defaultLocale);
    const alapBlokk = alap?.blocks.find((b) => b.id === k.blockId);
    const alapMezok = alapBlokk && (alapBlokk.props as { urlap?: Urlap }).urlap ? urlapMezoi((alapBlokk.props as { urlap: Urlap }).urlap) : null;
    if (alapMezok !== null) {
      const alak = (l: readonly UrlapMezo[]) => JSON.stringify(l.map((m) => [m.key ?? null, m.fajta, m.kotelezo === true, m.opciok?.length ?? 0, m.step ?? null, m.showWhen?.field ?? null]));
      if (alak(alapMezok) !== alak(mezok)) return hiba('szerkezet_zarolva', t('structureFromBase', { base: routing.defaultLocale, locale }));
    }
  }

  const { gomb, adatkezeles: regiAdatkezeles, ...alapUrlap } = { ...(props.urlap ?? {}), mezok } as Urlap;
  // `button`: absent keeps the stored text, '' removes it, a text sets it.
  const ujGomb = k.button === undefined ? gomb : k.button.trim() || undefined;
  // `privacy`: explicit sets it; absent keeps the stored link, or auto-links an existing published privacy notice.
  const ujAdatkezeles: Adatkezeles | undefined =
    k.privacy !== undefined
      ? { href: k.privacy.href.trim(), cimke: k.privacy.label.trim() }
      : regiAdatkezeles ?? (await defaultPrivacyLink(f, locale));
  const urlap: Urlap = {
    ...alapUrlap,
    ...(alapUrlap.thanks ? { thanks: alapUrlap.thanks.map((r) => ({ ...r, showWhen: renamed(r.showWhen, regi, keyed) })) } : {}),
    ...(ujGomb ? { gomb: ujGomb } : {}),
    ...(ujAdatkezeles ? { adatkezeles: ujAdatkezeles } : {}),
  };
  if (k.privacy !== undefined && adatkezelesHianyzik(blokk.type, { ...props, urlap })) {
    const hibak = urlapHibak(urlap);
    return hiba('bad_request', t('invalid', { problem: hibak[0] ?? t('badPrivacyHref') }));
  }
  return await mentes(f, lap, i, blokk.type, props, urlap, path, locale, k, mezok, expectedVersion, t, opts);
}

async function mentes(
  f: MentesFuggosegek,
  lap: PageDocument,
  i: number,
  blokkTipus: string,
  props: Record<string, unknown>,
  urlap: Urlap,
  path: string,
  locale: Locale,
  k: FormFieldsKeres,
  mezok: readonly UrlapMezo[],
  expectedVersion: Awaited<ReturnType<MentesFuggosegek['store']['head']>>,
  t: (key: string, vars?: Record<string, string | number>) => string,
  opts?: FormFieldsOptions,
): Promise<FormFieldsEredmeny> {
  const hibak = urlapHibak(urlap);
  if (hibak.length > 0) return hiba('bad_request', t('invalid', { problem: hibak[0] }));
  const blokkok = [...lap.blocks];
  blokkok[i] = { ...blokkok[i], props: { ...props, urlap } };
  const v = await mentLapot(f, { lap: { ...lap, blocks: blokkok }, locale, expectedVersion });
  if (!v.ok) return hiba(v.hiba as ApiHibaKod, v.uzenet);
  const tobbi = locale === routing.defaultLocale ? routing.locales.filter((l) => l !== locale) : [];
  const liveForm = await compareWithLive(f, path, locale, k.blockId, urlap);
  const privacyLink = !adatkezelesHianyzik(blokkTipus, { ...props, urlap });
  const mailConfigured = opts?.formMail ? await opts.formMail() : undefined;
  console.info(`${CIMKE} set ${mezok.length} field(s) on ${path}.${locale}#${k.blockId} (live form: ${liveForm}, privacy: ${privacyLink})`);
  return {
    ok: true,
    path,
    locale,
    blockId: k.blockId,
    fields: mezok.map(mezoBol),
    savedTo: 'draft',
    live: false,
    liveForm,
    privacyLink,
    ...(urlap.adatkezeles ? { privacy: { href: urlap.adatkezeles.href, label: urlap.adatkezeles.cimke } } : {}),
    ...(mailConfigured !== undefined ? { mailConfigured } : {}),
    ...(v.scheduleNotice === undefined ? {} : { scheduleNotice: v.scheduleNotice }),
    ...(tobbi.length > 0 ? { otherLocales: tobbi } : {}),
  };
}
