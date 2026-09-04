import { test } from 'node:test';
import assert from 'node:assert/strict';
import { initialSrsState, nextLevel, nextWordProgress, type WordProgressRow } from './srs';
import { KNOWN_AT_LEVEL } from './learnQueue';

const NOW = new Date('2026-09-03T09:00:00.000Z');

/** A word the student has fully mastered: level 5, learned a while ago, with
 * real FSRS history behind it including two lapses. */
function masteredRow(): WordProgressRow {
  return {
    ...initialSrsState(new Date('2026-06-01T09:00:00.000Z')),
    level: 5,
    known: true,
    knownAt: new Date('2026-06-08T09:00:00.000Z'),
    reps: 9,
    lapses: 2,
    stability: 41.5,
    difficulty: 6.2,
    due: new Date('2026-10-01T09:00:00.000Z'),
    lastReview: new Date('2026-08-20T09:00:00.000Z'),
  };
}

test('nextWordProgress', async (t) => {
  await t.test('seeds a word at level 1 when there is no row yet', () => {
    const update = nextWordProgress(null, 'intro', true, NOW, KNOWN_AT_LEVEL);
    assert.equal(update.level, 1);
    assert.ok(update.srs, 'a first exposure must write a row');
    assert.equal(update.newlyKnown, false);
    assert.equal(update.known, false);
    assert.equal(update.due.getTime(), update.srs.due.getTime());
  });

  await t.test('seeds on any exercise that arrives before a row exists', () => {
    // Defensive: shouldn't happen through the block flow, but a review queue
    // referencing a word with no progress row must not throw or land at 0.
    const update = nextWordProgress(null, 'type_en', false, NOW, KNOWN_AT_LEVEL);
    assert.equal(update.level, 1);
    assert.ok(update.srs);
  });

  await t.test('replaying intro on a mastered word changes NOTHING', () => {
    // The regression. `intro` is never locked, so a student can tap a
    // finished lesson at any time; this used to reset level 5 -> 1, wipe the
    // FSRS state, zero `lapses` and re-lock the unit.
    const row = masteredRow();
    const update = nextWordProgress(row, 'intro', true, NOW, KNOWN_AT_LEVEL);
    assert.equal(update.srs, null, 'an intro replay must not write the SRS row');
    assert.equal(update.level, 5);
    assert.equal(update.known, true);
    assert.equal(update.knownAt?.getTime(), row.knownAt?.getTime());
    assert.equal(update.newlyKnown, false);
    assert.equal(update.due.getTime(), row.due.getTime(), 'the review date must not move');
  });

  await t.test('replaying intro on a mid-flow word does not move it either', () => {
    const row: WordProgressRow = { ...initialSrsState(NOW), level: 2, known: false, knownAt: null };
    const update = nextWordProgress(row, 'intro', true, NOW, KNOWN_AT_LEVEL);
    assert.equal(update.srs, null);
    assert.equal(update.level, 2);
    assert.equal(update.newlyKnown, false);
  });

  await t.test('a correct real answer steps the ladder and reschedules', () => {
    const row: WordProgressRow = { ...initialSrsState(NOW), level: 1, known: false, knownAt: null };
    const update = nextWordProgress(row, 'mcq_en2kaa', true, NOW, KNOWN_AT_LEVEL);
    assert.equal(update.level, nextLevel(1, true));
    assert.ok(update.srs);
    assert.equal(update.srs.reps, row.reps + 1);
  });

  await t.test('a wrong real answer steps back down and counts a lapse', () => {
    const row = masteredRow();
    const update = nextWordProgress(row, 'type_en', false, NOW, KNOWN_AT_LEVEL);
    assert.equal(update.level, 4);
    assert.ok(update.srs);
    assert.ok(update.srs.lapses > row.lapses, 'a miss on a review card is a lapse');
    // `known` is deliberately monotone: a single miss does not un-learn a word.
    assert.equal(update.known, true);
  });

  await t.test('newlyKnown fires exactly on the crossing, never again', () => {
    const below: WordProgressRow = { ...initialSrsState(NOW), level: KNOWN_AT_LEVEL - 1, known: false, knownAt: null };
    const crossing = nextWordProgress(below, 'letter_tiles', true, NOW, KNOWN_AT_LEVEL);
    assert.equal(crossing.level, KNOWN_AT_LEVEL);
    assert.equal(crossing.newlyKnown, true);
    assert.equal(crossing.known, true);
    assert.equal(crossing.knownAt?.getTime(), NOW.getTime());

    const again = nextWordProgress(
      { ...below, level: KNOWN_AT_LEVEL, known: true, knownAt: NOW },
      'letter_tiles',
      true,
      NOW,
      KNOWN_AT_LEVEL,
    );
    assert.equal(again.newlyKnown, false, 'wordsKnownCount must not be incremented twice');
  });
});
