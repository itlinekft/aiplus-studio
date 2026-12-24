/**
 * The agent overview's site card — `studio-agent-view-light` D4.
 *
 * The first card under the agent tab row: the site's name and whether visitors see it yet (the construction gate). The
 * person-step entries moved into the tab row (`studio-agent-pane-layout` D2, `agent-pane-tabs.tsx`).
 */
import type { SiteLanguageLine } from '@/lib/studio/site-language-line';
import { SITE_STATE_BADGE, type SiteState } from '@/lib/studio/site-state-badge';

export type AgentAttekintesFejProps = {
  nev: string;
  allapot: SiteState;
  /** The badge words and the card's accessible name, resolved in the editor's language by the page. */
  szoveg: { jelveny: string; magyarazat: string; aria: string };
  /** `site-second-language-guided` D8: one quiet line per language that is off and has a state to say; no button. */
  languages?: readonly SiteLanguageLine[];
};

export default function AgentAttekintesFej({ nev, allapot, szoveg, languages = [] }: AgentAttekintesFejProps) {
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
      {languages.map((line) => (
        <div key={line.locale} className="mt-2 flex flex-wrap items-baseline gap-x-2 gap-y-1" data-studio-language-line={line.state}>
          <span className="studio-jelveny" data-jelveny={line.kind}>
            {line.badge}
          </span>
          <p className="text-sm text-neutral-500">{line.text}</p>
        </div>
      ))}
    </section>
  );
}
