// studio-auto-connect D2 and D8: the metadata advertises CIMD (with `none`) and the RFC 9207 `iss` parameter.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { authorizationServerMetadata } from './oauth-metadata.ts';

const ORIGIN = 'https://a-studio.example.test';

test('the metadata advertises CIMD with the none method Claude needs, and no private_key_jwt', () => {
  const m = authorizationServerMetadata(ORIGIN);
  assert.equal(m.client_id_metadata_document_supported, true);
  assert.deepEqual(m.token_endpoint_auth_methods_supported, ['none']);
});

test('the metadata advertises the iss response parameter, equal to its own issuer', () => {
  const m = authorizationServerMetadata(ORIGIN);
  assert.equal(m.authorization_response_iss_parameter_supported, true);
  assert.equal(m.issuer, ORIGIN);
});

test('the rest of the metadata is unchanged by group 2', () => {
  const m = authorizationServerMetadata(ORIGIN);
  assert.equal(m.authorization_endpoint, `${ORIGIN}/api/studio/oauth/authorize/`);
  assert.equal(m.token_endpoint, `${ORIGIN}/api/studio/oauth/token/`);
  assert.deepEqual(m.response_types_supported, ['code']);
  assert.deepEqual(m.grant_types_supported, ['authorization_code', 'refresh_token']);
  assert.deepEqual(m.code_challenge_methods_supported, ['S256']);
  assert.equal('scopes_supported' in m, false);
});
