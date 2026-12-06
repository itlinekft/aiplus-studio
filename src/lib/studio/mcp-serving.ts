/**
 * HOW THE TWO MCP ROUTES SERVE — what a stateless function can honestly offer.
 *
 * Both MCP routes (the Studio's authenticated one and the public read-only one) run as one function call per
 * request, with nothing shared between two calls. Two settings follow from that, and both routes take them from here
 * so they cannot drift apart.
 *
 * ## The server does not announce list changes
 *
 * The SDK sets `tools.listChanged: true` by itself as soon as one tool is registered. A client on the 2026-07-28
 * protocol answers that with `subscriptions/listen`, and the SDK serves it as an event stream that stays open until
 * the client cancels it (by design: it is where a later `list_changed` would arrive). On a function host nothing ever
 * cancels it: the client's disconnect is not passed on unless the host is told to, and nothing publishes to the
 * in-process event bus, so no notification can ever be written. The stream only ends when the host kills the call at
 * its duration limit. Measured: one such request held a function for the full 300 seconds, 160 times in four hours
 * on one site.
 *
 * The tool list is fixed for the life of a deployment, so "it never changes while you are connected" is simply true.
 * With `listChanged: false` the SDK acknowledges a `subscriptions/listen` with an empty filter and completes it at
 * once (measured in `mcp-serving.test.ts` against the real adapter).
 *
 * ⚠ A prompt or a resource registered later gets its own `listChanged: true` from the SDK the same way. The test
 * fails on any capability that can hold a stream, so that registration has to decide it here.
 */
export const MCP_STATELESS_CAPABILITIES = { tools: { listChanged: false } } as const;

/**
 * The duration limit both MCP routes state, in seconds. The host's default is its maximum (300 s), so an unanswered
 * call used to hold a function for five minutes. The longest call we make on purpose waits about 50 seconds (the
 * design analysis' upstream limit and the design job's server-side hold), so 120 leaves room and still ends a stuck
 * call early.
 *
 * ⚠ The route files must repeat the number as a literal (`export const maxDuration = 120`): the framework reads that
 * export statically and does not follow an import. `mcp-serving.test.ts` holds the two equal.
 */
export const MCP_MAX_DURATION_SECONDS = 120;
