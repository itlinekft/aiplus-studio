import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

// In the narrow side pane the cards stack as preview, buttons, preview, buttons. The
// pane opened on the Facebook post showed the Instagram post's „Jóváhagyom” right above the Facebook preview. So each
// card is bounded, and its approve button names its own platform.

const read = (p: string): string => readFileSync(new URL(p, import.meta.url), 'utf8');
const PANEL = read('../../components/studio/social-poszt-panel.tsx');

test('SOCIAL-APPROVE-01 the approve button names the platform of its own post', () => {
  const button = /<button[^>]*data-social-jovahagy>([\s\S]*?)<\/button>/.exec(PANEL)?.[1] ?? '';
  assert.match(button, /t\('studio\.socialPost\.approveFor', \{ platform: szabaly\.label \}\)/);
  for (const [lang, expected] of [['hu', 'Jóváhagyom: {platform}'], ['en', 'Approve: {platform}']] as const) {
    const catalogue = JSON.parse(read(`../../../messages/mag/${lang}.json`)) as { studio: { socialPost: Record<string, string> } };
    assert.equal(catalogue.studio.socialPost.approveFor, expected);
  }
});

test('SOCIAL-APPROVE-02 each post card has its own frame around its preview and its buttons', () => {
  const card = /<article id=\{poszt\.id\} className="([^"]*)"/.exec(PANEL)?.[1] ?? '';
  assert.match(card, /(^| )border( |$)/);
  assert.match(card, /(^| )p-3( |$)/);
});
