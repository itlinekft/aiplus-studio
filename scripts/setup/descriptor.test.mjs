// studio-self-host-setup 12.1: the `site` step's descriptor builder (design D5). Every field of `leiro.mjs` is named
// by the mapping; what the builder makes passes `ellenoriz()`. Fixture values only (invented owner and hosts).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { z } from 'zod';

import { BerloLeiro, ellenoriz } from '../berlo/leiro.mjs';
import { DescriptorError, FIELD_SOURCES, buildDescriptor, deriveGrammar, deriveId, deriveWordmark, unmappedFields } from './descriptor.mjs';

const ANSWERS = {
  displayName: 'Példa Műhely',
  legalName: 'Példa Műhely Kft.',
  contactEmail: 'info@pelda-muhely.example',
  phone: 'none',
  taxNumber: 'none',
  adminEmail: 'owner@pelda-muhely.example',
  adminName: 'Példa Tulajdonos',
};
const RECORDS = {
  siteRepo: 'pelda-owner/pelda-oldal',
  contentRepo: 'pelda-owner/pelda-tartalom',
  devAlias: 'pelda-oldal-git-dev-pelda-scope.vercel.app',
  productionHost: 'pelda-oldal.vercel.app',
  vercelTeam: 'pelda-scope',
  projectName: 'pelda-oldal',
  region: 'fra1',
};

test('every field of leiro.mjs is mapped to a question, a record or a default', () => {
  assert.deepEqual(unmappedFields(), []);
  for (const v of Object.values(FIELD_SOURCES)) assert.ok(['question', 'derived', 'step', 'default', 'omitted'].includes(v));
});

test('a field the descriptor gains later is reported as unmapped', () => {
  const grown = BerloLeiro.safeExtend({ newTopField: z.string().optional(), org: BerloLeiro.shape.org.extend({ newOrgField: z.string() }) });
  assert.deepEqual(unmappedFields(grown).sort(), ['newTopField', 'org.newOrgField']);
});

test('the builder runs ellenoriz() on what it builds, and the result passes', () => {
  const seen = [];
  const d = buildDescriptor(ANSWERS, RECORDS, { check: (x) => (seen.push(x), ellenoriz(x)) });
  assert.equal(seen.length, 1);
  assert.equal(seen[0], d);
  assert.deepEqual(ellenoriz(d), []);
  assert.equal(d.id, 'pelda-muhely');
  assert.deepEqual(d.wordmark, { accent: 'Példa', rest: ' Műhely' });
  assert.equal(d.studioHost, RECORDS.devAlias);
  assert.equal(d.siteHost, RECORDS.productionHost);
  assert.equal(d.domain, RECORDS.productionHost);
  assert.equal(d.org.phone, null);
  assert.equal(d.org.taxNumber, null);
  assert.deepEqual(d.github, { org: 'pelda-owner', repos: { web: 'pelda-oldal', content: 'pelda-tartalom' } });
  assert.ok(!('editor' in d.github.repos));
  assert.ok(!('aiSurfaceLanguage' in d), 'hu is left out');
  assert.deepEqual(d.analytics, { ga4: null });
  assert.deepEqual(d.siteVerification, { google: [], bing: null });
});

test('an own domain and an English AI surface are taken from the answers', () => {
  const d = buildDescriptor({ ...ANSWERS, domain: 'pelda-muhely.example', siteHost: 'www.pelda-muhely.example', aiSurfaceLanguage: 'en', locales: ['hu', 'en'] }, RECORDS);
  assert.equal(d.domain, 'pelda-muhely.example');
  assert.equal(d.siteHost, 'www.pelda-muhely.example');
  assert.equal(d.aiSurfaceLanguage, 'en');
  assert.deepEqual(d.locales, ['hu', 'en']);
});

test('an answer the validator refuses stops the builder with the field named, never the value', () => {
  try {
    buildDescriptor({ ...ANSWERS, contactEmail: 'not-an-address' }, RECORDS);
    assert.fail('expected a refusal');
  } catch (e) {
    assert.ok(e instanceof DescriptorError);
    assert.equal(e.key, 'setup.descriptorInvalid');
    assert.ok(e.errors.some((x) => x.startsWith('org.contactEmail')));
  }
});

test('the derived proposals: id, wordmark, Hungarian forms', () => {
  assert.equal(deriveId('Árvíztűrő Tükörfúrógép'), 'arvizturo-tukorfurog');
  assert.equal(deriveId('!!'), null);
  assert.deepEqual(deriveWordmark('Egyszó'), { accent: 'Egyszó', rest: '' });
  assert.deepEqual(deriveGrammar('Példa'), { nevelo: 'a', nevRol: 'Példáról', nevOn: 'Példán' });
  assert.equal(deriveGrammar('Alma').nevelo, 'az');
  assert.equal(deriveGrammar('Kert').nevOn, 'Kerten');
});
