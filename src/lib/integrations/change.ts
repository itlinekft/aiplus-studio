/**
 * A CHANGE TO A SITE'S INTEGRATIONS — `port-integrations` D6, D7. One core for `set_integration` (MCP) and the Studio
 * panel, on the repo's two-phase protocol (`ketFazisu`): without `tervAzonosito` it returns the plan and writes
 * nothing; with the plan's id it re-reads, refuses a stale plan, writes with the store's CAS and audits.
 *
 * - **Merge rule:** `on` replaces the flag; `settings` merges by field; a field set to `null` is removed. The result is
 *   validated whole (`validateEntry`): an unknown field or a bad format is refused, never echoed.
 * - **Privacy notice:** a plan that turns a module ON is refused while the site has no published privacy notice
 *   (`privacy-page.ts`: the first published of a closed list of paths, the same page the consent bar links).
 * - **Live:** the apply is the go-live (D7); the agent shows the plan and asks the person's yes first, like every live
 *   step; the panel's button is the person's own act. The capability is `content.publish`.
 * - **Audit:** `integrations.change` on `integrations.json#<module>`; the closed audit entry holds no values.
 *
 * ⚠ Imports RELATIVE with extensions: Node tests load it.
 */
import { ContentStoreConflictError, type ContentStore } from '../content-store/contract.ts';
import { resolveCopy } from '../copy-resolver.ts';
import { withAudit, type AuditContext } from '../studio/audit/index.ts';
import { MissingCapabilityError, requireCapability, requireConfirmedDestructive } from '../studio/authz.ts';
import { assertContentWriteScope } from '../studio/content-scope.ts';
import { ketFazisu } from '../studio/terv.ts';
import type { Subject } from '../studio/types.ts';
import {
  EMPTY_DOC,
  INTEGRATIONS_KEY,
  readIntegrations,
  serializeIntegrations,
  tenantBaseline,
  validateEntry,
  type EntryFault,
  type IntegrationEntry,
  type IntegrationsDoc,
  type TenantDefaults,
} from './document.ts';
import { privacyNoticeCandidatesText } from './privacy-page.ts';
import { MODULES, moduleById, type IntegrationModule } from './registry.ts';

const TAG = '[integrations]';

export type IntegrationChangeDeps = {
  readonly store: ContentStore;
  readonly subject: Subject;
  readonly audit: AuditContext;
  /** Is the site's privacy notice published (`privacy-page.ts`) — injected (`server.ts`). */
  readonly privacyNoticePublished: () => Promise<boolean>;
  /** The tenant file's values: the baseline of a module the content has no entry for (D3). */
  readonly tenant: TenantDefaults;
  /**
   * The site's environment (`process.env`), REQUIRED: the newsletter plan names a missing `STUDIO_NEWSLETTER_API_KEY`
   * (`studio-newsletter` D4). Only the presence of that name is read, never a value into an answer.
   */
  readonly env: Readonly<Record<string, string | undefined>>;
};

export type IntegrationChangeRequest = {
  readonly module: unknown;
  readonly on?: unknown;
  readonly settings?: unknown;
  readonly tervAzonosito?: unknown;
};

export type FieldChange = { readonly module: string; readonly field: string; readonly from: string | null; readonly to: string | null };

export type IntegrationRefusalCode =
  | 'rossz_argumentum'
  | 'nincs_jogosultsag'
  | 'privacy_notice_missing'
  | 'elavult-terv'
  | 'konfliktus';

export type IntegrationChangeResult =
  | {
      readonly ok: true;
      readonly fazis: 'terv';
      readonly tervAzonosito: string;
      readonly changes: readonly FieldChange[];
      readonly reminder: string;
      readonly kovetkezoLepes: string;
    }
  | { readonly ok: true; readonly fazis: 'alkalmazva'; readonly changes: readonly FieldChange[]; readonly irva: boolean; readonly uzenet: string }
  | {
      readonly ok: false;
      readonly hiba: IntegrationRefusalCode;
      readonly uzenet: string;
      readonly kovetkezoLepes?: string;
      readonly tervAzonosito?: string;
      readonly changes?: readonly FieldChange[];
    };

/** The plan's reminder (user-facing, Hungarian): a fact about what happens, not a legal claim (principle 15). */
export const REMINDER =
  'A mérés csak azoknál a látogatóknál indul el, akik a süti-sávon az „Elfogadom” gombot választják. Az oldal ' +
  'adatkezelési tájékoztatója írja le, mit mér az oldal; ha új mérést kapcsolsz be, nézd meg, hogy szerepel-e benne.';

const refuse = (hiba: IntegrationRefusalCode, uzenet: string, extra: Partial<Record<'kovetkezoLepes' | 'tervAzonosito', string>> & { changes?: readonly FieldChange[] } = {}): IntegrationChangeResult => ({
  ok: false,
  hiba,
  uzenet,
  ...extra,
});

function faultSentence(m: IntegrationModule, faults: readonly EntryFault[]): string {
  const f = faults[0]!;
  switch (f.kind) {
    case 'unknown_field':
      return `A(z) ${m.label} modulnak nincs ilyen mezője. A mezői: ${f.declared.join(', ')}. Semmi nem íródott.`;
    case 'bad_format':
      return `A(z) ${f.field} mező értéke nem megfelelő. ${f.help} Semmi nem íródott.`;
    case 'missing_required':
      return `A(z) ${m.label} bekapcsolásához a(z) ${f.field} mező kitöltése kell. Semmi nem íródott.`;
    case 'bad_shape':
      return 'A kérés alakja: { module, on?: true vagy false, settings?: { mező: érték vagy null } }. Semmi nem íródott.';
  }
}

/**
 * Merge the request into the module's EFFECTIVE state (D6 merge rule; the content entry, else the tenant baseline, so an
 * omitted `on` keeps what the site does now); `null` = the request's shape is wrong. ⚠ A null-prototype object: a
 * `__proto__` key becomes an own, undeclared field that `validateEntry` refuses (security review).
 */
export function mergeEntry(current: IntegrationEntry, on: unknown, settings: unknown): IntegrationEntry | null {
  if (on !== undefined && typeof on !== 'boolean') return null;
  if (settings !== undefined && (typeof settings !== 'object' || settings === null || Array.isArray(settings))) return null;
  const next: Record<string, string> = Object.assign(Object.create(null) as Record<string, string>, current.settings);
  for (const [k, v] of Object.entries((settings ?? {}) as Record<string, unknown>)) {
    if (v === null) delete next[k];
    else if (typeof v === 'string') next[k] = v.trim();
    else next[k] = v as never; // a non-string value is refused by validateEntry as a bad format
  }
  return { on: typeof on === 'boolean' ? on : current.on, settings: next };
}

/**
 * A value equal to its field's default is not stored (`analytics-lead-event` D4): a reader that does not know the field
 * reads the entry as invalid, which switches the module off, so only a real choice may appear in the document.
 */
function dropDefaults(m: IntegrationModule, entry: IntegrationEntry): void {
  const settings = entry.settings as Record<string, string>;
  for (const f of m.fields) if (f.default !== undefined && settings[f.key] === f.default) delete settings[f.key];
}

export function fieldChanges(m: IntegrationModule, before: IntegrationEntry, after: IntegrationEntry): FieldChange[] {
  const out: FieldChange[] = [];
  if (before.on !== after.on) out.push({ module: m.id, field: 'on', from: String(before.on), to: String(after.on) });
  for (const f of m.fields) {
    const a = Object.hasOwn(before.settings, f.key) ? before.settings[f.key]! : (f.default ?? null);
    const b = Object.hasOwn(after.settings, f.key) ? after.settings[f.key]! : (f.default ?? null);
    if (a !== b) out.push({ module: m.id, field: f.key, from: a, to: b });
  }
  return out;
}

/** The yes-question the agent asks, naming the module and the new id (security review: the person sees the value). */
function question(m: IntegrationModule, next: IntegrationEntry, changes: readonly FieldChange[]): string {
  if (m.kind === 'server') {
    const listId = Object.hasOwn(next.settings, 'listId') ? next.settings.listId! : '–';
    return next.on ? resolveCopy('studio.integrations.newsletter.questionOn', { listId }) : resolveCopy('studio.integrations.newsletter.questionOff');
  }
  const id = Object.hasOwn(next.settings, 'measurementId') ? next.settings.measurementId : null;
  const noEvents = next.settings.leadEvents === 'off';
  // `analytics-lead-event`: a change of the events alone is not asked as switching the measurement, and a mix names it
  const eventsChanged = changes.some((c) => c.field === 'leadEvents');
  if (eventsChanged && changes.length === 1) {
    return `„${noEvents ? 'Kikapcsoljam' : 'Bekapcsoljam'} az űrlap- és feliratkozás-eseményt a(z) ${m.label} mérésben? Írd: igen”`;
  }
  return next.on
    ? `„Bekapcsoljam a(z) ${m.label} mérést${id ? ` a ${id} azonosítóval` : ''}${noEvents ? ', űrlap- és feliratkozás-esemény nélkül' : eventsChanged ? ', űrlap- és feliratkozás-eseménnyel' : ''}? Írd: igen”`
    : `„Kikapcsoljam a(z) ${m.label} mérést? Írd: igen”`;
}

/** The plan's reminder per module (`studio-newsletter` D4): the measurement sentence for a tag, the newsletter's own otherwise. */
function reminderFor(m: IntegrationModule, next: IntegrationEntry, env: Readonly<Record<string, string | undefined>>): string {
  if (m.kind === 'tag') return REMINDER;
  const keyNote = next.on && !env.STUDIO_NEWSLETTER_API_KEY?.trim() ? ` ${resolveCopy('studio.integrations.newsletter.keyMissing')}` : '';
  return `${resolveCopy('studio.integrations.newsletter.reminder')}${keyNote}`;
}

export async function integrationChange(d: IntegrationChangeDeps, req: IntegrationChangeRequest): Promise<IntegrationChangeResult> {
  try {
    requireCapability(d.subject, 'content.publish');
  } catch (err) {
    if (err instanceof MissingCapabilityError) return refuse('nincs_jogosultsag', 'A mérési beállítás élesre hat, ezért közzétételi jog kell hozzá (content.publish). Semmi nem íródott.');
    throw err;
  }
  const m = moduleById(req.module);
  if (m === undefined) {
    return refuse('rossz_argumentum', `Ismeretlen modul. A választható modulok: ${MODULES.map((x) => x.id).join(', ')}. Semmi nem íródott.`);
  }
  if (req.tervAzonosito !== undefined && typeof req.tervAzonosito !== 'string') {
    return refuse('rossz_argumentum', 'A tervAzonosito szöveg. Semmi nem íródott.');
  }

  const read = await readIntegrations(d.store);
  const base: IntegrationsDoc = read.state === 'present' ? read.doc : EMPTY_DOC;
  const current = base.items[m.id] ?? tenantBaseline(m.id, d.tenant);
  const next = mergeEntry(current, req.on, req.settings);
  if (next === null) return refuse('rossz_argumentum', faultSentence(m, [{ kind: 'bad_shape' }]));
  const faults = validateEntry(m, next);
  if (faults.length > 0) return refuse('rossz_argumentum', faultSentence(m, faults));
  dropDefaults(m, next);

  const changes = fieldChanges(m, current, next);
  const turnsOn = next.on && !current.on;
  if (turnsOn && !(await d.privacyNoticePublished())) {
    const sentence =
      m.kind === 'server'
        ? resolveCopy('studio.integrations.newsletter.privacyMissing')
        : 'A mérés nem kapcsolható be, amíg az oldalon nincs közzétett adatkezelési tájékoztató. Semmi nem íródott.';
    return refuse('privacy_notice_missing', sentence, {
      kovetkezoLepes: `Előbb tedd közzé az adatkezelési tájékoztatót ezen utak egyikén: ${privacyNoticeCandidatesText()}. Utána kérj új tervet.`,
    });
  }
  const unreadableNote = read.state === 'unreadable' ? ' A mostani beállítás-fájl nem olvasható; az alkalmazás lecseréli.' : '';

  const doc: IntegrationsDoc = { v: 1, items: { ...base.items, [m.id]: next } };
  const tervAzonosito = typeof req.tervAzonosito === 'string' && req.tervAzonosito !== '' ? req.tervAzonosito : undefined;
  let r;
  try {
    r = await ketFazisu(
    d.store,
    { muvelet: { fajta: 'integrationChange', module: m.id, entry: next }, erintettUtak: [INTEGRATIONS_KEY], tervAzonosito },
    async (terv) => {
      // nothing changes against the effective state: no write (and no content entry pinned); an unreadable file is replaced
      if (changes.length === 0 && read.state !== 'unreadable') return { ok: true as const, irva: false };
      // A machine-origin apply carries the plan's id (ketFazisu already demands it; kept as the named gate).
      requireConfirmedDestructive(d.subject, 'integrationChange', terv.id);
      assertContentWriteScope([INTEGRATIONS_KEY]);
      // a conflict is thrown THROUGH withAudit, so the audit records `failed`, not `ok` (code review)
      return withAudit(d.subject, { action: 'integrations.change', resource: `${INTEGRATIONS_KEY}#${m.id}`, tervAzonosito: terv.id }, d.audit, async () => {
        await d.store.commit([{ op: 'put', path: INTEGRATIONS_KEY, bytes: serializeIntegrations(doc) }], {
          message: `studio: ${m.label} beállítás`,
          expectedVersion: terv.horgony,
        });
        return { ok: true as const, irva: true };
      });
    },
  );
  } catch (err) {
    if (err instanceof ContentStoreConflictError) {
      console.warn(`${TAG} conflict on apply: ${m.id}`);
      return refuse('konfliktus', 'Közben más is írt a tárba. Semmi nem íródott; kérj új tervet.');
    }
    throw err;
  }

  if (r.fazis === 'terv') {
    console.info(`${TAG} plan: ${m.id}, ${changes.length} change(s)`);
    return {
      ok: true,
      fazis: 'terv',
      tervAzonosito: r.terv.id,
      changes,
      reminder: reminderFor(m, next, d.env) + unreadableNote,
      kovetkezoLepes: `Mutasd meg a változást és a reminder mondatot a szerkesztőnek változatlanul, és kérdezd meg: ${question(m, next, changes)}. Csak kifejezett igen után hívd újra ugyanígy, tervAzonosito="${r.terv.id}" mezővel.`,
    };
  }
  if (r.fazis === 'elavult') {
    console.info(`${TAG} stale plan refused: ${m.id}`);
    return refuse('elavult-terv', 'A terv elavult: a beállítást közben más is módosította. Semmi nem íródott.', {
      tervAzonosito: r.ujTerv.id,
      changes,
      kovetkezoLepes: `Nézd át az új változást, és ha továbbra is ezt kéri a szerkesztő, hívd tervAzonosito="${r.ujTerv.id}" mezővel.`,
    });
  }
  console.info(`${TAG} applied: ${m.id} (${r.eredmeny.irva ? 'written' : 'no change'})`);
  return {
    ok: true,
    fazis: 'alkalmazva',
    changes,
    irva: r.eredmeny.irva,
    uzenet: r.eredmeny.irva
      ? 'A beállítás mentve. Az oldal a tartalom következő frissítésekor kezdi használni.'
      : 'Nem volt mit módosítani; semmi nem íródott.',
  };
}
