import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  faqDokumentumbol,
  faqJsonLd,
  jsonLdScript,
  nyitvatartasJsonLd,
  szervezetJsonLd,
  szovegGepnek,
  websiteJsonLd,
  type SzervezetAdat,
} from './jsonld-tiszta.ts';

// SELFTEST — `kereshetoseg-skill` D5: the JSON-LD restates what the page shows, nothing more.

test('KS-05 WebSite: the display name and the canonical home URL, nothing else', () => {
  assert.deepEqual(websiteJsonLd('minta.info', 'https://minta.info'), {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    name: 'minta.info',
    url: 'https://minta.info/',
  });
  assert.equal(websiteJsonLd('Példa', 'https://pelda.hu/')!.url, 'https://pelda.hu/', 'one trailing slash, never two');
});

test('KS-06 WebSite: a template sample or an empty name is no object', () => {
  assert.equal(websiteJsonLd('MINTA: cégnév', 'https://x.hu'), null);
  assert.equal(websiteJsonLd('  ', 'https://x.hu'), null);
});

test('KS-07 FAQPage: one Question per visible item, the texts word for word', () => {
  const items = [
    { q: 'Ki pályázhat?', a: 'Legalább öt fős cég.' },
    { q: 'Mennyi az önerő?', a: 'Legalább 10%.' },
    { q: 'Mikor lehet beadni?', a: '2027. június 30-ig.' },
  ];
  const f = faqJsonLd(items);
  assert.equal(f['@type'], 'FAQPage');
  assert.deepEqual(
    f.mainEntity.map((m) => [m.name, m.acceptedAnswer.text]),
    items.map((i) => [i.q, i.a]),
  );
});

test('KS-08 the script payload cannot close its tag', () => {
  assert.doesNotMatch(jsonLdScript({ a: '</script><b>' }), /<\/script>/);
});

test('KS-09 FAQPage from a page document: only landing-faq (the themes emit solution-faq), answers as visible text; none → null', () => {
  const doc = {
    blocks: [
      { type: 'tenant-szotar', props: { items: [{ q: 'Mi az önerő?', a: 'Saját pénz.' }] } },
      { type: 'landing-faq', props: { heading: 'Kérdések', items: [{ key: 'a', q: 'Ki pályázhat?', a: 'Lásd a [felhívást](https://palyazat.gov.hu/x).' }] } },
      { type: 'solution-faq', props: { items: [{ q: 'Mennyi idő?', a: 'Két hét.' }] } },
    ],
  };
  const f = faqDokumentumbol(doc)!;
  assert.deepEqual(
    f.mainEntity.map((m) => [m.name, m.acceptedAnswer.text]),
    [['Ki pályázhat?', 'Lásd a felhívást.']],
    'a glossary is not FAQ, solution-faq is the theme\'s; a link becomes its visible text',
  );
  assert.equal(faqDokumentumbol({ blocks: [{ type: 'tenant-nyito', props: {} }] }), null);
  assert.equal(faqDokumentumbol({ blocks: [{ type: 'solution-faq', props: { items: [{ q: 'K?', a: 'V.' }] } }] }), null);
  assert.equal(faqDokumentumbol(null), null);
  assert.equal(szovegGepnek('[itt](/jogi)'), 'itt');
});

// SELFTEST — `kereshetoseg-mag` D1: the company node, Organization or Organization + LocalBusiness.

const URES_CEG: SzervezetAdat = {
  LEGAL_NAME: 'Példa Kft.',
  REGISTERED_DETAILS: { name: 'Példa Kft.', taxNumber: '', email: '', phone: '', seat: null, registrationNumber: null },
  FOUNDING_YEAR: null,
  SAME_AS: [],
  AREA_SERVED: [],
  NYITVATARTAS: [],
};

test('KM-10 empty company details: a bare Organization, no optional key at all', () => {
  const o = szervezetJsonLd(URES_CEG, 'https://pelda.hu/');
  assert.equal(o['@type'], 'Organization');
  assert.equal(o.url, 'https://pelda.hu');
  for (const k of ['telephone', 'email', 'taxID', 'address', 'sameAs', 'areaServed', 'openingHoursSpecification', 'foundingDate']) {
    assert.equal(k in o, false, `${k} must be left out when empty`);
  }
});

test('KM-11 full company details: one Organization + LocalBusiness node with address, phone, area, profiles and hours', () => {
  const o = szervezetJsonLd(
    {
      ...URES_CEG,
      REGISTERED_DETAILS: {
        ...URES_CEG.REGISTERED_DETAILS,
        phone: '+36 1 234 5678',
        seat: { postalCode: '1111', locality: 'Budapest', street: 'Kitalált utca 1.' },
      },
      SAME_AS: ['https://maps.app.goo.gl/AbCdEf123', 'https://www.facebook.com/pelda'],
      AREA_SERVED: [
        { '@type': 'City', name: 'Budapest' },
        { '@type': 'Country', name: 'Hungary' },
      ],
      NYITVATARTAS: [
        { napok: ['pentek', 'hetfo', 'kedd', 'szerda', 'csutortok'], nyit: '08:00', zar: '17:00' },
        { napok: ['szombat'], nyit: '09:00', zar: '24:00' },
      ],
    },
    'https://pelda.hu',
  );
  assert.deepEqual(o['@type'], ['Organization', 'LocalBusiness']);
  assert.equal(o.telephone, '+36 1 234 5678');
  assert.deepEqual(o.address, { '@type': 'PostalAddress', streetAddress: 'Kitalált utca 1.', postalCode: '1111', addressLocality: 'Budapest', addressCountry: 'HU' });
  assert.deepEqual(o.sameAs, ['https://maps.app.goo.gl/AbCdEf123', 'https://www.facebook.com/pelda']);
  assert.equal((o.areaServed as unknown[]).length, 2);
  assert.deepEqual(o.openingHoursSpecification, [
    {
      '@type': 'OpeningHoursSpecification',
      dayOfWeek: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'].map((d) => `https://schema.org/${d}`),
      opens: '08:00',
      closes: '17:00',
    },
    { '@type': 'OpeningHoursSpecification', dayOfWeek: ['https://schema.org/Saturday'], opens: '09:00', closes: '23:59' },
  ]);
  assert.doesNotThrow(() => JSON.parse(jsonLdScript(o)));
});

test('KM-12 hours without a seat: still an Organization, and the hours are not emitted (they belong to a place)', () => {
  const o = szervezetJsonLd({ ...URES_CEG, NYITVATARTAS: [{ napok: ['hetfo'], nyit: '08:00', zar: '17:00' }] }, 'https://pelda.hu');
  assert.equal(o['@type'], 'Organization');
  assert.equal('openingHoursSpecification' in o, false);
  assert.equal('address' in o, false);
});

test('KM-13 opening hours entry: days in week order whatever order they were saved in', () => {
  assert.deepEqual(nyitvatartasJsonLd([{ napok: ['vasarnap', 'hetfo'], nyit: '10:00', zar: '14:00' }])[0]!.dayOfWeek, [
    'https://schema.org/Monday',
    'https://schema.org/Sunday',
  ]);
});
