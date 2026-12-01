/**
 * THE ANNOUNCEMENT BAR — `design-import-complete` 2.5, design D3. It renders only from the published site frame; a
 * tenant without one has no bar.
 *
 * The header is `fixed`, and every page offsets its content for the nav row alone (`pt-16`, `pt-24`). So the bar is
 * rendered twice: once inside the fixed header, where it is seen, and once as an invisible copy in the page flow
 * (`hely`), which pushes the page down by exactly the bar's height. Same text, same classes, same width, so the two
 * wrap alike at every viewport, with no script and no measured height.
 *
 * No hooks and no server imports: the client header renders it, and the server resolves the link's `href` first.
 */
export type SavbarAdat = { readonly szoveg: string; readonly link?: { readonly cimke: string; readonly href: string } };

export default function Savbar({ savbar, hely = false, className = '' }: { savbar: SavbarAdat; hely?: boolean; className?: string }) {
  return (
    <div
      className={`border-b border-border bg-bg-secondary px-4 sm:px-6 lg:px-8 text-sm text-text-primary ${hely ? 'invisible' : ''} ${className}`}
      aria-hidden={hely || undefined}
      data-savbar={hely ? 'hely' : 'lathato'}
    >
      <p className="max-w-6xl mx-auto py-2 text-center leading-snug">
        {savbar.szoveg}
        {savbar.link ? (
          <>
            {' '}
            <a href={savbar.link.href} tabIndex={hely ? -1 : undefined} className="font-semibold underline underline-offset-2 hover:text-accent">
              {savbar.link.cimke}
            </a>
          </>
        ) : null}
      </p>
    </div>
  );
}
