import assert from 'node:assert/strict';
import { test } from 'node:test';

import { resolveCopy } from '../copy-resolver.ts';
import { LIVE_PROBE_BODY_CAP, liveGate, liveGateSentence, liveTypes, type LiveTypesResult } from './elo-tipusok.ts';

// SELFTEST — `live-block-types` 3.1 (design D2, D4): the probe of the live build and the pure decision.
// Every request goes to a stubbed `fetch`; the address is invented.

const SITE = 'https://pelda-oldal.hu';
const A = 'tenant-size-chart';
const B = 'tenant-material-compare';

type Call = { url: string; init: RequestInit | undefined };
/** A stubbed `fetch` that answers the n-th request with the n-th step (the last step repeats) and records the calls. */
function stub(...steps: ((url: string, init?: RequestInit) => Response | Promise<Response>)[]) {
  const calls: Call[] = [];
  const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    calls.push({ url, init });
    return steps[Math.min(calls.length - 1, steps.length - 1)](url, init);
  }) as typeof fetch;
  return { calls, fetchImpl };
}
const json = (body: unknown, status = 200) => () => Response.json(body, { status });
const status = (code: number) => () => new Response('x', { status: code });
const redirect = (location: string, code = 308) => () => new Response(null, { status: code, headers: { location } });
const fails = () => {
  throw new TypeError('fetch failed');
};

test('LP-01 one request at the slashed address, uncached, redirects by hand; the asked names sorted', async () => {
  const s = stub(json({ schema: 1, present: [A] }));
  const r = await liveTypes(SITE, [B, A, B], s.fetchImpl);
  assert.deepEqual(r, { outcome: 'answered', present: [A] });
  assert.equal(s.calls.length, 1);
  assert.equal(s.calls[0].url, `${SITE}/api/block-types/?types=${B},${A}`);
  assert.equal(s.calls[0].init?.cache, 'no-store');
  assert.equal(s.calls[0].init?.redirect, 'manual');
  assert.ok(s.calls[0].init?.signal instanceof AbortSignal, 'no time limit on the request');
});

test('LP-02 a 404 is an older build: too-old, and it is not asked again', async () => {
  const s = stub(status(404));
  assert.deepEqual(await liveTypes(SITE, [A], s.fetchImpl), { outcome: 'too-old' });
  assert.equal(s.calls.length, 1);
});

test('LP-03 a 200 that is not the closed shape is too-old', async () => {
  const notTheShape: unknown[] = [
    { schema: 2, present: [A] },
    { schema: 1, present: [A], extra: true },
    { schema: 1 },
    { schema: 1, present: 'tenant-size-chart' },
    { schema: 1, present: [7] },
    [A],
    null,
  ];
  for (const body of notTheShape) {
    assert.deepEqual(await liveTypes(SITE, [A], stub(json(body)).fetchImpl), { outcome: 'too-old' }, JSON.stringify(body));
  }
  const html = stub(() => new Response('<!doctype html><title>404</title>', { status: 200 }));
  assert.deepEqual(await liveTypes(SITE, [A], html.fetchImpl), { outcome: 'too-old' });
});

test('LP-04 a name that was not asked makes the answer foreign: too-old, never a wider list', async () => {
  const s = stub(json({ schema: 1, present: [A, 'tenant-never-asked'] }));
  assert.deepEqual(await liveTypes(SITE, [A], s.fetchImpl), { outcome: 'too-old' });
});

test('LP-05 a body over the cap is not read: too-old', async () => {
  const big = JSON.stringify({ schema: 1, present: [A], pad: 'x'.repeat(LIVE_PROBE_BODY_CAP) });
  const declared = stub(() => new Response(big, { status: 200, headers: { 'content-length': String(big.length) } }));
  assert.deepEqual(await liveTypes(SITE, [A], declared.fetchImpl), { outcome: 'too-old' });
  // the same without a declared length: the stream is cut at the cap
  const streamed = stub(
    () =>
      new Response(
        new ReadableStream<Uint8Array>({
          start(c) {
            c.enqueue(new TextEncoder().encode(big));
            c.close();
          },
        }),
        { status: 200 },
      ),
  );
  assert.deepEqual(await liveTypes(SITE, [A], streamed.fetchImpl), { outcome: 'too-old' });
});

test('LP-06 no connection twice is unreachable after exactly one retry; a second attempt that answers counts', async () => {
  const down = stub(fails);
  assert.deepEqual(await liveTypes(SITE, [A], down.fetchImpl), { outcome: 'unreachable' });
  assert.equal(down.calls.length, 2);

  const flaky = stub(fails, json({ schema: 1, present: [A] }));
  assert.deepEqual(await liveTypes(SITE, [A], flaky.fetchImpl), { outcome: 'answered', present: [A] });
  assert.equal(flaky.calls.length, 2);

  const serverError = stub(status(503));
  assert.deepEqual(await liveTypes(SITE, [A], serverError.fetchImpl), { outcome: 'unreachable' });
  assert.equal(serverError.calls.length, 2);
});

test('LP-07 no answer within the time limit, twice, is unreachable', async () => {
  // a host that never answers: the request ends only when its signal aborts
  const silent = stub(
    (_url, init) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => reject(init.signal?.reason ?? new Error('aborted')));
      }),
  );
  const started = Date.now();
  assert.deepEqual(await liveTypes(SITE, [A], silent.fetchImpl, 30), { outcome: 'unreachable' });
  assert.equal(silent.calls.length, 2);
  assert.ok(Date.now() - started < 2000, 'the time limit did not end the request');
});

test('LP-08 one https redirect to the same path and query is followed, once', async () => {
  const target = `https://www.pelda-oldal.hu/api/block-types/?types=${A}`;
  const s = stub(redirect(target), json({ schema: 1, present: [A] }));
  assert.deepEqual(await liveTypes(SITE, [A], s.fetchImpl), { outcome: 'answered', present: [A] });
  assert.deepEqual(s.calls.map((c) => c.url), [`${SITE}/api/block-types/?types=${A}`, target]);
  assert.equal(s.calls[1].init?.redirect, 'manual');

  // a second redirect is not followed
  const twice = stub(redirect(target), redirect(`https://harmadik.pelda-oldal.hu/api/block-types/?types=${A}`), json({ schema: 1, present: [A] }));
  assert.deepEqual(await liveTypes(SITE, [A], twice.fetchImpl), { outcome: 'too-old' });
  assert.equal(twice.calls.length, 2);
});

test('LP-09 any other redirect is too-old and is not followed: another path, another query, plain http, another host, no target', async () => {
  const others = [
    `https://www.pelda-oldal.hu/hu/?types=${A}`,
    'https://www.pelda-oldal.hu/api/block-types/',
    `https://www.pelda-oldal.hu/api/block-types/?types=${A}&next=1`,
    `https://www.pelda-oldal.hu/api/block-types/?types=${B}`,
    `http://www.pelda-oldal.hu/api/block-types/?types=${A}`,
    `https://masik-oldal.hu/api/block-types/?types=${A}`,
    `https://pelda-oldal.hu.masik.hu/api/block-types/?types=${A}`,
    `/api/block-types?types=${A}`,
  ];
  for (const location of others) {
    const s = stub(redirect(location), json({ schema: 1, present: [A] }));
    assert.deepEqual(await liveTypes(SITE, [A], s.fetchImpl), { outcome: 'too-old' }, location);
    assert.equal(s.calls.length, 1, `followed: ${location}`);
  }
  const noTarget = stub(() => new Response(null, { status: 308 }));
  assert.deepEqual(await liveTypes(SITE, [A], noTarget.fetchImpl), { outcome: 'too-old' });
});

test('LP-10 more than 20 names are asked in requests of 20; a name the route would refuse is never asked nor present', async () => {
  const many = Array.from({ length: 23 }, (_, i) => `tenant-type-${String(i).padStart(2, '0')}`);
  const echo = stub((url) => Response.json({ schema: 1, present: new URL(url).searchParams.get('types')!.split(',') }));
  const r = await liveTypes(SITE, [...many, 'tenant-Not_Askable'], echo.fetchImpl);
  assert.equal(echo.calls.length, 2);
  assert.deepEqual(echo.calls.map((c) => new URL(c.url).searchParams.get('types')!.split(',').length), [20, 3]);
  assert.deepEqual(r, { outcome: 'answered', present: many });
});

const answered = (...present: string[]): LiveTypesResult => ({ outcome: 'answered', present });
const TOO_OLD: LiveTypesResult = { outcome: 'too-old' };
const UNREACHABLE: LiveTypesResult = { outcome: 'unreachable' };

test('LG-01 answered: the list decides, and design/elo.json must pass too', () => {
  assert.equal(liveGate(['solution-faq', A], answered(A), null), null);
  assert.deepEqual(liveGate(['solution-faq', A, B, B], answered(A), null), { missing: [B], key: 'notLiveYet' });
  // the live build has it, the pending design does not: the design sentence, as before
  assert.deepEqual(liveGate([A], answered(A), new Set()), { missing: [A], key: 'newDesignNotLive' });
  assert.equal(liveGate([A], answered(A), new Set([A])), null);
  // design/elo.json listing a type does not open the gate when the live build answers without it
  assert.deepEqual(liveGate([A], answered(), new Set([A])), { missing: [A], key: 'notLiveYet' });
});

test('LG-02 too-old and unreachable: only design/elo.json counts, and nothing counts without it', () => {
  for (const [probe, key] of [[TOO_OLD, 'liveTooOld'], [UNREACHABLE, 'liveUnreachable']] as const) {
    assert.deepEqual(liveGate([A, B], probe, null), { missing: [A, B], key });
    assert.deepEqual(liveGate([A, B], probe, new Set([A])), { missing: [B], key });
    assert.deepEqual(liveGate([A], probe, new Set()), { missing: [A], key });
    assert.equal(liveGate([A, B], probe, new Set([A, B])), null);
  }
});

test('LG-03 a page with core types only passes whatever the probe said', () => {
  for (const probe of [answered(), TOO_OLD, UNREACHABLE]) {
    assert.equal(liveGate(['solution-faq', 'hero'], probe, null), null);
    assert.equal(liveGate([], probe, new Set()), null);
  }
});

test('LG-04 the sentences: self-host and hosted, hu and en, each naming the label and its own way out', () => {
  const label = 'Mérettáblázat';
  const hu = (key: Parameters<typeof liveGateSentence>[0], own: boolean) => liveGateSentence(key, label, own, 'hu');
  const en = (key: Parameters<typeof liveGateSentence>[0], own: boolean) => liveGateSentence(key, label, own, 'en');

  assert.equal(hu('notLiveYet', true), resolveCopy('studio.publishGate.notLiveYetSelfHost', { label }, 'hu'));
  assert.match(hu('notLiveYet', true), /Mérettáblázat szakasz kódja még nincs fent az élő oldalon.*Kérd meg Claude-ot.*élő ágra/);
  assert.match(hu('notLiveYet', false), /Mérettáblázat szakasz kódja még nincs fent az élő oldalon.*Szólj az üzemeltetőnek/);
  assert.doesNotMatch(hu('notLiveYet', false), /Claude|élő ágra/);
  assert.match(hu('liveTooOld', true), /régebbi kiadásán fut.*Mérettáblázat.*Kérd meg Claude-ot, hogy frissítse/);
  assert.match(hu('liveTooOld', false), /régebbi kiadásán fut.*Mérettáblázat.*Szólj az üzemeltetőnek, hogy frissítse/);
  assert.match(hu('liveUnreachable', true), /most nem válaszol.*Mérettáblázat.*Próbáld újra pár perc múlva/);
  assert.equal(hu('liveUnreachable', true), hu('liveUnreachable', false));

  assert.match(en('notLiveYet', true), /The code of the Mérettáblázat section is not on the live site yet.*Ask Claude to push.*live branch/);
  assert.match(en('notLiveYet', false), /The code of the Mérettáblázat section is not on the live site yet.*Tell the operator/);
  assert.match(en('liveTooOld', true), /older release of the Studio.*Mérettáblázat.*Ask Claude to update/);
  assert.match(en('liveTooOld', false), /older release of the Studio.*Mérettáblázat.*Tell the operator to update/);
  assert.match(en('liveUnreachable', false), /not answering right now.*Mérettáblázat.*Try again in a few minutes/);

  // every sentence is resolved, none is a bare key, and none keeps the placeholder
  for (const own of [true, false]) {
    for (const key of ['notLiveYet', 'liveTooOld', 'liveUnreachable', 'newDesignNotLive'] as const) {
      for (const s of [hu(key, own), en(key, own)]) {
        assert.doesNotMatch(s, /studio\.publishGate|\{label\}/, `${key}: ${s}`);
      }
    }
  }
  assert.equal(hu('newDesignNotLive', true), resolveCopy('studio.publishGate.newDesignNotLive', {}, 'hu'));
});
