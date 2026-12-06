import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { UsageError, loadAccepted, parseOptions, run, scrub, sitemapPaths } from "./visual-diff.mjs";

const page = ({ colour = "#1d4ed8", logo = true, order = false, tail = "" } = {}) => {
  const blocks = [`<h1>Title of the page</h1>`, `<div style="height:300px;background:${colour}"></div>`];
  if (order) blocks.reverse();
  return `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<body style="margin:0;font:16px sans-serif">${blocks.join("")}
<div style="height:3000px"></div>
<div style="width:140px;height:40px;background:${logo ? "#111" : "#fff"}"></div>${tail}`;
};

/** A tiny site: a sitemap that names a production host, as a preview deployment does. */
async function site(pages) {
  const server = createServer((req, res) => {
    if (req.url === "/sitemap.xml" && !pages[req.url]) {
      res.setHeader("content-type", "application/xml");
      return res.end(`<urlset>${Object.keys(pages).map((p) => `<url><loc>https://www.example.test${p}</loc></url>`).join("")}</urlset>`);
    }
    res.setHeader("content-type", "text/html");
    if (!(req.url in pages)) {
      res.statusCode = 404;
      return res.end("<!doctype html>not found");
    }
    if (pages[req.url].redirect) {
      res.writeHead(302, { location: pages[req.url].redirect });
      return res.end();
    }
    res.end(pages[req.url]);
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  return { server, origin: `http://127.0.0.1:${server.address().port}` };
}

let browserMissing = false;
const sites = {};
before(async () => {
  try {
    const { chromium } = await import("playwright");
    await (await chromium.launch()).close();
  } catch {
    browserMissing = "no Chromium for Playwright on this machine";
  }
  const same = page();
  sites.old = await site({ "/": same, "/colour": same, "/layout": same, "/logo": same, "/gone": same });
  sites.new = await site({ "/": same, "/colour": page({ colour: "#b91c1c" }), "/layout": page({ order: true }), "/logo": page({ logo: false }) });
});
after(() => {
  for (const s of Object.values(sites)) s.server.close();
});

const out = () => join(mkdtempSync(join(tmpdir(), "visual-diff-")), "report");
const options = (extra = []) => parseOptions([sites.old.origin, sites.new.origin, "--out", out(), ...extra]);
const results = (summary, width) => Object.fromEntries(summary.rows.filter((r) => r.width === width).map((r) => [r.path, r.result]));

test("the options take two bare origins and refuse anything else", () => {
  const ok = parseOptions(["https://a.test", "https://b.test/"]);
  assert.deepEqual([ok.oldOrigin, ok.newOrigin, ok.widths, ok.threshold], ["https://a.test", "https://b.test", [1440, 390], 0.02]);
  for (const argv of [["https://a.test"], ["https://a.test/x", "https://b.test"], ["https://u:p@a.test", "https://b.test"],
    ["https://a.test", "https://b.test", "--threshold", "1"], ["https://a.test", "https://b.test", "--widths", "x"]]) {
    assert.throws(() => parseOptions(argv), UsageError, argv.join(" "));
  }
});

test("an acceptance without a cap is refused and named", () => {
  const file = join(mkdtempSync(join(tmpdir(), "visual-diff-")), "a.json");
  const entry = { path: "/colour", width: 390, reason: "new colour", ok: "owner, 2030-01-01" };
  for (const maxShare of [undefined, 1, -0.1, "0.5"]) {
    writeFileSync(file, JSON.stringify({ accepted: [{ ...entry, maxShare }] }));
    assert.throws(() => loadAccepted(file), (e) => e instanceof UsageError && /\/colour @ 390.*maxShare/.test(e.message), String(maxShare));
  }
  const capped = { ...entry, maxShare: 0.5 };
  for (const band of [[100, 100], [5, 1], [-1, 5], [1.5, 9], [1], "0-9"]) {
    writeFileSync(file, JSON.stringify({ accepted: [{ ...capped, band }] }));
    assert.throws(() => loadAccepted(file), /band is/, JSON.stringify(band));
  }
  writeFileSync(file, JSON.stringify({ accepted: [{ ...capped, bands: [0, 9] }] }));
  assert.throws(() => loadAccepted(file), /unknown field: bands/);
  writeFileSync(file, JSON.stringify({ accepted: [capped, capped] }));
  assert.throws(() => loadAccepted(file), /second entry/);
  assert.throws(() => parseOptions(["https://a.test", "https://b.test", "--margin", "1"]), /--margin/);
});

test("an entry without a band covers no pixel loss, and only its own changes", async (t) => {
  if (browserMissing) return t.skip(browserMissing);
  const doc = (logo, tail) => `<!doctype html><meta charset="utf-8"><body style="margin:0;font:16px sans-serif"><div style="width:140px;height:40px;background:${logo}"></div><div style="height:2000px"></div>${tail}`;
  const scroller = '<div style="height:100vh;overflow:auto"><div style="height:3000px"></div></div>';
  const next = { "/": doc("#111", '<a href="/b">Go</a>') };
  const old = await site({ "/": doc("#111", '<a href="/a">Go</a>') });
  const fresh = await site(next);
  t.after(() => [old, fresh].forEach((s) => s.server.close()));
  const dir = mkdtempSync(join(tmpdir(), "visual-diff-"));
  const proposed = join(dir, "proposed.json");
  const go = (...extra) => run(parseOptions([old.origin, fresh.origin, "--widths", "390", "--out", out(), ...extra]), () => {});
  await assert.rejects(go("--propose-accept", join(dir, "missing", "p.json")), /does not exist/);
  await go("--propose-accept", proposed);
  const [entry] = JSON.parse(readFileSync(proposed, "utf8")).accepted;
  assert.equal("band" in entry, false);
  const accept = join(dir, "accept.json");
  const judge = async (more = {}) => {
    writeFileSync(accept, JSON.stringify({ accepted: [{ ...entry, reason: "new link", ok: "owner, 2030-01-01", ...more }] }));
    return (await go("--accept", accept)).rows[0];
  };
  assert.equal((await judge()).result, "accepted");
  assert.equal((await judge({ changes: undefined })).result, "differs");
  next["/"] = doc("#fff", '<a href="/b">Go</a>');
  const lost = await judge({ maxShare: 0.9 });
  assert.equal(lost.result, "differs");
  assert.match(lost.why, /has no band/);
  for (const tail of ['<a href="/c">Go</a>', '<a href="/b">Go</a><img alt="" src="/none.png">', `<a href="/b">Go</a>${scroller}`]) {
    next["/"] = doc("#111", tail);
    assert.equal((await judge({ maxShare: 0.9, band: [0, 100000] })).result, "differs", tail);
  }
});

test("a proposed entry passes at its cap, fails above it, and anything new on the page fails", async (t) => {
  if (browserMissing) return t.skip(browserMissing);
  const doc = (body) => `<!doctype html><meta charset="utf-8"><body style="margin:0;font:16px sans-serif">${body}`;
  const block = (colour, height = 300) => `<div style="height:${height}px;background:${colour}"></div>`;
  const logo = (colour) => block("#fff", 2000) + block(colour, 40) + "<p>Price 100</p>";
  const changed = doc(block("#f00") + logo("#111"));
  const next = { "/": changed };
  const old = await site({ "/": doc(block("#00f") + logo("#111")) });
  const fresh = await site(next);
  t.after(() => [old, fresh].forEach((s) => s.server.close()));
  const dir = mkdtempSync(join(tmpdir(), "visual-diff-"));
  const proposed = join(dir, "proposed.json");
  const go = (...extra) => run(parseOptions([old.origin, fresh.origin, "--widths", "390", "--out", out(), ...extra]), () => {});

  const first = await go("--propose-accept", proposed, "--margin", "0");
  const [entry] = JSON.parse(readFileSync(proposed, "utf8")).accepted;
  assert.equal("ok" in entry, false);
  assert.equal(entry.reason, "");
  assert.ok(entry.maxShare >= first.rows[0].ratio && entry.maxShare - first.rows[0].ratio < 0.0002);
  assert.deepEqual(entry.band, first.rows[0].band);
  assert.throws(() => loadAccepted(proposed), /reason and ok/);
  await assert.rejects(go("--propose-accept", proposed), /exists/);

  const accept = join(dir, "accept.json");
  const judge = async (more = {}) => {
    writeFileSync(accept, JSON.stringify({ accepted: [{ ...entry, reason: "new colour", ok: "owner, 2030-01-01", ...more }] }));
    return (await go("--accept", accept)).rows[0];
  };
  assert.equal((await judge()).result, "accepted");
  assert.equal((await judge({ maxShare: first.rows[0].ratio })).result, "accepted");
  const above = await judge({ maxShare: first.rows[0].ratio - 0.001 });
  assert.equal(above.result, "differs");
  assert.match(above.why, /over the cap/);

  // A small loss far below the accepted change stays inside a generous share; the band catches it.
  next["/"] = doc(block("#f00") + logo("#fff"));
  const lostLogo = await judge({ maxShare: 0.9 });
  assert.equal(lostLogo.result, "differs");
  assert.match(lostLogo.why, /outside the accepted band/);

  // A changed digit is a few pixels: neither cap need see it, the fingerprint does.
  next["/"] = changed.replace("Price 100", "Price 900");
  const price = await judge({ maxShare: 0.9, band: [0, 100000] });
  assert.equal(price.result, "differs");
  assert.match(price.why, /not the set the entry accepts/);
});

test("an acceptance without a reason or an OK is refused", () => {
  const file = join(mkdtempSync(join(tmpdir(), "visual-diff-")), "a.json");
  writeFileSync(file, JSON.stringify({ accepted: [{ path: "/", width: 390, reason: "new hero" }] }));
  assert.throws(() => loadAccepted(file), UsageError);
});

test("only the path of a sitemap entry is kept, and no sitemap is null", async () => {
  assert.deepEqual((await sitemapPaths(sites.new.origin)).sort(), ["/", "/colour", "/layout", "/logo"]);
  const empty = await site({});
  assert.equal(await sitemapPaths(empty.origin), null);
  empty.server.close();
});

test("same, changed colour, changed layout, lost logo and missing page", async (t) => {
  if (browserMissing) return t.skip(browserMissing);
  const opts = options();
  const summary = await run(opts, () => {});
  for (const width of [1440, 390]) {
    assert.deepEqual(results(summary, width), { "/": "match", "/colour": "differs", "/layout": "differs", "/logo": "differs", "/gone": "differs" });
  }
  assert.equal(summary.verdict, "FAIL");
  assert.match(summary.rows.find((r) => r.path === "/gone").why, /missing on the new origin/);
  // The logo is a small part of a long page: only the band measure sees it.
  assert.ok(summary.rows.find((r) => r.path === "/logo").ratio < 0.02);
  const report = readFileSync(join(opts.out, "report.html"), "utf8");
  assert.match(report, /href="file:\/\/[^"]+-diff\.png" target="_blank" rel="noopener"/);
  assert.equal(JSON.parse(readFileSync(join(opts.out, "summary.json"), "utf8")).verdict, "FAIL");
});

test("accepted differences pass, and the report says who accepted them", async (t) => {
  if (browserMissing) return t.skip(browserMissing);
  const dir = mkdtempSync(join(tmpdir(), "visual-diff-"));
  const accept = join(dir, "accepted.json");
  const proposed = join(dir, "proposed.json");
  await run(options(["--propose-accept", proposed]), () => {});
  const entries = JSON.parse(readFileSync(proposed, "utf8")).accepted.map((e) => ({ ...e, reason: "intended", ok: "owner, 2030-01-01" }));
  assert.equal(entries.length, 8);
  // An acceptance of how a page looks never covers its 404.
  writeFileSync(accept, JSON.stringify({ accepted: entries.map(({ status, ...e }) => e) }));
  assert.equal((await run(options(["--accept", accept]), () => {})).verdict, "FAIL");
  writeFileSync(accept, JSON.stringify({ accepted: entries }));
  const summary = await run(options(["--accept", accept]), () => {});
  assert.equal(summary.verdict, "PASS");
  assert.equal(summary.counts.accepted, 8);
  assert.equal((await run(options(["--accept", accept, "--widths", "390"]), () => {})).verdict, "PARTIAL");
});

test("a consent bar is clicked away on both origins", async (t) => {
  if (browserMissing) return t.skip(browserMissing);
  const bar = (colour) => page({ tail: `<button id="ok" style="position:fixed;top:0;left:0;width:300px;height:200px;background:${colour}" onclick="this.remove()">ok</button>` });
  const a = await site({ "/": bar("#0a0") });
  const b = await site({ "/": bar("#a0a") });
  const base = [a.origin, b.origin];
  assert.equal((await run(parseOptions([...base, "--out", out()]), () => {})).verdict, "FAIL");
  assert.equal((await run(parseOptions([...base, "--out", out(), "--dismiss", "#ok"]), () => {})).verdict, "PASS");
  a.server.close();
  b.server.close();
});

test("an origin without a sitemap cannot be compared by sitemap", async () => {
  const empty = await site({});
  await assert.rejects(run(parseOptions([empty.origin, sites.new.origin, "--out", out()]), () => {}), /serves no sitemap/);
  empty.server.close();
});

test("what a screenshot share would hide is still a difference", async (t) => {
  if (browserMissing) return t.skip(browserMissing);
  const doc = (body, style = "") => `<!doctype html><meta charset="utf-8"><body style="margin:0;font:16px sans-serif;${style}">${body}`;
  const menu = `<nav style="display:flex;gap:40px;height:60px"><a href="/a">Services</a><a href="/b">Prices</a><a href="/c">Contact</a></nav>`;
  const block = (css) => `<div style="${css}"></div>`;
  const cases = {
    "/menu": [doc(menu + block("height:900px")), doc(block("height:60px") + block("height:900px"))],
    "/tint": [doc(block("height:600px;background:#f1f5f9")), doc(block("height:600px;background:#fff"))],
    "/dark": [doc(block("height:600px;background:#0b1f23")), doc(block("height:600px;background:#111111"))],
    "/button": [doc(block("margin:180px 0 600px 40px;width:160px;height:35px;background:#00f")), doc(block("margin:180px 0 600px 40px;width:160px;height:35px;background:#f00"))],
    "/price": [doc("<p>Price: 12 000 per month</p>"), doc("<p>Price: 12 009 per month</p>")],
    "/href": [doc('<a href="/a">Go</a>'), doc('<a href="/b">Go</a>')],
    "/inner": [doc('<div style="height:100vh;overflow:auto"><div style="height:3000px"></div></div>'), doc('<div style="height:100vh;overflow:auto"><div style="height:3000px"></div></div>')],
  };
  const a = await site(Object.fromEntries(Object.entries(cases).map(([p, c]) => [p, c[0]])));
  const asset = `<img alt="" src="${a.origin}/menu">`;
  const b = await site({ ...Object.fromEntries(Object.entries(cases).map(([p, c]) => [p, c[1]])), "/": doc(asset) });
  const summary = await run(parseOptions([a.origin, b.origin, "--out", out()]), () => {});
  for (const path of Object.keys(cases)) {
    assert.equal(results(summary, 1440)[path], "differs", path);
  }
  assert.match(summary.rows.find((r) => r.path === "/").why, /still loads from the old origin/);
  a.server.close();
  b.server.close();
});

test("a redirect on the new origin and a script that leaves it fail", async (t) => {
  if (browserMissing) return t.skip(browserMissing);
  const a = await site({ "/": page(), "/about": page(), "/jump": page() });
  const b = await site({ "/": page(), "/about": { redirect: "/" }, "/jump": page({ tail: `<script>setTimeout(()=>location.replace("${a.origin}/jump"),200)</script>` }) });
  const summary = await run(parseOptions([a.origin, b.origin, "--out", out()]), () => {});
  assert.match(summary.rows.find((r) => r.path === "/about").why, /redirected/);
  assert.notEqual(results(summary, 1440)["/jump"], "match");
  a.server.close();
  b.server.close();
});

test("a sitemap part that yields nothing is not dropped", async () => {
  const broken = await site({ "/sitemap.xml": "<html>not a sitemap</html>" });
  await assert.rejects(sitemapPaths(broken.origin), /not a readable sitemap/);
  broken.server.close();
});

test("the bypass secret never reaches an error", async (t) => {
  process.env.VISUAL_DIFF_NEW_BYPASS = "canary-secret-value";
  t.after(() => delete process.env.VISUAL_DIFF_NEW_BYPASS);
  assert.equal(scrub("x-vercel-protection-bypass: canary-secret-value"), "x-vercel-protection-bypass: [secret]");
  assert.throws(() => parseOptions(["https://a.test", "http://b.test"]), /must be https/);
  if (browserMissing) return t.skip(browserMissing);
  // Port 1 refuses: the browser's own request with the secret header fails.
  const list = join(mkdtempSync(join(tmpdir(), "visual-diff-")), "paths");
  writeFileSync(list, "/\n");
  await assert.rejects(run(parseOptions([sites.old.origin, "http://127.0.0.1:1", "--paths", list, "--out", out()]), () => {}), (error) => {
    assert.doesNotMatch(String(error.message) + String(error.stack), /canary-secret-value/);
    return true;
  });
});

test("an image that does not load on either side is not a match", async (t) => {
  if (browserMissing) return t.skip(browserMissing);
  const broken = '<!doctype html><meta charset="utf-8"><img alt="" loading="lazy" src="/nothing.png" style="width:200px;height:100px">';
  const a = await site({ "/": broken });
  const b = await site({ "/": broken });
  const summary = await run(parseOptions([a.origin, b.origin, "--out", out()]), () => {});
  assert.match(summary.rows[0].why, /did not load/);
  assert.equal(summary.verdict, "FAIL");
  a.server.close();
  b.server.close();
});

test("an SVG link and a self-absolute link do not break or fail identical pages", async (t) => {
  if (browserMissing) return t.skip(browserMissing);
  const pages = {};
  const [old, fresh] = [await site(pages), await site(pages)];
  pages["/"] = `<!doctype html><meta charset="utf-8"><a href="${old.origin}/a">Home</a><svg width="40" height="40"><a href="/b"><rect width="40" height="40"/></a></svg>`;
  const summary = await run(parseOptions([old.origin, fresh.origin, "--out", out()]), () => {});
  assert.equal(summary.verdict, "PASS");
  old.server.close();
  fresh.server.close();
});
