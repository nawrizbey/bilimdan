import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { BULK_NAMES_MAX, normalizeFullName, parseBulkNames } from './studentNames';
import { AppError } from './errors';

function rejects(fn: () => unknown, code: string, label: string) {
  assert.throws(fn, (err: unknown) => err instanceof AppError && err.status === 400 && err.code === code, label);
}

describe('normalizeFullName', () => {
  test('trims and collapses whitespace so one name has one stored form', () => {
    assert.equal(normalizeFullName('  Aygúl   Bekmuratova '), 'Aygúl Bekmuratova');
    assert.equal(normalizeFullName('Aygúl\tBekmuratova'), 'Aygúl Bekmuratova');
  });

  test('keeps three-part names intact', () => {
    assert.equal(normalizeFullName('Aygúl Polat qızı Bekmuratova'), 'Aygúl Polat qızı Bekmuratova');
  });

  test('requires a family name, not just a first name', () => {
    rejects(() => normalizeFullName('Aygúl'), 'INVALID_FULL_NAME', 'single word');
    rejects(() => normalizeFullName('   '), 'INVALID_FULL_NAME', 'whitespace only');
    rejects(() => normalizeFullName(''), 'INVALID_FULL_NAME', 'empty');
    rejects(() => normalizeFullName(undefined), 'INVALID_FULL_NAME', 'missing');
    rejects(() => normalizeFullName(42), 'INVALID_FULL_NAME', 'not a string');
  });

  test('rejects a name longer than the column is meant to hold', () => {
    rejects(() => normalizeFullName(`${'a'.repeat(60)} ${'b'.repeat(60)}`), 'INVALID_FULL_NAME', 'over 100 chars');
  });

  test('reports the caller-supplied error code', () => {
    rejects(() => normalizeFullName('Aygúl', 'INVALID_NAMES'), 'INVALID_NAMES', 'custom code');
  });
});

describe('parseBulkNames', () => {
  test('accepts the array the API contract defines', () => {
    assert.deepEqual(parseBulkNames(['Aygúl Bekmuratova', 'Polat Nurıev']), ['Aygúl Bekmuratova', 'Polat Nurıev']);
  });

  test('accepts one pasted block of text, since that is what the paste box holds', () => {
    assert.deepEqual(parseBulkNames('Aygúl Bekmuratova\nPolat Nurıev'), ['Aygúl Bekmuratova', 'Polat Nurıev']);
    assert.deepEqual(parseBulkNames('Aygúl Bekmuratova\r\nPolat Nurıev'), ['Aygúl Bekmuratova', 'Polat Nurıev']);
  });

  test('splits embedded newlines inside array entries too — a paste can arrive half-split', () => {
    assert.deepEqual(parseBulkNames(['Aygúl Bekmuratova\nPolat Nurıev']), ['Aygúl Bekmuratova', 'Polat Nurıev']);
  });

  test('drops blank lines rather than failing on a trailing newline', () => {
    assert.deepEqual(parseBulkNames('Aygúl Bekmuratova\n\n  \nPolat Nurıev\n'), ['Aygúl Bekmuratova', 'Polat Nurıev']);
  });

  test('keeps duplicate names — two students in one school really can share one', () => {
    assert.deepEqual(parseBulkNames(['Polat Nurıev', 'Polat Nurıev']), ['Polat Nurıev', 'Polat Nurıev']);
  });

  test('rejects an empty or absent list', () => {
    rejects(() => parseBulkNames([]), 'EMPTY_NAMES', 'empty array');
    rejects(() => parseBulkNames('\n\n'), 'EMPTY_NAMES', 'blank text');
    rejects(() => parseBulkNames(undefined), 'INVALID_NAMES', 'missing');
    rejects(() => parseBulkNames({ names: [] }), 'INVALID_NAMES', 'wrong shape');
  });

  test('caps a single call at one class register', () => {
    const names = Array.from({ length: BULK_NAMES_MAX }, (_, i) => `Student${i} Familiya`);
    assert.equal(parseBulkNames(names).length, BULK_NAMES_MAX);
    rejects(() => parseBulkNames([...names, 'One Too-many']), 'TOO_MANY_NAMES', 'over the cap');
  });

  test('reports the cap before complaining about a bad line, so the real problem surfaces first', () => {
    const tooMany = Array.from({ length: BULK_NAMES_MAX + 1 }, () => 'Nofamiliya');
    rejects(() => parseBulkNames(tooMany), 'TOO_MANY_NAMES', 'cap wins over line validity');
  });

  test('rejects the whole paste if any line is not a full name — bulk add is all-or-nothing', () => {
    rejects(() => parseBulkNames(['Aygúl Bekmuratova', 'Polat']), 'INVALID_NAMES', 'one bad line');
  });
});
