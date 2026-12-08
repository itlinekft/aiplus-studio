/** `studio-article-frame` is `plain.tsx` or `designed.tsx`, chosen at build time (`next.config.ts`). */
declare module 'studio-article-frame' {
  import type { ReactNode } from 'react';
  import type { Locale } from '@/i18n/routing';

  export function ArticleDocumentShell(props: { lang: string; locale: Locale; children: ReactNode }): ReactNode;
  export function ArticleFrame(props: { locale: Locale; children: ReactNode }): ReactNode;
}
