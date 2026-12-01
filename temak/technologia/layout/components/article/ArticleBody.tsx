import type { ReactNode } from 'react';

import type { MdNode } from '@/lib/cms/markdown';

/**
 * A CIKK-TÖRZS REACT-LEKÉPEZÉSE — `studio-native-articles` 2.5.
 *
 * ## ⚠⚠ EZ A RÉTEG SZÁNDÉKOSAN BUTA
 *
 * Nincs benne markdown-tudás: azt a `lib/cms/markdown.ts` végzi, ami `node --test` alatt
 * MÉRHETŐ (a Node type-strippingje a JSX-et nem alakítja át, tehát egy `.tsx` renderelőt
 * a `check:articles` nem tudna futtatni). Itt csak a fa → elem leképezés áll.
 *
 * ## ⚠⚠ A `dangerouslySetInnerHTML` EGYETLEN HELYEN
 *
 * Kizárólag a `html` mezős csomóponton, amit CSAK az ábra-SVG állít elő (`markdown.ts`
 * `figuraNode`). A mai út ehhez képest egy MÁSIK repóban generált TELJES HTML-TÖRZSET
 * injektál (`ArticleShell.tsx` `<main>`); a bizalmi határ tehát nem eltűnik, hanem a
 * törzsről egyetlen, repóban verziózott eszközre szűkül.
 *
 * ⚠ Hogy MÁSHOL nincs ilyen hívás, azt a `check:articles` méri — nem a figyelem.
 */
function toReact(node: MdNode, key: string): ReactNode {
  if (typeof node === 'string') return node;

  const { tag, props = {}, children = [], html } = node;
  const { className, textAlign, ...rest } = props as Record<string, string | undefined>;

  const elemProps: Record<string, unknown> = { ...rest };
  if (className !== undefined) elemProps.className = className;
  // ⚠ A táblázat-igazítás a forrás `|---:|` sorából jön, és stílusként megy ki — a
  // pandoc is így adta. Osztályt nem találunk ki hozzá.
  if (textAlign !== undefined) elemProps.style = { textAlign: textAlign as 'left' | 'right' | 'center' };

  if (html !== undefined) {
    return <Tag key={key} tag={tag} props={elemProps} html={html} />;
  }

  const Elem = tag as 'div';
  const gyerekek = children.map((c, i) => toReact(c, `${key}-${i}`));
  // A void elemek (`img`, `hr`) nem kaphatnak gyereket.
  return VOID.has(tag) ? (
    <Elem key={key} {...elemProps} />
  ) : (
    <Elem key={key} {...elemProps}>
      {gyerekek}
    </Elem>
  );
}

const VOID = new Set(['img', 'hr', 'br']);

/** ⚠ AZ EGYETLEN nyers-HTML út: a repóban álló ábra-SVG beágyazása. */
function Tag({ tag, props, html }: { tag: string; props: Record<string, unknown>; html: string }) {
  const Elem = tag as 'span';
  return <Elem {...props} dangerouslySetInnerHTML={{ __html: html }} />;
}

export default function ArticleBody({ nodes }: { nodes: readonly MdNode[] }) {
  return <>{nodes.map((n, i) => toReact(n, `n${i}`))}</>;
}
