import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gradeTypedAnswer } from './typing';

/**
 * Content loader + grader for the "Taza tema úyreniw" (Learn a New Topic)
 * module — see docs/new-topic-spec.md for the authoritative content contract.
 *
 * Unlike the Learn module's words, topic exercises are NOT stored in the
 * database: they're a fixed authored set with no per-item SRS state, so the
 * content file is the single source of truth and updating it needs only an
 * rsync + restart rather than a migration + seed. Everything is read once at
 * module load, same as seed.ts, and the answer keys never leave this process
 * except through `gradeExerciseResponse`.
 */

// `content/` sits next to both `src/` and the compiled `dist/`, so this
// relative path resolves the same way under tsx (src) and the built server
// (dist) — the same reasoning as seed.ts's CONTENT_DIR. TASK.md's deploy notes
// require the rsync step to include `content/` for exactly this reason.
const CONTENT_DIR = join(__dirname, '../../content');

export type TopicExerciseType =
  | 'mcq_word'
  | 'fill_blank_box'
  | 'sentence_order'
  | 'match_pairs'
  | 'true_false'
  | 'transform'
  | 'type_answer'
  | 'event_order';

/** UI copy carried in all three supported locales (TASK.md B1). */
export interface LocalizedText {
  kaa: string;
  uz: string;
  en: string;
}

export interface TopicGrammar {
  focus: string;
  explain: LocalizedText;
  examples: string[];
}

export interface TopicSayIt {
  focus: string;
  explain: LocalizedText;
  items: string[];
}

/** A short reading-comprehension passage the topic's `mcq_word`/`fill_blank_box`/
 * `match_pairs`/`true_false` exercises are based on (docs/new-topic-spec.md §7).
 * English-only, like example sentences elsewhere in the app — it's the reading
 * material itself, not UI copy, so it isn't translated. Most topics have one;
 * a topic covering two lesson themes (e.g. family + pets) can have two. */
export interface ReadingPassage {
  title: string;
  passage: string;
}

export interface McqWordData {
  sentence: string;
  options: string[];
}
export interface FillBlankBoxData {
  sentence: string;
  bank: string[];
}
export interface SentenceOrderData {
  tokens: string[];
}
export interface MatchPairsData {
  left: string[];
  right: string[];
}
export interface TrueFalseData {
  statement: string;
  /** Overrides the two button labels (default "True"/"False") — e.g. a
   * "Then or Now?" tense-classification task uses the identical boolean
   * grading mechanism but needs different button text. Omitted for every
   * ordinary true/false exercise. */
  labels?: [string, string];
}
export interface TransformData {
  prompt: string;
  hint: string;
}
export interface TypeAnswerData {
  question: string;
  hint?: string;
}
/** "Put the events in the correct order" — unlike `sentence_order` (which
 * reorders individual WORDS of one sentence and grades by rejoining +
 * comparing text), this reorders whole sentences/phrases. Grading a rejoined
 * string would be wrong here: `gradeTypedAnswer`'s Levenshtein tolerance and
 * whitespace-token comparison assume short single-sentence answers, not N
 * concatenated sentences. So this grades index-array equality instead,
 * the same pattern `match_pairs` already uses. */
export interface EventOrderData {
  /** The events, in the shuffled order the student sees them. */
  events: string[];
}

/** Discriminated union of every exercise shape, data + answer key together.
 * `TopicExercisePublic` below is the only shape that may reach a client. */
export type TopicExercise =
  | { id: string; type: 'mcq_word'; grammarRef: number | null; prompt: LocalizedText; data: McqWordData; answer: { correctIndex: number } }
  | { id: string; type: 'fill_blank_box'; grammarRef: number | null; prompt: LocalizedText; data: FillBlankBoxData; answer: { text: string } }
  | { id: string; type: 'sentence_order'; grammarRef: number | null; prompt: LocalizedText; data: SentenceOrderData; answer: { text: string } }
  | { id: string; type: 'match_pairs'; grammarRef: number | null; prompt: LocalizedText; data: MatchPairsData; answer: { pairs: [number, number][] } }
  | { id: string; type: 'true_false'; grammarRef: number | null; prompt: LocalizedText; data: TrueFalseData; answer: { value: boolean } }
  | { id: string; type: 'transform'; grammarRef: number | null; prompt: LocalizedText; data: TransformData; answer: { text: string } }
  | { id: string; type: 'type_answer'; grammarRef: number | null; prompt: LocalizedText; data: TypeAnswerData; answer: { accept: string[] } }
  | {
      id: string;
      type: 'event_order';
      grammarRef: number | null;
      prompt: LocalizedText;
      data: EventOrderData;
      /** `order[k]` = the index into `data.events` of the event that belongs
       * at chronological position k. A permutation of 0..events.length-1. */
      answer: { order: number[] };
    };

export interface Topic {
  grade: string;
  unit: number;
  title: string;
  grammar: TopicGrammar[];
  sayIt: TopicSayIt;
  /** Optional — not every topic has reading-comprehension exercises (yet). */
  reading?: ReadingPassage[];
  exercises: TopicExercise[];
}

/** The only exercise shape that may be serialized to a client: `answer` is
 * structurally absent, not merely omitted at call sites. */
export interface TopicExercisePublic {
  id: string;
  type: TopicExerciseType;
  grammarRef: number | null;
  prompt: LocalizedText;
  data: unknown;
}

const TOPIC_FILES = ['topics-g5.json', 'topics-g6.json'];

function loadContent<T>(file: string): T {
  return JSON.parse(readFileSync(join(CONTENT_DIR, file), 'utf8')) as T;
}

/** Loaded once at module load. A malformed or missing content file is a boot
 * failure rather than a per-request surprise — the module is useless without
 * it, and failing loudly at startup is how seed.ts treats its content too. */
const TOPICS: Topic[] = TOPIC_FILES.flatMap((file) => loadContent<Topic[]>(file));

/** Every topic, both grades, in unit order. Callers that build the
 * student-facing list filter this by the student's own grade themselves
 * (see routes/topics.ts `GET /`) — this function stays ungated so content
 * tooling (checkContent.ts) and direct per-unit access (`findTopic`) still
 * see everything regardless of grade. */
export function allTopics(): Topic[] {
  return [...TOPICS].sort((a, b) => a.unit - b.unit);
}

export function findTopic(unitOrder: number): Topic | undefined {
  return TOPICS.find((t) => t.unit === unitOrder);
}

export function findExercise(topic: Topic, exerciseId: string): TopicExercise | undefined {
  return topic.exercises.find((e) => e.id === exerciseId);
}

/** Strips the answer key. Deliberately builds an explicit object rather than
 * spreading the exercise and deleting `answer` — a spread would silently start
 * leaking any future answer-bearing field added to the content schema. */
export function toPublicExercise(exercise: TopicExercise): TopicExercisePublic {
  return {
    id: exercise.id,
    type: exercise.type,
    grammarRef: exercise.grammarRef,
    prompt: exercise.prompt,
    data: exercise.data,
  };
}

export interface GradeResult {
  correct: boolean;
  /** Set only when the answer was wrong — what the student should have written. */
  expected?: string;
  /** True when a typed answer was accepted despite a small spelling slip. */
  almost?: boolean;
}

function pairsKey(pairs: [number, number][]): string {
  return [...pairs].sort((a, b) => a[0] - b[0] || a[1] - b[1]).map((p) => `${p[0]}:${p[1]}`).join(',');
}

function isPairArray(value: unknown): value is [number, number][] {
  return (
    Array.isArray(value) &&
    value.every(
      (p) => Array.isArray(p) && p.length === 2 && Number.isInteger(p[0]) && Number.isInteger(p[1]),
    )
  );
}

function isIndexArray(value: unknown, length: number): value is number[] {
  return Array.isArray(value) && value.length === length && value.every((n) => Number.isInteger(n));
}

/**
 * Grades one response server-side. `response` is untrusted request body, so
 * every branch validates its shape before comparing — a malformed response
 * grades as incorrect rather than throwing, so a broken client can't 500 the
 * endpoint.
 *
 * Typed answers go through gradeTypedAnswer (Levenshtein tolerance + `almost`)
 * so a child isn't marked wrong for a single-letter slip, matching how the
 * Learn module grades type_en/dictation.
 */
export function gradeExerciseResponse(exercise: TopicExercise, response: unknown): GradeResult {
  switch (exercise.type) {
    case 'mcq_word': {
      const picked = Number(response);
      const correct = Number.isInteger(picked) && picked === exercise.answer.correctIndex;
      return correct
        ? { correct: true }
        : { correct: false, expected: exercise.data.options[exercise.answer.correctIndex] };
    }

    case 'true_false': {
      const correct = typeof response === 'boolean' && response === exercise.answer.value;
      return correct
        ? { correct: true }
        : { correct: false, expected: String(exercise.answer.value) };
    }

    case 'match_pairs': {
      const correct = isPairArray(response) && pairsKey(response) === pairsKey(exercise.answer.pairs);
      return correct
        ? { correct: true }
        : {
            correct: false,
            expected: exercise.answer.pairs
              .map(([l, r]) => `${exercise.data.left[l]} → ${exercise.data.right[r]}`)
              .join('; '),
          };
    }

    case 'event_order': {
      // Exact array equality, not a text comparison — see the note on
      // EventOrderData for why this can't reuse sentence_order's grading.
      const correct = isIndexArray(response, exercise.answer.order.length) && JSON.stringify(response) === JSON.stringify(exercise.answer.order);
      return correct
        ? { correct: true }
        : { correct: false, expected: exercise.answer.order.map((i) => exercise.data.events[i]).join(' → ') };
    }

    case 'type_answer': {
      if (typeof response !== 'string') {
        return { correct: false, expected: exercise.answer.accept[0] };
      }
      // Accepts if ANY listed phrasing matches; `almost` reflects whichever
      // accepted variant matched, so a near-miss on a valid alternative still
      // reads as "check the spelling" rather than a plain wrong answer.
      for (const candidate of exercise.answer.accept) {
        const graded = gradeTypedAnswer(response, candidate);
        if (graded.correct) return { correct: true, almost: graded.almost };
      }
      return { correct: false, expected: exercise.answer.accept[0] };
    }

    case 'fill_blank_box':
    case 'sentence_order':
    case 'transform': {
      const target = exercise.answer.text;
      if (typeof response !== 'string') return { correct: false, expected: target };
      const graded = gradeTypedAnswer(response, target);
      return graded.correct
        ? { correct: true, almost: graded.almost }
        : { correct: false, expected: target };
    }
  }
}

/** Which of the four IELTS-style skills a topic exercise is evidence for
 * (docs/new-topic-spec.md §4.3). Consumed by routes/topics.ts, which passes
 * the mapped key on to skills.ts. */
export const TOPIC_EXERCISE_SKILL: Record<TopicExerciseType, 'reading' | 'writing'> = {
  sentence_order: 'writing',
  transform: 'writing',
  type_answer: 'writing',
  fill_blank_box: 'writing',
  mcq_word: 'reading',
  true_false: 'reading',
  match_pairs: 'reading',
  // Recognising the correct sequence of events from a passage is reading
  // comprehension, not text production — same bucket as mcq_word/true_false/
  // match_pairs.
  event_order: 'reading',
};
