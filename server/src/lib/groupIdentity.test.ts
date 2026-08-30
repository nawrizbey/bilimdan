import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { GRADES, GROUP_NUMBERS, LETTERS, isGrade, parseGroupIdentity } from './groupIdentity';
import { AppError } from './errors';

/** Asserts the call rejects with the AppError code the route is expected to
 * surface — the code, not the message, is what the UI branches on. */
function rejects(input: Record<string, unknown>, code: string) {
  assert.throws(
    () => parseGroupIdentity(input),
    (err: unknown) => err instanceof AppError && err.status === 400 && err.code === code,
    `expected ${code} for ${JSON.stringify(input)}`,
  );
}

const valid = { grade: '5', letter: 'A', groupNumber: 1 };

describe('parseGroupIdentity', () => {
  test('accepts every combination of the three closed sets', () => {
    for (const grade of GRADES) {
      for (const letter of LETTERS) {
        for (const groupNumber of GROUP_NUMBERS) {
          assert.deepEqual(parseGroupIdentity({ grade, letter, groupNumber }), { grade, letter, groupNumber });
        }
      }
    }
  });

  test('upper-cases the letter so "5-a" and "5-A" cannot become two groups', () => {
    assert.deepEqual(parseGroupIdentity({ ...valid, letter: 'b' }), { grade: '5', letter: 'B', groupNumber: 1 });
    assert.deepEqual(parseGroupIdentity({ ...valid, letter: ' c ' }).letter, 'C');
  });

  test('accepts a groupNumber that arrived as a string from a form', () => {
    assert.equal(parseGroupIdentity({ ...valid, groupNumber: '2' }).groupNumber, 2);
  });

  test('rejects a grade outside the two the content covers', () => {
    rejects({ ...valid, grade: '7' }, 'INVALID_GRADE');
    rejects({ ...valid, grade: 5 }, 'INVALID_GRADE');
    rejects({ ...valid, grade: undefined }, 'INVALID_GRADE');
  });

  test('rejects anything that is not a single A-Z letter', () => {
    rejects({ ...valid, letter: '' }, 'INVALID_LETTER');
    rejects({ ...valid, letter: 'AB' }, 'INVALID_LETTER');
    rejects({ ...valid, letter: '5' }, 'INVALID_LETTER');
    // Cyrillic А and Latin A look identical in a class list pasted from a
    // Word document; only one of them is a group this platform can address.
    rejects({ ...valid, letter: '\u0410' }, 'INVALID_LETTER');
    rejects({ ...valid, letter: 'Ä' }, 'INVALID_LETTER');
    rejects({ ...valid, letter: undefined }, 'INVALID_LETTER');
  });

  test('accepts every letter of the alphabet, not just the first few', () => {
    assert.equal(LETTERS.length, 26);
    for (const letter of ['A', 'J', 'Q', 'Z'] as const) {
      assert.equal(parseGroupIdentity({ ...valid, letter }).letter, letter);
    }
  });

  test('rejects a group number that is not 1 or 2 — including the old sequential-per-school values', () => {
    rejects({ ...valid, groupNumber: 3 }, 'INVALID_GROUP_NUMBER');
    rejects({ ...valid, groupNumber: 0 }, 'INVALID_GROUP_NUMBER');
    rejects({ ...valid, groupNumber: 1.5 }, 'INVALID_GROUP_NUMBER');
    rejects({ ...valid, groupNumber: null }, 'INVALID_GROUP_NUMBER');
  });

  test('rejects an empty body rather than defaulting anything', () => {
    rejects({}, 'INVALID_GRADE');
  });
});

describe('isGrade', () => {
  test('narrows only the two supported grades', () => {
    assert.equal(isGrade('5'), true);
    assert.equal(isGrade('6'), true);
    assert.equal(isGrade('4'), false);
    assert.equal(isGrade(5), false);
    assert.equal(isGrade(undefined), false);
  });
});
