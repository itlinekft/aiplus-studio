/**
 * The authorization server metadata (RFC 8414) the `.well-known/oauth-authorization-server` route serves, built here
 * so a node test can read it without the route's runtime.
 *
 * - `client_id_metadata_document_supported` with `none` in `token_endpoint_auth_methods_supported`: the pair Claude
 *   needs before it registers through its Client ID Metadata Document (`studio-auto-connect` D2, `oauth-cimd.ts`).
 *   `private_key_jwt` is not listed, so Claude's `/confidential_client` form is never used.
 * - `authorization_response_iss_parameter_supported`: the success redirect carries `iss` (RFC 9207, D8), equal to
 *   the `issuer` here.
 *
 * - The JWT bearer grant (`studio-auto-connect` D3), the express setup's scope `ema_issuer:manage` (D8; listing it is
 *   what makes Claude show the Connect button) and the ID-JAG grant profile (the MCP extension's discovery) only with
 *   `emaGrant`, which the route sets only on the pinned origin
 *   (D11, `emaAdvertised`): an old host kept for installed plugins never offers auto-connect.
 *
 * ⚠ The endpoints are advertised with the trailing slash: see the route's header.
 *
 * The grant name is written out, not imported from `oauth-ema.ts`, so this module stays free of imports.
 */
export function authorizationServerMetadata(origin: string, options: { readonly emaGrant?: boolean } = {}): Record<string, unknown> {
  return {
    issuer: origin,
    authorization_endpoint: `${origin}/api/studio/oauth/authorize/`,
    token_endpoint: `${origin}/api/studio/oauth/token/`,
    response_types_supported: ['code'],
    grant_types_supported: options.emaGrant === true
      ? ['authorization_code', 'refresh_token', 'urn:ietf:params:oauth:grant-type:jwt-bearer']
      : ['authorization_code', 'refresh_token'],
    token_endpoint_auth_methods_supported: ['none'],
    // ⚠ CSAK S256. A `plain` nem visszafelé kompatibilitás, hanem a PKCE kikapcsolása,
    // és az `oauth.ts` is dob rá.
    code_challenge_methods_supported: ['S256'],
    client_id_metadata_document_supported: true,
    authorization_response_iss_parameter_supported: true,
    ...(options.emaGrant === true
      ? {
          scopes_supported: ['ema_issuer:manage'],
          // The MCP Enterprise-Managed Authorization extension (stable 2026-07-28, section 6 "Discovery"): a client
          // tells that this server accepts identity assertions (ID-JAG) from this field (draft-ietf-oauth-identity-
          // assertion-authz-grant section 7.2).
          authorization_grant_profiles_supported: ['urn:ietf:params:oauth:grant-profile:id-jag'],
        }
      : {}),
  };
}
