import { prisma } from '../db';

export type SkillKey = 'listening' | 'reading' | 'writing' | 'speaking';

// Maps an exercise type to the IELTS-style skill it's graded evidence for.
//
// Learn module (server/src/lib/learnQueue.ts's BLOCK_EXERCISE) — 'intro',
// 'letter_tiles' and 'mcq_kaa2en' deliberately map to nothing: an
// ungraded first exposure, a spelling-assembly drill, and a
// native-language prompt aren't evidence for any of the four bands.
//
// Topic module (docs/new-topic-spec.md §4.3) — the grammar exercises in
// "Taza tema úyreniw". Producing English text is writing evidence;
// choosing/judging pre-written English is reading evidence. Key names are
// disjoint from the Learn set above, so both modules share this one table
// without collision.
export const EXERCISE_TO_SKILL: Partial<Record<string, SkillKey>> = {
  listen_pick: 'listening',
  mcq_en2kaa: 'reading',
  type_en: 'writing',
  speak: 'speaking',

  sentence_order: 'writing',
  transform: 'writing',
  type_answer: 'writing',
  fill_blank_box: 'writing',
  mcq_word: 'reading',
  true_false: 'reading',
  match_pairs: 'reading',
};

// Below this many graded attempts, a band score would be statistically
// meaningless (a single lucky/unlucky attempt could read as 0 or 9) and
// misleadingly precise — TASK.md's Honesty rule requires every displayed
// number be derived from real rows, which this threshold treats as also
// meaning "enough rows to mean something".
const MIN_SAMPLE_SIZE = 5;

interface UserSkillCounters {
  listeningCorrect: number;
  listeningTotal: number;
  readingCorrect: number;
  readingTotal: number;
  writingCorrect: number;
  writingTotal: number;
  speakingCorrect: number;
  speakingTotal: number;
}

export interface SkillBands {
  listening: number | null;
  reading: number | null;
  writing: number | null;
  speaking: number | null;
}

export interface SkillProgress {
  correct: number;
  total: number;
}

/** Increments the correct/total counters for whichever skill `exercise` maps
 * to (a no-op for exercises that don't map to one of the 4 skills). Call
 * exactly once per genuinely-new graded attempt: in the Learn module's
 * /answer handler that means after both the practice-attempt and
 * idempotent-replay early-returns; in the Topic module's /answer handler it
 * means only for an exercise id not already in TopicProgress.answeredIds. */
export async function recordSkillAnswer(userId: number, exercise: string, correct: boolean): Promise<void> {
  const skill = EXERCISE_TO_SKILL[exercise];
  if (!skill) return;

  const totalField = `${skill}Total` as const;
  const correctField = `${skill}Correct` as const;

  await prisma.user.update({
    where: { id: userId },
    data: {
      [totalField]: { increment: 1 },
      ...(correct ? { [correctField]: { increment: 1 } } : {}),
    },
  });
}

function bandFor(correct: number, total: number): number | null {
  if (total < MIN_SAMPLE_SIZE) return null;
  const raw = (correct / total) * 9;
  return Math.min(9, Math.max(0, Math.round(raw * 2) / 2));
}

export function computeSkillBands(user: UserSkillCounters): SkillBands {
  return {
    listening: bandFor(user.listeningCorrect, user.listeningTotal),
    reading: bandFor(user.readingCorrect, user.readingTotal),
    writing: bandFor(user.writingCorrect, user.writingTotal),
    speaking: bandFor(user.speakingCorrect, user.speakingTotal),
  };
}

export function computeSkillProgress(user: UserSkillCounters): Record<SkillKey, SkillProgress> {
  return {
    listening: { correct: user.listeningCorrect, total: user.listeningTotal },
    reading: { correct: user.readingCorrect, total: user.readingTotal },
    writing: { correct: user.writingCorrect, total: user.writingTotal },
    speaking: { correct: user.speakingCorrect, total: user.speakingTotal },
  };
}

export const SKILL_MIN_SAMPLE_SIZE = MIN_SAMPLE_SIZE;
