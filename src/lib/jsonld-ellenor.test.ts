import assert from 'node:assert/strict';
import { test } from 'node:test';

import { CIM_MAX, jsonLdEllenoriz, jsonLdEllenorizMind } from './jsonld-ellenor.ts';
import { faqDokumentumbol, szervezetJsonLd, websiteJsonLd, type SzervezetAdat } from './jsonld-tiszta.ts';

// SELFTEST — `kereso-konzol` D9: the structured-data check. `SD-xx`.

const CEG: SzervezetAdat = {
  LEGAL_NAME: 'Példa Kft.',
  REGISTERED_DETAILS: {
    name: 'Példa Kft.',
    taxNumber: '12345678-1-42',
    email: 'info@pelda.hu',
    phone: '+36 1 234 5678',
    seat: { postalCode: '1111', locality: 'Budapest', street: 'Kitalált utca 1.' },
    registrationNumber: null,
  },
  FOUNDING_YEAR: 2010,
  SAME_AS: ['https://www.facebook.com/pelda'],
  AREA_SERVED: [{ '@type': 'City', name: 'Budapest' }],
  NYITVATARTAS: [{ napok: ['hetfo', 'kedd'], nyit: '08:00', zar: '24:00' }],
};

/** The shape `articleJsonLd` (`jsonLd.ts`) builds; that module reads the tenant, so the test mirrors its output. */
const CIKK = {
  '@context': 'https://schema.org',
  '@type': 'Article',
  headline: 'Hogyan pályázzunk',
  description: 'Rövid összefoglaló.',
  datePublished: '2026-10-01',
  inLanguage: 'en',
  mainEntityOfPage: 'https://pelda.hu/articles/palyazat.html',
  author: { '@type': 'Person', name: 'Minta Szerző', url: 'https://pelda.hu/rolunk' },
  publisher: { '@type': 'Organization', name: 'Példa Kft.', url: 'https://pelda.hu' },
};
/** The shape `serviceJsonLd` builds. */
const SZOLGALTATAS = {
  '@context': 'https://schema.org',
  '@type': 'Service',
  name: 'Pályázatírás',
  description: 'Teljes körű pályázatírás.',
  url: 'https://pelda.hu/szolgaltatasok/palyazatiras',
  inLanguage: 'hu',
  areaServed: [{ '@type': 'Country', name: 'Hungary' }],
  provider: { '@type': 'Organization', name: 'Példa Kft.', url: 'https://pelda.hu' },
};

test('SD-01 what the core builds is valid: the LocalBusiness company node, WebSite, FAQPage, Article, Service', () => {
  const ceg = szervezetJsonLd(CEG, 'https://pelda.hu');
  assert.deepEqual(ceg['@type'], ['Organization', 'LocalBusiness']);
  const faq = faqDokumentumbol({ blocks: [{ type: 'landing-faq', props: { items: [{ q: 'Ki pályázhat?', a: 'Kis cég.' }] } }] });
  for (const n of [ceg, websiteJsonLd('Példa', 'https://pelda.hu'), faq, CIKK, SZOLGALTATAS]) assert.deepEqual(jsonLdEllenoriz(n), [], JSON.stringify(n));
  // a plain Organization (no seat) is valid too
  assert.deepEqual(jsonLdEllenoriz(szervezetJsonLd({ ...CEG, REGISTERED_DETAILS: { ...CEG.REGISTERED_DETAILS, seat: null } }, 'https://pelda.hu')), []);
});

test('SD-02 a broken FAQPage: a question without an answer text, and an empty question', () => {
  const l = jsonLdEllenoriz({
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: [
      { '@type': 'Question', name: 'Ki pályázhat?', acceptedAnswer: { '@type': 'Answer' } },
      { '@type': 'Question', name: '', acceptedAnswer: { '@type': 'Answer', text: 'Bárki.' } },
    ],
  });
  assert.deepEqual(
    l.map((x) => x.mezo),
    ['mainEntity[1].name', 'mainEntity[0].acceptedAnswer.text', 'mainEntity[1].name'],
  );
  assert.ok(l.every((x) => x.tipus === 'FAQPage'));
  assert.deepEqual(jsonLdEllenoriz({ '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: [] })[0]!.mezo, 'mainEntity');
});

test('SD-03 a broken LocalBusiness: no postal code, a bad country, a bad time, a bad day', () => {
  const n = szervezetJsonLd(CEG, 'https://pelda.hu') as Record<string, unknown>;
  const rossz = {
    ...n,
    address: { ...(n.address as object), postalCode: undefined, addressCountry: 'Hungary' },
    openingHoursSpecification: [{ '@type': 'OpeningHoursSpecification', dayOfWeek: ['Hétfő'], opens: '8', closes: '17:00' }],
  };
  const mezok = jsonLdEllenoriz(rossz).map((x) => x.mezo);
  assert.deepEqual(mezok, [
    'address.postalCode',
    'address.addressCountry',
    'openingHoursSpecification[0].dayOfWeek',
    'openingHoursSpecification[0].opens',
  ]);
  const nincsCim = { ...n, address: undefined };
  assert.ok(jsonLdEllenoriz(nincsCim).some((x) => x.mezo === 'address'));
});

test('SD-04 Organization, WebSite, Article, Service faults; generic rules; never a value in a message', () => {
  const org = jsonLdEllenoriz({ '@context': 'https://schema.org', '@type': 'Organization', name: 'Példa', url: '/relativ', sameAs: ['facebook.com/x'], email: 'mailto:titkos@pelda.hu' });
  assert.deepEqual(org.map((x) => x.mezo), ['url', 'sameAs[0]', 'email']);
  assert.ok(org.every((x) => !x.uzenet.includes('titkos')));
  assert.deepEqual(jsonLdEllenoriz({ '@context': 'https://schema.org', '@type': 'WebSite', name: 'Példa' }).map((x) => x.mezo), ['url']);
  const cikk = jsonLdEllenoriz({ ...CIKK, headline: 'x'.repeat(CIM_MAX + 1), datePublished: '2026. 10. 01.', author: { '@type': 'Person' } });
  assert.deepEqual(cikk.map((x) => x.mezo), ['headline', 'datePublished', 'author']);
  assert.deepEqual(jsonLdEllenoriz({ ...SZOLGALTATAS, provider: {} }).map((x) => x.mezo), ['provider']);
  assert.deepEqual(jsonLdEllenoriz({ '@type': 'WebSite', name: 'P', url: 'https://pelda.hu/' }).map((x) => x.mezo), ['@context']);
  assert.deepEqual(jsonLdEllenoriz({ '@context': 'https://schema.org' }).map((x) => x.mezo), ['@type']);
  assert.deepEqual(jsonLdEllenoriz('nem objektum').map((x) => x.tipus), ['?']);
});

test('SD-05 several nodes: each finding carries where it was emitted', () => {
  const l = jsonLdEllenorizMind([
    { hol: 'oldal', node: websiteJsonLd('Példa', 'https://pelda.hu') },
    { hol: '/gyik (hu)', node: { '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: [{ '@type': 'Question', name: 'K?' }] } },
  ]);
  assert.deepEqual(l.map((x) => [x.hol, x.mezo]), [['/gyik (hu)', 'mainEntity[0].acceptedAnswer']]);
});
