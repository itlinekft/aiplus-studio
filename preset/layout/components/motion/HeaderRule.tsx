'use client';

import { useEffect, useRef } from 'react';

// HeaderRule — a fejléc alsó vonala mint SZIGNATÚRA, nem szegély.
//
// Tézis:  a mozgás-tézis (docs/knowledge/)  → anchors[primitive: "nav"]
//         fixed:  a menüpontok        · actor: a vonal vége
//         meets_at: az aktív menüpont alja
// Szótár: docs/knowledge/mozgaskatalogus.html    → 08 · mikrointerakciók
//
// Két réteg, ugyanazon a vonalon:
//   1. az alapvonal — betöltéskor egyszer kirajzolódik balról jobbra
//   2. a JELÖLŐ — az aktív menüpont alatt áll, és hoverre/fókuszra ODAMEGY
//
// EZ AZ EGYETLEN HELY A PROJEKTBEN, AHOL A MOZGÁSHOZ JS KELL.
// Ok: a menüpontok szélessége a szövegtől függ, azt a CSS nem tudja megmérni.
// A CSS anchor positioning megoldaná, de Safariban 2026-08-ban még nincs.
// A mérés `ResizeObserver`-rel történik — NEM fut görgetés közben, csak
// méretváltozáskor és útvonalváltáskor. Két CSS-változót állít (`--x`, `--w`),
// a mozgás onnantól `transform`, a compositoron.
//
// A jelölő szélessége `scaleX`, nem `width`: a szélesség animálása minden
// képkockán újratördeltetné a lapot (mozgaskatalogus.html · 08).

export default function HeaderRule() {
  const root = useRef<HTMLSpanElement>(null);
  const mark = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const host = root.current;
    const marker = mark.current;
    if (!host || !marker) return;

    const header = host.closest('header');
    const nav = header?.querySelector<HTMLElement>('nav');
    if (!header || !nav) return;

    // A vonal ONNAN terjed szét, ahol a rajzoló fej elfordult: a szóvédjegy
    // jobb végéről. Ezt a CSS nem tudja megmérni (a szó szélessége a betűtől
    // függ), ezért ugyanaz a mérés adja, mint a menüpontokét.
    const base = host.querySelector<HTMLElement>('.hdr-rule__base');
    const setOrigin = () => {
      const word = header.querySelector<HTMLElement>('.lm__word');
      if (!base || !word) return;
      const h = header.getBoundingClientRect();
      const w = word.getBoundingClientRect();
      base.style.setProperty('--origin', `${Math.round(w.right - h.left)}px`);
    };

    // A nav közvetlen gyermekei: sima <a>, vagy egy legördülő burka, aminek a
    // triggere belül van. Így nem kell a NavDropdown-hoz hozzányúlni.
    const items = () =>
      Array.from(nav.children)
        .map((el) =>
          el.matches('a, button') ? (el as HTMLElement) : el.querySelector<HTMLElement>('a, button'),
        )
        .filter((el): el is HTMLElement => !!el);

    // Az aktív elem az, amit a Header a `text-accent`-tel jelöl.
    const activeEl = () => items().find((el) => el.className.includes('text-accent')) ?? null;

    // A FŐOLDAL JELÖLÉSE — mérve 2026-08-27: a `--w` a főoldalon 0 volt, tehát
    // a jelölő pont azon a lapon nem létezett, ahonnan mindenki indul (a
    // header.frames kapu ezen bukott: „a jelölőnek van szélessége az aktív
    // menüponton", 20px alatt).
    //
    // Ok: a sávon SZÁNDÉKOSAN nincs „Főoldal" tétel — a logó a főoldal linkje
    // (Header.tsx, siteMap.ts: a `/` csomópontnak nincs navKey-e). Nem hiányzó
    // aktív állapot volt tehát, hanem egy menüponton KÍVÜLI aktív cél.
    //
    // Ezért a főoldalon a szóvédjegy a jelölt elem. Ugyanaz a vonal, ugyanaz a
    // mozdulat: a vég odamegy, ahová a lap tartozik. Nem „első menüpontra
    // esünk vissza" — az azt hazudná, hogy a Megoldásokon állunk.
    const wordEl = () => header.querySelector<HTMLElement>('.lm__word');
    const markTarget = () => activeEl() ?? wordEl();

    const place = (el: HTMLElement | null) => {
      if (!el) {
        marker.style.setProperty('--w', '0');
        return;
      }
      const h = header.getBoundingClientRect();
      const r = el.getBoundingClientRect();
      marker.style.setProperty('--x', `${Math.round(r.left - h.left)}px`);
      marker.style.setProperty('--w', `${Math.round(r.width)}`);
    };

    // --- MOBIL --------------------------------------------------------------
    // `lg` alatt a desktop nav `display: none`, tehát nincs mit jelölni: a
    // `getBoundingClientRect()` csupa nullát ad, és a jelölő szélessége 0 lesz.
    // A vonal ilyenkor jelölő nélkül fut végig — ez helyes alapállapot.
    //
    // A brief §3 viszont ad neki dolgot: „a mobil menü nyitásakor ugyanez a
    // vonal viszi a nyitott állapot jelét". Vagyis nem egy MÁSIK jel mutatja,
    // hogy nyitva van a menü — a meglévő vonal vége megy oda. Ugyanaz a
    // mozdulat, csak a végpontot most a nyitás adja meg, nem az egér.
    const navHidden = () => getComputedStyle(nav).display === 'none';
    const trigger = header.querySelector<HTMLElement>('[aria-controls="nav-mobile"]');
    const mobileMark = () =>
      trigger && trigger.getAttribute('aria-expanded') === 'true' ? trigger : null;

    let hovered: HTMLElement | null = null;
    const settle = () => place(navHidden() ? mobileMark() : (hovered ?? markTarget()));

    const onEnter = (e: Event) => {
      hovered = e.currentTarget as HTMLElement;
      settle();
    };
    const onLeave = () => {
      hovered = null;
      settle();
    };

    const bind = () => {
      items().forEach((el) => {
        el.addEventListener('pointerenter', onEnter);
        el.addEventListener('focus', onEnter);
        el.addEventListener('pointerleave', onLeave);
        el.addEventListener('blur', onLeave);
      });
    };
    const unbind = () => {
      items().forEach((el) => {
        el.removeEventListener('pointerenter', onEnter);
        el.removeEventListener('focus', onEnter);
        el.removeEventListener('pointerleave', onLeave);
        el.removeEventListener('blur', onLeave);
      });
    };

    bind();
    settle();
    setOrigin();

    // Csak méretváltozásra mérünk újra — sosem görgetésre.
    const ro = new ResizeObserver(() => {
      settle();
      setOrigin();
    });
    ro.observe(nav);
    ro.observe(header);

    // Az `aria-expanded` attribútumot a React írja át nyitáskor. Ez a
    // komponens nem ismeri a Header állapotát (és nem is kellene) — az
    // akadálymentességi attribútum viszont ugyanazt az igazságot hordozza,
    // és amúgy is ott van. Egyetlen attribútumra figyelünk, nem a fára.
    const mo = trigger
      ? new MutationObserver(settle)
      : null;
    mo?.observe(trigger!, { attributes: true, attributeFilter: ['aria-expanded'] });

    return () => {
      unbind();
      ro.disconnect();
      mo?.disconnect();
    };
    // ⚠ ÜRES FÜGGŐSÉGI TÖMB, és ez javítás. Enélkül a useEffect MINDEN
    // renderre újrafutott: újrakötötte a hover/focus listenereket, és ÚJ
    // ResizeObserver + MutationObserver párost hozott létre a régiek eldobása
    // után. A Header minden mobil-menü kapcsolásra renderel, tehát ez nem
    // elméleti eset. Vizuálisan nem látszott (az addEventListener azonos
    // referenciával idempotens), de az observer-ek halmozódtak.
  }, []);

  return (
    <span className="hdr-rule" ref={root} aria-hidden>
      <span className="hdr-rule__base" />
      <span className="hdr-rule__mark" ref={mark} />
    </span>
  );
}
