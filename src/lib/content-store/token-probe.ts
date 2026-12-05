/**
 * THE TOKEN PROBE — studio-self-host-setup D3 (C2.8).
 *
 * On an own-line site (`sajatVonalon()`: the PAT branch, or the App branch marked with `STUDIO_OWN_LINE`) a verified GitHub `ping`
 * delivery to `/api/cms/revalidate` runs this probe instead of a revalidation. It proves which content token the
 * deployment holds, with the deployment's own token and repo, in two steps:
 *
 * 1. it reads the branch head and its root tree. This must succeed: HTTP 401 is `token_invalid` (revoked or never
 *    issued), any other failure is `no_read` (another repo's token, a metadata-only token, a missing branch). A
 *    GraphQL refusal arrives as HTTP 200 with an `errors` array (measured 2026-11-20, task 1.2), and the transport
 *    throws on it, so it lands here as `no_read` too;
 * 2. a `createCommitOnBranch` whose `expectedHeadOid` is a fixed OID that exists in no repo, so it can never write.
 *    The refusal is classified by the GraphQL error `type` alone (`graphqlType`, attached by `transport-github.ts`),
 *    never by its message: `FORBIDDEN` → `permission` (a read token), `NOT_FOUND` → `stale_head` (a write token: the
 *    repo was read in step 1, so only the fixed head is not found), anything else → `unexpected`.
 *    `isStaleAnchorError()` is not used: it does not match the write token's message, and its job stays the real stale
 *    head of a save.
 *
 * The expected refusal follows the deployment: with `STUDIO_ENABLED` (the Studio on the `dev` alias, the write token)
 * `stale_head`, without it (the public site, the read token) `permission`. The answer is the closed shape
 * `{probe, code}`: HTTP 200 on pass, 503 on fail. `unreachable` is the probe that could not start: the deployment's
 * settings build no transport of its own (no repo or branch, a repo not in `owner/name` form). It never carries the token, GitHub's body or a header, and neither does
 * the one log line (a GitHub error's message can quote the repo or the OID, so it is never logged here).
 *
 * On the App branch (selfhost-github-app-setup D7) the transport asks GitHub for a token of the deployment's scope
 * (`read` without `STUDIO_ENABLED`, `write` with it), and the probe first reads the App's own permissions (`GET /app`,
 * the App JWT): `contents` must be `read` on the public deployment and `write` on the Studio, else `app_permission`.
 * Without it the write App on Production would pass, since Production asks it for a read token.
 *
 * The hosted line's ping answer and every other event are not this module's: `tokenProbePing()` returns `null`, and the
 * route goes on as before. An unsigned delivery never reaches it (the route refuses it first), and the `verified` flag
 * makes that a precondition here too.
 *
 * ⚠ Imports are RELATIVE with extensions: plain Node (`--experimental-strip-types`) loads it, so the tests run without
 * the Next build.
 */
import { gitCoordinates, isOwnLine, type ResolveEnv } from './backend-resolve.ts';
import type { GitTransport } from './store-git.ts';
import { createAppJwt, createGitHubTransport, type GitHubTransportError } from './transport-github.ts';

/** D3's closed set of codes; `app_permission` from selfhost-github-app-setup D7. */
export const PROBE_CODES = ['token_invalid', 'no_read', 'permission', 'stale_head', 'unexpected', 'unreachable', 'app_permission'] as const;
export type ProbeCode = (typeof PROBE_CODES)[number];

/** The answer's closed shape (principle 12): exactly these two fields. */
export type ProbeAnswer = { readonly probe: 'pass' | 'fail'; readonly code: ProbeCode };

/** An OID no repo holds, so the step 2 commit can never land, even on a one-commit repo. */
export const FIXED_HEAD_OID = '0000000000000000000000000000000000000001';

const fields = (err: unknown): { status?: number; graphqlType?: string } => {
  const e = err as GitHubTransportError | null;
  return {
    status: typeof e?.status === 'number' ? e.status : undefined,
    graphqlType: typeof e?.graphqlType === 'string' ? e.graphqlType : undefined,
  };
};

/** Step 1's verdict: `null` when the head and its root tree were read, else the failing code. */
async function readHead(transport: GitTransport, owner: string, name: string, branch: string): Promise<ProbeCode | null> {
  try {
    const data = (await transport.graphql(
      `query($owner:String!,$name:String!,$ref:String!){
         repository(owner:$owner,name:$name){ ref(qualifiedName:$ref){ target{ oid ... on Commit { tree { oid } } } } }
       }`,
      { owner, name, ref: `refs/heads/${branch}` },
    )) as { repository?: { ref?: { target?: { oid?: unknown; tree?: { oid?: unknown } } } | null } | null };
    const target = data?.repository?.ref?.target;
    const ok = typeof target?.oid === 'string' && target.oid.length > 0 && typeof target.tree?.oid === 'string' && target.tree.oid.length > 0;
    return ok ? null : 'no_read';
  } catch (err) {
    return fields(err).status === 401 ? 'token_invalid' : 'no_read';
  }
}

/** Step 2's verdict: the refusal of the fixed-OID commit, by `graphqlType` only. */
async function tryWrite(transport: GitTransport, repo: string, branch: string): Promise<ProbeCode> {
  try {
    await transport.graphql(
      `mutation($input:CreateCommitOnBranchInput!){
         createCommitOnBranch(input:$input){ commit{ oid } }
       }`,
      {
        input: {
          branch: { repositoryNameWithOwner: repo, branchName: branch },
          message: { headline: 'token probe (never written)' },
          expectedHeadOid: FIXED_HEAD_OID,
          fileChanges: { additions: [], deletions: [] },
        },
      },
    );
    // No refusal at all for a head that exists nowhere: nothing this probe can explain.
    return 'unexpected';
  } catch (err) {
    const { graphqlType } = fields(err);
    if (graphqlType === 'FORBIDDEN') return 'permission';
    if (graphqlType === 'NOT_FOUND') return 'stale_head';
    return 'unexpected';
  }
}

/** The probe itself, with an injected transport: the deployment's own token, repo (`owner/name`) and branch. */
export async function runTokenProbe(o: {
  readonly transport: GitTransport;
  readonly repo: string;
  readonly branch: string;
  readonly studioEnabled: boolean;
}): Promise<ProbeAnswer> {
  const [owner, name, ...rest] = o.repo.split('/');
  if (!owner || !name || rest.length > 0) return { probe: 'fail', code: 'unreachable' };
  const readFailure = await readHead(o.transport, owner, name, o.branch);
  if (readFailure) return { probe: 'fail', code: readFailure };
  const code = await tryWrite(o.transport, o.repo, o.branch);
  const expected: ProbeCode = o.studioEnabled ? 'stale_head' : 'permission';
  return { probe: code === expected ? 'pass' : 'fail', code };
}

/**
 * The App's own `contents` permission, read with its JWT (`GET /app`): `read` or `write`; `rejected` when GitHub refuses
 * the JWT (401/403/404: the App deleted or its key revoked); null when the answer is unreadable.
 */
export type AppContentsReader = () => Promise<'read' | 'write' | 'rejected' | null>;

function appContentsReader(appId: string, privateKey: string, fetchFn: typeof fetch = globalThis.fetch): AppContentsReader {
  return async () => {
    const res = await fetchFn('https://api.github.com/app', {
      headers: { authorization: `Bearer ${createAppJwt(appId, privateKey, Date.now())}`, accept: 'application/vnd.github+json' },
    });
    if (res.status === 401 || res.status === 403 || res.status === 404) return 'rejected';
    if (!res.ok) return null;
    const body = (await res.json().catch(() => null)) as { permissions?: { contents?: unknown } } | null;
    const c = body?.permissions?.contents;
    return c === 'read' || c === 'write' ? c : null;
  };
}

type ProbeTarget = { transport: GitTransport; repo: string; branch: string; appContents: AppContentsReader | null };

/**
 * The deployment's own repo, branch and transport (the PAT branch, or the marked App branch with the deployment's
 * scope), or `null` when its settings do not build one. `injected` replaces the transport and `injectedAppContents`
 * the permission read in the tests; the coordinates still come from `env`.
 */
function ownProbeTarget(env: ResolveEnv, studioEnabled: boolean, injected?: GitTransport, injectedAppContents?: AppContentsReader): ProbeTarget | null {
  try {
    const { repo, branch, auth } = gitCoordinates(env);
    if (auth.kind === 'pat') return { transport: injected ?? createGitHubTransport({ token: auth.token }), repo, branch, appContents: null };
    if (auth.kind === 'app') {
      const scope = studioEnabled ? 'write' : 'read';
      return {
        transport: injected ?? createGitHubTransport({ app: { appId: auth.appId, privateKey: auth.privateKey, repo, scope } }),
        repo,
        branch,
        appContents: injectedAppContents ?? appContentsReader(auth.appId, auth.privateKey),
      };
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * The ping branch of `/api/cms/revalidate`. Returns the probe's answer for a verified `ping` on the own line, and `null`
 * for everything else (an unverified delivery, any other event, the hosted line), which the route then handles as
 * before. `transport` is a seam for the tests; production builds the deployment's own from `env`.
 */
export async function tokenProbePing(o: {
  readonly verified: boolean;
  readonly event: string | null;
  readonly env: ResolveEnv;
  readonly transport?: GitTransport;
  readonly appContents?: AppContentsReader;
}): Promise<Response | null> {
  if (!o.verified || o.event !== 'ping' || !isOwnLine(o.env)) return null;
  const studioEnabled = o.env.STUDIO_ENABLED?.trim() === 'true';
  const target = ownProbeTarget(o.env, studioEnabled, o.transport, o.appContents);
  let answer: ProbeAnswer;
  if (!target) answer = { probe: 'fail', code: 'unreachable' };
  else {
    // D7: the App's own permission first. A refused JWT is the App's `token_invalid`; an unreadable answer no pass.
    const own = target.appContents ? await target.appContents().catch(() => null) : undefined;
    if (own === 'rejected') answer = { probe: 'fail', code: 'token_invalid' };
    else if (own === null) answer = { probe: 'fail', code: 'unexpected' };
    else if (own !== undefined && own !== (studioEnabled ? 'write' : 'read')) answer = { probe: 'fail', code: 'app_permission' };
    else answer = await runTokenProbe({ transport: target.transport, repo: target.repo, branch: target.branch, studioEnabled });
  }
  // Codes only: never the token, a header, GitHub's body or its message.
  console.info(`[tar-webhook] token probe: ${answer.probe} code=${answer.code} studio=${studioEnabled}`);
  return Response.json({ probe: answer.probe, code: answer.code } satisfies ProbeAnswer, { status: answer.probe === 'pass' ? 200 : 503 });
}
