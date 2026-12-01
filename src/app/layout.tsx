// Root layout is a passthrough: <html>/<body> live in app/[locale]/layout.tsx
// because the lang attribute is locale-dependent. Every page routes through the
// [locale] segment (enforced by middleware), so the rendered tree always has a
// single html/body from the locale layout. (next-intl [locale] pattern.)
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return children;
}
