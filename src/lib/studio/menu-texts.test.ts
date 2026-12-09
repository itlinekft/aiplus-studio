/**
 * The menu's AI-surface texts say what the code does.
 *
 * `edit_menu` and the door's `menuSzerkeszt` APPLY the plan on the second call with the plan id, after the editor's
 * „igen” (`menu-muvelet.ts`; `menu-mcp.test.ts` and `menu-muvelet.test.ts` prove the write). A text that says only the
 * person can save the menu makes Claude send them to the button on one turn and apply by itself on the next. The
 * Menu tab's own „Menü mentése” button stays the person's other way, so the texts may name it.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { SUGO } from './ajto.ts';

const LANGS = ['hu', 'en'] as const;

const catalogue = (lang: string): unknown =>
  JSON.parse(readFileSync(new URL(`../../../messages/mag/${lang}.json`, import.meta.url), 'utf8'));

const text = (lang: string, path: string): string => {
  const value = path.split('.').reduce<unknown>((o, k) => (o as Record<string, unknown> | undefined)?.[k], catalogue(lang));
  assert.equal(typeof value, 'string', `${lang}: ${path} is missing`);
  return value as string;
};

/** Every text that tells Claude who writes the menu. */
const PATHS = [
  'mcp.tools.edit_menu.returns',
  'mcp.tools.edit_menu.next',
  'mcp.params.edit_menu.tervAzonosito',
  'studio.siteStructure.menuPlanNote',
  'mcp.door.help.menuSzerkeszt',
  'mcp.tools.create_page.next',
  'mcp.tools.create_page_template.next',
] as const;

/** The sentences that deny the second phase. */
const DENIALS: Record<(typeof LANGS)[number], RegExp> = {
  hu: /szemely_teszi_elesre`?: a menüt|a menüt a szerkesztő menti|ott ő viszi fel|Azonosítós második hívás nincs|az alkalmazás a szerkesztő|a menüpontot a szerkesztő teszi fel|menüpontot a szerkesztő tesz rá/i,
  en: /szemely_teszi_elesre`?: the editor|the editor saves the menu|they upload it there|A second call with an identifier returns|the apply is the editor|the editor puts the menu item/i,
};

/** The three texts of the box name the apply itself. */
const APPLIES: Record<(typeof LANGS)[number], RegExp> = { hu: /alkalmaz/i, en: /appl/i };
const MUST_NAME_APPLY = [
  'mcp.tools.edit_menu.returns',
  'mcp.params.edit_menu.tervAzonosito',
  'studio.siteStructure.menuPlanNote',
  'mcp.door.help.menuSzerkeszt',
] as const;

test('MT-01 no menu text says that only the person can write the menu', () => {
  for (const lang of LANGS) {
    for (const path of PATHS) assert.doesNotMatch(text(lang, path), DENIALS[lang], `${lang}: ${path}`);
  }
});

test('MT-02 the texts name the second call that applies, after the yes', () => {
  for (const lang of LANGS) {
    for (const path of MUST_NAME_APPLY) assert.match(text(lang, path), APPLIES[lang], `${lang}: ${path}`);
    for (const path of ['mcp.params.edit_menu.tervAzonosito', 'studio.siteStructure.menuPlanNote']) {
      assert.match(text(lang, path), /igen/i, `${lang}: ${path} must ask for the yes first`);
    }
  }
});

test('MT-03 the person\'s own button is still named where the plan is explained', () => {
  assert.match(text('hu', 'studio.siteStructure.menuPlanNote'), /Menü mentése/);
  assert.match(text('en', 'studio.siteStructure.menuPlanNote'), /Save Menu/i);
});

/**
 * The page operations of the door apply the same way: the second call with the plan id writes, after the editor's yes
 * (`destruktivMuvelet`, `kotegesMuvelet`). No help text may say that only the editor's button applies or publishes.
 */
const BUTTON_ONLY: Record<(typeof LANGS)[number], RegExp> = {
  hu: /(alkalmazás|publikálni) a szerkesztő gombja/i,
  en: /(apply|publishing) is the editor’s button/i,
};

test('MT-04 no door help says the apply or the publishing is only the editor\'s button', () => {
  for (const lang of LANGS) {
    for (const [name, help] of Object.entries((catalogue(lang) as { mcp: { door: { help: Record<string, string> } } }).mcp.door.help)) {
      assert.doesNotMatch(help, BUTTON_ONLY[lang], `${lang}: mcp.door.help.${name}`);
    }
  }
  for (const [name, help] of Object.entries(SUGO)) assert.doesNotMatch(help, BUTTON_ONLY.hu, `SUGO: ${name}`);
});

/** The two texts about a page's or an article's publishing: the door applies after the yes, the buttons stay. */
const PUBLISH_TEXTS = ['studio.siteStructure.publishingNote', 'mcp.next.writerContext.humanStep'] as const;
const PLAN_ONLY: Record<(typeof LANGS)[number], RegExp> = {
  hu: /csak a tervet adja|a gombot a szerkesztő nyomja meg/i,
  en: /only (returns|give)s? the plan|the editor presses the button/i,
};

test('MT-05 the publishing texts say the door applies after the yes, not that only the button can', () => {
  for (const lang of LANGS) {
    for (const path of PUBLISH_TEXTS) {
      assert.doesNotMatch(text(lang, path), PLAN_ONLY[lang], `${lang}: ${path}`);
      assert.match(text(lang, path), APPLIES[lang], `${lang}: ${path}`);
      assert.match(text(lang, path), /igen/i, `${lang}: ${path} must ask for the yes first`);
    }
  }
});
