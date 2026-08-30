import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { gradeTypedAnswer, levenshteinDistance } from './typing';

describe('levenshteinDistance', () => {
  test('is zero for identical strings and symmetric', () => {
    assert.equal(levenshteinDistance('apple', 'apple'), 0);
    assert.equal(levenshteinDistance('apple', 'aplpe'), levenshteinDistance('aplpe', 'apple'));
  });

  test('counts a substitution, an insertion and a deletion as one edit each', () => {
    assert.equal(levenshteinDistance('cat', 'cut'), 1);
    assert.equal(levenshteinDistance('cat', 'cart'), 1);
    assert.equal(levenshteinDistance('cart', 'cat'), 1);
  });

  test('counts a transposition as two edits (plain Levenshtein, not Damerau)', () => {
    assert.equal(levenshteinDistance('form', 'from'), 2);
  });

  test('handles an empty side as the length of the other', () => {
    assert.equal(levenshteinDistance('', 'brazil'), 6);
    assert.equal(levenshteinDistance('brazil', ''), 6);
    assert.equal(levenshteinDistance('', ''), 0);
  });
});

describe('gradeTypedAnswer', () => {
  test('accepts an exact match, ignoring case and surrounding whitespace', () => {
    assert.deepEqual(gradeTypedAnswer('apple', 'apple'), { correct: true, almost: false });
    assert.deepEqual(gradeTypedAnswer('  ApPle  ', 'apple'), { correct: true, almost: false });
  });

  test('gives no tolerance below 5 letters — a one-letter slip is a different word', () => {
    // 'cut' is a real word, not a typo for 'cat'; crediting it would teach the
    // wrong spelling.
    assert.deepEqual(gradeTypedAnswer('cut', 'cat'), { correct: false, almost: false });
    assert.deepEqual(gradeTypedAnswer('bir', 'big'), { correct: false, almost: false });
  });

  test('allows one edit at 5-9 letters, flagged as almost', () => {
    assert.deepEqual(gradeTypedAnswer('aple', 'apple'), { correct: true, almost: true });
    assert.deepEqual(gradeTypedAnswer('applf', 'apple'), { correct: true, almost: true });
  });

  test('still rejects two edits at 5-9 letters', () => {
    assert.deepEqual(gradeTypedAnswer('aplf', 'apple'), { correct: false, almost: false });
  });

  test('allows two edits from 10 letters up', () => {
    // 'basketball' is 10 chars — exactly the boundary the tolerance table steps at.
    assert.equal('basketball'.length, 10);
    assert.deepEqual(gradeTypedAnswer('basketbal', 'basketball'), { correct: true, almost: true }, '1 edit');
    assert.deepEqual(gradeTypedAnswer('bascetbal', 'basketball'), { correct: true, almost: true }, '2 edits');
    assert.deepEqual(gradeTypedAnswer('bascetbil', 'basketball'), { correct: false, almost: false }, '3 edits');
  });

  test('treats the boundary lengths as documented (5 and 10 inclusive)', () => {
    assert.equal('grape'.length, 5);
    assert.deepEqual(gradeTypedAnswer('grape', 'grap'), { correct: false, almost: false }, '4-letter target: no tolerance');
    assert.deepEqual(gradeTypedAnswer('grap', 'grape'), { correct: true, almost: true }, '5-letter target: one edit');
  });

  test('rejects an empty answer', () => {
    assert.deepEqual(gradeTypedAnswer('', 'apple'), { correct: false, almost: false });
    assert.deepEqual(gradeTypedAnswer('   ', 'apple'), { correct: false, almost: false });
  });
});
