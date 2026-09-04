import { exerciseForLevel, type ExerciseType } from './srs';

export const LESSON_SIZE = 5;

/** A lesson row on the learn path is broken into these independently-playable
 * blocks, played in order. Each block drills every lesson word with exactly
 * one fixed exercise type — see BLOCK_EXERCISE. */
export type BlockKey = 'intro' | 'listen' | 'translate' | 'letters' | 'speak' | 'write';

export const BLOCK_ORDER: BlockKey[] = ['intro', 'listen', 'translate', 'letters', 'speak', 'write'];

export const BLOCK_EXERCISE: Record<BlockKey, ExerciseType> = {
  intro: 'intro',
  listen: 'listen_pick',
  translate: 'mcq_en2kaa',
  letters: 'letter_tiles',
  speak: 'speak',
  write: 'type_en',
};

export function isBlockKey(value: unknown): value is BlockKey {
  return typeof value === 'string' && (BLOCK_ORDER as string[]).includes(value);
}

/** The level at which a word counts as learned. Same value routes/learn.ts
 * uses to flip `UserWordProgress.known` and bump `User.wordsKnownCount` —
 * deliberately not a second, competing definition of "knows this word". */
export const KNOWN_AT_LEVEL = 3;

export interface ProgressLite {
  level: number;
  state: number;
}

export interface QueueItem {
  wordId: number;
  exercise: ExerciseType;
}

/** Splits a unit's words (already ordered) into fixed-size lesson chunks. The
 * last chunk may be smaller than LESSON_SIZE. */
export function chunkLessons<T>(words: T[]): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < words.length; i += LESSON_SIZE) chunks.push(words.slice(i, i + LESSON_SIZE));
  return chunks;
}

// Under the old (pre-block) system, a brand-new word's very first session
// queue was always ['intro', 'mcq_en2kaa', 'letter_tiles'] — three correct
// answers landing it at level 3. Level >= 1 alone isn't a safe legacy signal
// any more: the new `intro` block also seeds level 1 on its own, after just
// one block, so a level-1 word may simply be mid-way through the new block
// flow rather than a leftover from the old one.
const LEGACY_LESSON_LEVEL = 3;

function isLegacyLessonComplete(lessonWordIds: number[], progressMap: Map<number, ProgressLite | undefined>): boolean {
  return lessonWordIds.length > 0 && lessonWordIds.every((id) => (progressMap.get(id)?.level ?? 0) >= LEGACY_LESSON_LEVEL);
}

export interface UnitInput {
  id: number;
  title: string;
  emoji: string;
  order: number;
  wordIds: number[];
}

export interface LearnBlockStatus {
  key: BlockKey;
  done: boolean;
  locked: boolean;
}

export interface LessonStatus {
  index: number;
  wordsCount: number;
  /** Words in this lesson already at KNOWN_AT_LEVEL. Shown next to the lesson
   * so a student can see what is still holding the next unit shut. */
  knownCount: number;
  complete: boolean;
  /** The student has already opened this lesson (a block was cleared, or one
   * of its words has progress). Kept separate from `complete` because it is
   * what keeps a lesson reachable after the lesson itself has CHANGED — see
   * `isLessonStartable`. */
  started: boolean;
  blocks: LearnBlockStatus[];
}

export interface UnitStatus {
  id: number;
  title: string;
  emoji: string;
  order: number;
  wordsCount: number;
  /** Words in this unit already at KNOWN_AT_LEVEL, out of `wordsCount`. */
  knownCount: number;
  lessons: LessonStatus[];
  complete: boolean;
  locked: boolean;
}

export function blockProgressMapKey(unitId: number, lessonIndex: number): string {
  return `${unitId}-${lessonIndex}`;
}

/** Computes per-block done/locked state for one lesson. Blocks unlock in
 * BLOCK_ORDER sequence, one at a time. Lessons finished under the old
 * (pre-block) single-session system have every word at level >= 1 but no
 * LearnBlockProgress rows — those are backfilled as fully done so returning
 * students aren't forced to replay lessons they already finished.
 *
 * The backfill only fires when `doneBlocks` is still empty. Without that
 * guard, a student actively playing a *fresh* lesson through the real block
 * system would trip it too: answering blocks 1-3 correctly alone pushes a
 * word's level to 3 (intro:0→1, +1 per correct block after), so
 * `isLegacyLessonComplete` could go true mid-lesson and falsely backfill
 * every later block (letters/speak/write) as already done — halving their
 * XP as "practice" the first time they're genuinely played. Once any real
 * LearnBlockProgress row exists for a lesson, that recorded state is always
 * authoritative and the level-based fallback never overrides it again. */
function computeLessonBlocks(
  lessonWordIds: number[],
  doneBlocks: Map<BlockKey, number[]>,
  progressMap: Map<number, ProgressLite | undefined>,
): LearnBlockStatus[] {
  const legacyComplete = doneBlocks.size === 0 && isLegacyLessonComplete(lessonWordIds, progressMap);
  const effectiveDone = legacyComplete
    ? new Set(BLOCK_ORDER)
    : new Set([...doneBlocks].filter(([, wordIds]) => stillCoversLesson(wordIds, lessonWordIds)).map(([key]) => key));
  return BLOCK_ORDER.map((key, i) => ({
    key,
    done: effectiveDone.has(key),
    locked: i > 0 && !effectiveDone.has(BLOCK_ORDER[i - 1]),
  }));
}

/** Does a recorded block completion still describe the lesson as it is now?
 *
 * `lessonIndex` on its own is a POSITION in the unit's reviewed word list, and
 * that list grows one approval at a time — the whole point of the review gate
 * is that imported vocabulary arrives `reviewed: false` and is approved in
 * batches. Approving a word in the middle of a unit shifts every later
 * lesson's membership by one, at which point a stored row keyed only by
 * position starts asserting that the student cleared a block for words they
 * have never seen, and (because the words are unknown) a finished unit
 * silently reports itself incomplete. Recording the ids makes the claim
 * checkable: if the lesson has gained or lost a word since, that block is
 * simply not done any more and is offered again, with the new word in it.
 *
 * An empty `recorded` is a row written before the ids were stored. Those are
 * trusted as-is: they were earned against the 179 hand-authored words, whose
 * units are fully reviewed and therefore cannot shift. */
export function stillCoversLesson(recorded: number[], lessonWordIds: number[]): boolean {
  if (recorded.length === 0) return true;
  if (recorded.length !== lessonWordIds.length) return false;
  const wanted = new Set(lessonWordIds);
  return recorded.every((id) => wanted.has(id));
}

/** Units unlock sequentially: unit N is locked until unit N-1 is complete (first
 * unit always unlocked). A unit with no words yet (still being authored) is
 * treated as auto-complete so it never blocks the units after it — mirrors the
 * old `pickTargetUnit`'s `wordsCount > 0` filter. */
export function computeUnitsStatus(
  units: UnitInput[],
  progressMap: Map<number, ProgressLite | undefined>,
  blockProgressMap: Map<string, Map<BlockKey, number[]>> = new Map(),
): UnitStatus[] {
  const sorted = [...units].sort((a, b) => a.order - b.order);
  const result: UnitStatus[] = [];
  let previousComplete = true;

  for (const unit of sorted) {
    const lessonChunks = chunkLessons(unit.wordIds);
    const lessons: LessonStatus[] = lessonChunks.map((ids, index) => {
      const doneBlocks = blockProgressMap.get(blockProgressMapKey(unit.id, index)) ?? new Map<BlockKey, number[]>();
      const blocks = computeLessonBlocks(ids, doneBlocks, progressMap);
      const knownCount = ids.filter((id) => (progressMap.get(id)?.level ?? 0) >= KNOWN_AT_LEVEL).length;
      return {
        index,
        wordsCount: ids.length,
        knownCount,
        // Working through every block is necessary but no longer sufficient:
        // the words have to have been RETAINED. A block can be cleared in one
        // sitting; reaching KNOWN_AT_LEVEL takes repeated successful recall
        // across FSRS reviews, which is the thing actually being taught.
        complete: blocks.every((b) => b.done) && knownCount === ids.length,
        started: doneBlocks.size > 0 || ids.some((id) => progressMap.has(id)),
        blocks,
      };
    });
    const knownCount = lessons.reduce((sum, l) => sum + l.knownCount, 0);
    const complete = unit.wordIds.length === 0 || lessons.every((l) => l.complete);
    // Access is monotone: a unit the student has already been inside stays
    // open even if it later reports itself incomplete. `complete` is not
    // stable over time — it depends on the unit's current word list, and the
    // corpus grows by approval — so without this, approving one word into a
    // finished unit takes that unit AND every unit after it away from a
    // student who had earned them. Progress on one of its words can only
    // exist if the unit was legitimately open when it was earned, so it is a
    // safe "you have been here" signal.
    const started = unit.wordIds.some((id) => progressMap.has(id));
    const locked = !previousComplete && !started;

    result.push({
      id: unit.id,
      title: unit.title,
      emoji: unit.emoji,
      order: unit.order,
      wordsCount: unit.wordIds.length,
      knownCount,
      lessons,
      complete,
      locked,
    });
    previousComplete = complete;
  }

  return result;
}

/** A lesson is startable if its unit isn't locked and every earlier lesson in
 * that unit is already complete (no skipping ahead within a unit) — or if the
 * student has already been in this lesson, which for the same reason as
 * `UnitStatus.locked` must not be revoked by a later content change. */
export function isLessonStartable(unit: UnitStatus, lessonIndex: number): boolean {
  if (unit.locked) return false;
  const lesson = unit.lessons[lessonIndex];
  if (!lesson) return false;
  if (lessonIndex === 0) return true;
  if (lesson.started) return true;
  return unit.lessons[lessonIndex - 1].complete;
}

/** A block is startable if its lesson row is reachable and the block itself
 * isn't locked (i.e. every earlier block in BLOCK_ORDER is already done). */
export function isBlockStartable(unit: UnitStatus, lessonIndex: number, block: BlockKey): boolean {
  if (!isLessonStartable(unit, lessonIndex)) return false;
  const status = unit.lessons[lessonIndex].blocks.find((b) => b.key === block);
  return !!status && !status.locked;
}

/** Builds a block session queue: every word in the lesson gets exactly one
 * exercise, of the fixed type for `block` (see BLOCK_EXERCISE). Unlike the
 * old adaptive per-word selection, the block itself determines the exercise
 * type — mastery level only drives the FSRS due date, not which block is
 * playable next. */
export function buildBlockQueue(lessonWordIds: number[], block: BlockKey): QueueItem[] {
  const exercise = BLOCK_EXERCISE[block];
  return lessonWordIds.map((wordId) => ({ wordId, exercise }));
}

/** Builds a pure review-session queue: one exercise per due word, ordered by
 * due date (the order the caller passes wordIds in). */
export function buildReviewQueue(
  dueWordIds: number[],
  progressMap: Map<number, ProgressLite>,
  rng: () => number = Math.random,
): QueueItem[] {
  return dueWordIds.map((wordId) => {
    const p = progressMap.get(wordId)!;
    return { wordId, exercise: exerciseForLevel(p.level, p.state, rng) };
  });
}

function shuffle<T>(arr: T[], rng: () => number): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/** Builds 4 multiple-choice options for `pick(word)`, drawing distractors from
 * the same unit first and padding from the global word pool if the unit is too
 * small. `pick` selects the text to quiz on — `(w) => w.en` for English-answer
 * exercises (mcq_kaa2en, listen_pick, fill_blank), or the translation for the
 * requesting user's language (mcq_en2kaa) — see `resolveWordText` in
 * `./wordText`, which is what call sites pass in for that case. Distractors
 * must come from the same `pick` so a kaa question never leaks a uz option. */
export function buildOptions<W extends { id: number }>(
  word: W,
  unitWords: W[],
  allWords: W[],
  pick: (w: W) => string,
  rng: () => number = Math.random,
): { options: string[]; correctIndex: number } {
  const correct = pick(word);
  const seen = new Set([correct]);

  const fromUnit = shuffle(
    unitWords.filter((w) => w.id !== word.id && !seen.has(pick(w))),
    rng,
  );
  const distractors: string[] = [];
  for (const w of fromUnit) {
    if (distractors.length >= 3) break;
    const text = pick(w);
    if (seen.has(text)) continue;
    distractors.push(text);
    seen.add(text);
  }

  if (distractors.length < 3) {
    const fromGlobal = shuffle(
      allWords.filter((w) => w.id !== word.id && !seen.has(pick(w))),
      rng,
    );
    for (const w of fromGlobal) {
      if (distractors.length >= 3) break;
      const text = pick(w);
      if (seen.has(text)) continue;
      distractors.push(text);
      seen.add(text);
    }
  }

  const options = shuffle([...distractors, correct], rng);
  return { options, correctIndex: options.indexOf(correct) };
}
