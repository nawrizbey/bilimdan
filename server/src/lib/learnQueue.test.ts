import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  BLOCK_ORDER,
  KNOWN_AT_LEVEL,
  blockProgressMapKey,
  computeUnitsStatus,
  isLessonStartable,
  stillCoversLesson,
  type BlockKey,
  type ProgressLite,
  type UnitInput,
} from './learnQueue';

/** Every word at KNOWN_AT_LEVEL — a student who has genuinely learned them. */
function knownProgress(wordIds: number[]): Map<number, ProgressLite> {
  return new Map(wordIds.map((id) => [id, { level: KNOWN_AT_LEVEL, state: 2 }]));
}

/** Every block of one lesson recorded as cleared for `wordIds`. */
function allBlocksDone(unitId: number, lessonIndex: number, wordIds: number[]) {
  const blocks = new Map<BlockKey, number[]>(BLOCK_ORDER.map((b) => [b, wordIds]));
  return new Map([[blockProgressMapKey(unitId, lessonIndex), blocks]]);
}

test('stillCoversLesson', async (t) => {
  await t.test('an empty record is a pre-wordIds row and is trusted', () => {
    assert.equal(stillCoversLesson([], [1, 2, 3, 4, 5]), true);
  });

  await t.test('the same words in a different order still count', () => {
    assert.equal(stillCoversLesson([5, 3, 1, 4, 2], [1, 2, 3, 4, 5]), true);
  });

  await t.test('a lesson that has GAINED a word no longer counts', () => {
    // The approval case: word 6 was approved into the middle of the unit.
    assert.equal(stillCoversLesson([1, 2, 3, 4, 5], [1, 2, 6, 3, 4]), false);
  });

  await t.test('a lesson that has LOST a word no longer counts', () => {
    // The un-approval case: an admin took word 3 back out of circulation.
    assert.equal(stillCoversLesson([1, 2, 3, 4, 5], [1, 2, 4, 5]), false);
  });
});

test('computeUnitsStatus — an approval into a finished unit', async (t) => {
  const finished: UnitInput[] = [
    { id: 1, title: 'Unit 1', emoji: '1', order: 1, wordIds: [1, 2, 3, 4, 5] },
    { id: 2, title: 'Unit 2', emoji: '2', order: 2, wordIds: [6, 7, 8, 9, 10] },
  ];

  await t.test('baseline: unit 1 complete, unit 2 open', () => {
    const statuses = computeUnitsStatus(finished, knownProgress([1, 2, 3, 4, 5]), allBlocksDone(1, 0, [1, 2, 3, 4, 5]));
    assert.equal(statuses[0].complete, true);
    assert.equal(statuses[0].locked, false);
    assert.equal(statuses[1].locked, false, 'unit 2 unlocks behind a complete unit 1');
  });

  await t.test('a newly approved word makes the lesson incomplete and its blocks replayable', () => {
    // Word 99 is approved with an `order` that puts it mid-unit, so the
    // lesson's membership changes under the stored block rows.
    const grown: UnitInput[] = [{ ...finished[0], wordIds: [1, 2, 99, 3, 4] }, finished[1]];
    const statuses = computeUnitsStatus(grown, knownProgress([1, 2, 3, 4, 5]), allBlocksDone(1, 0, [1, 2, 3, 4, 5]));
    const lesson = statuses[0].lessons[0];
    assert.equal(lesson.complete, false, 'the student has not learned the new word');
    assert.deepEqual(
      lesson.blocks.map((b) => b.done),
      BLOCK_ORDER.map(() => false),
      'no block may still claim to be done for a lesson it no longer describes',
    );
    assert.equal(lesson.blocks[0].locked, false, 'intro is always open');
  });

  await t.test('...but does NOT take unit 1 back from the student', () => {
    const grown: UnitInput[] = [{ ...finished[0], wordIds: [1, 2, 99, 3, 4] }, finished[1]];
    const statuses = computeUnitsStatus(grown, knownProgress([1, 2, 3, 4, 5]), allBlocksDone(1, 0, [1, 2, 3, 4, 5]));
    assert.equal(statuses[0].locked, false, 'a unit the student has worked in stays open');
  });

  await t.test('a later unit already in progress is not taken back either', () => {
    // This is the cascade that used to run down the whole path: one approval
    // into unit 1 re-locked unit 2, and unit 3 behind it, and so on, for a
    // student who had earned every one of them.
    const grown: UnitInput[] = [{ ...finished[0], wordIds: [1, 2, 99, 3, 4] }, finished[1]];
    const started = knownProgress([1, 2, 3, 4, 5, 6]); // word 6 lives in unit 2
    const statuses = computeUnitsStatus(grown, started, allBlocksDone(1, 0, [1, 2, 3, 4, 5]));
    assert.equal(statuses[1].locked, false);
  });

  await t.test('a later unit not yet opened waits for the new word — one unit, not the path', () => {
    // Deliberate and bounded: unit 1 genuinely is not finished any more, so
    // the unit immediately behind it closes until the newly approved word is
    // learned. The student loses nothing they had already started, and the
    // lesson that reopens it is the one they are looking at.
    const grown: UnitInput[] = [{ ...finished[0], wordIds: [1, 2, 99, 3, 4] }, finished[1]];
    const statuses = computeUnitsStatus(grown, knownProgress([1, 2, 3, 4, 5]), allBlocksDone(1, 0, [1, 2, 3, 4, 5]));
    assert.equal(statuses[1].locked, true);
  });

  await t.test('a unit the student has never touched is still locked behind an incomplete one', () => {
    const untouched: UnitInput[] = [
      { id: 1, title: 'Unit 1', emoji: '1', order: 1, wordIds: [1, 2, 3, 4, 5] },
      { id: 2, title: 'Unit 2', emoji: '2', order: 2, wordIds: [6, 7, 8, 9, 10] },
    ];
    const statuses = computeUnitsStatus(untouched, new Map(), new Map());
    assert.equal(statuses[0].locked, false, 'the first unit is always open');
    assert.equal(statuses[1].locked, true, 'the gate itself must still hold');
  });
});

test('isLessonStartable', async (t) => {
  const unit: UnitInput = { id: 1, title: 'Unit 1', emoji: '1', order: 1, wordIds: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] };

  await t.test('lesson 2 stays reachable after lesson 1 changes under it', () => {
    // Lesson 0 = words 1-5, lesson 1 = words 6-10. Both were cleared; then
    // word 99 is approved into lesson 0.
    const grown: UnitInput = { ...unit, wordIds: [1, 2, 99, 3, 4, 5, 6, 7, 8, 9] };
    const blocks = new Map([
      ...allBlocksDone(1, 0, [1, 2, 3, 4, 5]),
      ...allBlocksDone(1, 1, [6, 7, 8, 9, 10]),
    ]);
    const [status] = computeUnitsStatus([grown], knownProgress([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]), blocks);
    assert.equal(status.lessons[0].complete, false);
    assert.equal(isLessonStartable(status, 1), true, 'a lesson already opened must not become unreachable');
  });

  await t.test('an untouched later lesson is still gated on the one before it', () => {
    const [status] = computeUnitsStatus([unit], new Map(), new Map());
    assert.equal(isLessonStartable(status, 0), true);
    assert.equal(isLessonStartable(status, 1), false);
  });

  await t.test('nothing is startable inside a locked unit', () => {
    const units: UnitInput[] = [
      { id: 1, title: 'Unit 1', emoji: '1', order: 1, wordIds: [1, 2, 3, 4, 5] },
      { id: 2, title: 'Unit 2', emoji: '2', order: 2, wordIds: [6, 7, 8, 9, 10] },
    ];
    const statuses = computeUnitsStatus(units, new Map(), new Map());
    assert.equal(isLessonStartable(statuses[1], 0), false);
  });
});
