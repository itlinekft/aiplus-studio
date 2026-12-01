import { Fragment, type ReactNode } from 'react';

import { bold } from '@/lib/richText';
import { SORTORES, sorokra } from '@/lib/sortores';

import { torveMind } from './torve-mind';

/**
 * A MEZŐ-HORGONY — a renderelt szöveg és a props-útja közti kötés (`studio-preview-editing` D2).
 *
 * ⚠ A HORGONY MINDIG RENDERELŐDIK. A megoldás-lapok statikusak (SSG); egy csak-Studio feltétel
 * dinamikussá tenné őket. Az adat-attribútum a látogatónál viselkedést nem változtat. A Studio
 * szerkesztő-rétege ezekre az elemekre csatlakozik az azonos originű előnézet-kereten át (D1).
 *
 * ⚠ A BLOKK-ID A HORGONYON ÁLL, nem egy burkolón: a szakasz-szerkezetben több blokk osztozik egy
 * `PageSection`-ön, a cím pedig a szakaszé. A kattintott elem így ÖNMAGÁBAN elég.
 *
 * ⚠ Az `ut` a DOKUMENTUM props-útja (`items/0/q`), nem a `lift*` utáni alaké — a tár ezen ír.
 */
export function Mezo({
  b,
  ut,
  children,
}: {
  /** A blokk azonosítója. `undefined` = nincs horgony (pl. a hívó nem blokkból renderel). */
  b: string | undefined;
  ut: string;
  children: ReactNode;
}) {
  // A törés itt történik, nem a hívónál: bármelyik mezőbe írt Shift+Enter (U+2028), LF vagy
  // CRLF `<br>` lesz (l. `torve-mind.ts`).
  if (b === undefined) return <>{torveMind(children)}</>;
  return (
    <span data-blokk-id={b} data-mezo-ut={ut}>
      {torveMind(children)}
    </span>
  );
}

/**
 * A KÉNYSZERÍTETT SORTÖRÉS — a szöveg a törések mentén (`@/lib/sortores`), a darabok a kapott
 * formázóval, közöttük `<br />`.
 */
export { SORTORES };

export function torve(text: string, formaz: (s: string) => ReactNode = (s) => s): ReactNode {
  const sorok = sorokra(text);
  if (sorok.length === 1) return formaz(text);
  return sorok.map((darab, i) => (
    <Fragment key={i}>
      {i === 0 ? null : <br />}
      {formaz(darab)}
    </Fragment>
  ));
}

/** `**…**` és sortörés együtt — a próza-mezők szokásos renderje. */
export function szoveg(text: string): ReactNode {
  return torve(text, (s) => bold(s));
}
