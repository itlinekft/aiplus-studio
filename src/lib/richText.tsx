import { Fragment } from 'react';

// A katalógus-szövegek (`messages/*.json`) `**félkövér**` jelölést használnak.
// Az Astro-verzió `set:html`-lel oldotta meg; a Next-portban ez CSAK az about
// `setMention` mezőjére került át, ezért a `text1`–`text3` a főoldalon nyersen
// mutatta a csillagokat („A cég **2004 óta** a magyar IT-piacon").
//
// Itt nincs `dangerouslySetInnerHTML`: a szöveg React-csomópontokká alakul,
// tehát a katalógusból HTML nem tud beszivárogni. Ez nem csak biztonságosabb,
// hanem szűkebb is — a jelölésből PONTOSAN a félkövér létezik, semmi más.

/** `**valami**` → <strong>. Minden más karakter szövegként marad. */
export function bold(text: string, strongClassName?: string): React.ReactNode {
  const parts = text.split(/\*\*(.+?)\*\*/g);
  // A split páros indexen sima szöveget, páratlanon a kiemelt részt adja.
  return parts.map((part, i) =>
    i % 2 === 1 ? (
      <strong key={i} className={strongClassName}>
        {part}
      </strong>
    ) : (
      <Fragment key={i}>{part}</Fragment>
    ),
  );
}
