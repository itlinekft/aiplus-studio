/**
 * A CSATLAKOZÓ-LAP (`/mcp`) SZAKASZAI — `content-pages-wave3` 2.1.
 *
 * ⚠ KÜLÖN FÁJL, mert a `src/lib/mcp/publikus.test.ts` 6.5/6.7 állításai a lap FORRÁSÁT olvassák
 * (a route + ez a fájl): a leltár a `PUBLIC_TOOLS`-ból, az út a `MCP_VEGPONT_UT`-ből jön, tool-név
 * kézzel sehol, és nincs kliens-határ. Egy vegyes blokk-fájlban ezek az állítások más lapok
 * kódjára is illeszkednének.
 */
import type { ReactNode } from 'react';

import PageSection, { SECTION_TITLE } from '@/tenant/layout/components/PageSection';
import { SITE_URL } from '@/lib/seo';
import { azonossag } from '@/tenant/identity';
import { PUBLIC_TOOLS } from '@/lib/mcp/publikus-katalogus';
import { LLMS_TXT_UT, MCP_VEGPONT_UT } from '@/lib/mcp/vegpont';
import type { McpConnectorProps } from '@/lib/blocks/explainer-blocks';
import { Mezo } from './Mezo';
import { BULLET } from './explainerBlocks';
import type { BlockComponentProps } from './solutionBlocks';

// ── A csatlakozó-lap (`/mcp`) ─────────────────────────────────────────────────
//
// ⚠ A VÉGPONT-URL, A KÉT KÓDRÉSZLET ÉS AZ ESZKÖZ-LISTA KÓDBÓL JÖN, nem a dokumentumból: a lap a
// valódi szervert írja le, és egy szerkesztői mező, ami a végpont címét tartja, elsodródhatna
// tőle. A próza (címek, magyarázatok, feliratok) a dokumentumé.
const VEGPONT_URL = `${SITE_URL}${MCP_VEGPONT_UT}`;
const KONFIG = `{
  "mcpServers": {
    "${azonossag.id}": {
      "type": "http",
      "url": "${VEGPONT_URL}"
    }
  }
}`;
const CLI = `claude mcp add --transport http ${azonossag.id} ${VEGPONT_URL}`;
const CODE_BOX =
  'overflow-x-auto border border-border bg-bg-card focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent';

export function McpConnectorBlock({ props: c, locale, blockId: b }: BlockComponentProps<McpConnectorProps>): ReactNode {
  const title = (id: string, ut: string, text: string) => (
    <h2 id={id} className={SECTION_TITLE}>
      <Mezo b={b} ut={ut}>
        {text}
      </Mezo>
    </h2>
  );
  const body = (ut: string, text: string, extra = '') => (
    <p className={`${extra}measure text-text-secondary leading-relaxed`}>
      <Mezo b={b} ut={ut}>
        {text}
      </Mezo>
    </p>
  );
  return (
    <>
      <PageSection alt title={title('vegpont', 'endpoint/title', c.endpoint.title)}>
        {body('endpoint/body', c.endpoint.body)}
        <p className="mt-6">
          <code className="font-mono text-base sm:text-lg text-text-primary break-all">{VEGPONT_URL}</code>
        </p>
        {body('endpoint/slash', c.endpoint.slash, 'mt-6 ')}
      </PageSection>

      <PageSection wide title={title('beallitas', 'setup/title', c.setup.title)}>
        {body('setup/body', c.setup.body)}
        <div tabIndex={0} role="group" aria-label={c.setup.codeLabel} className={`mt-6 ${CODE_BOX}`}>
          <pre className="p-4 font-mono text-sm leading-relaxed text-text-primary">
            <code>{KONFIG}</code>
          </pre>
        </div>
        {body('setup/cliTitle', c.setup.cliTitle, 'mt-8 ')}
        <div tabIndex={0} role="group" aria-label={c.setup.codeLabel} className={`mt-4 ${CODE_BOX}`}>
          <pre className="p-4 font-mono text-sm leading-relaxed text-text-primary">
            <code>{CLI}</code>
          </pre>
        </div>
      </PageSection>

      <PageSection alt title={title('leltar', 'tools/title', c.tools.title)}>
        {body('tools/body', c.tools.body)}
        <dl className="mt-8 flex flex-col gap-6">
          {PUBLIC_TOOLS.map((tool) => (
            <div key={tool.name}>
              <dt className="flex flex-wrap items-baseline gap-3">
                <code className="font-mono text-text-primary">{tool.name}</code>
                {tool.readOnly ? (
                  <span className="text-xs uppercase tracking-[0.12em] text-text-secondary">
                    <Mezo b={b} ut="tools/readOnly">
                      {c.tools.readOnly}
                    </Mezo>
                  </span>
                ) : null}
              </dt>
              <dd className="mt-2 measure text-text-secondary leading-relaxed">{tool.summary[locale]}</dd>
            </div>
          ))}
        </dl>
      </PageSection>

      <PageSection title={title('korlatok', 'limits/title', c.limits.title)}>
        {body('limits/body', c.limits.body)}
        <ul className="mt-6 measure flex flex-col gap-3">
          {c.limits.items.map((item, i) => (
            <li key={i} className="flex gap-4">
              {BULLET}
              <span className="text-text-primary leading-relaxed">
                <Mezo b={b} ut={`limits/items/${i}`}>
                  {item}
                </Mezo>
              </span>
            </li>
          ))}
        </ul>
      </PageSection>

      <PageSection alt title={title('terheles', 'load/title', c.load.title)}>
        {body('load/body', c.load.body)}
      </PageSection>

      <PageSection title={title('llms-txt', 'otherSurface/title', c.otherSurface.title)}>
        {body('otherSurface/body', c.otherSurface.body)}
        <p className="mt-6">
          <a href={LLMS_TXT_UT} className="link-inline">
            <Mezo b={b} ut="otherSurface/link">
              {c.otherSurface.link}
            </Mezo>
          </a>
        </p>
      </PageSection>
    </>
  );
}
