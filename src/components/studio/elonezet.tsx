'use client';

import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useRef, useState } from 'react';

import type { PageDocument } from '@/lib/blocks/block-model';
import type { SzerkesztoTar } from '@/lib/studio/ajto-allapot';
import { csatolReteg } from '@/lib/studio/elonezet-reteg';
import { afterIframeHydrated, type PreviewHydrationWindow } from '@/lib/studio/preview-hydration';
import { applyPreviewScale } from '@/lib/studio/preview-source';
import { rogzitVh } from './elonezet-vh';
import { ELONEZET_KERET_ATTR } from './mezo-mutat';

/**
 * AZ ELŐNÉZET — `studio-ui` 3.5, 5.1, 5.2, 5.3, 5.4 · D8.
 *
 * ══════════════════════════════════════════════════════════════════════════
 * ⚠ A VALÓDI DESKTOP-LAYOUT A KESKENY HASÁBBAN IS (3.5)
 * ══════════════════════════════════════════════════════════════════════════
 * A belső keret FIX 1280px széles, és a konténer saját szélességéhez kicsinyedik
 * (`cqw`). Panel-nézetben így nem a MOBIL layout látszik — az hamis képpel etetné a
 * szerkesztőt arról, hogyan néz ki a lap annak, aki megnyitja.
 *
 * ══════════════════════════════════════════════════════════════════════════
 * ⚠⚠ A HATÁR KIMONDVA, ÉS MÉRVE (5.1–5.3)
 * ══════════════════════════════════════════════════════════════════════════
 * Az üzeneteket az `elonezet-hatar.ts` MÉRI a mentett és az aktuális dokumentum
 * eltéréséből. Ez a komponens csak kiírja őket.
 *
 * Azért mérve és nem beírva: egy állandó felirat előbb-utóbb hazudik, és a hamis,
 * megnyugtató feliratot a szerkesztő ELHISZI — szemben a hiányzóval, amit észrevesz.
 *
 * ══════════════════════════════════════════════════════════════════════════
 * ⚠ A „MEGNYITÁS ÚJ LAPON" VALÓDI HORGONY (5.4)
 * ══════════════════════════════════════════════════════════════════════════
 * `<a target="_blank">`, NEM `window.open()`. A beágyazott böngészők — köztük a
 * Cowork böngésző-sávja — a scriptes megnyitást NAVIGÁCIÓKÉNT kezelik: a Studio helyére
 * töltenék be a lapot, és a szerkesztő mentetlen munkája a semmibe veszne.
 *
 * ══════════════════════════════════════════════════════════════════════════
 * ⚠⚠ MÉRVE ÉLŐN 2026-09-25: AZ ELŐNÉZET SOHA NEM JELENT MEG
 * ══════════════════════════════════════════════════════════════════════════
 * A keret a nyilvános lapot tölti, az pedig `X-Frame-Options: DENY`-jel ment ki — a DENY
 * a SAJÁT hosztról való keretezést is tiltja. Javítva a `next.config.ts`-ben
 * (`SAMEORIGIN` + `frame-ancestors 'self'`): más oldal továbbra sem keretezhet.
 *
 * A referencia (a referencia-implementáció `elonezet-keret.tsx`) mintájára ezen felül:
 *   • MENTÉS UTÁN ÚJRATÖLT — a szerkesztő `ELONEZET_FRISSITES` eseményt küld sikeres
 *     mentés, közzététel és visszavonás után, és a `key`-váltás újramountolja a keretet.
 *     Enélkül az előnézet a régi állapotot mutatta volna, kézi frissítésig;
 *   • a keret a lap VALÓDI magasságára nyúlik (same-origin `scrollHeight` +
 *     `ResizeObserver`), nincs belső görgetősáv és nincs 900 px-es levágás.
 */

/**
 * A szerkesztő EZT küldi sikeres írás után. ⚠ Esemény, nem prop: a keret és a művelet-sáv
 * testvérek, és egy prop-lánc a szerkesztő minden renderelésénél újrarajzolná a keretet.
 */
export const ELONEZET_FRISSITES = 'studio:lap-mentve';


/** Az előnézet ASZTALI szélessége. A keskeny hasáb ezt kicsinyítve mutatja. */
const DESKTOP_SZELESSEG = 1280;
/** A mérés előtti kezdőmagasság — a betöltés után a lap valódi magassága váltja. */
const KEZDO_MAGASSAG = 900;

export type ElonezetProps = {
  url: string;
  /** A MÉRT határ-mondatok. Az első mindig azt mondja meg, mit mutat. */
  uzenetek: readonly string[];
  /**
   * Agent-nézet (`studio-preview-editing` D4): a fejléc a felső sávé, a keretben a nyilvános
   * lap `header`/`footer`-e rejtve — a previewben zaj, és a szélességet viszik (referencia).
   */
  agent?: boolean;
  /**
   * A szerkesztő-réteg (`studio-preview-editing` D1): a tár, amibe az előnézetből írunk, és a
   * MENTETT lap, amit a keret mutat. Nélküle az előnézet csak néz.
   */
  tar?: SzerkesztoTar;
  mentett?: PageDocument;
};

export default function Elonezet({ url, uzenetek, agent = false, tar, mentett }: ElonezetProps) {
  const t = useTranslations();
  const [frissites, setFrissites] = useState(0);
  const [magassag, setMagassag] = useState(KEZDO_MAGASSAG);
  const [hasab, setHasab] = useState(0);
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const hasabRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const ujra = () => setFrissites((n) => n + 1);
    window.addEventListener(ELONEZET_FRISSITES, ujra);
    return () => window.removeEventListener(ELONEZET_FRISSITES, ujra);
  }, []);

  /* A hasáb tényleges szélessége — ebből a kicsinyítés és a külső magasság. */
  useEffect(() => {
    const el = hasabRef.current;
    if (el === null) return;
    const figyelo = new ResizeObserver(([b]) => setHasab(b?.contentRect.width ?? 0));
    figyelo.observe(el);
    return () => figyelo.disconnect();
  }, []);

  /* ⚠ Same-origin mérés — a keret ugyanarról a hosztról tölt, ezért olvasható. */
  const lapFigyelo = useRef<ResizeObserver | null>(null);
  const reteg = useRef<(() => void) | null>(null);
  const waitCancel = useRef<(() => void) | null>(null);
  /** The frame's scale as `mer` reads it, and the frame document that already carries it (see the effect below). */
  const scaleRef = useRef(1);
  const scaledDoc = useRef<Document | null>(null);
  const mer = useCallback(() => {
    lapFigyelo.current?.disconnect();
    reteg.current?.();
    reteg.current = null;
    const doc = iframeRef.current?.contentDocument;
    if (agent && doc?.head) {
      let agentStyle = doc.head.querySelector<HTMLStyleElement>('style[data-studio-agent]');
      if (!agentStyle) {
        agentStyle = doc.createElement('style');
        agentStyle.setAttribute('data-studio-agent', '');
        agentStyle.textContent =
          'body > header, body > footer, header[role="banner"], footer[role="contentinfo"] { display: none !important; }';
        doc.head.append(agentStyle);
      }
    }
    // Before the measurement too: the source bar sizes its text from the frame's scale, and its height is part of the page's.
    if (doc) {
      applyPreviewScale(doc, scaleRef.current);
      scaledDoc.current = doc;
    }
    // ⚠ MÉRÉS ELŐTT: a keretben a `vh` a keret magassága — rögzítés nélkül a mért magasság
    // a saját `vh`-ját növeli, és a hős negyvenezer pixelre nyílik (`elonezet-vh.ts`).
    if (doc?.documentElement) rogzitVh(doc);
    const m = doc?.documentElement?.scrollHeight;
    if (m !== undefined && m > 0) setMagassag(m);
    // A lap belső magasság-változása (kép, lenyitott GYIK) is kövesse.
    if (doc?.body) {
      lapFigyelo.current = new ResizeObserver(() => {
        const uj = doc.documentElement.scrollHeight;
        if (uj > 0) setMagassag(uj);
      });
      lapFigyelo.current.observe(doc.body);
    }
    // ⚠ Minden betöltéskor ÚJRA: az újratöltött keret új dokumentum, a régi réteg vele veszett.
    if (doc?.body && tar !== undefined && mentett !== undefined) reteg.current = csatolReteg(doc, tar, mentett);
  }, [agent, tar, mentett]);

  /*
   * `BH-16`: Defer attaching the preview layer and CSS overrides until after the iframe's React tree
   * finishes hydrating so SSR markup and initial client DOM match with zero hydration errors.
   */
  const scheduleMer = useCallback(() => {
    waitCancel.current?.();
    waitCancel.current = null;
    const win = iframeRef.current?.contentWindow as PreviewHydrationWindow | null | undefined;
    waitCancel.current = afterIframeHydrated(win, mer);
  }, [mer]);

  useEffect(
    () => () => {
      waitCancel.current?.();
      lapFigyelo.current?.disconnect();
      reteg.current?.();
    },
    [],
  );

  /*
   * ⚠ A keret a HIDRATÁLÁS ELŐTT is betöltődhet, és akkor az `onLoad` még nincs rákötve —
   * a mérés sosem futna, a keret 900 px-en ragadna (mérve, REQ-STUDIO-010). Ezért a
   * mountoláskor (és minden újratöltés-kulcsnál) megnézzük, kész-e már a dokumentum.
   */
  useEffect(() => {
    const doc = iframeRef.current?.contentDocument;
    if (doc?.readyState === 'complete' && doc.body !== null && doc.location.href !== 'about:blank') scheduleMer();
  }, [frissites, scheduleMer]);

  const skala = hasab > 0 ? Math.min(1, hasab / DESKTOP_SZELESSEG) : 1;

  /*
   * The frame's scale, handed to the frame's document (`applyPreviewScale`): the source bar keeps its text 14 px on the
   * screen with it. `mer` writes it after the frame hydrated (BH-16); a later change of the pane's width is written here,
   * only into the document `mer` has already touched.
   */
  scaleRef.current = skala;
  useEffect(() => {
    const doc = iframeRef.current?.contentDocument;
    if (doc && scaledDoc.current === doc) applyPreviewScale(doc, skala);
  }, [skala]);

  return (
    <div>
      <div hidden={agent} className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="studio-heading">{t('studio.preview.heading')}</h3>
        {/* ⚠ 5.4 — VALÓDI horgony. L. a fejlécet. */}
        <a
          className="studio-button"
          data-variant="quiet"
          href={url}
          target="_blank"
          rel="noopener noreferrer"
        >
          {t('studio.preview.openInNewTab')}
        </a>
      </div>

      <ul hidden={agent} className="studio-label mb-2 space-y-0.5">
        {uzenetek.map((u) => (
          <li key={u}>{u}</li>
        ))}
      </ul>

      <div
        ref={hasabRef}
        data-frissites={frissites}
        className="overflow-hidden border border-neutral-800 bg-white"
        style={{ height: `${Math.ceil(magassag * skala)}px` }}
      >
        <iframe
          key={frissites}
          ref={iframeRef}
          title={t('studio.preview.iframeTitle')}
          {...{ [ELONEZET_KERET_ATTR]: '' }}
          src={url}
          loading="lazy"
          onLoad={scheduleMer}
          style={{
            width: `${DESKTOP_SZELESSEG}px`,
            height: `${magassag}px`,
            border: 0,
            display: 'block',
            transformOrigin: 'top left',
            transform: `scale(${skala})`,
          }}
        />
      </div>
    </div>
  );
}
