/**
 * The deploy health answer — `studio-vps-mode` D3.
 *
 * A deploy polls `/api/health` before a new build takes traffic. The answer says only whether the content store
 * resolves: no content read, no GitHub call (an outage there must not fail a deploy of unrelated code, and a probe per
 * poll would spend the quota). The body is fixed and carries no error text, path or secret (principle 8); the log line
 * carries the error's class name only.
 */
import { CONTENT_TOKEN_REJECTED, tokenRejected } from './content-store/token-state.ts';

export async function healthResponse(resolve: () => unknown): Promise<Response> {
  const headers = { 'content-type': 'application/json', 'cache-control': 'no-store' };
  try {
    resolve();
    // a content read was refused for authentication — report it with a closed code, never a message.
    if (tokenRejected()) return new Response(`{"ok":false,"code":"${CONTENT_TOKEN_REJECTED}"}`, { status: 503, headers });
    return new Response('{"ok":true}', { status: 200, headers });
  } catch (e) {
    console.error(`[health] content store did not resolve (${e instanceof Error ? e.name : 'unknown'})`);
    return new Response('{"ok":false}', { status: 503, headers });
  }
}
