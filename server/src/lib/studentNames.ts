/**
 * Full-name normalisation for admin-created accounts, and the parser behind
 * bulk student entry (docs/admin-panel-spec.md §3.4).
 *
 * Bulk entry is the difference between the panel being usable and not — a
 * school enrols ~30 students at once — so the parser is deliberately liberal
 * about what a paste looks like (stray blank lines, trailing spaces, CRLF,
 * one long string instead of an array) and strict about what it accepts as a
 * name. Kept pure so both are unit-tested.
 */
import { badRequest } from './errors';

/** One paste, one class register page. Not a performance limit — a bound on
 * how much one request can mint, matching the rate limit's intent. */
export const BULK_NAMES_MAX = 60;
const FULL_NAME_MAX = 100;

/**
 * Trims and collapses internal whitespace, then requires at least two words —
 * the same "ism va familiya" rule self-signup and register-teacher already
 * applied, but with the collapse so `"Aygúl   Bekmuratova"` and a name pasted
 * with a tab between the parts store identically.
 */
export function normalizeFullName(value: unknown, code = 'INVALID_FULL_NAME'): string {
  if (typeof value !== 'string') throw badRequest('Ism va familiyasin toliq kiritiń', code);
  const collapsed = value.trim().replace(/\s+/g, ' ');
  if (collapsed.split(' ').filter(Boolean).length < 2) {
    throw badRequest('Ism va familiyasin toliq kiritiń', code);
  }
  if (collapsed.length > FULL_NAME_MAX) {
    throw badRequest(`At ${FULL_NAME_MAX} belgiden uzın bolmasın`, code);
  }
  return collapsed;
}

/**
 * Parses the bulk-add payload into clean full names.
 *
 * Accepts either the `string[]` the spec defines or a single newline-separated
 * string, because that is literally what the paste box produces and requiring
 * the client to split first buys nothing. Blank lines are dropped rather than
 * rejected — a trailing newline is not a data-entry error.
 *
 * Duplicate names pass on purpose: two students in one school really can share
 * a name, and usernames are generated rather than derived from the name, so
 * nothing downstream is ambiguous.
 */
export function parseBulkNames(input: unknown): string[] {
  const rawLines = typeof input === 'string' ? input.split(/\r?\n/) : input;
  if (!Array.isArray(rawLines)) throw badRequest('Oqıwshılar dizimi kiritilmegen', 'INVALID_NAMES');

  const lines = rawLines.flatMap((line) => (typeof line === 'string' ? line.split(/\r?\n/) : [line]));
  const nonEmpty = lines.filter((line) => typeof line !== 'string' || line.trim() !== '');

  if (nonEmpty.length === 0) throw badRequest('Oqıwshılar dizimi bos', 'EMPTY_NAMES');
  // Checked before validating each line so a 500-name paste fails on the cap
  // it actually broke, not on whatever happened to be wrong in line 3.
  if (nonEmpty.length > BULK_NAMES_MAX) {
    throw badRequest(`Bir jolı ${BULK_NAMES_MAX} oqıwshıdan kóp qosıp bolmaydı`, 'TOO_MANY_NAMES');
  }

  return nonEmpty.map((line) => normalizeFullName(line, 'INVALID_NAMES'));
}
