/**
 * A CIKKEK NYELVE — `hosted-tenants` 1.7 (design D16).
 *
 * A bérlő cikk-keretének `nyelv` mezője; hiányában a bérlő ALAPNYELVE. A cikk-lap `lang`-ja, a
 * metaadata, az `llms.txt` cikk-szakasza és az új cikk alapértelmezett `lang`-ja ebből jön.
 */
import type { MagNyelv } from '../blocks/types.ts';
import { cikkKeret } from '../../tenant/cikk-keret.ts';
import { defaultLocale } from '../../tenant/nyelvek.ts';

export const CIKK_NYELV: MagNyelv = (cikkKeret as { nyelv?: MagNyelv }).nyelv ?? defaultLocale;
