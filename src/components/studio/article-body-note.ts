import { createElement } from 'react';

/**
 * The values of `studio.article.bodyNote`. `{kod}` is an ICU argument, not a tag: it takes the element
 * itself. A function there is rendered as nothing, and the sentence loses the tool name.
 */
export const BODY_NOTE_VALUES = {
  kod: createElement('code', { key: 'kod', className: 'font-mono' }, 'cikk_blokk_ir'),
};
