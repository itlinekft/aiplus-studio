/**
 * The descriptor the `site` step writes to the root `berlo.json` (studio-self-host-setup design D5; task 12.1).
 *
 * `FIELD_SOURCES` names, for every field of `scripts/berlo/leiro.mjs`'s `BerloLeiro`, where its value comes from: a
 * question the skill asks (its answer arrives as a flag), a value derived and confirmed, an earlier step's record, a
 * default, or left out. `unmappedFields()` walks the schema, so a field the core adds later is reported and the test
 * fails until the mapping names it. `buildDescriptor()` runs `ellenoriz()` on what it builds.
 */
import { BerloLeiro, ellenoriz } from '../berlo/leiro.mjs';

/** How each descriptor field is filled (design D5's table). A mapped object is not walked further. */
export const FIELD_SOURCES = Object.freeze({
  $schema: 'default',
  id: 'derived',
  displayName: 'question',
  legalName: 'question',
  wordmark: 'derived',
  nyelvtan: 'derived',
  logo: 'omitted',
  domain: 'question',
  studioHost: 'step',
  siteHost: 'question',
  locales: 'default',
  aiSurfaceLanguage: 'question',
  brand: 'default',
  'org.foundingYear': 'omitted',
  'org.contactEmail': 'question',
  'org.taxNumber': 'question',
  'org.phone': 'question',
  'org.serviceArea': 'omitted',
  analytics: 'default',
  siteVerification: 'default',
  'github.org': 'step',
  'github.repos.web': 'step',
  'github.repos.content': 'step',
  'github.repos.editor': 'omitted',
  'vercel.team': 'step',
  'vercel.project': 'step',
  'vercel.region': 'step',
  firstAdmin: 'question',
  demoCeg: 'omitted',
  belso: 'omitted',
});

/** The theme's defaults (the base theme the template renders). */
export const DEFAULT_BRAND = Object.freeze({ accent: '#2E9E8F', fonts: Object.freeze({ sans: 'Source Sans 3', mono: 'Source Code Pro' }) });

function unwrap(s) {
  let x = s;
  for (let i = 0; i < 5 && x && typeof x.unwrap === 'function' && !x.shape; i += 1) x = x.unwrap();
  return x;
}

/** Every descriptor field path no entry of `sources` covers (an object is walked only when it is not mapped). */
export function unmappedFields(schema = BerloLeiro, sources = FIELD_SOURCES, prefix = '') {
  const out = [];
  const shape = unwrap(schema)?.shape ?? {};
  for (const [k, sub] of Object.entries(shape)) {
    const p = prefix ? `${prefix}.${k}` : k;
    if (p in sources) continue;
    const inner = unwrap(sub);
    if (inner?.shape) out.push(...unmappedFields(inner, sources, p));
    else out.push(p);
  }
  return out;
}

/** Accents transliterated, kebab-case, 2–20 characters, starting with a letter; null when nothing usable is left. */
export function deriveId(name) {
  const base = String(name ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^[^a-z]+/, '')
    .slice(0, 20)
    .replace(/-+$/, '');
  return /^[a-z][a-z0-9-]{1,19}$/.test(base) ? base : null;
}

/** The first word as `accent`, the rest with its leading space as `rest`. */
export function deriveWordmark(name) {
  const s = String(name).trim();
  const i = s.indexOf(' ');
  return i < 0 ? { accent: s, rest: '' } : { accent: s.slice(0, i), rest: s.slice(i) };
}

const BACK = /[aáoóuú]/;
const FRONT_ROUND = /[öőüű]/;
const VOWEL = /[aáeéiíoóöőuúüű]/i;

/** The name's Hungarian forms, derived as a proposal for the person to confirm (`nevelo`, `nevRol`, `nevOn`). */
export function deriveGrammar(name) {
  const s = String(name).trim();
  const lower = s.toLowerCase();
  const vowels = lower.match(/[aáeéiíoóöőuúüű]/g) ?? [];
  const last = vowels[vowels.length - 1] ?? 'e';
  const back = BACK.test(last);
  const nevelo = VOWEL.test(lower[0] ?? '') ? 'az' : 'a';
  let stem = s;
  if (/a$/.test(s)) stem = `${s.slice(0, -1)}á`;
  else if (/e$/.test(s)) stem = `${s.slice(0, -1)}é`;
  const endsVowel = VOWEL.test(stem[stem.length - 1] ?? '');
  const nevRol = `${stem}${back ? 'ról' : 'ről'}`;
  const nevOn = endsVowel ? `${stem}n` : `${stem}${back ? 'on' : FRONT_ROUND.test(last) ? 'ön' : 'en'}`;
  return { nevelo, nevRol, nevOn };
}

/** A descriptor refusal: `key` a `setup` message key, `errors` the validator's lines (field paths and reasons). */
export class DescriptorError extends Error {
  constructor(key, errors = []) {
    super(`[setup/descriptor] ${key}`);
    this.name = 'DescriptorError';
    this.key = key;
    this.errors = errors;
  }
}

const none = (v) => v === 'none' || v === null;

/**
 * Builds the descriptor from the person's answers and the earlier steps' records, and validates it with
 * `ellenoriz()`. `answers`: `{displayName, legalName, contactEmail, phone ('none' | value), taxNumber ('none' |
 * value), adminEmail, adminName, domain?, siteHost?, aiSurfaceLanguage?, locales?, id?, nevelo?, nevRol?, nevOn?}`;
 * `records`: `{siteRepo, contentRepo, devAlias, productionHost, vercelTeam, projectName, region}`.
 * Returns the descriptor, or throws DescriptorError with `ellenoriz()`'s lines.
 */
export function buildDescriptor(answers, records, { check = ellenoriz } = {}) {
  const a = answers ?? {};
  const r = records ?? {};
  const [owner, web] = String(r.siteRepo ?? '').split('/');
  const [cOwner, cName] = String(r.contentRepo ?? '').split('/');
  const id = a.id ?? deriveId(a.displayName);
  const grammar = { ...deriveGrammar(a.displayName ?? ''), ...(a.nevelo ? { nevelo: a.nevelo } : {}), ...(a.nevRol ? { nevRol: a.nevRol } : {}), ...(a.nevOn ? { nevOn: a.nevOn } : {}) };
  const ownDomain = typeof a.domain === 'string' && a.domain !== '';
  const org = { contactEmail: a.contactEmail };
  if (a.phone !== undefined) org.phone = none(a.phone) ? null : a.phone;
  if (a.taxNumber !== undefined) org.taxNumber = none(a.taxNumber) ? null : a.taxNumber;
  const d = {
    $schema: './berlo.schema.json',
    id,
    displayName: a.displayName,
    legalName: a.legalName,
    wordmark: deriveWordmark(a.displayName ?? ''),
    nyelvtan: grammar,
    domain: ownDomain ? a.domain : r.productionHost,
    studioHost: r.devAlias,
    siteHost: a.siteHost || r.productionHost,
    locales: Array.isArray(a.locales) && a.locales.length > 0 ? a.locales : ['hu'],
    ...(a.aiSurfaceLanguage && a.aiSurfaceLanguage !== 'hu' ? { aiSurfaceLanguage: a.aiSurfaceLanguage } : {}),
    brand: { accent: DEFAULT_BRAND.accent, fonts: { ...DEFAULT_BRAND.fonts } },
    org,
    analytics: { ga4: null },
    siteVerification: { google: [], bing: null },
    github: { org: owner, repos: { web, content: cOwner === owner ? cName : r.contentRepo } },
    vercel: { team: r.vercelTeam ?? owner, project: r.projectName, region: r.region ?? 'fra1' },
    firstAdmin: { email: a.adminEmail, displayName: a.adminName },
  };
  const errors = check(d);
  if (errors.length > 0) throw new DescriptorError('setup.descriptorInvalid', errors);
  return d;
}
