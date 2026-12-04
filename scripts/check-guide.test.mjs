// Tests of the guide's gate — `studio-ai-guide` D4. Run: node --experimental-strip-types --test scripts/check-guide.test.mjs
// The mutation cases hand `checkGuide` a changed copy of an invented index: each change must turn the gate red.
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { checkGuide, registrationFiles, renderFunctionsPage } from './check-guide.mjs';

const text = (ids) => ({ mcp: { guide: Object.fromEntries(ids.map((id) => [id, { title: 't', ask: 'a', steps: 's', live: 'l' }])) } });

function base() {
  const functions = [
    { id: 'overview', topic: 'content', live: 'read-only', tools: ['get_x'], doorOps: ['allapot'], skills: [] },
    { id: 'edit', topic: 'content', live: 'draft', tools: ['set_x'], doorOps: ['mezoIr'], skills: [] },
    { id: 'publish', topic: 'publish', live: 'person-step', tools: ['wipe_x'], doorOps: ['kozzetetel'], skills: [] },
  ];
  return {
    functions,
    topics: ['content', 'publish'],
    liveModes: ['read-only', 'draft', 'person-step'],
    textParts: ['title', 'ask', 'steps', 'live'],
    tools: new Set(['get_x', 'set_x', 'wipe_x']),
    readOnlyTools: new Set(['get_x']),
    destructiveTools: new Set(['wipe_x']),
    doorOps: new Set(['allapot', 'mezoIr', 'kozzetetel']),
    liveDoorOps: new Set(['kozzetetel']),
    labelKeys: new Set(['publishButton']),
    catalogues: { hu: text(functions.map((x) => x.id)), en: text(functions.map((x) => x.id)) },
  };
}

const errorsOf = (change) => {
  const inputs = base();
  change(inputs);
  return checkGuide(inputs).join('\n');
};

test('GG-01 the invented index is green', () => {
  assert.deepEqual(checkGuide(base()), []);
});

test('GG-02 a registered tool in no function is named', () => {
  assert.match(errorsOf((i) => i.tools.add('new_tool')), /G1 the tool „new_tool” is in no function/);
});

test('GG-03 removing one tool from its function turns the gate red (mutation)', () => {
  assert.match(errorsOf((i) => (i.functions[1] = { ...i.functions[1], tools: [] })), /G1 the tool „set_x” is in no function/);
});

test('GG-04 a function naming a tool that is not registered is named', () => {
  assert.match(errorsOf((i) => (i.functions[0] = { ...i.functions[0], tools: ['get_x', 'ghost'] })), /G1 function „overview” names the tool „ghost”/);
});

test('GG-05 a door operation in no function, and an unknown one', () => {
  assert.match(errorsOf((i) => i.doorOps.add('lapKlonoz')), /G2 the door operation „lapKlonoz” is in no function/);
  assert.match(errorsOf((i) => (i.functions[1] = { ...i.functions[1], doorOps: ['mezoIr', 'nincs'] })), /G2 function „edit” names the door operation „nincs”/);
});

test('GG-06 a missing English text names the function, the part and the language', () => {
  assert.match(errorsOf((i) => delete i.catalogues.en.mcp.guide.edit.steps), /G3 function „edit” has no steps text in en/);
  assert.match(errorsOf((i) => (i.catalogues.hu.mcp.guide.edit.live = '  ')), /G3 function „edit” has no live text in hu/);
  assert.match(errorsOf((i) => (i.catalogues.hu.mcp.guide.stale = { title: 'x' })), /G3 hu has guide text for „stale”, which is no function/);
});

test('GG-07 live modes: read-only with a writing tool, draft with a destructive tool or a live door operation', () => {
  assert.match(errorsOf((i) => (i.functions[0] = { ...i.functions[0], tools: ['get_x', 'set_x'] })), /G4 function „overview” is read-only, but the tool „set_x” writes/);
  assert.match(errorsOf((i) => (i.functions[2] = { ...i.functions[2], live: 'draft' })), /G4 function „publish” is draft, but the tool „wipe_x” is destructive/);
  assert.match(errorsOf((i) => (i.functions[2] = { ...i.functions[2], live: 'draft' })), /G4 function „publish” is draft, but the door operation „kozzetetel” changes the live site/);
});

test('GG-08 ids, topics and live modes are closed', () => {
  assert.match(errorsOf((i) => i.functions.push({ ...i.functions[0] })), /G5 function id „overview” appears twice/);
  assert.match(errorsOf((i) => (i.functions[0] = { ...i.functions[0], id: 'Bad_Id' })), /G5 function id „Bad_Id” is not a kebab word/);
  assert.match(errorsOf((i) => (i.functions[0] = { ...i.functions[0], topic: 'misc' })), /G5 function „overview”: topic „misc”/);
  assert.match(errorsOf((i) => (i.functions[0] = { ...i.functions[0], live: 'live' })), /G5 function „overview”: live mode „live”/);
});

test('GG-09 a placeholder that is no Studio label is named', () => {
  assert.deepEqual(errorsOf((i) => (i.catalogues.hu.mcp.guide.edit.steps = 'a „{publishButton}” gomb')), '');
  assert.match(errorsOf((i) => (i.catalogues.en.mcp.guide.edit.steps = 'press “{saveBtn}”')), /G6 function „edit” steps \(en\) names „\{saveBtn\}”/);
});

test('GG-20 registrationFiles maps each registered tool to the file that registers it', () => {
  const files = registrationFiles([
    { path: 'src/lib/studio/mcp-register/a.ts', text: "server.registerTool(\n    'get_x',\n    {});\nserver.registerTool('set_x', {});" },
    { path: 'src/lib/studio/mcp-register/b.ts', text: "// registerTool(name) in a comment without a quoted name\nserver.registerTool('wipe_x', {});" },
  ]);
  assert.deepEqual([...files], [
    ['get_x', 'src/lib/studio/mcp-register/a.ts'],
    ['set_x', 'src/lib/studio/mcp-register/a.ts'],
    ['wipe_x', 'src/lib/studio/mcp-register/b.ts'],
  ]);
});

test('GG-21 the functions page: every function under its topic with its tools, files, door operations and skills; a topic without a function says so', () => {
  const inputs = base();
  inputs.topics = ['content', 'publish', 'hosting'];
  inputs.functions[0].skills = ['lap-szerkesztes'];
  const page = renderFunctionsPage({ ...inputs, toolFiles: new Map([['get_x', 'reg/a.ts'], ['set_x', 'reg/a.ts']]) });
  assert.match(page, /^<!-- GENERATED by `node --experimental-strip-types scripts\/check-guide\.mjs --write`/);
  assert.match(page, /## content[\s\S]*\| `overview`: t \| nothing changes \| `get_x` \(`reg\/a\.ts`\) \| `allapot` \| `lap-szerkesztes` \|/);
  assert.match(page, /## publish[\s\S]*\| `publish`: t \| the person's button or yes \| `wipe_x` \(not registered\) \| `kozzetetel` \| — \|/);
  assert.match(page, /## hosting\n\nTopic page: \[hosting\.md\]\(hosting\.md\)\.\n\nNo person-facing function/);
  assert.equal(renderFunctionsPage({ ...inputs, toolFiles: new Map() }), renderFunctionsPage({ ...inputs, toolFiles: new Map() }), 'deterministic');
});

test('GG-22 the real repo: the committed functions page is what the index generates (G7)', async () => {
  const { repoInputs } = await import('./check-guide.mjs');
  const inputs = await repoInputs();
  assert.equal(inputs.page, renderFunctionsPage(inputs), 'run node --experimental-strip-types scripts/check-guide.mjs --write');
  for (const fn of inputs.functions) for (const t of fn.tools) assert.ok(inputs.toolFiles.has(t), `${t} has a registering file`);
  assert.ok(inputs.features.length > 0, 'G8 reads the real feature declaration, not an empty list');
});

test('GG-23 a declared feature no function names is refused (G8); one tool named is enough', () => {
  const withFeatures = (features) => checkGuide({ ...base(), features }).join('\n');
  assert.equal(withFeatures([{ id: 'core', tools: ['get_x', 'other_tool'] }]), '');
  assert.match(withFeatures([{ id: 'social', tools: ['post_x'] }]), /G8 the declared feature „social” has no function in the guide/);
  assert.match(withFeatures([{ id: 'screens-only', tools: [] }]), /G8 the declared feature „screens-only”.*declares none/);
});
