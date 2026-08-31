import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { gateNestedWords } from './db';

describe('gateNestedWords', () => {
  test('gates a words relation loaded through include', () => {
    // How /units reads words. Ungated, this returned every unreviewed word.
    const args = { include: { words: { select: { id: true } } } };
    gateNestedWords(args);
    assert.deepEqual(args.include.words, { select: { id: true }, where: { reviewed: true } });
  });

  test('gates `words: true`, keeping the same scalar fields', () => {
    const args: Record<string, unknown> = { include: { words: true } };
    gateNestedWords(args);
    assert.deepEqual(args.include, { words: { where: { reviewed: true } } });
  });

  test('gates a words relation loaded through select', () => {
    const args = { select: { id: true, words: { select: { en: true } } } };
    gateNestedWords(args);
    assert.deepEqual((args.select.words as Record<string, unknown>).where, { reviewed: true });
  });

  test("keeps the caller's own where and adds to it", () => {
    const args = { include: { words: { where: { order: { lt: 5 } } } } };
    gateNestedWords(args);
    assert.deepEqual(args.include.words.where, { order: { lt: 5 }, reviewed: true });
  });

  test('cannot be talked out of the filter by passing reviewed:false', () => {
    const args = { include: { words: { where: { reviewed: false } } } };
    gateNestedWords(args);
    assert.deepEqual(args.include.words.where, { reviewed: true });
  });

  test('reaches a words relation nested under another relation', () => {
    const args = { include: { unit: { include: { words: { select: { id: true } } } } } };
    gateNestedWords(args);
    assert.deepEqual((args.include.unit.include.words as Record<string, unknown>).where, { reviewed: true });
  });

  test('leaves other relations alone', () => {
    const args = { include: { progress: true, examples: { select: { id: true } } } };
    gateNestedWords(args);
    assert.deepEqual(args.include, { progress: true, examples: { select: { id: true } } });
  });

  test('leaves an explicitly excluded relation excluded', () => {
    // `words: false` means "do not load them" — turning it into a filtered
    // load would make the query return data the caller asked not to have.
    const args = { include: { words: false } };
    gateNestedWords(args);
    assert.equal(args.include.words, false);
  });

  test('does nothing to a query with no include or select', () => {
    const args = { where: { id: 1 } };
    gateNestedWords(args);
    assert.deepEqual(args, { where: { id: 1 } });
  });

  test('tolerates undefined', () => {
    assert.doesNotThrow(() => gateNestedWords(undefined));
  });
});
