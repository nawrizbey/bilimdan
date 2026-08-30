import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { EXERCISE_TO_SKILL, SKILL_MIN_SAMPLE_SIZE, computeSkillBands, computeSkillProgress } from './skills';

/** Only the listening counters vary; the rest stay at zero so a stray band
 * can't be mistaken for the one under test. */
const counters = (correct: number, total: number) => ({
  listeningCorrect: correct,
  listeningTotal: total,
  readingCorrect: 0,
  readingTotal: 0,
  writingCorrect: 0,
  writingTotal: 0,
  speakingCorrect: 0,
  speakingTotal: 0,
});

describe('computeSkillBands', () => {
  test('reports null below the minimum sample size rather than a noisy band', () => {
    assert.equal(computeSkillBands(counters(SKILL_MIN_SAMPLE_SIZE - 1, SKILL_MIN_SAMPLE_SIZE - 1)).listening, null);
    assert.equal(computeSkillBands(counters(0, 0)).listening, null);
  });

  test('reports a band once the sample floor is reached', () => {
    assert.equal(computeSkillBands(counters(SKILL_MIN_SAMPLE_SIZE, SKILL_MIN_SAMPLE_SIZE)).listening, 9);
  });

  test('maps accuracy onto the 0-9 IELTS scale', () => {
    assert.equal(computeSkillBands(counters(20, 20)).listening, 9, '100%');
    assert.equal(computeSkillBands(counters(10, 20)).listening, 4.5, '50%');
    assert.equal(computeSkillBands(counters(0, 20)).listening, 0, '0%');
  });

  test('rounds to the nearest half band', () => {
    // 13/20 = 65% -> 5.85 raw -> 6.0 on a half-band scale.
    assert.equal(computeSkillBands(counters(13, 20)).listening, 6);
    // 12/20 = 60% -> 5.4 raw -> 5.5.
    assert.equal(computeSkillBands(counters(12, 20)).listening, 5.5);
    for (const band of [0, 0.5, 1, 4.5, 8.5, 9]) {
      assert.equal(band * 2, Math.round(band * 2), `${band} is a valid half-band`);
    }
  });

  test('every produced band is a half-step within 0..9', () => {
    for (let correct = 0; correct <= 40; correct++) {
      const band = computeSkillBands(counters(correct, 40)).listening!;
      assert.ok(band >= 0 && band <= 9, `${correct}/40 -> ${band} within range`);
      assert.equal(band * 2, Math.round(band * 2), `${correct}/40 -> ${band} is a half-step`);
    }
  });

  test('computes the four skills independently of one another', () => {
    const bands = computeSkillBands({
      listeningCorrect: 20,
      listeningTotal: 20,
      readingCorrect: 0,
      readingTotal: 20,
      writingCorrect: 0,
      writingTotal: 0,
      speakingCorrect: 10,
      speakingTotal: 20,
    });
    assert.deepEqual(bands, { listening: 9, reading: 0, writing: null, speaking: 4.5 });
  });
});

describe('computeSkillProgress', () => {
  test('passes the raw counters through untouched, sample floor included', () => {
    const progress = computeSkillProgress(counters(3, 4));
    assert.deepEqual(progress.listening, { correct: 3, total: 4 });
    assert.deepEqual(progress.writing, { correct: 0, total: 0 });
  });
});

describe('EXERCISE_TO_SKILL', () => {
  test('maps only to the four known skills', () => {
    const known = new Set(['listening', 'reading', 'writing', 'speaking']);
    const entries = Object.entries(EXERCISE_TO_SKILL);
    assert.ok(entries.length > 0, 'the table is not empty');
    for (const [exercise, skill] of entries) {
      assert.ok(skill !== undefined && known.has(skill), `${exercise} -> ${skill}`);
    }
  });

  test('covers the graded learn exercises and leaves intro unmapped', () => {
    // `intro` is a reading step with no retrieval, so it must not feed a band.
    assert.equal(EXERCISE_TO_SKILL['intro'], undefined);
    for (const graded of ['listen_pick', 'mcq_en2kaa', 'type_en', 'speak']) {
      assert.ok(EXERCISE_TO_SKILL[graded], `${graded} maps to a skill`);
    }
  });
});
