/**
 * The agent overview's site card — `studio-agent-view-light` D4.
 *
 * The first card under the agent tab row: the site's name and whether visitors see it yet (the construction gate). The
 * person-step entries moved into the tab row (`studio-agent-pane-layout` D2, `agent-pane-tabs.tsx`).
 */
import { SITE_STATE_BADGE, type SiteState } from '@/lib/studio/site-state-badge';

export type AgentAttekintesFejProps = {
  nev: string;
  allapot: SiteState;
  /** The badge words and the card's accessible name, resolved in the editor's language by the page. */
  szoveg: { jelveny: string; magyarazat: string; aria: string };
};

export default function AgentAttekintesFej({ nev, allapot, szoveg }: AgentAttekintesFejProps) {
  const a = SITE_STATE_BADGE[allapot];
  return (
    <section className="studio-kartya" aria-label={szoveg.aria} data-studio-oldal-kartya="">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <h2 className="studio-heading text-neutral-50">{nev}</h2>
        <span className="studio-jelveny" data-jelveny={a.kind} data-oldal-allapot={allapot}>
          {szoveg.jelveny}
        </span>
      </div>
      <p className="mt-1 text-sm text-neutral-500">{szoveg.magyarazat}</p>
    </section>
  );
}
