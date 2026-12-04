import assert from 'node:assert/strict';
import { test } from 'node:test';

import { articleViewUrl, pageViewUrl } from './studio-url.ts';
import { studioMcpSources, studioToolSource } from './mcp-register/__fixtures__/source.ts';

// a tool answer that names a Studio view carries its whole address (the Studio host is not the site's).

test('SU-1 the article and page views are whole addresses on the Studio origin, in agent mode', () => {
  assert.equal(articleViewUrl('https://pelda-studio.example/', 'teli-ultetes'), 'https://pelda-studio.example/studio/?cikk=teli-ultetes&mod=agent');
  assert.equal(pageViewUrl('https://pelda-studio.example', '/teli-faultetes'), 'https://pelda-studio.example/studio/?lap=teli-faultetes&mod=agent');
  assert.equal(pageViewUrl('https://pelda-studio.example', '/a/b'), 'https://pelda-studio.example/studio/?lap=a%2Fb&mod=agent');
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
