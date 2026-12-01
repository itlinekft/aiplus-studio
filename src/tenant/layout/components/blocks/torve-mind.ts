import { Children, Fragment, cloneElement, createElement, isValidElement, type ReactNode } from 'react';

import { sorokra, vanTores } from '../../../../lib/sortores.ts';

/**
 * A MEZŐ SORTÖRÉSE MINDENHOL (2026-10-01).
 *
 * Eddig a törés OPT-IN volt: csak az a hívási hely tört, amelyik `torve(...)`-t hívott. A Studio
 * viszont MINDEN mezőben enged Shift+Enter-t — mérve 2026-10-01: a főoldal `systems/0/title`
 * mezőjébe írt U+2028 a lapon szóközként látszott, mert az `Evidence` a nyers szöveget adta át.
 * Most a `Mezo` maga töri, amit kap: a szöveget, a tömböt, és a natív elemek (`<strong>`, `<a>`)
 * meg a Fragmentek gyerekeit. Komponens-elem gyerekeibe NEM nyúl — az a komponens dolga, és egy
 * szöveget váró komponens (`LineMark`) a `<br>`-től elromolhatna.
 *
 * Idempotens: a `torve(...)` már törött kimenetében nincs több törés-karakter, tehát a második
 * menet nem változtat semmit.
 */
export function torveMind(node: ReactNode): ReactNode {
  if (typeof node === 'string') {
    if (!vanTores(node)) return node;
    return sorokra(node).map((darab, i) =>
      createElement(Fragment, { key: i }, i === 0 ? null : createElement('br'), darab),
    );
  }
  if (Array.isArray(node)) return Children.map(node, (n) => torveMind(n));
  if (isValidElement(node) && (typeof node.type === 'string' || node.type === Fragment)) {
    const props = node.props as { children?: ReactNode };
    if (props.children === undefined) return node;
    return cloneElement(node, undefined, torveMind(props.children));
  }
  return node;
}
