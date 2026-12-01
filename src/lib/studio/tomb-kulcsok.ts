// ARRAY ITEM KEYS — the one measurer of `check:lap-szerkezet` H2, shared with publishing.
//
// Every object array in a block's props carries, per item, a valid `key` that is unique within that array
// (fixed-structure branches — `ROGZITETT_AGAK` — and image values excepted). The rollout runs this as a gate
// on the published documents; publishing runs it on the document it is about to write. Two copies of the
// rule would drift, and a draft that passes publishing would then fail the next rollout (measured
// 2026-11-01: nine duplicate keys written by a script went live through the publish path).

import { KEY_FIELD, isValidKey } from '../blocks/item-key.ts';
import { ROGZITETT_AGAK } from './mezo-fa.ts';
import { resolveCopy, type CopyLang } from '../copy-resolver.ts';

export type TombKulcsHiba = { ut: string; fajta: 'hianyzik' | 'duplikalt'; kulcs?: string };
export type TombKulcsMeres = { hibak: TombKulcsHiba[]; tombSzam: number; kulcsSzam: number };

type Blokk = { id: string; props?: unknown };

const objektum = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

function bejar(v: unknown, ut: string, rogzitett: boolean, m: TombKulcsMeres): void {
  if (Array.isArray(v)) {
    if (!rogzitett && v.length > 0 && v.every(objektum)) {
      m.tombSzam++;
      const latott = new Set<string>();
      v.forEach((e, i) => {
        const k = (e as Record<string, unknown>)[KEY_FIELD];
        if (!isValidKey(k)) m.hibak.push({ ut: `${ut}[${i}]`, fajta: 'hianyzik' });
        else if (latott.has(k)) m.hibak.push({ ut: `${ut}[${i}]`, fajta: 'duplikalt', kulcs: k });
        else {
          latott.add(k);
          m.kulcsSzam++;
        }
      });
    }
    v.forEach((e, i) => bejar(e, `${ut}[${i}]`, rogzitett, m));
    return;
  }
  if (objektum(v)) {
    for (const [k, x] of Object.entries(v)) {
      // An image value is one field (`url`, size, `alt`, `forras` inside are not fields): mezo-fa.ts, studio-images D1.
      if (k === 'kep' && objektum(x)) continue;
      bejar(x, `${ut}.${k}`, rogzitett || ROGZITETT_AGAK.has(k), m);
    }
  }
}

/** Measures one document's blocks. Paths read `<block id>.<prop>[<i>]…`. */
export function tombKulcsMeres(doc: { blocks: readonly Blokk[] }): TombKulcsMeres {
  const m: TombKulcsMeres = { hibak: [], tombSzam: 0, kulcsSzam: 0 };
  for (const b of doc.blocks) bejar(b.props, b.id, false, m);
  return m;
}

/** The editor-facing refusal for publishing, or `null` when every array item is keyed once. */
export function tombKulcsHibaUzenet(doc: { blocks: readonly Blokk[] }, page: string, locale: string, lang: CopyLang = 'hu'): string | null {
  const t = (key: string, vars: Record<string, string | number> = {}) => resolveCopy(`studio.arrayKeys.${key}`, vars, lang);
  const { hibak } = tombKulcsMeres(doc);
  if (hibak.length === 0) return null;
  const sorok = hibak
    .slice(0, 6)
    .map((h) => (h.fajta === 'hianyzik' ? t('missingKey', { ut: h.ut, field: KEY_FIELD }) : t('duplicateKey', { ut: h.ut, kulcs: h.kulcs ?? '' })));
  const tobb = hibak.length > 6 ? t('andMore', { n: hibak.length - 6 }) : '';
  return (
    `${t('header', { page, locale })}\n` +
    `${sorok.join('\n')}${tobb}\n` +
    t('footer', { field: KEY_FIELD })
  );
}
