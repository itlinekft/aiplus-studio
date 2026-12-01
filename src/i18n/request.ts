import { getRequestConfig } from 'next-intl/server';
import { hasLocale } from 'next-intl';
import { routing } from './routing';

// Per-request message loading. `setRequestLocale()` (called in every layout and
// page — design D12) keeps the tree statically rendered; this config resolves
// the active locale and loads its string catalogue. Structured data (the 12
// object arrays) lives in src/data/*.ts, NOT here (design D3).
export default getRequestConfig(async ({ requestLocale }) => {
  const requested = await requestLocale;
  const locale = hasLocale(routing.locales, requested) ? requested : routing.defaultLocale;

  return {
    locale,
    // A mag- és a bérlő-katalógus egyesítve; ütközésnél a bérlő nyer (studio-packaging D3).
    messages: (await import(`./katalogus/${locale}`)).default,
  };
});
