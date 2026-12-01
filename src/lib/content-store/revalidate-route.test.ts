import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { join } from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';

import { FIXED_HEAD_OID } from './token-probe.ts';
import { signBody } from './tar-webhook.ts';

// studio-self-host-setup 13.7: the ping wiring of `POST /api/cms/revalidate`, driven through the route itself.
//
// The route imports `next/cache` and `@/…` paths, which plain Node cannot load: a resolve hook maps `@/` to `src/` and
// `next/cache` to a stand-in that records each revalidation. GitHub is a stubbed global `fetch`. Repo, owner, secret
// and token are invented.

const SRC = join(import.meta.dirname, '..', '..');
const CACHE_STUB = `data:text/javascript,${encodeURIComponent(
  'export const revalidateTag = (...a) => globalThis.__revalidated.push(["tag", ...a]);' +
    'export const revalidatePath = (...a) => globalThis.__revalidated.push(["path", ...a]);',
)}`;

registerHooks({
  resolve(specifier, context, next) {
    if (specifier === 'next/cache') return { url: CACHE_STUB, shortCircuit: true };
    if (specifier.startsWith('@/')) {
      const base = join(SRC, specifier.slice(2));
      for (const candidate of [`${base}.ts`, `${base}.tsx`, join(base, 'index.ts'), base]) {
        try {
          return next(pathToFileURL(candidate).href, context);
        } catch {
          /* try the next form */
        }
      }
    }
    return next(specifier, context);
  },
});

const g = globalThis as unknown as { __revalidated: unknown[][]; fetch: typeof fetch };
g.__revalidated = [];

const SECRET = 'invented-webhook-secret-0123456789';
const TOKEN = 'invented-route-token-never-shown';
const REPO = 'pelda-owner/pelda-tartalom';
const OWN_ENV: Record<string, string> = {
  STUDIO_TAR_WEBHOOK_SECRET: SECRET,
  STUDIO_CONTENT_BACKEND: 'git',
  STUDIO_CONTENT_REPO: REPO,
  STUDIO_CONTENT_BRANCH: 'main',
  STUDIO_CONTENT_GITHUB_TOKEN: TOKEN,
  STUDIO_ENABLED: 'true',
};

/** Runs `fn` with `env` set over `process.env` and a stubbed `fetch` that plays GitHub's write-token answers. */
async function withWorld<T>(env: Record<string, string>, fn: (calls: string[]) => Promise<T>): Promise<T> {
  const saved = { ...process.env };
  const savedFetch = g.fetch;
  const calls: string[] = [];
  const answers = [
    { data: { repository: { ref: { target: { oid: 'c0ffee'.padEnd(40, '0'), tree: { oid: 'beef'.padEnd(40, '0') } } } } } },
    {
      data: { createCommitOnBranch: null },
      errors: [{ type: 'NOT_FOUND', path: ['createCommitOnBranch'], message: `No commit exists with specified expectedHeadOid '${FIXED_HEAD_OID}'.` }],
    },
  ];
  g.fetch = (async (url: string) => {
    calls.push(String(url));
    const body = answers[calls.length - 1];
    if (!body) throw new Error('unexpected extra GitHub call');
    return new Response(JSON.stringify(body), { status: 200 });
  }) as typeof fetch;
  for (const k of Object.keys(process.env)) if (k.startsWith('STUDIO_')) delete process.env[k];
  Object.assign(process.env, env);
  g.__revalidated.length = 0;
  try {
    return await fn(calls);
  } finally {
    for (const k of Object.keys(process.env)) if (!(k in saved)) delete process.env[k];
    Object.assign(process.env, saved);
    g.fetch = savedFetch;
  }
}

const delivery = (event: string, payload: unknown, { signed = true } = {}): Request => {
  const raw = new TextEncoder().encode(JSON.stringify(payload));
  const headers: Record<string, string> = { 'content-type': 'application/json', 'x-github-event': event };
  if (signed) headers['x-hub-signature-256'] = signBody(raw, SECRET);
  return new Request('https://pelda-oldal.vercel.app/api/cms/revalidate/', { method: 'POST', headers, body: raw });
};

const route = async () => (await import('../../app/api/cms/revalidate/route.ts')) as { POST: (r: Request) => Promise<Response> };

test('an unsigned ping gets 401, and nothing reaches GitHub or the cache', async () => {
  const { POST } = await route();
  await withWorld(OWN_ENV, async (calls) => {
    const res = await POST(delivery('ping', { zen: 'x', hook_id: 1 }, { signed: false }));
    assert.equal(res.status, 401);
    assert.equal(calls.length, 0, 'no GitHub call');
    assert.deepEqual(g.__revalidated, []);
  });
});

test('a signed ping on the own line answers the closed {probe, code}, and revalidates nothing', async () => {
  const { POST } = await route();
  await withWorld(OWN_ENV, async (calls) => {
    const res = await POST(delivery('ping', { zen: 'x', hook_id: 1 }));
    assert.equal(res.status, 200);
    const body = (await res.json()) as Record<string, unknown>;
    assert.deepEqual(body, { probe: 'pass', code: 'stale_head' });
    assert.equal(calls.length, 2, 'the head read, then the fixed-OID commit');
    assert.ok(!JSON.stringify(body).includes(TOKEN));
    assert.deepEqual(g.__revalidated, []);
  });
});

test('a signed push still revalidates', async () => {
  const { POST } = await route();
  await withWorld(OWN_ENV, async (calls) => {
    const res = await POST(delivery('push', { ref: 'refs/heads/main', commits: [] }));
    assert.equal(res.status, 200);
    const body = (await res.json()) as Record<string, unknown>;
    assert.equal(body.revalidated, true);
    assert.equal(calls.length, 0, 'a push never runs the probe');
    assert.ok(g.__revalidated.some((c) => c[0] === 'tag'), 'the content tag is revalidated');
  });
});
