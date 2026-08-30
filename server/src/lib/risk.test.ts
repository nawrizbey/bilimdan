import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { computeClassRisk, type MemberActivity } from './risk';

const NOW = new Date('2026-03-20T10:00:00Z');
const DAY_MS = 24 * 60 * 60 * 1000;
const daysAgo = (n: number) => new Date(NOW.getTime() - n * DAY_MS);

/** A member with no risk signals at all — every test overrides only the
 * fields it is actually about, so a new flag can't accidentally fire from an
 * unrelated default. */
function member(over: Partial<MemberActivity> & { userId: number }): MemberActivity {
  return {
    wordsKnownCount: 100,
    streak: 3,
    lastLearnActivity: daysAgo(0),
    joinedAt: daysAgo(60),
    recentAnswers: Array.from({ length: 20 }, () => ({ correct: true })),
    highLapseWordCount: 0,
    ...over,
  };
}

/** Four equal members, so no class-relative flag (struggling/behind) can fire
 * from the comparison group alone. */
function evenClass(): MemberActivity[] {
  return [1, 2, 3, 4].map((userId) => member({ userId }));
}

const flagsOf = (result: Map<number, { flags: string[] }>, id: number) => result.get(id)!.flags;

describe('computeClassRisk — inactivity', () => {
  test('an active student gets no flags and level none', () => {
    const r = computeClassRisk(evenClass(), NOW);
    assert.deepEqual(r.get(1)!.flags, []);
    assert.equal(r.get(1)!.level, 'none');
  });

  test('flags inactive at 7 days, not at 6', () => {
    const members = evenClass();
    members[0] = member({ userId: 1, lastLearnActivity: daysAgo(6) });
    members[1] = member({ userId: 2, lastLearnActivity: daysAgo(7) });
    const r = computeClassRisk(members, NOW);
    assert.equal(flagsOf(r, 1).includes('inactive'), false);
    assert.equal(flagsOf(r, 2).includes('inactive'), true);
  });

  test('14+ days inactive is high risk on that flag alone', () => {
    const members = evenClass();
    members[0] = member({ userId: 1, lastLearnActivity: daysAgo(20) });
    const r = computeClassRisk(members, NOW);
    assert.equal(r.get(1)!.level, 'high');
  });

  test('a student who never studied is measured from joinedAt, not forever', () => {
    const members = evenClass();
    // Joined an hour ago, never completed a session — must not read as
    // "gone for an unknown length of time".
    members[0] = member({ userId: 1, lastLearnActivity: null, joinedAt: new Date(NOW.getTime() - 3600_000) });
    members[1] = member({ userId: 2, lastLearnActivity: null, joinedAt: daysAgo(30) });
    const r = computeClassRisk(members, NOW);
    assert.equal(flagsOf(r, 1).includes('inactive'), false, 'brand-new student is not inactive');
    assert.equal(flagsOf(r, 2).includes('inactive'), true, 'joined a month ago and never started');
  });
});

describe('computeClassRisk — struggling', () => {
  test('needs at least 4 students with enough answers before any quartile fires', () => {
    // Three members, one far worse than the others: with no real spread to
    // speak of, the accuracy signal must stay silent rather than label the
    // lowest of three.
    const members = [
      member({ userId: 1, recentAnswers: Array.from({ length: 20 }, () => ({ correct: false })) }),
      member({ userId: 2 }),
      member({ userId: 3 }),
    ];
    const r = computeClassRisk(members, NOW);
    assert.equal(flagsOf(r, 1).includes('struggling'), false);
  });

  test('ignores students with fewer than 10 recent answers — too new, not struggling', () => {
    const members = [1, 2, 3, 4, 5].map((userId) => member({ userId }));
    members[0] = member({
      userId: 1,
      // 9 answers, all wrong: below the sample floor, so excluded entirely.
      recentAnswers: Array.from({ length: 9 }, () => ({ correct: false })),
    });
    const r = computeClassRisk(members, NOW);
    assert.equal(flagsOf(r, 1).includes('struggling'), false);
  });

  test('flags the bottom quartile once the class is big enough', () => {
    const acc = (correct: number, total: number) =>
      Array.from({ length: total }, (_, i) => ({ correct: i < correct }));
    const members = [
      member({ userId: 1, recentAnswers: acc(4, 20) }), // 20% — worst
      member({ userId: 2, recentAnswers: acc(12, 20) }), // 60%
      member({ userId: 3, recentAnswers: acc(16, 20) }), // 80%
      member({ userId: 4, recentAnswers: acc(19, 20) }), // 95%
    ];
    const r = computeClassRisk(members, NOW);
    assert.equal(flagsOf(r, 1).includes('struggling'), true);
    assert.equal(flagsOf(r, 4).includes('struggling'), false);
  });

  test('a class with no accuracy spread flags nobody — "bottom quartile" needs a bottom', () => {
    // Regression: the guard used to check only the sample count, so with four
    // students tied the 25th percentile landed on the maximum and the `<=`
    // comparison matched every one of them — a class where everyone answers
    // perfectly was reported to the teacher as four struggling children.
    const perfect = [1, 2, 3, 4].map((userId) => member({ userId }));
    const rPerfect = computeClassRisk(perfect, NOW);
    for (const id of [1, 2, 3, 4]) {
      assert.equal(flagsOf(rPerfect, id).includes('struggling'), false, `student ${id} at 100% accuracy`);
    }

    // Same shape, uniformly mediocre rather than uniformly perfect: still no
    // spread, so still nobody singled out.
    const half = Array.from({ length: 20 }, (_, i) => ({ correct: i < 10 }));
    const uniform = [1, 2, 3, 4].map((userId) => member({ userId, recentAnswers: half }));
    const rUniform = computeClassRisk(uniform, NOW);
    for (const id of [1, 2, 3, 4]) {
      assert.equal(flagsOf(rUniform, id).includes('struggling'), false, `student ${id} at 50% accuracy`);
    }
  });

  test('flags struggling on repeated lapses alone, regardless of accuracy', () => {
    const members = evenClass();
    members[0] = member({ userId: 1, highLapseWordCount: 5 });
    const r = computeClassRisk(members, NOW);
    assert.equal(flagsOf(r, 1).includes('struggling'), true);
  });

  test('4 lapsed words is under the bar', () => {
    const members = evenClass();
    members[0] = member({ userId: 1, highLapseWordCount: 4 });
    const r = computeClassRisk(members, NOW);
    assert.equal(flagsOf(r, 1).includes('struggling'), false);
  });
});

describe('computeClassRisk — behind', () => {
  test('flags a student under half the class median', () => {
    const members = [
      member({ userId: 1, wordsKnownCount: 10 }),
      member({ userId: 2, wordsKnownCount: 100 }),
      member({ userId: 3, wordsKnownCount: 100 }),
      member({ userId: 4, wordsKnownCount: 100 }),
    ];
    const r = computeClassRisk(members, NOW);
    assert.equal(flagsOf(r, 1).includes('behind'), true);
    assert.equal(flagsOf(r, 2).includes('behind'), false);
  });

  test('exactly half the median is not behind (strict less-than)', () => {
    const members = [
      member({ userId: 1, wordsKnownCount: 50 }),
      member({ userId: 2, wordsKnownCount: 100 }),
      member({ userId: 3, wordsKnownCount: 100 }),
      member({ userId: 4, wordsKnownCount: 100 }),
    ];
    const r = computeClassRisk(members, NOW);
    assert.equal(flagsOf(r, 1).includes('behind'), false);
  });

  test('a class where nobody knows any words flags nobody as behind', () => {
    const members = [1, 2, 3, 4].map((userId) => member({ userId, wordsKnownCount: 0 }));
    const r = computeClassRisk(members, NOW);
    for (const id of [1, 2, 3, 4]) assert.equal(flagsOf(r, id).includes('behind'), false);
  });
});

describe('computeClassRisk — streakBroken', () => {
  test('fires in the 2-3 day window for a streak of 5 or more', () => {
    const members = evenClass();
    members[0] = member({ userId: 1, streak: 5, lastLearnActivity: daysAgo(2) });
    const r = computeClassRisk(members, NOW);
    assert.equal(flagsOf(r, 1).includes('streakBroken'), true);
  });

  test('does not fire after 1 day — the streak is not broken yet', () => {
    const members = evenClass();
    members[0] = member({ userId: 1, streak: 9, lastLearnActivity: daysAgo(1) });
    const r = computeClassRisk(members, NOW);
    assert.equal(flagsOf(r, 1).includes('streakBroken'), false);
  });

  test('does not fire past 3 days — that is plain inactivity by then', () => {
    const members = evenClass();
    members[0] = member({ userId: 1, streak: 9, lastLearnActivity: daysAgo(5) });
    const r = computeClassRisk(members, NOW);
    assert.equal(flagsOf(r, 1).includes('streakBroken'), false);
  });

  test('does not fire for a short streak — nothing much to lose', () => {
    const members = evenClass();
    members[0] = member({ userId: 1, streak: 4, lastLearnActivity: daysAgo(2) });
    const r = computeClassRisk(members, NOW);
    assert.equal(flagsOf(r, 1).includes('streakBroken'), false);
  });
});

describe('computeClassRisk — level', () => {
  test('one flag is watch, two are high', () => {
    const members = evenClass();
    members[0] = member({ userId: 1, highLapseWordCount: 5 }); // struggling only
    members[1] = member({ userId: 2, streak: 6, lastLearnActivity: daysAgo(2), highLapseWordCount: 5 });
    const r = computeClassRisk(members, NOW);
    assert.equal(r.get(1)!.level, 'watch');
    assert.equal(r.get(2)!.level, 'high', 'struggling + streakBroken');
  });

  test('returns an entry for every member, including the unflagged ones', () => {
    const members = evenClass();
    const r = computeClassRisk(members, NOW);
    assert.equal(r.size, 4);
    for (const m of members) assert.ok(r.has(m.userId));
  });

  test('an empty class produces an empty map rather than throwing', () => {
    assert.equal(computeClassRisk([], NOW).size, 0);
  });
});
