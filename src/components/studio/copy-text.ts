/**
 * COPY TEXT TO THE CLIPBOARD, also in an embedded browser that refuses the async Clipboard API.
 *
 * Measured on a Windows test machine 2026-11-09: in Claude Desktop's Cowork side pane `navigator.clipboard.writeText` rejects, so the
 * Social tab's „Szöveg másolása" fell back to "copy it by hand". The fallback here is the older path: a hidden
 * textarea, selected, and `document.execCommand('copy')`, still inside the click's user activation.
 *
 * Returns `true` when one of the two paths reported success; the caller keeps its own manual fallback for `false`.
 */
export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Refused (an embedded pane, no permission): try the older path below.
  }
  try {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.top = '-1000px';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    area.setSelectionRange(0, text.length);
    const ok = document.execCommand('copy');
    document.body.removeChild(area);
    if (!ok) console.warn('[studio:copy] both clipboard paths refused');
    return ok;
  } catch (err) {
    console.warn(`[studio:copy] execCommand fallback failed: ${err instanceof Error ? err.name : 'unknown'}`);
    return false;
  }
}
