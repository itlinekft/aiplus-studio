/**
 * THE STUDIO'S SETTINGS REGISTRY — `guided-next-step` D6 (`.claude/rules/aiplus-settings-and-modules.md`, rule 2).
 *
 * A person's preferences about how the Studio behaves, each declared once: the module it belongs to, its key, type and
 * allowed values, a default per company profile, where it is stored, and the one tool that writes it (with a plan
 * before the write) and the one that reads it.
 *
 * What is NOT here, because it has its own registry: the integration settings (`integrations.json`, the integrations
 * registry), the deploy shape (the environment inventory, `scripts/env-leltar.mjs`) and the modules themselves
 * (`feature-surface.ts`).
 *
 * This is a declaration: the writer named in an entry enforces it. `skill-supplements.ts` takes the switch's document
 * from here, so the place a setting is stored is said once.
 *
 * ⚠ No customer name in a key or a default (rule 4), and no import: Node `--experimental-strip-types` loads it.
 */

/**
 * The company profiles of family rule #403, by size: egyéni vállalkozó, mikro-, kis- and középvállalkozás. Every
 * setting gives a default for each.
 */
export const COMPANY_PROFILES = ['sole-trader', 'micro', 'small', 'medium'] as const;
export type CompanyProfile = (typeof COMPANY_PROFILES)[number];

export type SettingDeclaration = {
  /** The feature id in `feature-surface.ts` that owns the setting. */
  readonly module: string;
  /** Stable English key, `<area>.<name>`. */
  readonly key: string;
  readonly type: 'enum';
  /** The closed set of values. */
  readonly values: readonly string[];
  /** The value a site of each profile has before anybody sets one. */
  readonly defaults: Readonly<Record<CompanyProfile, string>>;
  /** The content-store document that holds the value, declared by the module in `feature-surface.ts` too. */
  readonly storagePath: string;
  /** The one Studio tool that writes it, in two phases: the plan is the preview. */
  readonly writer: string;
  /** The Studio tool that reads it. */
  readonly reader: string;
};

const sameForEveryProfile = (value: string): Readonly<Record<CompanyProfile, string>> => ({
  'sole-trader': value,
  micro: value,
  small: value,
  medium: value,
});

/**
 * Whether the guide offers a next step unasked after a finished change (`guided-next-step` D6).
 * Per site; every connected editor may switch it. Stored as one line in the guide skill's supplement: the line
 * `next-step-offers: off` means `off`, no such line means `on`.
 *
 * Two readers. `reader` names the tool that hands the document to the guide skill (`szabalyok`). The server is the
 * second (`next-step-server-hint` D4): `nextStepOffersOn` in `skill-supplements.ts` reads the same line from
 * `storagePath` to decide whether a tool answer and a door result carry `nextStepOffer`.
 */
export const NEXT_STEP_OFFERS_SETTING: SettingDeclaration = {
  module: 'core',
  key: 'guide.next_step_offers',
  type: 'enum',
  values: ['on', 'off'],
  // Guidance is for every user; nothing found that one profile wants it off.
  defaults: sameForEveryProfile('on'),
  storagePath: 'szabalyok/kiegeszitesek/site-guide.md',
  writer: 'studio_set_skill_supplement',
  reader: 'szabalyok',
};

export const SETTINGS: readonly SettingDeclaration[] = [NEXT_STEP_OFFERS_SETTING];

/** The declaration of a key, or `undefined` for a key the registry does not hold. */
export const settingByKey = (key: string): SettingDeclaration | undefined => SETTINGS.find((s) => s.key === key);
