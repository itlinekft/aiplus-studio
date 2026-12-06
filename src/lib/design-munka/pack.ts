/**
 * THE DESIGN PACK ON THE CLIENT (owner, 2026-11-08: the conversion's model step runs on the client's machine,
 * on the client's own Claude). The worker still runs everything that is code (extraction, the page plan, the gates,
 * the install); the one narrow model task left (the skin pack, `services/design/src/tema/lean/run.ts`) is parked next
 * to the job, and the client's Claude answers it through two MCP tools:
 *
 * - `get_design_pack`: the waiting pack. The overview carries the input files themselves, packed into batches of at
 *   most `BATCH_CHARS` (the measured skin pack, 45k characters, is one batch, so one call); `batch` reads a later
 *   batch, and `file` / `part` still read a single file;
 * - `submit_design_pack`: all output files in one call (`files`), with `done` in the same call; one file at a time
 *   (`file` / `content`) still works. Only the pack's own output paths are taken (principle 12), each and all of them
 *   size-capped; the worker's gates judge the result as before.
 *
 * Why batches : Cowork asks the person to allow every call of these tools, and the first run on
 * a Windows test machine needed about 25 clicks (14 reads, 9 submits, the close). Batched, the skin pack is one read and one submit.
 *
 * Store keys (beside the job record, which keeps its closed shape, so an older Studio still reads the job):
 * `design/munkak/<id>/pack.json` (written by the worker through the GitHub API) and `design/munkak/<id>/answer.json`
 * (written here). Logs carry ids, paths and counts, never the pack's or the answer's text (principle 8).
 *
 * ⚠ Imports are RELATIVE (Node tests load this module).
 */
import { ContentStoreConflictError, type ContentStore } from '../content-store/contract.ts';
import { requireCapability } from '../studio/authz.ts';
import { withAudit } from '../studio/audit/index.ts';
import { assertContentWriteScope } from '../studio/content-scope.ts';
import { MUNKA_ID_RE, MUNKA_MAPPA, POLL_AFTER_SECONDS, type DesignMunka } from './munka.ts';
import { designMunkaOlvas, hibaHibabol, type MunkaHiba, type MunkaIroFuggosegek, type MunkaOlvasoFuggosegek } from './tar.ts';

const TAG = '[design-pack]';

export const packKey = (job: string) => `${MUNKA_MAPPA}/${job}/pack.json`;
export const answerKey = (job: string) => `${MUNKA_MAPPA}/${job}/answer.json`;

/** One part of an input file: a tool answer stays readable in one go. */
export const PART_CHARS = 30_000;
/**
 * One batch of input text in a tool answer. Measured on a Windows test machine (2026-11-08): the skin pack's inputs are 45k characters;
 * kept well under the 25k-token cap a Claude client puts on one tool answer.
 */
export const BATCH_CHARS = 60_000;
/** Output files in one submit call. */
export const SUBMIT_FILES_MAX = 20;
/** The longest output file taken, in characters (the measured skin's longest file was ~10k). */
export const FILE_MAX = 200_000;
/** All output files of one answer together. */
export const ANSWER_MAX = 600_000;

export type DesignPack = {
  readonly v: 1;
  readonly job: string;
  /** The pack's id in the run (`skin`, `section:…`); an answer belongs to exactly one. */
  readonly pack: string;
  /** The model the pack was written for (advice: the client's Claude may run another). */
  readonly model: string;
  readonly instruction: string;
  readonly inputs: Readonly<Record<string, string>>;
  readonly outputs: readonly string[];
  readonly issued: string;
};

export type PackAnswer = {
  readonly v: 1;
  readonly job: string;
  readonly pack: string;
  readonly files: Readonly<Record<string, string>>;
  readonly done: boolean;
  readonly updated: string;
};

const obj = (x: unknown): x is Record<string, unknown> => x !== null && typeof x === 'object' && !Array.isArray(x);
const only = (x: Record<string, unknown>, keys: readonly string[]) => Object.keys(x).every((k) => keys.includes(k));
const iso = (x: unknown): x is string => typeof x === 'string' && !Number.isNaN(Date.parse(x));
const textMap = (x: unknown): x is Record<string, string> => obj(x) && Object.values(x).every((v) => typeof v === 'string');
const PACK_ID_RE = /^[\w:.#/-]{1,200}$/;

/** The checked pack, or `null` (logged with the id) when the document is not exactly the closed shape. */
export function readPack(job: string, x: unknown): DesignPack | null {
  const ok =
    obj(x) &&
    only(x, ['v', 'job', 'pack', 'model', 'instruction', 'inputs', 'outputs', 'issued']) &&
    x.v === 1 &&
    x.job === job &&
    typeof x.pack === 'string' &&
    PACK_ID_RE.test(x.pack) &&
    typeof x.model === 'string' &&
    typeof x.instruction === 'string' &&
    textMap(x.inputs) &&
    Array.isArray(x.outputs) &&
    x.outputs.length > 0 &&
    x.outputs.every((o) => typeof o === 'string' && o.length > 0) &&
    iso(x.issued);
  if (!ok) {
    console.warn(`${TAG} ${job}: the stored pack is not the closed shape — treated as absent`);
    return null;
  }
  const p = x as DesignPack;
  return { v: 1, job, pack: p.pack, model: p.model, instruction: p.instruction, inputs: { ...p.inputs }, outputs: [...p.outputs], issued: p.issued };
}

export function readAnswer(job: string, x: unknown): PackAnswer | null {
  const ok = obj(x) && only(x, ['v', 'job', 'pack', 'files', 'done', 'updated']) && x.v === 1 && x.job === job && typeof x.pack === 'string' && textMap(x.files) && typeof x.done === 'boolean' && iso(x.updated);
  if (!ok) {
    console.warn(`${TAG} ${job}: the stored answer is not the closed shape — treated as absent`);
    return null;
  }
  const a = x as PackAnswer;
  return { v: 1, job, pack: a.pack, files: { ...a.files }, done: a.done, updated: a.updated };
}

async function readJson(store: ContentStore, key: string): Promise<unknown> {
  const d = await store.read(key);
  if (!d) return undefined;
  try {
    return JSON.parse(new TextDecoder().decode(d.bytes));
  } catch {
    return null;
  }
}

/** The job's waiting pack and the answer that belongs to it (an answer to an earlier pack is not this one's). */
export async function packState(store: ContentStore, job: string): Promise<{ readonly pack: DesignPack | null; readonly answer: PackAnswer | null }> {
  if (!MUNKA_ID_RE.test(job)) return { pack: null, answer: null };
  const rawPack = await readJson(store, packKey(job));
  const pack = rawPack === undefined ? null : readPack(job, rawPack);
  if (!pack) return { pack: null, answer: null };
  const rawAnswer = await readJson(store, answerKey(job));
  const answer = rawAnswer === undefined ? null : readAnswer(job, rawAnswer);
  return { pack, answer: answer && answer.pack === pack.pack ? answer : null };
}

/** What `get_design_job` adds while a pack waits for the client's Claude; `null` when nothing waits. */
export type PackWaiting = { readonly pack: string; readonly outputs: number; readonly received: number };

export async function packWaiting(store: ContentStore, m: DesignMunka): Promise<PackWaiting | null> {
  return (await packFlow(store, m)).waiting;
}

/**
 * The pack flow `get_design_job` reports: the waiting pack, or when the last pack's answer was closed. A run sends
 * one pack after another, and the worker publishes the next one within seconds of an answer (measured: about 12 s),
 * so a recent answer means the next pack is close.
 */
export type PackFlow = { readonly waiting: PackWaiting | null; readonly answeredAt: string | null };

export async function packFlow(store: ContentStore, m: DesignMunka): Promise<PackFlow> {
  if (m.allapot !== 'fut') return { waiting: null, answeredAt: null };
  const s = await packState(store, m.id);
  if (!s.pack) return { waiting: null, answeredAt: null };
  if (s.answer?.done) return { waiting: null, answeredAt: s.answer.updated };
  return { waiting: { pack: s.pack.pack, outputs: s.pack.outputs.length, received: Object.keys(s.answer?.files ?? {}).length }, answeredAt: null };
}

const fail = (error: MunkaHiba['error'], message: string, nextStep: string): MunkaHiba => ({ ok: false, error, message, nextStep });

const parts = (s: string) => Math.max(1, Math.ceil(s.length / PART_CHARS));

/** One piece of an input file inside a batch. */
export type BatchPiece = { readonly file: string; readonly part: number; readonly parts: number; readonly text: string };

/** The pack's inputs cut into `PART_CHARS` pieces, packed in order into batches of at most `BATCH_CHARS`. */
export function inputBatches(inputs: Readonly<Record<string, string>>): BatchPiece[][] {
  const out: BatchPiece[][] = [];
  let cur: BatchPiece[] = [];
  let size = 0;
  for (const [file, text] of Object.entries(inputs)) {
    const total = parts(text);
    for (let part = 1; part <= total; part++) {
      const piece = text.slice((part - 1) * PART_CHARS, part * PART_CHARS);
      if (cur.length > 0 && size + piece.length > BATCH_CHARS) {
        out.push(cur);
        cur = [];
        size = 0;
      }
      cur.push({ file, part, parts: total, text: piece });
      size += piece.length;
    }
  }
  if (cur.length > 0) out.push(cur);
  return out;
}

const NO_PACK = () =>
  fail(
    'no_pack',
    'Ennél a design-munkánál most nincs rád váró lépés.',
    'Nézd meg a get_design_job hívással, hol tart a munka. Ha a válaszában `pack` szerepel, akkor hívd újra ezt a toolt.',
  );

async function waitingJob(f: MunkaOlvasoFuggosegek, id: string | undefined): Promise<{ readonly m: DesignMunka; readonly pack: DesignPack; readonly answer: PackAnswer | null } | MunkaHiba> {
  const r = await designMunkaOlvas(f, id === undefined ? {} : { id });
  if (!r.ok) return r;
  if (r.munka.allapot !== 'fut') return NO_PACK();
  const s = await packState(f.store, r.munka.id);
  if (!s.pack) return NO_PACK();
  return { m: r.munka, pack: s.pack, answer: s.answer };
}

const SUBMIT_STEP =
  'Végezd el, amit az `instruction` kér, és az összes kimeneti fájlt egyetlen submit_design_pack hívással küldd be: `pack`, ' +
  'a `files` listában fájlonként `file` és a teljes `content`, és ugyanabban a hívásban `done: true`. Az `outputs` lista ' +
  'minden fájlját küldd be, kihagyni csak azt szabad, amit az `instruction` megenged. Más fájl hiánya egy javító kört okoz. Az élő oldal ettől nem változik: a munkás ellenőrzi és az előnézetre teszi.';

/**
 * A waiting pack's overview: its id, instruction, input list, outputs, what was already received, and the first
 * batch of input files. `get_design_pack` returns it without parameters; `submit_design_pack` and `get_design_job`
 * carry the same object as `next` when the next pack is ready (`hold.ts`), so the pack needs no call of its own.
 */
export function packOverview(pack: DesignPack, answer: PackAnswer | null): Record<string, unknown> & { readonly batches: number } {
  const batches = inputBatches(pack.inputs);
  return {
    pack: pack.pack,
    model: pack.model,
    instruction: pack.instruction,
    inputs: Object.entries(pack.inputs).map(([file, text]) => ({ file, chars: text.length, parts: parts(text) })),
    outputs: pack.outputs,
    received: Object.keys(answer?.files ?? {}),
    batch: 1,
    batches: batches.length,
    files: batches[0] ?? [],
    nextStep:
      batches.length > 1
        ? `A bemeneti fájlok ${batches.length} kötegben jönnek, ez az 1. Olvasd be a többit ezzel a toollal, \`batch: 2\`-től \`batch: ${batches.length}\`-ig. Utána: ${SUBMIT_STEP}`
        : `Minden bemeneti fájl ebben a válaszban van (\`files\`). ${SUBMIT_STEP}`,
  };
}

/** What to do with a pack that arrived as `next` in another tool's answer (`hold.ts`): no `get_design_pack` call. */
export function nextPackStep(batches: number): string {
  return (
    'A következő lépés ebben a válaszban van, a `next` mezőben, a bemeneti fájlokkal együtt (`next.files`). Ehhez a lépéshez ne hívd a get_design_pack-ot és a get_design_job-ot: minden itt van. ' +
    (batches > 1 ? `A bemeneti fájlok ${batches} kötegben jönnek, a \`next.files\` az 1. A többit a get_design_pack adja, \`batch: 2\`-től \`batch: ${batches}\`-ig. ` : '') +
    'Végezd el, amit a `next.instruction` kér, és az összes kimeneti fájlt egyetlen submit_design_pack hívással küldd be: a `pack` értéke a `next.pack`, ' +
    'a `files` listában fájlonként `file` és a teljes `content`, és ugyanabban a hívásban `done: true`. Az `outputs` lista ' +
    'minden fájlját küldd be, kihagyni csak azt szabad, amit az `instruction` megenged. Más fájl hiánya egy javító kört okoz. Az élő oldal ettől nem változik: a munkás ellenőrzi és az előnézetre teszi.'
  );
}

/** `get_design_pack`: without `file` the pack's overview, with `file` one input file (or one part of it). Read-only. */
export async function designPackGet(
  f: MunkaOlvasoFuggosegek,
  be: { readonly id?: string; readonly file?: string; readonly part?: number; readonly batch?: number },
): Promise<Record<string, unknown> | MunkaHiba> {
  const w = await waitingJob(f, be.id);
  if ('ok' in w) return w;
  const { m, pack, answer } = w;
  if (answer?.done)
    return fail('pack_done', 'Erre a lépésre már megérkezett a válaszod, a munkás dolgozik tovább.', 'Nézd meg a get_design_job hívással, hol tart a munka.');
  const batches = inputBatches(pack.inputs);
  const submitStep = SUBMIT_STEP;
  if (be.batch !== undefined) {
    if (be.file !== undefined)
      return fail('batch_and_file', 'A `batch` és a `file` paraméter együtt nem adható meg.', 'Kötegenként a `batch`, egy fájlhoz a `file` paramétert használd.');
    if (!Number.isInteger(be.batch) || be.batch < 1 || be.batch > batches.length)
      return fail('no_such_batch', `Ennek a lépésnek ${batches.length} kötege van.`, `A \`batch\` értéke 1 és ${batches.length} között legyen.`);
    const last = be.batch === batches.length;
    return {
      ok: true,
      id: m.id,
      pack: pack.pack,
      batch: be.batch,
      batches: batches.length,
      files: batches[be.batch - 1],
      nextStep: last ? `Minden bemeneti fájl nálad van. ${submitStep}` : `Olvasd be a következő köteget: \`batch: ${be.batch + 1}\`.`,
    };
  }
  if (be.file === undefined) return { ok: true, id: m.id, ...packOverview(pack, answer) };
  const text = pack.inputs[be.file];
  if (text === undefined)
    return fail('no_such_file', 'Ilyen bemeneti fájl nincs ebben a lépésben.', 'Hívd a get_design_pack-ot `file` nélkül: az `inputs` lista adja a fájlok pontos nevét.');
  const total = parts(text);
  const part = be.part ?? 1;
  if (!Number.isInteger(part) || part < 1 || part > total)
    return fail('no_such_part', `Ennek a fájlnak ${total} része van.`, `A \`part\` értéke 1 és ${total} között legyen.`);
  return { ok: true, id: m.id, pack: pack.pack, file: be.file, part, parts: total, text: text.slice((part - 1) * PART_CHARS, part * PART_CHARS) };
}

export type SubmitInput = {
  readonly id?: string;
  readonly pack: string;
  readonly file?: string;
  readonly content?: string;
  /** Several output files in one call; taken all or none. */
  readonly files?: readonly { readonly file: string; readonly content: string }[];
  readonly done?: boolean;
};

/**
 * `submit_design_pack`: output files into the answer (one, or all in `files`), and/or `done`. Only the pack's output paths, size-capped; a
 * finished answer is not reopened. One version-checked commit of `answer.json` per call.
 */
export async function designPackSubmit(
  f: MunkaIroFuggosegek,
  be: SubmitInput,
): Promise<Record<string, unknown> | MunkaHiba> {
  try {
    return await submit(f, be);
  } catch (err) {
    return hibaHibabol(err);
  }
}

async function submit(
  f: MunkaIroFuggosegek,
  be: SubmitInput,
): Promise<Record<string, unknown> | MunkaHiba> {
  requireCapability(f.subject, 'content.write');
  const w = await waitingJob(f, be.id);
  if ('ok' in w) return w;
  const { m, pack, answer } = w;
  if (be.pack !== pack.pack)
    return fail('pack_mismatch', 'Ez a válasz nem a most váró lépéshez tartozik. Semmi nem íródott.', 'Ezt a választ ne küldd be újra. Hívd a get_design_pack-ot, és azt a lépést végezd el, amelyik most vár.');
  if (answer?.done) return fail('pack_done', 'Erre a lépésre a válaszod már lezárult. Semmi nem íródott.', 'Nézd meg a get_design_job hívással, hol tart a munka.');
  const incoming: { file: string; content: string | undefined }[] = [
    ...(be.file !== undefined ? [{ file: be.file, content: be.content }] : []),
    ...(be.files ?? []),
  ];
  if (incoming.length === 0 && !be.done)
    return fail(
      'nothing_to_submit',
      'Nem adtál meg fájlt, és lezárást sem kértél. Semmi nem íródott.',
      'A kimeneti fájlokat a `files` listában küldd be (fájlonként `file` és `content`), ugyanabban a hívásban `done: true` értékkel.',
    );
  if (incoming.length > SUBMIT_FILES_MAX)
    return fail('too_many_files', `Egy hívásban legfeljebb ${SUBMIT_FILES_MAX} fájl küldhető. Semmi nem íródott.`, 'Küldd be a fájlokat két hívásban, a lezárást a másodikban kérd.');
  const files: Record<string, string> = { ...(answer?.files ?? {}) };
  const seen = new Set<string>();
  for (const { file, content } of incoming) {
    if (!pack.outputs.includes(file))
      return fail('not_an_output', `Ezt a fájlt a lépés nem kéri: ${file}. Semmi nem íródott.`, `Csak ezeket a fájlokat küldheted be: ${pack.outputs.join(', ')}.`);
    if (seen.has(file)) return fail('duplicate_file', `Ez a fájl kétszer szerepel a hívásban: ${file}. Semmi nem íródott.`, 'Minden fájlt egyszer küldj be.');
    seen.add(file);
    if (typeof content !== 'string' || content.trim() === '')
      return fail('empty_content', `Ennek a fájlnak üres a tartalma: ${file}. Semmi nem íródott.`, 'A fájlt egészében küldd be a `content` mezőben.');
    if (content.length > FILE_MAX) return fail('file_too_large', `Ez a fájl hosszabb ${FILE_MAX} karakternél: ${file}. Semmi nem íródott.`, 'Írd meg rövidebben: csak azt, amit az utasítás kér.');
    files[file] = content;
  }
  if (Object.values(files).reduce((n, s) => n + s.length, 0) > ANSWER_MAX)
    return fail('answer_too_large', `A válasz fájljai együtt hosszabbak ${ANSWER_MAX} karakternél. Semmi nem íródott.`, 'Írd meg a fájlokat rövidebben.');
  const done = be.done === true;
  if (done && Object.keys(files).length === 0)
    return fail('nothing_received', 'Még egy kimeneti fájlt sem küldtél be, ezért a lépés nem zárható le.', 'Küldd be a fájlokat a `files` listában, ugyanabban a hívásban `done: true` értékkel.');
  const now = (f.most ?? (() => new Date()))();
  const next: PackAnswer = { v: 1, job: m.id, pack: pack.pack, files, done, updated: now.toISOString() };
  return await withAudit(f.subject, { action: 'design.pack.submit', resource: answerKey(m.id) }, f.audit, async () => {
    assertContentWriteScope([answerKey(m.id)]);
    try {
      const head = await f.store.head();
      await f.store.commit([{ op: 'put', path: answerKey(m.id), bytes: new TextEncoder().encode(`${JSON.stringify(next, null, 2)}\n`) }], {
        message: `studio: design-munka ${m.id} — ${incoming.length} válaszfájl${done ? ', a lépés lezárva' : ''}`,
        expectedVersion: head,
      });
    } catch (err) {
      if (!(err instanceof ContentStoreConflictError)) throw err;
      return fail('konfliktus', 'A válasz közben máshonnan is változott. Semmi nem íródott.', 'Hívd a get_design_pack-ot, nézd meg a `received` listát, és küldd be újra a fájlt.');
    }
    const received = Object.keys(files);
    const missing = pack.outputs.filter((o) => !received.includes(o));
    console.info(`${TAG} ${m.id} ${pack.pack}: ${incoming.length} file(s) in${done ? ', answer done' : ''} — ${received.length}/${pack.outputs.length} file(s)`);
    return {
      ok: true,
      id: m.id,
      pack: pack.pack,
      received,
      missing,
      done,
      ...(done ? { pollAfterSeconds: POLL_AFTER_SECONDS.afterAnswer } : {}),
      nextStep: done
        ? `A válaszod megérkezett, a munkás ellenőrzi. Ha van következő lépés, azt fél percen belül kiadja: ${POLL_AFTER_SECONDS.afterAnswer} másodperc múlva nézd meg a get_design_job hívással.`
        : missing.length
          ? `Még nem küldted: ${missing.join(', ')}. Küldd be őket a \`files\` listában, kivéve azt, amit az \`instruction\` kihagyni enged. Ugyanabban a hívásban zárd le \`done: true\` értékkel.`
          : 'Minden kimeneti fájl megérkezett. Zárd le a lépést a submit_design_pack hívással, `done: true` értékkel.',
    };
  });
}
