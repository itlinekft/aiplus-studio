'use client';

import { useEffect, useRef } from 'react';

// Progressive enhancement for `.article-figure` blocks: click the figure (or its
// zoom button) to open the SVG full size in a <dialog>. Ported verbatim from the
// inline IIFE the pandoc articles shipped — the injected body's own <script> tag
// never executes under dangerouslySetInnerHTML, so the wiring lives here.
export default function FigureZoom() {
  const modalRef = useRef<HTMLDialogElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const modal = modalRef.current;
    const content = contentRef.current;
    if (!modal || !content) return;

    const mainSvgOf = (fig: Element) => fig.querySelector(':scope > svg');

    const openFor = (fig: Element) => {
      const svg = mainSvgOf(fig);
      const cap = fig.querySelector('figcaption');
      content.innerHTML = '';
      if (svg) content.appendChild(svg.cloneNode(true));
      if (cap) {
        const c = document.createElement('div');
        c.className = 'figure-modal-caption';
        c.textContent = cap.textContent;
        content.appendChild(c);
      }
      if (typeof modal.showModal === 'function') modal.showModal();
      else modal.setAttribute('open', '');
    };

    const cleanups: Array<() => void> = [];
    document.querySelectorAll('.article-figure').forEach((fig) => {
      const btn = fig.querySelector('.figure-zoom');
      const onBtn = () => openFor(fig);
      if (btn) {
        btn.addEventListener('click', onBtn);
        cleanups.push(() => btn.removeEventListener('click', onBtn));
      }
      const svg = mainSvgOf(fig) as HTMLElement | null;
      if (svg) {
        svg.style.cursor = 'zoom-in';
        svg.addEventListener('click', onBtn);
        cleanups.push(() => svg.removeEventListener('click', onBtn));
      }
    });

    const onModalClick = (e: MouseEvent) => {
      if (e.target === modal) modal.close();
    };
    modal.addEventListener('click', onModalClick);
    cleanups.push(() => modal.removeEventListener('click', onModalClick));

    return () => cleanups.forEach((fn) => fn());
  }, []);

  return (
    <dialog id="figure-modal" className="figure-modal" aria-label="Figure zoom" ref={modalRef}>
      <button
        className="figure-modal-close"
        type="button"
        aria-label="Close"
        onClick={() => modalRef.current?.close()}
      >
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M18 6 6 18" />
          <path d="M6 6l12 12" />
        </svg>
      </button>
      <div className="figure-modal-content" ref={contentRef} />
    </dialog>
  );
}
