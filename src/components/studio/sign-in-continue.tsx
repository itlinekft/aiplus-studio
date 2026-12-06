'use client';

/**
 * The page a signed-in browser sees after the link route's landing hop: the message at once, and the way on, so the
 * seconds the Studio needs to render are never a blank page. `href` is the server's WHITELISTED return path.
 */
import { useEffect } from 'react';

export default function SignInContinue({ href, text, linkText }: { href: string; text: string; linkText: string }) {
  useEffect(() => {
    window.location.replace(href);
  }, [href]);
  return (
    <p role="status" className="mt-4 rounded border border-neutral-700 px-3 py-2 text-sm text-neutral-300">
      {text} <a href={href} className="underline">{linkText}</a>
    </p>
  );
}
