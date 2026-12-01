/**
 * `studio-i18n-en` 6.1 — the content-store commit messages of `lap-mentes.ts` and `elesites-mentes.ts` stay
 * Hungarian, byte for byte as they were at 4a30d2c. They are a log trail in the tenant's content repo, not
 * person-facing copy (design D7), and the sibling writers are Hungarian too.
 *
 * The pin reads the TypeScript AST: every `message` of a `.commit(…, { message })` call, as source text, in order.
 * `lap-mentes.test.ts` (6.1) runs the save, publish and discard paths and checks the rendered messages.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import ts from 'typescript';

function commitMessages(file: string): string[] {
  const text = readFileSync(new URL(file, import.meta.url), 'utf8');
  const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const out: string[] = [];
  const visit = (node: ts.Node) => {
    if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression) && node.expression.name.text === 'commit') {
      for (const arg of node.arguments) {
        if (!ts.isObjectLiteralExpression(arg)) continue;
        for (const p of arg.properties) {
          if (ts.isPropertyAssignment(p) && ts.isIdentifier(p.name) && p.name.text === 'message') {
            out.push(p.initializer.getText(sf).replace(/\s+/g, ' '));
          }
        }
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return out;
}

test('6.1 lap-mentes.ts: the seven commit messages, Hungarian, as at 4a30d2c', () => {
  assert.deepEqual(commitMessages('./lap-mentes.ts'), [
    // `page-version-history` D4: a version restored into the draft names its commit; the save's line is unchanged.
    "(input.forras ? `studio: ${input.lap.path} (${input.locale}) korábbi változat ${input.forras.oid.slice(0, 7)} a draftba` : `studio: ${input.lap.path} (${input.locale}) mentve a draftba`) + (igazitott.length > 0 ? `; szerkezet igazítva: ${igazitott.join(', ')}` : '')",
    "`studio: draft KÖZZÉTÉVE — ${input.page} (${nyelvek.join(', ')})`",
    "`studio: draft KÖZZÉTÉVE és ÉLESÍTVE — ${input.page} (${nyelvek.join(', ')})`",
    "`studio: draft ELVETVE — ${input.page} (${nyelvek.join(', ')})`",
    '`studio: KÖTEGES ${input.fajta} — ${input.lapok.join(\', \')}`',
    '`studio: menü-kivétel (${input.indok}) — ${input.page}, döntött: ${kivetel.ki}`',
    '`studio: menü-kivétel VISSZAVONVA — ${input.page}`',
  ]);
});

test('6.1 elesites-mentes.ts: the go-live commit message, Hungarian, as at 4a30d2c', () => {
  assert.deepEqual(commitMessages('./elesites-mentes.ts'), ["'oldal: élesítve (Studio, Indulás)'"]);
});
