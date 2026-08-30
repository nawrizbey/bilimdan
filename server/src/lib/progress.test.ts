import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { rolloverBaseline, streakActiveToday, uzDay } from './progress';

// Uzbekistan is UTC+5 year-round. Every boundary below is written as the UTC
// instant so the +5 shift is explicit and the test can't quietly agree with a
// bug by using the same helper twice.
const utc = (iso: string) => new Date(iso);

describe('uzDay', () => {
  test('shifts an instant into UTC+5 before taking the calendar day', () => {
    // 20:00 UTC on the 1st is already 01:00 on the 2nd in Tashkent.
    assert.deepEqual(uzDay(utc('2026-03-01T20:00:00Z')), { y: 2026, m: 2, d: 2 });
    assert.deepEqual(uzDay(utc('2026-03-01T18:00:00Z')), { y: 2026, m: 2, d: 1 });
  });

  test('puts local midnight at 19:00 UTC the previous day', () => {
    assert.deepEqual(uzDay(utc('2026-03-01T18:59:59Z')), { y: 2026, m: 2, d: 1 });
    assert.deepEqual(uzDay(utc('2026-03-01T19:00:00Z')), { y: 2026, m: 2, d: 2 });
  });

  test('rolls the month and the year over correctly', () => {
    assert.deepEqual(uzDay(utc('2026-01-31T19:00:00Z')), { y: 2026, m: 1, d: 1 });
    assert.deepEqual(uzDay(utc('2026-12-31T19:00:00Z')), { y: 2027, m: 0, d: 1 });
  });
});

describe('rolloverBaseline', () => {
  test('a first-ever award starts the streak at 1', () => {
    assert.deepEqual(rolloverBaseline(null, 0, 0, utc('2026-03-10T08:00:00Z')), { streak: 1, goalDoneToday: 0 });
  });

  test('a second award on the same UZ day keeps both values untouched', () => {
    const now = utc('2026-03-10T08:00:00Z');
    assert.deepEqual(rolloverBaseline(utc('2026-03-10T05:00:00Z'), 7, 12, now), { streak: 7, goalDoneToday: 12 });
  });

  test('same UZ day across the UTC midnight boundary is still the same day', () => {
    // 23:00 UTC on the 9th and 01:00 UTC on the 10th are both the 10th in
    // Tashkent — a naive UTC comparison would call these different days and
    // wrongly bump the streak.
    const now = utc('2026-03-10T01:00:00Z');
    assert.deepEqual(rolloverBaseline(utc('2026-03-09T23:00:00Z'), 7, 12, now), { streak: 7, goalDoneToday: 12 });
  });

  test('yesterday continues the streak and resets the daily goal', () => {
    const now = utc('2026-03-10T08:00:00Z');
    assert.deepEqual(rolloverBaseline(utc('2026-03-09T08:00:00Z'), 7, 25, now), { streak: 8, goalDoneToday: 0 });
  });

  test('a gap of two days resets the streak to 1', () => {
    const now = utc('2026-03-10T08:00:00Z');
    assert.deepEqual(rolloverBaseline(utc('2026-03-08T08:00:00Z'), 7, 25, now), { streak: 1, goalDoneToday: 0 });
  });

  test('the just-before-local-midnight case counts as yesterday, not today', () => {
    // 18:59 UTC on the 9th is 23:59 local on the 9th; 19:00 UTC is local
    // midnight, i.e. the 10th. Studying right before midnight then again
    // after it must advance the streak exactly once.
    const now = utc('2026-03-09T19:30:00Z'); // local 00:30 on the 10th
    assert.deepEqual(rolloverBaseline(utc('2026-03-09T18:30:00Z'), 3, 30, now), { streak: 4, goalDoneToday: 0 });
  });

  test('continues a streak across a month boundary', () => {
    const now = utc('2026-04-01T08:00:00Z');
    assert.deepEqual(rolloverBaseline(utc('2026-03-31T08:00:00Z'), 11, 30, now), { streak: 12, goalDoneToday: 0 });
  });

  test('continues a streak across a year boundary', () => {
    const now = utc('2027-01-01T08:00:00Z');
    assert.deepEqual(rolloverBaseline(utc('2026-12-31T08:00:00Z'), 40, 30, now), { streak: 41, goalDoneToday: 0 });
  });

  test('a future lastActiveDate does not silently extend the streak', () => {
    // Clock skew or a restored backup: not today and not yesterday, so it
    // resets rather than counting forward.
    const now = utc('2026-03-10T08:00:00Z');
    assert.deepEqual(rolloverBaseline(utc('2026-03-12T08:00:00Z'), 7, 0, now), { streak: 1, goalDoneToday: 0 });
  });
});

describe('streakActiveToday', () => {
  test('is false when the user has never been active', () => {
    assert.equal(streakActiveToday(null, utc('2026-03-10T08:00:00Z')), false);
  });

  test('is true only for the current UZ calendar day', () => {
    const now = utc('2026-03-10T01:00:00Z'); // local 06:00 on the 10th
    assert.equal(streakActiveToday(utc('2026-03-09T23:00:00Z'), now), true, 'same local day, previous UTC day');
    assert.equal(streakActiveToday(utc('2026-03-09T18:00:00Z'), now), false, 'previous local day');
  });
});
