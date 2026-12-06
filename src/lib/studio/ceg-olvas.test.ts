import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { CegNezet } from '../oldal/ceg-nezet.ts';
import { cegOlvas } from './ceg-olvas.ts';

// SELFTEST — `get_company_details`: the published company details, read only.

const nezet = (felul: Partial<CegNezet> = {}): CegNezet =>
  ({
    LEGAL_NAME: 'Példa Kft.',
    REGISTERED_DETAILS: {
      name: 'Példa Kft.',
      taxNumber: '12345678-2-03',
      email: 'info@pelda.example',
      phone: '+36 1 000 0000',
      seat: { postalCode: '1234', locality: 'Példafalva', street: 'Fő utca 1.' },
      registrationNumber: null,
    },
    seatLine: '1234 Példafalva, Fő utca 1.',
    FOUNDING_YEAR: null,
    SAME_AS: ['https://www.facebook.com/pelda'],
    NYITVATARTAS: [{ napok: ['hetfo', 'kedd'], nyit: '08:00', zar: '17:00' }],
    PRIMARY_CITIES: ['Példafalva'],
    SERVICE_AREA_CITIES: ['Példafalva', 'Mintaváros'],
    ...felul,
  }) as unknown as CegNezet;

test('answers the published view, with the Studio company tab as the way to fix it', () => {
  const v = cegOlvas(nezet(), 'https://pelda-studio.example/');
  assert.equal(v.ok, true);
  assert.equal(v.nev, 'Példa Kft.');
  assert.equal(v.telefon, '+36 1 000 0000');
  assert.equal(v.email, 'info@pelda.example');
  assert.equal(v.szekhely, '1234 Példafalva, Fő utca 1.');
  assert.deepEqual(v.terulet, ['Példafalva', 'Mintaváros']);
  assert.deepEqual(v.profilok, ['https://www.facebook.com/pelda']);
  assert.equal(v.nyitvatartas.length, 1);
  assert.equal(v.studioUrl, 'https://pelda-studio.example/studio?tab=ceg&mod=agent');
  assert.match(v.nextStep, /set_company_details/);
});

test('an empty field is null, never an empty string the skill could compare against', () => {
  const r = { ...nezet().REGISTERED_DETAILS, phone: '', email: '  ', seat: null };
  const v = cegOlvas(nezet({ REGISTERED_DETAILS: r, seatLine: null, SAME_AS: [], NYITVATARTAS: [] }), 'https://x.example');
  assert.equal(v.telefon, null);
  assert.equal(v.email, null);
  assert.equal(v.szekhely, null);
  assert.deepEqual(v.profilok, []);
  assert.deepEqual(v.nyitvatartas, []);
});

test('the registration number comes with its kind; none is null (legal-pages D2)', () => {
  const r = nezet().REGISTERED_DETAILS;
  const company = cegOlvas(nezet({ REGISTERED_DETAILS: { ...r, registrationNumber: '01-09-000000' } }), 'https://x.example');
  assert.equal(company.registrationNumber, '01-09-000000');
  assert.equal(company.registrationKind, 'company');
  const none = cegOlvas(nezet({ REGISTERED_DETAILS: { ...r, registrationNumber: null } }), 'https://x.example');
  assert.equal(none.registrationNumber, null);
  assert.equal(none.registrationKind, null);
});
