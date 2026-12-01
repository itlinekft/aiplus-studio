/**
 * THE CONSTRUCTION GATE's decision — `first-run-in-desktop` 2.1, design D2.
 *
 * Pure, so `node --test` measures it. The gate stands only on the PUBLIC site host. A public deployment is one where
 * the Studio is off: the provisioner puts `STUDIO_ENABLED=true` on the Studio branch only, never into Production
 * (`services/provisioner/src/szerzodes.ts`). The Studio host keeps rendering the real pages, so the person and their
 * Claude work on them behind the gate.
 */
import type { Allapot } from './allapot.ts';

export type KapuEnv = Readonly<Record<string, string | undefined>>;

export const nyilvanosHoszt = (env: KapuEnv): boolean => env.STUDIO_ENABLED?.trim() !== 'true';

/** True when the public site must answer with the construction page. Anything but `elo` gates (fail closed). */
export const kapuAktiv = (allapot: Allapot, env: KapuEnv): boolean => nyilvanosHoszt(env) && allapot !== 'elo';
