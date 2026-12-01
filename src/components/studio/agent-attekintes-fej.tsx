/**
 * The agent overview's site card — `studio-agent-view-light` D4.
 *
 * The first thing the person sees in the side pane: the site's name, whether visitors see it yet (the construction
 * gate), and the person-step entries. The entry links keep their data attributes: tests and the editor skills target
 * them.
 */
import { SITE_STATE_BADGE, type SiteState } from '@/lib/studio/site-state-badge';

export type AgentAttekintesFejProps = {
  nev: string;
  allapot: SiteState;
  /** The badge words and the card's accessible name, resolved in the editor's language by the page. */
  szoveg: { jelveny: string; magyarazat: string; aria: string };
  belepok: readonly { tab: string; cimke: string; href: string }[];
};

export default function AgentAttekintesFej({ nev, allapot, szoveg, belepok }: AgentAttekintesFejProps) {
  const a = SITE_STATE_BADGE[allapot];
  return (
    <section className="studio-kartya" aria-label={szoveg.aria} data-studio-oldal-kartya="">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <h2 className="text-lg font-semibold text-neutral-50">{nev}</h2>
        <span className="studio-jelveny" data-jelveny={a.kind} data-oldal-allapot={allapot}>
          {szoveg.jelveny}
        </span>
      </div>
      <p className="mt-1 text-sm text-neutral-500">{szoveg.magyarazat}</p>
      <nav className="mt-3 flex flex-wrap gap-2" data-studio-agent-belepok="1">
        {belepok.map((b) => (
          <a
            key={b.tab}
            href={b.href}
            data-studio-agent-belepo={b.tab}
            className="rounded-md border border-neutral-700 px-3 py-1.5 text-sm text-neutral-200 hover:border-neutral-500 hover:text-neutral-50"
          >
            {b.cimke}
          </a>
        ))}
      </nav>
    </section>
  );
}
