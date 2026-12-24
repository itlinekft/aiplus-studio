/**
 * A server action's answer, or `null` when the request itself failed (connection lost, server restarted). Uncaught, the
 * rejection replaces the whole Studio with the error page and the typed text is gone. `null` does not say whether the
 * server wrote anything: only that no answer came.
 */
export async function answered<T>(request: Promise<T>): Promise<T | null> {
  try {
    return await request;
  } catch (err) {
    console.warn(`[studio] a request got no answer: ${err instanceof Error ? err.name : 'unknown'}`);
    return null;
  }
}
