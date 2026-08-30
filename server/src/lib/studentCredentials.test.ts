import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import {
  USERNAME_SEQUENCE_MAX,
  allocateStudentUsernames,
  formatStudentUsername,
  generateStudentPassword,
  schoolSlug,
} from './studentCredentials';
import { AppError } from './errors';

describe('schoolSlug', () => {
  test('uses the school number and the kind-word initial — the spec\'s "45m" shape', () => {
    assert.equal(schoolSlug('45-son maktab', 7), '45m');
    assert.equal(schoolSlug('5-son maktab', 7), '5m');
    assert.equal(schoolSlug('45-SON MAKTAB', 7), '45m');
  });

  test('falls back to the first letters when the name has no number', () => {
    assert.equal(schoolSlug('Nukus akademiyalıq liceyi', 7), 'nuk');
  });

  test('stays non-empty and stable for a name with no ASCII at all', () => {
    assert.equal(schoolSlug('Мактаб', 7), 's7');
    assert.equal(schoolSlug('', 12), 's12');
  });

  test('is stable for the same input — the prefix must not drift between enrolments', () => {
    assert.equal(schoolSlug('45-son maktab', 7), schoolSlug('45-son maktab', 7));
  });
});

describe('formatStudentUsername', () => {
  test('zero-pads to four digits so the whole school sorts and prints alike', () => {
    assert.equal(formatStudentUsername('45m', 1), '45m_0001');
    assert.equal(formatStudentUsername('45m', 142), '45m_0142');
    assert.equal(formatStudentUsername('45m', 9999), '45m_9999');
  });
});

describe('allocateStudentUsernames', () => {
  test('starts at 0001 for a school with no students yet', () => {
    assert.deepEqual(allocateStudentUsernames('45m', [], 3), ['45m_0001', '45m_0002', '45m_0003']);
  });

  test('skips every username already taken', () => {
    assert.deepEqual(allocateStudentUsernames('45m', ['45m_0001', '45m_0002'], 2), ['45m_0003', '45m_0004']);
  });

  test('reuses the gap a deleted student left behind', () => {
    assert.deepEqual(allocateStudentUsernames('45m', ['45m_0001', '45m_0003'], 2), ['45m_0002', '45m_0004']);
  });

  test('ignores usernames belonging to another school, and anything not in the sequence shape', () => {
    const taken = ['5m_0001', 'chimboy45maktab', '45m_abcd', '45m_00001'];
    assert.deepEqual(allocateStudentUsernames('45m', taken, 1), ['45m_0001']);
  });

  test('never hands out the same username twice within one bulk call', () => {
    const names = allocateStudentUsernames('45m', ['45m_0002'], 30);
    assert.equal(new Set(names).size, 30);
    assert.equal(names.includes('45m_0002'), false);
  });

  test('accepts a Set of taken usernames as-is', () => {
    assert.deepEqual(allocateStudentUsernames('45m', new Set(['45m_0001']), 1), ['45m_0002']);
  });

  test('returns nothing for a zero-name request rather than allocating anything', () => {
    assert.deepEqual(allocateStudentUsernames('45m', [], 0), []);
  });

  test('fails loudly when the four-digit space is exhausted instead of overflowing to five digits', () => {
    const everything = Array.from({ length: USERNAME_SEQUENCE_MAX }, (_, i) => formatStudentUsername('45m', i + 1));
    assert.throws(
      () => allocateStudentUsernames('45m', everything, 1),
      (err: unknown) => err instanceof AppError && err.status === 409 && err.code === 'USERNAME_SPACE_EXHAUSTED',
    );
    // A partial fit is refused too — bulk add is all-or-nothing.
    assert.throws(
      () => allocateStudentUsernames('45m', everything.slice(0, USERNAME_SEQUENCE_MAX - 1), 2),
      (err: unknown) => err instanceof AppError && err.code === 'USERNAME_SPACE_EXHAUSTED',
    );
  });
});

describe('generateStudentPassword', () => {
  test('is long enough for the admin-created minimum and uses only unambiguous characters', () => {
    for (let i = 0; i < 200; i++) {
      const password = generateStudentPassword();
      assert.ok(password.length >= 8, `${password} is at least 8 characters`);
      assert.match(password, /^[bdfghjkmnprstvzaeu]{6}[2-9]{4}$/, `${password} is CVCVCV + 4 digits`);
      // 0/o and 1/l/I are the characters a printed sheet gets misread on.
      assert.doesNotMatch(password, /[01loiIO]/, `${password} avoids ambiguous characters`);
    }
  });

  test('does not repeat itself', () => {
    const generated = new Set(Array.from({ length: 100 }, generateStudentPassword));
    assert.ok(generated.size > 90, 'passwords are drawn from a wide enough space');
  });
});
