'use client';

/**
 * A MENÜ-SZERKESZTŐ — `studio-menu-structure` D4, a referencia (a referencia-implementáció
 * `nav-szerkeszto.tsx`) ebben a telepítésben.
 *
 * ⚠ ELTÉRÉS A REFERENCIÁTÓL: ott egy nyelv fáját szerkeszti; itt a menü szerkezete KÖZÖS, a
 * felirat nyelvenként más. Ezért a két nyelv egy sorban áll, és minden művelet a `menu-ops`
 * tiszta függvényén fut — ugyanazon, amit a szerver oldali ellenőrzés is feltételez. Egy saját,
 * a felületen írt átrendezés a `menu-ops` szabályait (sáv-plafon, gyerekes törlés tiltása,
 * létező lap) némán megkerülné.
 *
 * ⚠ A MENTÉS EGY COMMIT mindkét nyelvre, a betöltéskori tár-fejre. Ütközésnél NEM ír felül:
 * újratöltést kér.
 */
import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useRef, useState } from 'react';

import type { ContentVersion } from '@/lib/content-store/contract';
import type { NavEntry } from '@/lib/nav/nav-model';
import {
  MenuOpError,
  firstRowValue,
  indentEntry,
  insertEntry,
  KANONIKUS,
  LOCALES,
  keyOf,
  liftChildrenAndRemove,
  moveEntry,
  navDoc,
  outdentEntry,
  removeEntry,
  renameEntry,
  rowMoveReasons,
  rowMoves,
  setAllLabel,
  type Locale,
  type NavDocs,
  type Target,
} from '@/lib/nav/menu-ops';
import { partResolver, type HasTranslator } from '@/lib/studio/torles-figyelmeztetes';

/** F29: az angol oszlop csak annak a bérlőnek, akinek van angol nyelve (a csak magyarnak nincs `nav.en.json`-ja). */
const VAN_ANGOL = LOCALES.includes('en');
import type { MentesValasz } from '@/lib/studio/lap-mentes';
import { campaignGoLive, saveMenuAndGoLive, type DraftCheckAnswer } from '@/lib/studio/menu-go-live';
import { goLiveDraftAction, lathatovaAction, mentNavAction, menuKivetelAction, menuStateAction, tarFejAction } from '@/app/[locale]/(studio)/studio/actions';
import { ELHELYEZ_KULCS, MENU_TERV_KULCS, TAB_KULCS, tervNelkuliUrl } from '@/lib/studio/studio-tab';
import type { MenuCelLap } from '@/lib/studio/menu-cel';
import {
  forgetDiscardedPlan,
  isDiscardedPlan,
  keepDiscardedPlan,
  keepSavedNote,
  menuFollow,
  menuUnsaved,
  planBanner,
  savedMenu,
  savedStatusNote,
  statusLine,
  takeSavedNote,
  type StatusNote,
} from '@/lib/studio/menu-pane-follow';
import { headWatch } from '@/lib/studio/pane-head-watch';
import { ArrowDownIcon, ArrowUpIcon, IndentIcon, OutdentIcon, RemoveIcon } from './muvelet-ikonok';

/** After a save: reload from the server, without Claude's menu plan in the link. */
function ujratoltesTervNelkul() {
  window.location.replace(tervNelkuliUrl(window.location.href));
}

/** Claude's menu plan leaves the address at once, with no reload. */
function dropPlanParam() {
  const uj = tervNelkuliUrl(window.location.href);
  // `null`, not `window.history.state`: Next's patched replaceState skips its router sync for a state carrying `__NA`
  // (next/dist/client/components/app-router.js), so the router kept the old URL and the language switch's
  // router.refresh() put the discarded `menuTerv` back (PB-4, win-test 2026-12-21). With `null` Next copies its own
  // state and moves the router to the clean URL too.
  if (uj !== window.location.href) window.history.replaceState(null, '', uj);
}

/** Élesítés után a lap szerkesztőjére vissza — a cél-paraméter nélkül, hogy a panel ne célozzon újra. */
function visszaALapra(lap: string) {
  const u = new URL(window.location.href);
  u.searchParams.delete(ELHELYEZ_KULCS);
  u.searchParams.delete(MENU_TERV_KULCS);
  u.searchParams.delete(TAB_KULCS);
  u.searchParams.set('lap', lap);
  window.location.assign(u.toString());
}

// The look comes from the Studio role classes (`agent-tema.css`); the focus ring is the shared `:focus-visible` one.
const INPUT = 'studio-field w-full';
const GOMB = 'studio-button';
/** A repeated row action: an icon in a 40 px square (`agent-tema.css`); its name is the aria-label and the title. */
const IKON_GOMB = 'studio-button studio-icon-button';

/**
 * The free space under the „Új menüpont" form, as tall as the sticky save bar (a 40 px button and its `py-3`): the bar's
 * resting place is below it, so the bar never lies over the form at the end of the scroll.
 */
const SAVE_BAR_CLEARANCE = 'pb-16';

const byOrder = (a: NavEntry, b: NavEntry) => a.order - b.order;

export default function NavSzerkeszto({
  kezdeti,
  kezdetiVerzio,
  lapok,
  ment = mentNavAction,
  celLap = null,
  elesit = (lap: string) => lathatovaAction(lap, 'hu'),
  kivetel = menuKivetelAction,
  draftCheck = goLiveDraftAction,
  sehova = [],
  javaslat = null,
  elokeszitett = null,
  planParam = null,
}: {
  kezdeti: NavDocs;
  kezdetiVerzio: ContentVersion;
  /** A felvehető lapok (a `siteMap` csomópontjai ÉS a tár lapjai), `href` → felirat. */
  lapok: readonly { href: string; cim: string }[];
  ment?: (docs: NavDocs, v: ContentVersion, javaslatbol?: boolean) => Promise<MentesValasz>;
  celLap?: MenuCelLap | null;
  elesit?: (lap: string) => Promise<MentesValasz>;
  kivetel?: (lap: string) => Promise<MentesValasz>;
  /** `golive-waits-for-draft`: refuses while the page has a draft; asked before anything is written. */
  draftCheck?: (lap: string) => Promise<DraftCheckAnswer>;
  /** design-import-complete 3.2: the section entries whose block is not on the published page; marked, left out live. */
  sehova?: readonly string[];
  /** design-import-complete 3.3: the design's menu proposal per locale, and whether it was applied already. */
  javaslat?: { readonly docs: NavDocs; readonly alkalmazva: string | null } | null;
  /**
   * `agent-view-person-steps`: Claude's menu plan from the Studio link, planned by the server with the edit_menu core.
   * The editor opens with it (unsaved) and its warning; the person saves with „Menü mentése". `hiba`: not loadable.
   */
  elokeszitett?: { readonly docs: NavDocs; readonly figyelmeztetes: string } | { readonly hiba: string } | null;
  /** The link's raw menu plan value: which plan this is, stable across server renders. */
  planParam?: string | null;
}) {
  const t = useTranslations();
  const plan = elokeszitett !== null && 'docs' in elokeszitett ? elokeszitett.docs : null;
  const [docs, setDocs] = useState<NavDocs>(plan ?? kezdeti);
  /** The stored menu the editor stands on (its docs and save anchor); moves as saves from elsewhere are followed. */
  const [stored, setStored] = useState({ docs: kezdeti, verzio: kezdetiVerzio });
  /** What the follow found, once the stored menu moved: its sentence replaces the plan's banner. */
  const [followNote, setFollowNote] = useState<'planSaved' | 'changedElsewhere' | 'changedKeptEdits' | null>(null);
  /** The link's plan (or why it cannot load) is still announced; a discard or a save ends that. */
  const [planShown, setPlanShown] = useState(elokeszitett !== null);
  const sectionRef = useRef<HTMLElement>(null);
  /** The save bar's sentence. `row`: the row a refused move or lift was started from; the refusal shows next to it too. */
  const [uzenet, setUzenet] = useState<StatusNote | null>(null);
  const [fut, setFut] = useState(false);
  /** The editor holds the proposal's menu: the save marks the proposal applied in the same commit. */
  const [javaslatbol, setJavaslatbol] = useState(false);
  const celzott = celLap !== null && !celLap.elhelyezett;
  const [uj, setUj] = useState(
    celzott ? { href: celLap.href, hu: celLap.javaslat.hu, en: celLap.javaslat.en, parent: '' } : { href: '', hu: '', en: '', parent: '' },
  );
  /** A kampány-kivétel kétlépcsős megerősítése — a sávon BELÜL, nem böngésző-párbeszéddel. */
  const [kivetelKerdes, setKivetelKerdes] = useState(false);
  /** The parent whose × asked „lift the children first?" (D7): the notice shows under its row. */
  const [liftAsk, setLiftAsk] = useState<string | null>(null);
  /**
   * The refused „Beljebb" / „Feljebb" the person tapped or focused last: only that button's reason line shows, so a
   * menu at rest carries no reason under any row. Cleared when focus leaves the row, another row is touched, or an
   * operation runs.
   */
  const [whyRow, setWhyRow] = useState<{ readonly key: string; readonly move: 'in' | 'out' } | null>(null);
  /**
   * The first-row fields' typed text, by `<entry key>|<locale>` (D8). A field controlled straight over the documents
   * would snap back while typing; the text is applied on blur or Enter and the draft dropped.
   */
  const [firstRowDraft, setFirstRowDraft] = useState<Record<string, string>>({});
  const mentetlen = menuUnsaved(docs, stored.docs);

  // the sentence of the save that reloaded this page (`keepSavedNote`)
  useEffect(() => {
    const kept = takeSavedNote(() => window.sessionStorage);
    if (kept !== null) setUzenet(kept);
  }, []);

  /** The newest stored menu read, taken over or not: the watch compares the head with it, and discard goes to it. */
  const latest = useRef({ docs: kezdeti, verzio: kezdetiVerzio });
  const now = useRef({ docs, stored: stored.docs, plan, saving: fut, fromProposal: javaslatbol });
  now.current = { docs, stored: stored.docs, plan, saving: fut, fromProposal: javaslatbol };

  const follow = useCallback((next: { docs: NavDocs; verzio: ContentVersion }) => {
    latest.current = next;
    const v = menuFollow({ shown: now.current.docs, base: now.current.stored, plan: now.current.plan, saved: next.docs });
    if (v.kind === 'keep') {
      setFollowNote(v.note);
      return;
    }
    // the design's menu taken but not saved: the save marks the proposal applied, so its anchor must not move past a
    // newer proposal nobody saw
    if (v.kind === 'same' && now.current.fromProposal) return;
    setStored(next);
    // while this editor saves, the moved menu is its own write: no sentence about somebody else's change
    if (v.kind === 'same' || now.current.saving) return;
    setDocs(next.docs);
    setJavaslatbol(false);
    setFollowNote(v.note);
  }, []);

  // a server render with a newer store (a save in another panel) is followed the same way
  useEffect(() => {
    if (kezdetiVerzio.oid !== latest.current.verzio.oid) follow({ docs: kezdeti, verzio: kezdetiVerzio });
  }, [kezdetiVerzio.oid, follow]); // eslint-disable-line react-hooks/exhaustive-deps

  // another plan link shows its banner again; a discarded one stays away, also when the pane re-opens it. Not keyed on
  // `elokeszitett`: every server render makes a new object.
  useEffect(() => {
    if (planParam === null) {
      setPlanShown(false);
      return;
    }
    const store = () => window.sessionStorage;
    if (isDiscardedPlan(store, planParam)) {
      setDocs(latest.current.docs);
      setPlanShown(false);
      dropPlanParam();
      return;
    }
    forgetDiscardedPlan(store);
    setPlanShown(elokeszitett !== null);
    if (plan !== null) setDocs(plan);
  }, [planParam]); // eslint-disable-line react-hooks/exhaustive-deps

  // a save from the chat reaches no event here: the head is watched, and only the menu is re-read
  useEffect(() => {
    const watch = headWatch({
      readHead: async () => {
        const v = await tarFejAction();
        return v.ok ? v.verzio.oid : null;
      },
      paneAnchor: () => latest.current.verzio.oid,
      follow: async (alive) => {
        if (now.current.saving) return false;
        const v = await menuStateAction();
        if (!v.ok || !alive() || now.current.saving) return false;
        follow({ docs: v.docs, verzio: v.verzio });
        return true;
      },
      visible: () => document.visibilityState !== 'hidden',
    });
    const again = () => watch.kick();
    window.addEventListener('focus', again);
    window.addEventListener('blur', again);
    document.addEventListener('visibilitychange', again);
    return () => {
      watch.stop();
      window.removeEventListener('focus', again);
      window.removeEventListener('blur', again);
      document.removeEventListener('visibilitychange', again);
    };
  }, [follow]);

  /** „Elvetés": back to the menu as it is stored NOW, read again at the press. */
  const discard = async () => {
    setFut(true);
    const v = await menuStateAction().catch(() => null);
    if (v?.ok) latest.current = { docs: v.docs, verzio: v.verzio };
    setStored(latest.current);
    setDocs(latest.current.docs);
    setJavaslatbol(false);
    setFollowNote(null);
    if (planShown && elokeszitett !== null) {
      setPlanShown(false);
      dropPlanParam();
      if (planParam !== null) keepDiscardedPlan(() => window.sessionStorage, planParam);
      setUzenet({ ok: true, copy: { key: 'studio.navEditor.planDiscarded' } });
      sectionRef.current?.focus();
    } else {
      setUzenet(null);
    }
    setFut(false);
  };
  /** A célzott lap a mentendő menüben már szerepel — a mentés ekkor élesít is. */
  const celMenuben = celzott && navDoc(docs, 'hu').entries.some((e) => e.href === celLap.href);

  /** Mentés és (ha a célzott lap bekerült) élesítés — két lépés, a hiba lépésenként kimondva. */
  const mentes = async () => {
    setFut(true);
    let saved = false;
    try {
      // `golive-waits-for-draft`: a save that also puts the page live asks about a waiting draft before it writes
      const r = await saveMenuAndGoLive(
        {
          draftCheck: () => draftCheck(celLap!.lap),
          save: async () => {
            const answer = await ment(docs, stored.verzio, javaslatbol);
            if (answer.ok) {
              saved = true;
              latest.current = savedMenu(docs, answer.verzio, stored.verzio);
              setStored(latest.current);
              setJavaslatbol(false);
              setFollowNote(null);
              setPlanShown(false);
              dropPlanParam();
            }
            return answer;
          },
          goLive: () => elesit(celLap!.lap),
        },
        celMenuben,
      );
      setFut(false);
      if (r.step === 'refused' || r.step === 'saveFailed') {
        setUzenet({ ok: false, text: r.message });
        return;
      }
      if (r.step === 'saved') {
        // TL-3 (win-test 2026-12-21): the server's success sentence is a catalogue line resolved in the language of the save,
        // so it stayed Hungarian after a switch. Keep its key (the same choice as nav-mentes.ts) and the sentence as fallback.
        const note = savedStatusNote(LOCALES.length, r.message);
        setUzenet(note);
        keepSavedNote(() => window.sessionStorage, note);
        // ⚠ Siker után a CAS-horgony és a kiindulás a SZERVERÉ — újratöltés, nem helyi hamisítás.
        // Claude's applied plan leaves the link, so the reload does not plan it a second time.
        ujratoltesTervNelkul();
        return;
      }
      if (r.step === 'liveFailed') {
        // ⚠ A menüpont MEGMARADT, a lap rejtett — a fejléc a rejtett lapot nem linkeli, tehát nincs törött pont.
        setUzenet({ ok: false, copy: { key: 'studio.navEditor.savedPublishFailed', vars: { error: r.message } } });
        return;
      }
      setUzenet({ ok: true, copy: { key: 'studio.navEditor.savedAndPublished', vars: { detail: r.message } } });
      visszaALapra(celLap!.lap);
    } catch (err) {
      // no answer came: the edits stay on the screen and the buttons come back
      console.warn(`[studio] a menu request got no answer: ${err instanceof Error ? err.name : 'unknown'}`);
      setFut(false);
      // the save may have gone through and only the go-live got no answer
      setUzenet({ ok: false, copy: saved ? { key: 'studio.navEditor.savedPublishFailed', vars: { error: t('studio.requestFailed') } } : { key: 'studio.requestFailed' } });
    }
  };

  /** „Menü nélkül élesítem (kampány-lap)" — a megerősítés után: kivétel, majd élesítés. */
  const kampany = async () => {
    if (celLap === null) return;
    setFut(true);
    try {
      const r = await campaignGoLive({
        draftCheck: () => draftCheck(celLap.lap),
        recordException: () => kivetel(celLap.lap),
        goLive: () => elesit(celLap.lap),
      });
      setFut(false);
      if (r.step === 'refused' || r.step === 'saveFailed') {
        setUzenet({ ok: false, text: r.message });
        return;
      }
      if (r.step === 'liveFailed') {
        setUzenet({ ok: false, copy: { key: 'studio.navEditor.exceptionPublishFailed', vars: { error: r.message } } });
        return;
      }
      visszaALapra(celLap.lap);
    } catch (err) {
      // no answer came: the edits stay on the screen and the buttons come back
      console.warn(`[studio] a menu request got no answer: ${err instanceof Error ? err.name : 'unknown'}`);
      setFut(false);
      setUzenet({ ok: false, copy: { key: 'studio.requestFailed' } });
    }
  };

  /**
   * A menü-művelet: siker → új állapot; szabálysértés → kimondva, az állapot marad. `rowKey` is the row a move or a
   * lift was started from: its refusal also shows next to that row, not only in the save bar.
   */
  const muvelet = (fn: (d: NavDocs) => NavDocs, rowKey?: string) => {
    setWhyRow(null);
    try {
      setDocs(fn(docs));
      setUzenet(null);
    } catch (err) {
      if (!(err instanceof MenuOpError)) throw err;
      // The refusal in the editor's UI language from its catalogue key; an older error without one shows its own text.
      const sajat = err.message.replace(/^\[menu\]\s*/, '');
      setUzenet({ ok: false, copy: err.copy, text: sajat, ...(rowKey === undefined ? {} : { row: rowKey }) });
    }
  };

  const cel = (e: NavEntry): Target => (e.href !== undefined ? { href: e.href } : { labels: { hu: e.label } });
  const en = (e: NavEntry) => (VAN_ANGOL ? navDoc(docs, 'en').entries.find((x) => keyOf(x) === keyOf(e)) : undefined);
  const gyerekek = (parent: string | undefined) => navDoc(docs, 'hu').entries.filter((e) => e.parent === parent).sort(byOrder);
  const csucsok = gyerekek(undefined);

  // ⚠ Render-FÜGGVÉNY, nem komponens: egy komponensen belül definiált komponens minden rendernél
  // új típus volna, és a felirat-mező minden leütésnél újramountolna (a fókusz elveszne).
  const sor = (e: NavEntry, testverek: NavEntry[], szint: number) => {
    const i = testverek.indexOf(e);
    const k = keyOf(e);
    // Exact target by key: a planned entry has no href, and its label may repeat.
    const exact: Target = { key: k };
    const moves = rowMoves(docs, exact);
    // A Beljebb / Feljebb that cannot act stays focusable and tappable (`aria-disabled`, not `disabled`: a disabled
    // button takes no focus, and touch has no hover). Its tap or focus shows why, as visible text under this row only.
    const reasons = rowMoveReasons(docs, exact);
    const resolveReason = partResolver(t as unknown as HasTranslator);
    const reasonOf = (c: typeof reasons.indent): string | null => (c === null ? null : (resolveReason(c.key, c.vars) ?? null));
    const outReason = moves.outdent ? null : reasonOf(reasons.outdent);
    const inReason = moves.indent ? null : reasonOf(reasons.indent);
    const outReasonId = `nav-why-out-${k}`;
    const inReasonId = `nav-why-in-${k}`;
    const showOutReason = outReason !== null && whyRow?.key === k && whyRow.move === 'out';
    const showInReason = inReason !== null && whyRow?.key === k && whyRow.move === 'in';
    const refusal = uzenet !== null && !uzenet.ok && uzenet.row === k ? statusLine(uzenet, resolveReason) : null;
    const kids = gyerekek(k);
    const names = {
      up: t('studio.navEditor.moveUp', { label: e.label }),
      down: t('studio.navEditor.moveDown', { label: e.label }),
      out: t('studio.navEditor.moveOut', { label: e.label }),
      in: t('studio.navEditor.moveIn', { label: e.label }),
      remove: t('studio.navEditor.remove', { label: e.label }),
    };
    const indent = { paddingLeft: `${szint * 1.25}rem` };
    return (
      <li key={k} data-nav-pont={k}>
        {/* The reason line goes when focus leaves this row, or when another row is touched (a tap does not always move focus). */}
        <div
          className={VAN_ANGOL ? "grid grid-cols-2 items-center gap-2 py-1 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,9rem)_auto]" : "grid grid-cols-1 items-center gap-2 py-1 sm:grid-cols-[minmax(0,1fr)_minmax(0,9rem)_auto]"}
          style={indent}
          onBlur={(ev) => {
            if (whyRow?.key === k && !ev.currentTarget.contains(ev.relatedTarget)) setWhyRow(null);
          }}
          onPointerDown={() => {
            if (whyRow !== null && whyRow.key !== k) setWhyRow(null);
          }}
        >
          <input
            aria-label={t('studio.navEditor.huLabelAria', { label: e.label })}
            className={INPUT}
            value={e.label}
            onChange={(ev) => muvelet((d) => renameEntry(d, cel(e), { hu: ev.target.value }))}
          />
          {VAN_ANGOL && (
            <input
              aria-label={t('studio.navEditor.enLabelAria', { label: e.label })}
              className={INPUT}
              value={en(e)?.label ?? ''}
              onChange={(ev) => muvelet((d) => renameEntry(d, cel(e), { en: ev.target.value }))}
            />
          )}
          <span className={VAN_ANGOL ? "col-span-2 min-w-0 font-mono text-xs text-neutral-500 sm:col-span-1" : "min-w-0 font-mono text-xs text-neutral-500"} title={e.href}>
            <span className="block truncate">{e.planned ? t('studio.navEditor.planned') : e.href}</span>
            {e.href !== undefined && sehova.includes(e.href) ? (
              <span className="block font-sans text-amber-300" data-menu-sehova={e.href} title={t('studio.navEditor.pointsNowhereTitle')}>
                {t('studio.navEditor.pointsNowhere')}
              </span>
            ) : null}
          </span>
          <span className={VAN_ANGOL ? "col-span-2 flex flex-wrap justify-end gap-1 sm:col-span-1" : "flex flex-wrap justify-end gap-1"}>
            <button type="button" className={IKON_GOMB} aria-label={names.up} title={names.up} disabled={!moves.up}
              onClick={() => muvelet((d) => moveEntry(d, exact, { position: i - 1 }))}><ArrowUpIcon /></button>
            <button type="button" className={IKON_GOMB} aria-label={names.down} title={names.down} disabled={!moves.down}
              onClick={() => muvelet((d) => moveEntry(d, exact, { position: i + 1 }))}><ArrowDownIcon /></button>
            <button type="button" className={IKON_GOMB} data-menu-feljebb aria-label={names.out} title={outReason ?? names.out} aria-disabled={moves.outdent ? undefined : true} aria-describedby={showOutReason ? outReasonId : undefined}
              onFocus={() => { if (!moves.outdent) setWhyRow({ key: k, move: 'out' }); }}
              onClick={() => (moves.outdent ? muvelet((d) => outdentEntry(d, exact), k) : setWhyRow({ key: k, move: 'out' }))}><OutdentIcon /></button>
            <button type="button" className={IKON_GOMB} data-menu-beljebb aria-label={names.in} title={inReason ?? names.in} aria-disabled={moves.indent ? undefined : true} aria-describedby={showInReason ? inReasonId : undefined}
              onFocus={() => { if (!moves.indent) setWhyRow({ key: k, move: 'in' }); }}
              onClick={() => (moves.indent ? muvelet((d) => indentEntry(d, exact), k) : setWhyRow({ key: k, move: 'in' }))}><IndentIcon /></button>
            <button type="button" className={IKON_GOMB} data-variant="danger" aria-label={names.remove} title={names.remove}
              onClick={() => (kids.length > 0 ? setLiftAsk(k) : muvelet((d) => removeEntry(d, cel(e))))}><RemoveIcon /></button>
          </span>
        </div>
        {showOutReason || showInReason ? (
          <div className="pb-1 text-xs text-neutral-400" style={indent} data-menu-why={k}>
            {showOutReason ? <p id={outReasonId}>{outReason}</p> : null}
            {showInReason ? <p id={inReasonId}>{inReason}</p> : null}
          </div>
        ) : null}
        {refusal !== null ? (
          <p className="pb-1 text-xs text-amber-300" style={indent} data-menu-refusal={k}>
            {refusal}
          </p>
        ) : null}
        {liftAsk === k && kids.length > 0 ? (
          <div data-menu-lift={k} className="mb-2 border-l-2 border-amber-500 pl-2 text-xs text-amber-200" style={indent}>
            <p>{t('studio.navEditor.liftNotice', { label: e.label, children: kids.map((c) => c.label).join(', ') })}</p>
            <p className="mt-2 flex flex-wrap items-center gap-2">
              <button
                type="button"
                className={GOMB}
                data-variant="danger"
                data-menu-lift-igen
                onClick={() => {
                  setLiftAsk(null);
                  muvelet((d) => liftChildrenAndRemove(d, exact), k);
                }}
              >
                {t('studio.navEditor.liftAndRemove')}
              </button>
              <button type="button" className={GOMB} data-variant="quiet" onClick={() => setLiftAsk(null)}>
                {t('studio.navEditor.cancel')}
              </button>
            </p>
          </div>
        ) : null}
        {kids.length > 0 ? firstRow(e, szint) : null}
        {kids.length > 0 ? (
          <ul>
            {kids.map((g, _, t) => sor(g, t, szint + 1))}
          </ul>
        ) : null}
      </li>
    );
  };

  /** Applies one first-row field's typed text (blur or Enter); a text that equals what the field shows changes nothing. */
  const applyFirstRow = (e: NavEntry, loc: Locale) => {
    const draftKey = `${keyOf(e)}|${loc}`;
    const typed = firstRowDraft[draftKey];
    if (typed === undefined) return;
    setFirstRowDraft(({ [draftKey]: _gone, ...rest }) => rest);
    if (typed === firstRowValue(docs, e, loc)) return;
    muvelet((d) => setAllLabel(d, { key: keyOf(e) }, { [loc]: typed }));
  };

  /**
   * The parent's „Első sor a lenyílóban" row: one field per site language, prefilled with `allLabel ?? label`. A language
   * with no stored `allLabel` says under its field that it follows the label; with none stored there is nothing for
   * „Automatikus szöveg" to undo.
   */
  const firstRow = (e: NavEntry, szint: number) => {
    const k = keyOf(e);
    const hasOwnText = (loc: Locale) => docs[loc]?.entries.find((x) => keyOf(x) === k)?.allLabel !== undefined;
    const field = (loc: Locale, aria: 'studio.navEditor.firstRowHuAria' | 'studio.navEditor.firstRowEnAria') => {
      const draftKey = `${k}|${loc}`;
      const followsId = hasOwnText(loc) ? undefined : `nav-follows-${loc}-${k}`;
      return (
        <span className="flex min-w-0 flex-1 basis-40 flex-col gap-1">
          <input
            aria-label={t(aria, { label: e.label })}
            aria-describedby={followsId}
            data-menu-elso-sor={loc}
            className={INPUT}
            value={firstRowDraft[draftKey] ?? firstRowValue(docs, e, loc)}
            onChange={(ev) => setFirstRowDraft({ ...firstRowDraft, [draftKey]: ev.target.value })}
            onBlur={() => applyFirstRow(e, loc)}
            onKeyDown={(ev) => {
              if (ev.key === 'Enter') {
                ev.preventDefault();
                applyFirstRow(e, loc);
              }
            }}
          />
          {followsId === undefined ? null : (
            <span id={followsId} data-menu-first-row-follows={loc} className="text-xs text-neutral-500">
              {t('studio.navEditor.firstRowFollows')}
            </span>
          )}
        </span>
      );
    };
    return (
      <div data-menu-elso-sor-sor={k} className="flex flex-wrap items-center gap-2 pb-1" style={{ paddingLeft: `${(szint + 1) * 1.25}rem` }}>
        <span className="studio-label">{t('studio.navEditor.firstRow')}</span>
        {field('hu', 'studio.navEditor.firstRowHuAria')}
        {VAN_ANGOL && field('en', 'studio.navEditor.firstRowEnAria')}
        <button
          type="button"
          className={GOMB}
          data-variant="quiet"
          data-menu-first-row-auto
          disabled={!LOCALES.some(hasOwnText)}
          onClick={() => {
            setFirstRowDraft(Object.fromEntries(Object.entries(firstRowDraft).filter(([key]) => !key.startsWith(`${k}|`))));
            muvelet((d) => setAllLabel(d, { key: k }, Object.fromEntries(LOCALES.map((l) => [l, null]))));
          }}
        >
          {t('studio.navEditor.firstRowAuto')}
        </button>
      </div>
    );
  };

  const planState = planBanner({ shown: planShown, plan, stored: stored.docs });
  const statusText = statusLine(uzenet, partResolver(t as unknown as HasTranslator));

  return (
    <section ref={sectionRef} tabIndex={-1} aria-label={t('studio.navEditor.menuAria')} className="max-w-4xl text-sm">
      <p data-menu-depth-note className="mb-3 text-xs text-neutral-400">{t('studio.navEditor.depthNote')}</p>
      {followNote !== null ? (
        <p role="status" data-menu-follow={followNote} className="mb-4 border-l-2 border-amber-500 pl-2 text-xs text-amber-200">
          {t(`studio.navEditor.${followNote}`)}
        </p>
      ) : elokeszitett === null || !planShown ? null : 'docs' in elokeszitett ? (
        planState === 'prepared' ? (
          <div data-menu-elokeszitett className="mb-4 rounded border border-emerald-600/60 bg-emerald-500/5 p-3 text-xs text-emerald-100">
            <p className="font-semibold">{t('studio.navEditor.preparedTitle')}</p>
            <pre className="mt-2 whitespace-pre-wrap font-sans">{elokeszitett.figyelmeztetes}</pre>
            <p className="mt-2">{t('studio.navEditor.preparedReview')}</p>
          </div>
        ) : planState === 'noChange' ? (
          <p role="status" data-menu-plan-state="noChange" className="mb-4 border-l-2 border-amber-500 pl-2 text-xs text-amber-200">
            {t('studio.menuPlan.noChange')}
          </p>
        ) : null
      ) : (
        <p data-menu-elokeszitett-hiba className="mb-4 border-l-2 border-amber-500 pl-2 text-xs text-amber-200">
          {elokeszitett.hiba}
        </p>
      )}
      {javaslat !== null ? (
        <div data-menu-javaslat className="mb-4 rounded border border-sky-600/60 bg-sky-500/5 p-3 text-xs text-sky-100">
          <p>
            {t('studio.navEditor.designMenu', { items: navDoc(javaslat.docs, KANONIKUS).entries.filter((e) => e.parent === undefined).map((e) => e.label).join(' · ') || t('studio.navEditor.empty') })}{' '}
            {javaslat.alkalmazva
              ? t('studio.navEditor.designMenuTaken', { date: javaslat.alkalmazva.slice(0, 10) })
              : t('studio.navEditor.designMenuPending')}
          </p>
          {javaslat.alkalmazva ? null : (
            <button
              type="button"
              className={`${GOMB} mt-2`}
              data-menu-javaslat-atvetel
              disabled={fut || javaslatbol}
              onClick={() => {
                setDocs(javaslat.docs);
                setJavaslatbol(true);
                setUzenet({ ok: true, copy: { key: 'studio.navEditor.designMenuLoaded' } });
              }}
            >
              {t('studio.navEditor.takeDesignMenu')}
            </button>
          )}
        </div>
      ) : null}
      {celLap === null ? null : celzott ? (
        <div data-menu-cel={celLap.href} className="mb-4 rounded border border-amber-500/60 bg-amber-500/5 p-3 text-xs text-amber-100">
          <p>
            {t('studio.navEditor.targetNotInMenuBefore')} <span className="font-mono">{celLap.href}</span> {t('studio.navEditor.targetNotInMenuAfter')} <strong>{t('studio.navEditor.saveAndPublish')}</strong>.
          </p>
          <p className="mt-2 flex flex-wrap items-center gap-2">
            {kivetelKerdes ? (
              <>
                <span>{t('studio.navEditor.confirmNoMenu')}</span>
                <button type="button" className={GOMB} disabled={fut} data-kampany-igen onClick={kampany}>
                  {t('studio.navEditor.yesNoMenu')}
                </button>
                <button type="button" className={GOMB} disabled={fut} onClick={() => setKivetelKerdes(false)}>
                  {t('studio.navEditor.cancel')}
                </button>
              </>
            ) : (
              <button type="button" className={GOMB} disabled={fut} data-kampany onClick={() => setKivetelKerdes(true)}>
                {t('studio.navEditor.publishWithoutMenu')}
              </button>
            )}
          </p>
        </div>
      ) : (
        <p data-menu-cel={celLap.href} className="mb-4 text-xs text-neutral-400">
          {t('studio.navEditor.targetPlacedBefore')} <span className="font-mono">{celLap.href}</span> {t('studio.navEditor.targetPlacedAfter')}
          {celLap.menupontok.length > 0 ? t('studio.navEditor.placedIn', { items: celLap.menupontok.join(', ') }) : <>{' '}{t('studio.navEditor.placedByTable')}</>}.
        </p>
      )}
      <div className={VAN_ANGOL ? "mb-3 hidden gap-2 studio-label sm:grid sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,9rem)_auto]" : "mb-3 hidden gap-2 studio-label sm:grid sm:grid-cols-[minmax(0,1fr)_minmax(0,9rem)_auto]"}>
        <span>{t('studio.navEditor.headerHu')}</span>
        {VAN_ANGOL && <span>{t('studio.navEditor.headerEn')}</span>}
        <span>{t('studio.navEditor.headerTarget')}</span>
        <span />
      </div>
      <ul className="divide-y divide-neutral-900">
        {csucsok.map((e, _, t) => sor(e, t, 0))}
      </ul>

      {/* The bottom padding is the sticky save bar's height (`SAVE_BAR_CLEARANCE`): scrolled to the end, the form stands clear above the bar. */}
      <fieldset data-menu-new-item className={`mt-6 grid gap-2 border-t border-neutral-800 pt-4 ${SAVE_BAR_CLEARANCE} sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_auto]`}>
        <legend className="studio-label mb-2">{t('studio.navEditor.newItem')}</legend>
        <select aria-label={t('studio.navEditor.newItemPageAria')} className={INPUT} value={uj.href} onChange={(ev) => setUj({ ...uj, href: ev.target.value })}>
          <option value="">{t('studio.navEditor.plannedOption')}</option>
          {lapok.map((l) => (
            <option key={l.href} value={l.href}>
              {l.cim} ({l.href})
            </option>
          ))}
        </select>
        <select aria-label={t('studio.navEditor.newItemParentAria')} className={INPUT} value={uj.parent} onChange={(ev) => setUj({ ...uj, parent: ev.target.value })}>
          <option value="">{t('studio.navEditor.topLevel')}</option>
          {navDoc(docs, 'hu').entries.map((e) => (
            <option key={keyOf(e)} value={keyOf(e)}>
              {e.label}
            </option>
          ))}
        </select>
        <input aria-label={t('studio.navEditor.newItemHuAria')} placeholder={t('studio.navEditor.placeholderHu')} className={INPUT} value={uj.hu} onChange={(ev) => setUj({ ...uj, hu: ev.target.value })} />
        {VAN_ANGOL && (
          <input aria-label={t('studio.navEditor.newItemEnAria')} placeholder={t('studio.navEditor.placeholderEn')} className={INPUT} value={uj.en} onChange={(ev) => setUj({ ...uj, en: ev.target.value })} />
        )}
        <button
          type="button"
          className={GOMB}
          disabled={uj.hu.trim() === '' || (VAN_ANGOL && uj.en.trim() === '')}
          onClick={() => {
            muvelet((d) =>
              insertEntry(
                d,
                {
                  labels: { hu: uj.hu.trim(), ...(VAN_ANGOL ? { en: uj.en.trim() } : {}) },
                  ...(uj.parent === '' ? {} : { parent: uj.parent }),
                  ...(uj.href === '' ? { planned: true as const } : { href: uj.href }),
                },
                new Set(lapok.map((l) => l.href)),
              ),
            );
            setUj({ href: '', hu: '', en: '', parent: '' });
          }}
        >
          {t('studio.navEditor.add')}
        </button>
      </fieldset>

      <div data-menu-save-bar className="sticky bottom-0 flex flex-wrap items-center gap-3 border-t border-neutral-800 bg-neutral-950/95 py-3">
        <button
          type="button"
          disabled={!mentetlen || fut}
          className="studio-button"
          data-variant="primary"
          onClick={mentes}
        >
          {celMenuben ? t('studio.navEditor.saveAndPublish') : t('studio.navEditor.saveMenu')}
        </button>
        {mentetlen ? <span className="studio-jelveny" data-jelveny="figyelem">{t('studio.navEditor.unsaved')}</span> : null}
        {mentetlen || followNote === 'changedKeptEdits' ? (
          <button type="button" className="studio-button" data-variant="quiet" disabled={fut} onClick={discard}>
            {t('studio.navEditor.discard')}
          </button>
        ) : null}
        {statusText === null ? null : (
          <p role="status" className={uzenet?.ok ? 'text-xs text-emerald-300' : 'text-xs text-amber-300'}>
            {statusText}
          </p>
        )}
      </div>
    </section>
  );
}
