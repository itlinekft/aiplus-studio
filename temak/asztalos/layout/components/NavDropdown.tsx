'use client';

import { useCallback, useEffect, useId, useRef, useState } from 'react';

export interface NavDropdownItem {
  href: string;
  label: string;
  /** Marks the item the current page belongs to. */
  active?: boolean;
}

// One dropdown, used by every menu in the header.
//
// It exists because the behaviour is genuinely fiddly and was already got wrong
// once by hand: the first Solutions menu was CSS-only (group-hover plus
// group-focus-within), which is fine for a trigger that is a real link but a
// dead end for one that is not. Touch has no hover, and iOS Safari does not
// focus a <button> on tap, so neither rule ever fired and the menu could not be
// opened on a phone at all. Copying that logic into a second and third menu
// would have copied the bug with it.
//
// So: `click` drives an explicit open state, because click is the one event
// that lands on a button in every engine. Hover still opens it for pointer
// users, but only for a mouse-like pointer, so a touch device cannot get stuck
// in a phantom hover state.
//
// There is deliberately NO `group-focus-within` rule. Focus stays on the
// trigger after Escape, so such a rule re-opened the panel the instant state
// closed it — measured: aria-expanded went false while the panel stayed on
// screen. Keyboard access does not need it, since Enter and Space fire `click`.
//
// ── THREE THINGS THIS FILE DELIBERATELY DOES NOT DO (2026-08-27) ────────────
//
// 1. NO `role="menu"` / `role="menuitem"`. The first edition carried both, and
//    that is a promise the component cannot keep: the ARIA menu pattern owes
//    the reader arrow-key navigation, a roving tabindex and Home/End. Without
//    them a screen reader announces a menu widget that then behaves like a
//    plain list of links — worse than no role at all. These ARE plain links to
//    other pages, so the WAI-ARIA Authoring Practices say site navigation
//    should not use the menu pattern in the first place. Removing the roles
//    fixes the whole class at once; a nav landmark plus real <a> elements is
//    what a reader actually wants here.
//
// 2. NO CSS-ONLY HOVER. The panel used to open through
//    `[@media(hover:hover)]:group-hover:block` while React state stayed false —
//    so the panel was visibly open while `aria-expanded` said closed, and its
//    links were tabbable from a state the accessibility tree denied. Hover now
//    goes through the same `open` state as everything else: one source of
//    truth, and the ARIA state can no longer drift from the pixels.
//
// 3. ESCAPE RETURNS FOCUS. Closing used to leave focus wherever it was; if it
//    sat on a panel link, the link vanished under it and focus fell to <body>,
//    sending the next Tab back to the top of the document. Escape now puts
//    focus back on the trigger, which is where the reader was before opening.
//
// ── AZ EGÉR-KATTINTÁS ATMENET, 2026-09-04 (tulajdonosi döntés) ───────────────
//
// A katalógus-főoldalakra kattintani akarnak, nem nyitogatni: EGÉRREL a trigger
// kattintása a kategória lapjára MEgy (a dropdown első tétele), a panelt ezentúl
// a HOVER nyitja. A toggle állapota viszont megmarad két bemenetre, mert nélküle
// a panel számukra elérhetetlen lenne:
//   · ÉINTÉS — lg fölötti touch eszközön nincs hover; a tap-toggle volt az első
//     javítás, ami a telefont egyáltalán működőképessé tette. A `click` event
//     PointerEvent, és a `pointerType` megmondja, melyik világban vagyunk: egér
//     → navigáció, minden más (touch, billentyű-Enter → üres pointerType, nem
//     PointerEvent engineknél) → toggle, mint eddig.
//   · BILLENTYŰ — Enter/Space toggle marad: a panel így pointer nélkül is
//     kinyílik, és a Hover-kommentben leírt focus-szabályok érintetlenek.
export default function NavDropdown({
  label,
  href,
  items,
  triggerClassName,
  itemClassName,
  activeItemClassName,
}: {
  label: string;
  /** A kategória saját lapja — az egér-kattintás ide megy, a panel első tétele. */
  href: string;
  items: NavDropdownItem[];
  /** Already carries the active/inactive styling — the caller knows the route. */
  triggerClassName: string;
  itemClassName: string;
  activeItemClassName: string;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelId = useId();

  /** Close and put focus back where the reader left it. */
  const closeToTrigger = useCallback(() => {
    setOpen(false);
    triggerRef.current?.focus();
  }, []);

  useEffect(() => {
    if (!open) return;

    // `pointerdown` rather than `click` so the panel is gone before the tap
    // lands on whatever sits underneath it.
    const onPointerDown = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      // Only pull focus back if it is actually inside this dropdown — an
      // Escape aimed at something else must not steal it.
      if (ref.current?.contains(document.activeElement)) closeToTrigger();
      else setOpen(false);
    };

    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open, closeToTrigger]);

  // Hover only for a mouse-like pointer. A touch tap also emits pointerenter,
  // and acting on it would open the panel under the finger and then leave it
  // stuck open, because no pointerleave ever follows a tap.
  const hoverOpen = (e: React.PointerEvent) => {
    if (e.pointerType === 'mouse') setOpen(true);
  };
  const hoverClose = (e: React.PointerEvent) => {
    if (e.pointerType === 'mouse') setOpen(false);
  };

  return (
    <div
      className="relative"
      ref={ref}
      onPointerEnter={hoverOpen}
      onPointerLeave={hoverClose}
    >
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="true"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={(e) => {
          // Egér-kattintás = átmegyünk a kategória lapjára (teljes újrabetöltés,
          // mint minden link itt — l. a Header fejlécét). Billentyű és érintés
          // toggle: a `pointerType` a kattintást kiváltó mutatót mondja meg.
          const pointerType = (e.nativeEvent as PointerEvent).pointerType;
          if (pointerType === 'mouse') {
            window.location.assign(href);
            return;
          }
          setOpen((o) => !o);
        }}
        className={`${triggerClassName} inline-flex items-center gap-1 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent rounded-sm`}
      >
        {label}
        <svg
          width="10"
          height="10"
          viewBox="0 0 10 10"
          fill="currentColor"
          aria-hidden="true"
          className={`transition-transform ${open ? 'rotate-180' : ''}`}
        >
          <path d="M2 4l3 3 3-3z" />
        </svg>
      </button>

      {/* The panel stays in the DOM so `aria-controls` always resolves; `hidden`
          keeps it out of the tab order and out of the accessibility tree. */}
      <div id={panelId} className={`absolute right-0 top-full pt-2 ${open ? 'block' : 'hidden'}`}>
        <div className="min-w-56 bg-bg-secondary border border-border border-l-2 border-l-accent rounded-none rounded-br-lg shadow-[4px_8px_24px_rgba(0,0,0,0.45)] pt-2 pb-1.5 pr-1 pl-0">
          {items.map((item) => (
            <a
              key={item.href}
              href={item.href}
              className={`${item.active ? activeItemClassName : itemClassName} focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-accent`}
              aria-current={item.active ? 'page' : undefined}
            >
              {item.label}
            </a>
          ))}
        </div>
      </div>
    </div>
  );
}
