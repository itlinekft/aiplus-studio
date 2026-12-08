/**
 * Loaded into the site's own server behind the design preview (`preview.mjs serve` starts `next start` with
 * `--require` of this file; selfhost-design-recipe 10.4). That server is a loopback listener like the proxy in front of
 * it and serves the same pages, the run's unpublished drafts among them. It answers only a request that names it as
 * `localhost:<port>` or `127.0.0.1:<port>`: a page in the person's browser that reaches the port under another name
 * (DNS rebinding) gets 421 and nothing of the site. The proxy always asks under `localhost:<port>`.
 *
 * CommonJS on purpose: `--require` runs before the server's own code in every Node version the site supports.
 */
const http = require('node:http');

const emit = http.Server.prototype.emit;

function namesThisServer(server, req) {
  const port = req.socket?.localPort ?? server.address()?.port;
  const host = String(req.headers?.host ?? '').toLowerCase();
  return Number.isInteger(port) && (host === `localhost:${port}` || host === `127.0.0.1:${port}`);
}

http.Server.prototype.emit = function guarded(event, req, second, ...rest) {
  if (event === 'request' || event === 'checkContinue' || event === 'checkExpectation') {
    if (!namesThisServer(this, req)) {
      second.writeHead(421, { 'content-type': 'text/plain', 'cache-control': 'no-store', connection: 'close' });
      second.end('wrong host');
      return true;
    }
  } else if (event === 'upgrade' || event === 'connect') {
    if (!namesThisServer(this, req)) {
      second.destroy();
      return true;
    }
  }
  return emit.call(this, event, req, second, ...rest);
};
