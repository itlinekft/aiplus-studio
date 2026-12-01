/**
 * THE EXTERNAL LINK CHECK'S RESOLVED-ADDRESS GUARD.
 *
 * `tiltottHost` (`kulso.ts`) checks the URL's host as written. A public name that resolves to a private address
 * (`intranet.example.com → 10.0.0.5`, or a name that answers the cloud metadata address) passed it, and the request
 * went out from the server's network position. This module closes that:
 *
 *   · `guardedLookup` is a `dns.lookup`-shaped function: it resolves every address of the name and refuses the
 *     connection when ANY of them is private, loopback, link-local, multicast or otherwise not a public unicast
 *     address (`blockedAddress`).
 *   · `guardedFetch` is the fetch-shaped requester `kulso.ts` uses in production: one `http`/`https` request with
 *     `lookup: guardedLookup`. The socket connects to exactly the address the guard checked, so a DNS answer that
 *     changes between a check and the connection (rebinding) cannot slip through. It never reads a body: status and
 *     `location` only, as `kulso.ts` reports.
 *
 * A refused address throws `BlockedAddressError` (code `ERR_LINK_AUDIT_BLOCKED_ADDRESS`); `kulso.ts` reports it as
 * `blokkolt-host`. The error names the host, never a resolved address. An IP-literal host gets no lookup, so
 * `guardedFetch` checks it itself. ⚠ Keep `NODE_USE_ENV_PROXY` / `HTTP(S)_PROXY` unset on the deployment: with a proxy
 * the guard would check the proxy's address, not the target's (security audit, 2026-11-14).
 */
import { lookup as dnsLookup, type LookupAddress, type LookupOptions } from 'node:dns';
import { request as httpRequest, type IncomingMessage } from 'node:http';
import { request as httpsRequest } from 'node:https';
import { BlockList, isIP } from 'node:net';

const LABEL = '[link-audit.dns]';

export const BLOCKED_ADDRESS_CODE = 'ERR_LINK_AUDIT_BLOCKED_ADDRESS';

export class BlockedAddressError extends Error {
  readonly code = BLOCKED_ADDRESS_CODE;
  readonly host: string;
  constructor(host: string) {
    super(`the host resolves to a non-public address: ${host}`);
    this.host = host;
    this.name = 'BlockedAddressError';
  }
}

/** Every range a server-side request must not reach (RFC 6890 special-purpose and non-unicast space). */
const BLOCKED = (() => {
  const b = new BlockList();
  for (const [net, prefix] of [
    ['0.0.0.0', 8], // "this network"
    ['10.0.0.0', 8],
    ['100.64.0.0', 10], // CGNAT
    ['127.0.0.0', 8],
    ['169.254.0.0', 16], // link-local, the cloud metadata address
    ['172.16.0.0', 12],
    ['192.0.0.0', 24],
    ['192.0.2.0', 24], // documentation
    ['192.168.0.0', 16],
    ['198.18.0.0', 15], // benchmarking
    ['198.51.100.0', 24],
    ['203.0.113.0', 24],
    ['224.0.0.0', 4], // multicast
    ['240.0.0.0', 4], // reserved, broadcast
  ] as const) b.addSubnet(net, prefix, 'ipv4');
  for (const [net, prefix] of [
    ['::', 128], // unspecified
    ['::1', 128],
    ['2001::', 32], // Teredo: tunnels to an embedded address
    ['2002::', 16], // 6to4: embeds an IPv4 address (2002:a9fe:a9fe:: = 169.254.169.254)
    ['64:ff9b::', 96], // NAT64: reaches an IPv4 address through the gateway
    ['64:ff9b:1::', 48],
    ['100::', 64], // discard
    ['2001:db8::', 32], // documentation
    ['fc00::', 7], // unique local
    ['fe80::', 10], // link-local
    ['fec0::', 10], // site-local (deprecated)
    ['ff00::', 8], // multicast
  ] as const) b.addSubnet(net, prefix, 'ipv6');
  return b;
})();

/** An IPv6 address that carries an IPv4 one (`::ffff:a.b.c.d`, `::a.b.c.d`, or the hex forms): the IPv4 inside. */
function embeddedV4(ip: string): string | null {
  const lower = ip.toLowerCase();
  const dotted = /^(?:::ffff:(?:0:)?|::)(\d{1,3}(?:\.\d{1,3}){3})$/.exec(lower);
  if (dotted) return dotted[1]!;
  const hex = /^(?:::ffff:(?:0:)?|::)([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(lower);
  if (hex) {
    const hi = parseInt(hex[1]!, 16);
    const lo = parseInt(hex[2]!, 16);
    return `${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`;
  }
  return null;
}

/** `true` when a request must not go to this address. Anything that is not a valid IP literal is blocked too. */
export function blockedAddress(ip: string): boolean {
  const family = isIP(ip);
  if (family === 4) return BLOCKED.check(ip, 'ipv4');
  if (family === 6) {
    const v4 = embeddedV4(ip);
    if (v4 !== null) return isIP(v4) !== 4 || BLOCKED.check(v4, 'ipv4');
    return BLOCKED.check(ip, 'ipv6');
  }
  return true;
}

type Resolver = (host: string, cb: (err: NodeJS.ErrnoException | null, addresses: LookupAddress[]) => void) => void;
const systemResolver: Resolver = (host, cb) => dnsLookup(host, { all: true, verbatim: true }, cb);

type LookupCallback = (err: NodeJS.ErrnoException | null, address: string | LookupAddress[], family?: number) => void;

/**
 * A `dns.lookup` replacement for `http.request({ lookup })`: resolves all addresses, refuses if any is blocked,
 * otherwise answers in the shape the caller asked for (`all` or a single address of the asked family).
 * @param resolve test seam; production resolves through the system resolver.
 * @param blocked test seam; production uses `blockedAddress`.
 */
export function guardedLookup(resolve: Resolver = systemResolver, blocked: (ip: string) => boolean = blockedAddress) {
  return (host: string, options: LookupOptions | number | undefined, callback: LookupCallback): void => {
    const opts: LookupOptions = typeof options === 'number' ? { family: options } : (options ?? {});
    resolve(host, (err, addresses) => {
      if (err) return callback(err, opts.all ? [] : '', undefined);
      if (addresses.length === 0) {
        const e = Object.assign(new Error(`no address for ${host}`), { code: 'ENOTFOUND' }) as NodeJS.ErrnoException;
        return callback(e, opts.all ? [] : '', undefined);
      }
      if (addresses.some((a) => blocked(a.address))) {
        console.warn(`${LABEL} refused: a host resolves to a non-public address (${addresses.length} address(es) checked)`);
        return callback(new BlockedAddressError(host) as unknown as NodeJS.ErrnoException, opts.all ? [] : '', undefined);
      }
      const wanted = opts.family === 4 || opts.family === 6 ? addresses.filter((a) => a.family === opts.family) : addresses;
      if (opts.all) return callback(null, wanted);
      const first = wanted[0];
      if (!first) {
        const e = Object.assign(new Error(`no IPv${opts.family} address for ${host}`), { code: 'ENOTFOUND' }) as NodeJS.ErrnoException;
        return callback(e, '', undefined);
      }
      callback(null, first.address, first.family);
    });
  };
}

/**
 * A fetch-shaped requester for `kulso.ts`: one request, no redirect following, no body read. Only `method`,
 * `headers` and `signal` of `init` are used. The answer is a body-less `Response` with the status and `location`.
 */
export function guardedFetch(resolve: Resolver = systemResolver, blocked: (ip: string) => boolean = blockedAddress): typeof fetch {
  const lookup = guardedLookup(resolve, blocked);
  return (async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    const send = url.protocol === 'https:' ? httpsRequest : url.protocol === 'http:' ? httpRequest : null;
    if (send === null) throw new TypeError(`unsupported protocol: ${url.protocol}`);
    // An IP-literal host is connected to directly, without `lookup` (measured by the security audit): check it here.
    const bare = url.hostname.replace(/^\[|\]$/g, '');
    if (isIP(bare) !== 0 && blocked(bare)) {
      console.warn(`${LABEL} refused: an IP-literal host is a non-public address`);
      throw new BlockedAddressError(bare);
    }
    const headers: Record<string, string> = {};
    new Headers(init?.headers).forEach((v, k) => {
      headers[k] = v;
    });
    const res = await new Promise<IncomingMessage>((ok, fail) => {
      const req = send(url, { method: init?.method ?? 'GET', headers, lookup, signal: init?.signal ?? undefined }, ok);
      req.on('error', (e) => fail(init?.signal?.aborted ? (init.signal.reason ?? e) : e));
      req.end();
    });
    // The body is never read: drop it so the socket is released.
    res.resume();
    res.destroy();
    const status = res.statusCode ?? 0;
    if (status < 200 || status > 599) throw new TypeError(`unexpected status ${status}`);
    const location = res.headers.location;
    return new Response(null, { status, headers: location ? { location } : {} });
  }) as typeof fetch;
}
