/**
 * The agent view's tab row — `studio-agent-pane-layout` D1, D2.
 *
 * Links, not an ARIA tablist: each entry is its own server render with its own URL. The current one carries
 * `aria-current="page"`. Every entry keeps `data-studio-agent-belepo` (tests and the editor skills target it). The frame
 * (`studio-keret.tsx`) places the row above the screen, inside a wrapper hidden outside the agent view.
 */
import type { AgentPaneId } from '@/lib/studio/studio-tab';

export type AgentPaneTabsProps = {
  entries: readonly { id: AgentPaneId; label: string; href: string }[];
  current: AgentPaneId;
  /** The row's accessible name, resolved in the editor's language by the page. */
  label: string;
};

export default function AgentPaneTabs({ entries, current, label }: AgentPaneTabsProps) {
  return (
    <nav aria-label={label} className="mb-3 flex flex-wrap gap-1" data-studio-agent-belepok="1">
      {entries.map((e) => (
        <a
          key={e.id}
          href={e.href}
          className="studio-pane-tab"
          data-studio-agent-belepo={e.id}
          aria-current={e.id === current ? 'page' : undefined}
        >
          {e.label}
        </a>
      ))}
    </nav>
  );
}
