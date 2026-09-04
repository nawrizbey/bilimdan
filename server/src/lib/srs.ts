import { createEmptyCard, fsrs, generatorParameters, Rating, State, type Card } from 'ts-fsrs';

// A school year is the horizon (maximum_interval), retention target 90% is the
// FSRS-recommended default. enable_short_term=false keeps every reschedule on a
// whole-day scale so a word never becomes "due" again minutes after a session —
// which matches the once-a-day review queue this app is built around.
const scheduler = fsrs(
  generatorParameters({
    request_retention: 0.9,
    maximum_interval: 180,
    enable_fuzz: true,
    enable_short_term: false,
  }),
);

export type ExerciseType =
  | 'intro'
  | 'mcq_en2kaa'
  | 'mcq_kaa2en'
  | 'listen_pick'
  | 'letter_tiles'
  | 'type_en'
  | 'dictation'
  | 'speak'
  | 'fill_blank';

/** Mirrors the SRS columns on UserWordProgress (see prisma/schema.prisma). */
export interface SrsState {
  state: number;
  due: Date;
  stability: number;
  difficulty: number;
  elapsedDays: number;
  scheduledDays: number;
  learningSteps: number;
  reps: number;
  lapses: number;
  lastReview: Date | null;
}

function toCard(s: SrsState): Card {
  return {
    due: s.due,
    stability: s.stability,
    difficulty: s.difficulty,
    elapsed_days: s.elapsedDays,
    scheduled_days: s.scheduledDays,
    learning_steps: s.learningSteps,
    reps: s.reps,
    lapses: s.lapses,
    state: s.state as State,
    last_review: s.lastReview ?? undefined,
  };
}

function fromCard(c: Card): SrsState {
  return {
    state: c.state,
    due: c.due,
    stability: c.stability,
    difficulty: c.difficulty,
    elapsedDays: c.elapsed_days,
    scheduledDays: c.scheduled_days,
    learningSteps: c.learning_steps,
    reps: c.reps,
    lapses: c.lapses,
    lastReview: c.last_review ?? null,
  };
}

/** First-ever exposure to a word (the `intro` step) is treated as an initial
 * "Good" review — it seeds real FSRS stability/difficulty instead of leaving
 * the word on the zeroed createEmptyCard state until its first real retrieval. */
export function initialSrsState(now: Date): SrsState {
  const empty = createEmptyCard(now);
  const { card } = scheduler.next(empty, now, Rating.Good);
  return fromCard(card);
}

/** Runs one FSRS review. Kids can't self-grade, so correctness maps directly
 * to a rating: wrong = Again, correct = Good (no Hard/Easy). */
export function reviewWord(current: SrsState, correct: boolean, now: Date): SrsState {
  const { card } = scheduler.next(toCard(current), now, correct ? Rating.Good : Rating.Again);
  return fromCard(card);
}

/** The 0-5 mastery ladder (see TASK.md §2.1). Only called for words already at
 * level >= 1 — level 0 -> 1 happens directly on `intro`, not through here. */
export function nextLevel(current: number, correct: boolean): number {
  if (!correct) return Math.max(1, current - 1);
  return Math.min(5, current + 1);
}

/** The stored per-word row this module reasons about: the SRS columns plus the
 * mastery ladder and the "has been learned" marker that live alongside them on
 * UserWordProgress. */
export interface WordProgressRow extends SrsState {
  level: number;
  known: boolean;
  knownAt: Date | null;
}

export interface WordProgressUpdate {
  level: number;
  known: boolean;
  knownAt: Date | null;
  /** True only on the attempt that first pushes the word to `knownAtLevel` —
   * what `User.wordsKnownCount` and daily quest 2 are counted from. */
  newlyKnown: boolean;
  /** The word's next review date, whether or not this attempt moved it. */
  due: Date;
  /** The new SRS state to persist, or null when this attempt must leave the
   * stored row exactly as it is (see the `intro` replay case below). Callers
   * must skip the write entirely when this is null rather than writing back
   * what they read. */
  srs: SrsState | null;
}

/** Decides what one graded attempt does to a word's stored progress.
 *
 * Extracted from routes/learn.ts POST /answer so the three cases can be
 * asserted without a database — the middle one was a real regression:
 *
 *  - **no row yet** -> seed at level 1 with an initial FSRS state. Reached by
 *    a first `intro`, and defensively by any exercise that somehow arrives
 *    before a row exists.
 *  - **`intro` on a row that already exists** -> a REPLAY of the reading step.
 *    Nothing moves. `intro` is BLOCK_ORDER[0] and therefore never locked
 *    (lib/learnQueue.ts), so replaying a finished lesson is an ordinary
 *    supported flow, and POST /answer's `practice` guard does not cover it
 *    because that only inspects the CURRENT session's answers. Seeding here
 *    unconditionally is what let one tap on a completed lesson drop five
 *    level-5 words back to level 1, wipe their FSRS history, reset `lapses`
 *    to 0 (so a word the student keeps missing silently left the hard-words
 *    pool) and, because the unit was then incomplete, re-lock it and the unit
 *    after it. Tapping through word cards demonstrates no recall, so it earns
 *    no mastery either way.
 *  - **anything else** -> one step on the ladder plus one FSRS review.
 *
 * `knownAtLevel` is passed in rather than imported so this module stays free
 * of a cycle with lib/learnQueue.ts, which imports this one. */
export function nextWordProgress(
  existing: WordProgressRow | null,
  exercise: string,
  correct: boolean,
  now: Date,
  knownAtLevel: number,
): WordProgressUpdate {
  if (!existing) {
    const srs = initialSrsState(now);
    const known = 1 >= knownAtLevel;
    return { level: 1, known, knownAt: known ? now : null, newlyKnown: known, due: srs.due, srs };
  }

  if (exercise === 'intro') {
    return {
      level: existing.level,
      known: existing.known,
      knownAt: existing.knownAt,
      newlyKnown: false,
      due: existing.due,
      srs: null,
    };
  }

  const level = nextLevel(existing.level, correct);
  const srs = reviewWord(existing, correct, now);
  const newlyKnown = !existing.known && level >= knownAtLevel;
  return {
    level,
    known: existing.known || newlyKnown,
    knownAt: newlyKnown ? now : existing.knownAt,
    newlyKnown,
    due: srs.due,
    srs,
  };
}

/** Picks which exercise a word should use next, based on its mastery level and
 * (for level 5) whether it has already been reviewed once at that level. */
export function exerciseForLevel(level: number, state: number, rng: () => number = Math.random): ExerciseType {
  switch (level) {
    case 0:
      return 'intro';
    case 1:
      return 'mcq_en2kaa';
    case 2:
      return rng() < 0.5 ? 'mcq_kaa2en' : 'listen_pick';
    case 3:
      return 'letter_tiles';
    case 4:
      return rng() < 0.5 ? 'type_en' : 'dictation';
    default: {
      // First time reaching level 5 (still Learning/Relearning, not yet a
      // consolidated Review card) always goes through speak once.
      if (state !== State.Review) return 'speak';
      const pool: ExerciseType[] = ['fill_blank', 'type_en', 'speak', 'mcq_kaa2en'];
      return pool[Math.floor(rng() * pool.length)];
    }
  }
}
