import assert from 'node:assert/strict';
import { test } from 'node:test';

import { articleViewUrl, pageViewUrl, studioAgentUrl } from './studio-url.ts';
import { studioMcpSources, studioToolSource } from './mcp-register/__fixtures__/source.ts';

// a tool answer that names a Studio view carries its whole address (the Studio host is not the site's).

test('SU-1 the article and page views are whole addresses on the Studio origin, in agent mode', () => {
  assert.equal(articleViewUrl('https://pelda-studio.example/', 'teli-ultetes'), 'https://pelda-studio.example/studio/?cikk=teli-ultetes&mod=agent');
  assert.equal(pageViewUrl('https://pelda-studio.example', '/teli-faultetes'), 'https://pelda-studio.example/studio/?lap=teli-faultetes&mod=agent');
  assert.equal(pageViewUrl('https://pelda-studio.example', '/a/b'), 'https://pelda-studio.example/studio/?lap=a%2Fb&mod=agent');
  assert.equal(studioAgentUrl('https://pelda-studio.example/'), 'https://pelda-studio.example/studio/?mod=agent');
  assert.equal(studioAgentUrl('https://pelda-studio.example'), 'https://pelda-studio.example/studio/?mod=agent');
});

test('SU-2 the article writers and the form tool pass the request origin into their answers', () => {
  const route = studioMcpSources();
  for (const tool of ['cikk_letrehoz', 'cikk_blokk_ir']) {
    const body = studioToolSource(tool);
    assert.ok(body.includes('studioEredet(extra)'), `'${tool}', answers without the Studio origin`);
  }
  const forms = studioToolSource('studio_set_form_fields');
  assert.ok(forms.slice(forms.indexOf("toolFutas('studio_set_form_fields'"), forms.indexOf("toolFutas('studio_set_form_fields'") + 600).includes('studioUrl: pageViewUrl('), 'studio_set_form_fields answers without the page view link');
  assert.ok(route.includes('studioOrigin }'), 'iroValasz does not hand the origin to the writer context');
});

test('SU-3 the first-turn reads name the Studio agent-view address, and a refusal does not', () => {
  for (const tool of ['get_site_structure', 'studio_get_guide', 'studio_allapot']) {
    assert.ok(studioToolSource(tool).includes('studioAgentUrl(studioEredet(extra))'), `'${tool}' answers without the Studio address`);
  }
  const body = studioToolSource('get_site_structure');
  const ok = body.indexOf('sz.ok');
  const refusal = body.indexOf("error: 'unknown_part'");
  assert.ok(ok !== -1 && refusal > ok, 'get_site_structure: the success and refusal branches are not where expected');
  const success = body.slice(ok, refusal);
  assert.ok(success.includes('studioUrl') && success.indexOf('studioUrl') > success.indexOf('...sz.value'), 'studioUrl must come after ...sz.value');
  const refusalText = body.slice(refusal, body.indexOf('};', refusal));
  assert.ok(!refusalText.includes('studioUrl'), 'the unknown_part refusal must not carry studioUrl');
});
