import type { routing } from '@/i18n/routing';
import type magMessages from '../messages/mag/hu.json';
import type tenantMessages from '../messages/tenant/hu.json';

// Type augmentation so `t('meta.title')` key paths stay checked against the HU
// (canonical) catalogue (task 3.5) — the mag and the bérlő file together (studio-packaging D3). Note: this covers STRING key paths only —
// object arrays are deliberately NOT in the catalogues (design D3); they live in
// src/data/*.ts as fully-typed modules.
declare module 'next-intl' {
  interface AppConfig {
    Locale: (typeof routing.locales)[number];
    Messages: typeof magMessages & typeof tenantMessages;
  }
}
