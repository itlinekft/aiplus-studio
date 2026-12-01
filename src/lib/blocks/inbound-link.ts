/**
 * A BEFELÉ MUTATÓ LINK FELIRATA — `content-pages-wave2`.
 *
 * Egy lapra mutató link szövege a CÉL lapé, nem a forrásé: ugyanaz a mondat minden lapon, ami
 * oda mutat, és a cél szerkesztője írja át (a megoldás-lapok fejlécének `inboundLinkText`
 * mezője, 2026-09-23 óta — l. a `mibe-kerul` régi `page.tsx`-ét). Ez a modul EGY helyen oldja
 * fel, a cél dokumentumának fejlécéből.
 *
 * ⚠ HANGOS HIBA, nem tartalék: a felirat nélküli link üres `<a>` lenne — a régi kód épp ezt
 * adta volna egy `undefined` feliratra, csendben.
 */
import type { Locale } from '../../i18n/routing.ts';
import { readPublishedDocument } from './read.ts';

/**
 * ⚠ 2026-09-26 (`content-pages-wave3`): a kód-lapok táblája KIÜRÜLT — az utolsó bejegyzése, a
 * `szoftverfejlesztes-ai-agentekkel`, a tárba költözött, a felirata a fejlécében áll. Ha egyszer
 * egy KÓD-lapra kell befelé mutató link, a táblát vissza kell hozni, nem a dokumentumba írni.
 */
export async function inboundLinkText(href: string, locale: Locale): Promise<string> {
  const doc = await readPublishedDocument(href.replace(/^\//, ''), locale);
  const text = (doc?.header as { inboundLinkText?: unknown } | undefined)?.inboundLinkText;
  if (typeof text !== 'string' || text.trim() === '') {
    throw new Error(
      `[inbound-link] a(z) ${href} (${locale}) lapnak nincs befelé mutató felirata ` +
        `(${doc ? 'a fejlécből hiányzik az inboundLinkText' : 'nincs publikált dokumentuma'}).`,
    );
  }
  return text;
}

/** Egy dokumentum összes `inbound: true` linkjének felirata, a cél útja szerint. */
export async function inboundLabelsFor(
  blocks: readonly { props: Record<string, unknown> }[],
  locale: Locale,
): Promise<Record<string, string>> {
  const hrefs = new Set<string>();
  for (const b of blocks) {
    for (const item of (b.props.body as { kind?: string; inbound?: boolean; href?: string }[] | undefined) ?? []) {
      if (item.kind === 'link' && item.inbound && item.href) hrefs.add(item.href);
    }
  }
  const out: Record<string, string> = {};
  for (const href of hrefs) out[href] = await inboundLinkText(href, locale);
  return out;
}
