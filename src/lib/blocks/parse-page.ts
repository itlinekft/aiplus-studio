/**
 * THE ONE PLACE A STORED PAGE DOCUMENT IS PARSED — `english-public-names`, design D4.
 *
 * Every read of a page document from the store (any backend, history, snapshots) goes through
 * `parsePageDocument`, so the legacy tenant names (`berlo-x`) arrive as `tenant-x` before any caller sees them.
 * A test fails on a `JSON.parse(…) as PageDocument` anywhere else in `src`.
 */
import type { PageDocument } from './block-model.ts';
import { mapLegacyTenantNames } from './tenant-names.ts';

const decoder = new TextDecoder();

/** Parses stored bytes or text into a page document with mapped tenant names. Throws on broken JSON, like `JSON.parse`. */
export function parsePageDocument(source: Uint8Array | string): PageDocument {
  const raw: unknown = JSON.parse(typeof source === 'string' ? source : decoder.decode(source));
  return mapPageValue(raw);
}

/** The mapping for a value that was already parsed (a snapshot file, a write input). Non-documents pass through. */
export function mapPageValue(raw: unknown): PageDocument {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return raw as PageDocument;
  return mapLegacyTenantNames(raw as PageDocument);
}
