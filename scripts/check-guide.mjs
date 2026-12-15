// THE GUIDE'S GATE — `studio-ai-guide` D4.
//
// The function index (`src/lib/studio/guide/functions.ts`) is what the person's Claude is told about the Studio
// (`studio_get_guide`) and what the open repo's developer page is generated from. A function the index lacks is a
// function the person's Claude cannot explain, so the gate measures the index against the code surface itself:
//
//   G1 every registered Studio tool (`STUDIO_TOOLS`) is in a function, and every tool a function names exists;
//   G2 every door operation (`SUGO` plus `sugo`) is in a function, and every operation a function names exists;
//   G3 every function has its `title`, `ask`, `steps` and `live` text in `messages/mag/hu.json` and `en.json`;
//   G4 a `read-only` function names only read-only tools; a function that is not `person-step` names no destructive
//      tool and no door operation that changes the live site (`ELESRE_HATO_AJTO_METODUSOK`);
//   G5 ids are unique kebab words, topics and live modes are from the closed lists;
//   G6 a `{placeholder}` in the text is a Studio label (`UI_LABEL_KEYS`), so a button is named as the pane names it;
//   G7 the developer's map `docs/guide/functions.md` is what the index generates (design D5);
//   G8 every feature declared in `src/lib/studio/feature-surface.ts` has a function that names one of its tools.
//
// It reads core files only, so it passes in a tenant tree.
//   node --experimental-strip-types scripts/check-guide.mjs          # check
//   node --experimental-strip-types scripts/check-guide.mjs --write  # regenerate docs/guide/functions.md
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';

const TAG = '[check:guide]';
export const FUNCTIONS_PAGE = 'docs/guide/functions.md';
const REGENERATE = 'node --experimental-strip-types scripts/check-guide.mjs --write';
const REGISTER_DIR = 'src/lib/studio/mcp-register';
const DOOR_FILE = 'src/lib/studio/ajto.ts';

/** A dotted catalogue key's string value, or `undefined`. */
function lookup(messages, key) {
  let v = messages;
  for (const part of key.split('.')) {
    if (v === null || typeof v !== 'object') return undefined;
    v = v[part];
  }
  return v;
}

/**
 * The gate's checks, pure: every input is passed in, so the mutation test can hand it a changed index.
 * Returns the error sentences; an empty list is green.
 */
export function checkGuide({ functions, topics, liveModes, textParts, tools, readOnlyTools, destructiveTools, doorOps, liveDoorOps, labelKeys, catalogues, features = [] }) {
  const errors = [];
  const seenIds = new Set();
  const toolOwner = new Map();
  const opOwner = new Map();

  for (const fn of functions) {
    if (!/^[a-z][a-z0-9]*(-[a-z0-9]+)*$/.test(fn.id)) errors.push(`G5 function id „${fn.id}” is not a kebab word`);
    if (seenIds.has(fn.id)) errors.push(`G5 function id „${fn.id}” appears twice`);
    seenIds.add(fn.id);
    if (!topics.includes(fn.topic)) errors.push(`G5 function „${fn.id}”: topic „${fn.topic}” is not one of ${topics.join(', ')}`);
    if (!liveModes.includes(fn.live)) errors.push(`G5 function „${fn.id}”: live mode „${fn.live}” is not one of ${liveModes.join(', ')}`);

    for (const t of fn.tools) {
      if (!tools.has(t)) errors.push(`G1 function „${fn.id}” names the tool „${t}”, which is not registered`);
      if (!toolOwner.has(t)) toolOwner.set(t, fn.id);
      if (fn.live === 'read-only' && tools.has(t) && !readOnlyTools.has(t)) {
        errors.push(`G4 function „${fn.id}” is read-only, but the tool „${t}” writes`);
      }
      if (fn.live !== 'person-step' && destructiveTools.has(t)) {
        errors.push(`G4 function „${fn.id}” is ${fn.live}, but the tool „${t}” is destructive: mark it person-step`);
      }
    }
    for (const op of fn.doorOps) {
      if (!doorOps.has(op)) errors.push(`G2 function „${fn.id}” names the door operation „${op}”, which the door does not have`);
      if (!opOwner.has(op)) opOwner.set(op, fn.id);
      if (fn.live !== 'person-step' && liveDoorOps.has(op)) {
        errors.push(`G4 function „${fn.id}” is ${fn.live}, but the door operation „${op}” changes the live site: mark it person-step`);
      }
    }
    for (const [lang, messages] of Object.entries(catalogues)) {
      for (const part of textParts) {
        const v = lookup(messages, `mcp.guide.${fn.id}.${part}`);
        if (typeof v !== 'string' || v.trim() === '') {
          errors.push(`G3 function „${fn.id}” has no ${part} text in ${lang} (mcp.guide.${fn.id}.${part})`);
          continue;
        }
        for (const m of v.matchAll(/\{([A-Za-z]+)\}/g)) {
          if (!labelKeys.has(m[1])) errors.push(`G6 function „${fn.id}” ${part} (${lang}) names „{${m[1]}}”, which is no Studio label (UI_LABEL_KEYS)`);
        }
      }
    }
  }

  for (const t of [...tools].sort()) if (!toolOwner.has(t)) errors.push(`G1 the tool „${t}” is in no function of the guide`);
  for (const op of [...doorOps].sort()) if (!opOwner.has(op)) errors.push(`G2 the door operation „${op}” is in no function of the guide`);
  for (const [lang, messages] of Object.entries(catalogues)) {
    const guide = lookup(messages, 'mcp.guide');
    if (guide && typeof guide === 'object') {
      for (const id of Object.keys(guide)) if (!seenIds.has(id)) errors.push(`G3 ${lang} has guide text for „${id}”, which is no function`);
    }
  }
  // G8: every declared feature (`feature-surface.ts`) has a function: one that names at least one of its tools. A feature
  // with screens but no tool has no way into the guide, so it is named too.
  const namedTools = new Set(functions.flatMap((fn) => fn.tools));
  for (const feature of features) {
    if (!feature.tools.some((t) => namedTools.has(t))) {
      errors.push(`G8 the declared feature „${feature.id}” has no function in the guide: add a function that names one of its tools${feature.tools.length ? '' : ' (it declares none: give it a tool or a function of its own)'}`);
    }
  }
  return errors;
}

/**
 * The tool → registering file map: every `registerTool('<name>'` in the per-feature registration files.
 * `sources` is `[{ path, text }]`, repo-relative paths.
 */
export function registrationFiles(sources) {
  const files = new Map();
  for (const { path, text } of sources) {
    for (const m of text.matchAll(/registerTool\(\s*'([a-z0-9_]+)'/g)) files.set(m[1], path);
  }
  return files;
}

const LIVE_WORDS = { 'read-only': 'nothing changes', draft: 'writes a draft', 'person-step': "the person's button or yes" };

/**
 * The developer's map of the functions (design D5): per topic, each function with its tools (and the file that registers
 * each), its door operations and its editor skills. Pure, so the gate compares it and `--write` writes it.
 */
export function renderFunctionsPage({ functions, topics, toolFiles, catalogues }) {
  const code = (x) => `\`${x}\``;
  const title = (id) => lookup(catalogues.en, `mcp.guide.${id}.title`) ?? id;
  const lines = [
    `<!-- GENERATED by \`${REGENERATE}\` from src/lib/studio/guide/functions.ts — do not edit by hand. check:guide (G7) fails when this page is stale. -->`,
    '',
    '# Studio functions — from what a person asks to the code that does it',
    '',
    "Each row is one function a person can ask their Claude for in the Studio. Their Claude reads the same list through the",
    "`studio_get_guide` MCP tool, with the steps in the person's language; this page is the developer's view of it: which",
    `MCP tools carry the function and where each is registered, which door operations of the Studio pane (${code(DOOR_FILE)})`,
    'it uses, and which editor-plugin skills teach it. "Live" says what the function does to the public site.',
    '',
    'A new tool or door operation goes into a row of `src/lib/studio/guide/functions.ts` with its text in',
    '`messages/mag/{hu,en}.json` (`mcp.guide.<id>`), or `npm run check:guide` fails. See [AGENTS.md](../../AGENTS.md) for the',
    'topic pages.',
  ];
  for (const topic of topics) {
    const rows = functions.filter((fn) => fn.topic === topic);
    lines.push('', `## ${topic}`, '', `Topic page: [${topic}.md](${topic}.md).`, '');
    if (rows.length === 0) {
      lines.push('No person-facing function: this topic is about the code and the hosting, not the Studio pane.');
      continue;
    }
    lines.push('| Function | Live | MCP tools (registered in) | Door operations | Editor skills |', '|---|---|---|---|---|');
    for (const fn of rows) {
      const tools = fn.tools.length ? fn.tools.map((t) => `${code(t)} (${toolFiles.get(t) ? code(toolFiles.get(t)) : 'not registered'})`).join('<br>') : '—';
      const ops = fn.doorOps.length ? fn.doorOps.map(code).join(', ') : '—';
      const skills = fn.skills.length ? fn.skills.map(code).join(', ') : '—';
      lines.push(`| ${code(fn.id)}: ${title(fn.id)} | ${LIVE_WORDS[fn.live] ?? fn.live} | ${tools} | ${ops} | ${skills} |`);
    }
  }
  return `${lines.join('\n')}\n`;
}

/** The inputs from the repo's own files. */
export async function repoInputs(root = new URL('..', import.meta.url)) {
  const guide = await import(new URL('src/lib/studio/guide/functions.ts', root).href);
  const katalogus = await import(new URL('src/lib/studio/tool-katalogus.ts', root).href);
  const ajto = await import(new URL('src/lib/studio/ajto.ts', root).href);
  const surface = await import(new URL('src/lib/studio/feature-surface.ts', root).href);
  const read = (p) => JSON.parse(readFileSync(fileURLToPath(new URL(p, root)), 'utf8'));
  const studioTools = katalogus.STUDIO_TOOLS;
  return {
    functions: guide.GUIDE_FUNCTIONS,
    topics: [...guide.GUIDE_TOPICS],
    liveModes: [...guide.GUIDE_LIVE_MODES],
    textParts: [...guide.GUIDE_TEXT_PARTS],
    tools: new Set(studioTools.map((t) => t.name)),
    readOnlyTools: new Set(studioTools.filter((t) => t.annotations.readOnlyHint).map((t) => t.name)),
    destructiveTools: new Set(studioTools.filter((t) => !t.annotations.readOnlyHint && t.annotations.destructiveHint).map((t) => t.name)),
    // `SUGO`'s keys are the signatures (`mezoIr(blokkId, ut, ertek)`); the operation is the name before the bracket.
    doorOps: new Set([...Object.keys(ajto.SUGO).map((k) => k.split('(')[0].trim()), 'sugo']),
    liveDoorOps: new Set(ajto.ELESRE_HATO_AJTO_METODUSOK),
    labelKeys: new Set(Object.keys(katalogus.UI_LABEL_KEYS)),
    catalogues: { hu: read('messages/mag/hu.json'), en: read('messages/mag/en.json') },
    features: surface.FEATURES.map((x) => ({ id: x.id, tools: [...x.tools] })),
    toolFiles: registrationFiles(
      readdirSync(fileURLToPath(new URL(`${REGISTER_DIR}/`, root)))
        .filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts'))
        .sort()
        .map((f) => ({ path: `${REGISTER_DIR}/${f}`, text: readFileSync(fileURLToPath(new URL(`${REGISTER_DIR}/${f}`, root)), 'utf8') })),
    ),
    page: (() => {
      try {
        return readFileSync(fileURLToPath(new URL(FUNCTIONS_PAGE, root)), 'utf8').replace(/\r\n/g, '\n');
      } catch {
        return null;
      }
    })(),
    root,
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const inputs = await repoInputs();
  const expectedPage = renderFunctionsPage(inputs);
  if (process.argv.includes('--write')) {
    writeFileSync(fileURLToPath(new URL(FUNCTIONS_PAGE, inputs.root)), expectedPage);
    console.log(`${TAG} wrote ${FUNCTIONS_PAGE}`);
    process.exit(0);
  }
  const errors = checkGuide(inputs);
  if (inputs.page === null) errors.push(`G7 ${FUNCTIONS_PAGE} is missing: run ${REGENERATE}`);
  else if (inputs.page !== expectedPage) errors.push(`G7 ${FUNCTIONS_PAGE} is stale against the index: run ${REGENERATE}`);
  for (const e of errors) console.error(`${TAG} ERROR ${e}`);
  if (errors.length > 0) {
    console.error(`${TAG} ${errors.length} error(s): the guide does not cover the Studio as built (src/lib/studio/guide/functions.ts, messages/mag/*.json mcp.guide)`);
    process.exit(1);
  }
  console.log(`${TAG} OK: ${inputs.functions.length} functions cover every registered tool and door operation, in hu and en`);
}
