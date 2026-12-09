/**
 * The values of `studio.deleteDialog.planFailed`. The server's error is often a whole sentence already, and the template
 * used to add its own full stop after it („…új lapot..”), so the stop is added here, only where one is missing.
 */
export function planFailedVars(error: string, action: string): { error: string; action: string } {
  const text = error.trim();
  return { error: /[.!?…]$/.test(text) ? text : `${text}.`, action };
}
