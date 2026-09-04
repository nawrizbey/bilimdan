export interface SkillBands {
  listening: number | null;
  reading: number | null;
  writing: number | null;
  speaking: number | null;
}

export interface SkillProgressCounts {
  correct: number;
  total: number;
}

export interface SkillsProgress {
  listening: SkillProgressCounts;
  reading: SkillProgressCounts;
  writing: SkillProgressCounts;
  speaking: SkillProgressCounts;
}

export interface ApiUser {
  id: number;
  username: string;
  fullName: string;
  role: 'student' | 'teacher' | 'administrator';
  region: string;
  district: string;
  school: string;
  xp: number;
  level: number;
  xpInLevel: number;
  xpForNextLevel: number;
  streak: number;
  // Whether today's daily-streak rollover has already happened server-side —
  // NOT equivalent to `goalDoneToday > 0` (a streak-rolling award can carry
  // zero goal-minutes). Use this, not goalDoneToday, to know if `streak`
  // already counts today.
  streakActiveToday: boolean;
  goalMin: number;
  goalDoneToday: number;
  wordsKnownCount: number;
  speakAttemptsCount: number;
  battleWins: number;
  battleLosses: number;
  battleDraws: number;
  uiLang: string; // TASK.md B1 — 'kaa' | 'uz'. See web/src/i18n/index.ts's SupportedLang.
  // IELTS-style 0-9 band per skill, derived server-side from real graded
  // Learn-module exercises (see server/src/lib/skills.ts) — null until at
  // least the minimum sample size is reached, never a fabricated number.
  skills: SkillBands;
  // Raw correct/total counts backing `skills` — lets the UI show "3/5 needed"
  // instead of just "not enough data yet" while a band is still null.
  skillsProgress: SkillsProgress;
  settings: {
    mic: boolean;
    sfx: boolean;
    head: boolean;
    notify: boolean;
  };
}

export interface AuthResponse {
  token: string;
  user: ApiUser;
}

export interface ApiSchool {
  id: number;
  name: string;
  districtId: number;
}

export interface ApiDistrict {
  id: number;
  name: string;
  regionId: number;
  schools: ApiSchool[];
}

export interface ApiRegion {
  id: number;
  name: string;
  districts: ApiDistrict[];
}

export interface LocationsResponse {
  regions: ApiRegion[];
}

export interface ApiUnit {
  id: number;
  title: string;
  order: number;
  emoji: string;
  wordsCount: number;
  pct: number;
}

// --- Learn module (FSRS-based path/session) ---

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

export type BlockKey = 'intro' | 'listen' | 'translate' | 'letters' | 'speak' | 'write';

export interface LearnBlockStatus {
  key: BlockKey;
  done: boolean;
  locked: boolean;
}

export interface LearnLessonStatus {
  index: number;
  wordsCount: number;
  /** How many of this lesson's words are already learned (level >= 3). A
   * lesson is only complete when this reaches `wordsCount` — see
   * server/src/lib/learnQueue.ts. */
  knownCount: number;
  complete: boolean;
  /** The student has already opened this lesson. Kept separate from
   * `complete` because it is what keeps the lesson reachable after its own
   * word list has changed — see `isLessonReachable` and the server's
   * `isLessonStartable`. */
  started: boolean;
  blocks: LearnBlockStatus[];
}

export interface LearnUnitStatus {
  id: number;
  title: string;
  emoji: string;
  order: number;
  wordsCount: number;
  /** Learned words in this unit, out of `wordsCount`. The next unit stays
   * locked until these match. */
  knownCount: number;
  lessons: LearnLessonStatus[];
  complete: boolean;
  locked: boolean;
}

export interface LearnPathResponse {
  dueCount: number;
  hardCount: number;
  units: LearnUnitStatus[];
}

export interface LearnWord {
  id: number;
  en: string;
  ipa: string;
  kaa: string;
  example: string;
  emoji: string;
}

export interface LearnQueueItem {
  wordId: number;
  exercise: ExerciseType;
  word: LearnWord;
  options?: string[];
}

/** What an exercise component submits to grade an attempt — the server
 * decides `correct`, never the client, except for `speak` (mic scoring is
 * inherently client-side, can't be verified server-side). */
export type LearnAnswerPayload = { answerIndex: number } | { answerText: string } | { correct: boolean };

export interface LearnSessionUnit {
  id: number;
  title: string;
  emoji: string;
}

export interface LearnSessionStartResponse {
  sessionId: number;
  type: 'lesson' | 'review' | 'hard';
  unit: LearnSessionUnit | null;
  items: LearnQueueItem[];
}

export interface LearnAnsweredEntry {
  wordId: number;
  exercise: ExerciseType;
  correct: boolean;
  responseMs: number;
  newlyKnown: boolean;
}

export interface LearnSessionActiveResponse {
  session: null;
}
export interface LearnSessionActiveData {
  sessionId: number;
  type: 'lesson' | 'review' | 'hard';
  unit: LearnSessionUnit | null;
  items: LearnQueueItem[];
  answered: LearnAnsweredEntry[];
}

export interface LearnAnswerResponse {
  level: number;
  due: string;
  correct: boolean;
  correctIndex?: number;
  /** True when a typed answer was accepted via typo tolerance (small edit
   * distance) rather than an exact match — still `correct`, but the UI shows
   * a distinct "check the spelling" message instead of plain success. */
  almost?: boolean;
}

export interface DailyQuest {
  key: 'blocks' | 'newWords' | 'correct';
  current: number;
  target: number;
  done: boolean;
  xp: number;
}

export interface LearnSummaryResponse {
  user: ApiUser;
  xpGained: number;
  correctCount: number;
  itemsTotal: number;
  newWordsLearned: number;
}

export interface ApiWord {
  id: number;
  en: string;
  ipa: string;
  uz: string;
  example: string;
  emoji: string;
  known: boolean;
}

export interface UnitWordsResponse {
  unit: { id: number; title: string; emoji: string };
  words: ApiWord[];
}

// --- Teacher dashboard (class monitoring) ---

/** A group as its own teacher sees it. `name` and `joinCode` are gone with
 * docs/admin-panel-spec.md §2 — the display name is composed client-side from
 * the identity triple (see lib/groups.ts) and nothing self-joins any more. */
export interface TeacherClass extends GroupIdentity {
  id: number;
  memberCount: number;
  createdAt: string;
}

// TASK.md B4. Never exposed on any student-facing endpoint — teacher-only.
export type RiskFlag = 'inactive' | 'struggling' | 'behind' | 'streakBroken';
export type RiskLevel = 'none' | 'watch' | 'high';
export interface StudentRisk {
  flags: RiskFlag[];
  level: RiskLevel;
}

export interface ClassRosterEntry {
  userId: number;
  fullName: string;
  wordsKnownCount: number;
  xp: number;
  streak: number;
  lastActiveDate: string | null;
  blocksThisWeek: number;
  risk: StudentRisk;
}

// --- AI example sentences (TASK.md D1, hides itself with no server key) ---

export interface AiExampleSentence {
  en: string;
  gloss: string;
}

export interface AiExampleResponse {
  examples: AiExampleSentence[];
  source: 'ai' | 'cache' | 'fallback';
}

export interface HardWordAggregate {
  wordId: number;
  en: string;
  kaa: string;
  totalLapses: number;
}

// ---------------------------------------------------------------------------
// School administration panel — docs/admin-panel-spec.md §3.
//
// The administrator account is the school itself (one login per school). Every
// route below is scoped server-side to that account's own schoolId; nothing
// here ever carries a client-supplied school.
// ---------------------------------------------------------------------------

/** The three columns that identify a group. There is no stored name: the
 * label a human reads is composed from these by `formatGroupName` in
 * lib/groups.ts so it can be localized (spec §2, §5). */
export interface GroupIdentity {
  /** '5' | '6' — same domain as `ApiUser.grade`. */
  grade: string;
  /** 'A' | 'B' | 'C' | 'D'. */
  letter: string;
  /** 1 | 2 — which of the two English groups (grade, letter) was split into. */
  groupNumber: number;
}

/** A group reference as it is embedded in a student row. */
export interface GroupRef extends GroupIdentity {
  id: number;
}

export interface SchoolIdentity {
  name: string;
  district: string;
  region: string;
}

export interface SchoolOverviewGroup extends GroupRef {
  teacherName: string;
  studentCount: number;
  avgXp: number;
  activeWeek: number;
}

export interface SchoolOverview {
  school: SchoolIdentity;
  totals: {
    teachers: number;
    groups: number;
    students: number;
    activeToday: number;
    activeWeek: number;
  };
  /** Last 30 days. */
  sparkline: { dateKey: string; activeCount: number }[];
  groups: SchoolOverviewGroup[];
}

export interface SchoolTeacher {
  id: number;
  fullName: string;
  username: string;
  groupCount: number;
  createdAt: string;
}

export interface SchoolGroup extends GroupRef {
  teacher: { id: number; fullName: string };
  studentCount: number;
}

export interface SchoolStudent {
  id: number;
  fullName: string;
  username: string;
  grade: string;
  /** Null only for a legacy account that predates administrator-only
   * enrolment — every student created through this panel has a group. */
  group: GroupRef | null;
  xp: number;
  wordsKnownCount: number;
  lastActiveDate: string | null;
}

export interface SchoolStudentsPage {
  students: SchoolStudent[];
  total: number;
}

/** The server generates the username and the password and returns them
 * **once** (spec §3.4) — they are hashed at rest and unrecoverable
 * afterwards, only resettable. Everything shaped like this has to reach a
 * printable/copyable surface before the admin navigates away. */
export interface GeneratedCredential {
  id: number;
  fullName: string;
  username: string;
  password: string;
}

export interface SchoolCreatedStudent extends GeneratedCredential {
  group: GroupRef;
}

export interface SchoolSettings {
  school: SchoolIdentity;
  /** The administrator's own account — the only thing this panel may edit. */
  admin: { username: string; fullName: string };
}

export interface ApiBadge {
  id: number;
  key: string;
  title: string;
  desc: string;
  emoji: string;
  earned: boolean;
  earnedAt: string | null;
}

export type LeaderboardScope = 'school' | 'district' | 'region' | 'republic';

export interface LeaderboardEntry {
  rank: number;
  id: number;
  isMe: boolean;
  name: string;
  initial: string;
  xp: number;
  words: number;
}

export interface LeaderboardResponse {
  scope: LeaderboardScope;
  scopeLabel: string;
  ranks: Record<LeaderboardScope, number>;
  board: LeaderboardEntry[];
}

export interface BattleOpponent {
  name: string;
  initial: string;
}

export interface BattleTopic {
  id: number;
  title: string;
  titleEn: string | null;
  titleUz: string | null;
  emoji: string;
}

export type BattleWordStatus = 'correct' | 'duplicate' | 'invalid';

// ---------------------------------------------------------------------------
// Taza tema úyreniw (Learn a New Topic) — docs/new-topic-spec.md
// ---------------------------------------------------------------------------

export type TopicExerciseType =
  | 'mcq_word'
  | 'fill_blank_box'
  | 'sentence_order'
  | 'match_pairs'
  | 'true_false'
  | 'transform'
  | 'type_answer'
  | 'event_order';

/** Blanks inside `sentence`/`prompt` strings are marked with exactly three
 * underscores — the exercise components split on this to render the gap. */
export const TOPIC_BLANK = '___';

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
   * "Then or Now?" classification task. */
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

/** "Put the events in order" — whole sentences, not single words (contrast
 * `SentenceOrderData`). `events` is already in the shuffled order the student
 * sees; the answer (server-only) is the index permutation that sorts it back
 * into the correct sequence. */
export interface EventOrderData {
  events: string[];
}

export type TopicExerciseData =
  | McqWordData
  | FillBlankBoxData
  | SentenceOrderData
  | MatchPairsData
  | TrueFalseData
  | TransformData
  | TypeAnswerData
  | EventOrderData;

/** Instructional copy carried in all three UI languages at once. The server
 * sends the whole object rather than pre-resolving it so switching language
 * mid-session re-renders instantly, with no refetch — see `localizedText()`
 * in screens/topic/shared.tsx for the read side. */
export interface LocalizedText {
  kaa: string;
  uz: string;
  en: string;
}

/** One exercise as the client receives it. The answer key lives server-side
 * only and is deliberately absent from this type — grading always goes
 * through POST /api/topics/:unit/answer. */
export interface ApiTopicExercise {
  id: string;
  type: TopicExerciseType;
  prompt: LocalizedText;
  data: TopicExerciseData;
}

export interface ApiTopicGrammar {
  focus: string;
  explain: LocalizedText;
  examples: string[];
}

export interface ApiTopicSayIt {
  focus: string;
  explain: LocalizedText;
  items: string[];
}

/** English-only, like a word's example sentence — it's the reading material
 * itself, not translated UI copy. */
export interface ApiReadingPassage {
  title: string;
  passage: string;
}

export interface ApiTopicSummary {
  unit: number;
  /** '5' | '6' — a label the list groups by, not an access rule: every topic
   * is open to every student regardless of their registered grade. */
  grade: string;
  title: string;
  emoji: string;
  exerciseCount: number;
  correctCount: number;
  totalCount: number;
  completedAt: string | null;
}

export interface ApiTopicDetail {
  unit: number;
  title: string;
  emoji: string;
  grammar: ApiTopicGrammar[];
  sayIt: ApiTopicSayIt;
  reading: ApiReadingPassage[];
  exercises: ApiTopicExercise[];
}

export interface TopicAnswerResult {
  correct: boolean;
  /** The right answer, sent back only once the attempt has been graded. */
  expected?: string;
  /** Accepted through typo tolerance rather than an exact match. */
  almost?: boolean;
}

export interface TopicCompleteResponse {
  correctCount: number;
  totalCount: number;
  xpAwarded: number;
  user: ApiUser;
}

export type BattleServerMessage =
  | { type: 'queue:waiting' }
  | { type: 'match:found'; matchId: number; opponent: BattleOpponent; startsInMs: number; yourScore: number; oppScore: number }
  | {
      type: 'round:start';
      topic: BattleTopic;
      totalWords: number;
      deadline: number;
      yourWords: string[];
      yourScore: number;
      oppScore: number;
    }
  | { type: 'word:result'; word: string; status: BattleWordStatus; yourScore: number; oppScore: number }
  | { type: 'opp:progress'; oppScore: number }
  | {
      type: 'match:end';
      winnerId: number | null;
      finalScores: { yours: number; opponent: number };
      xpAwarded: number;
      // Omitted when the server's own XP/progress write failed — the round
      // still ends and the result is still shown, there is just no fresh
      // profile to fold in (server/src/ws/battle.ts `endMatch`).
      user?: ApiUser;
      topic: BattleTopic;
      yourWords: string[];
      oppWords: string[];
      allWords: string[];
    }
  | { type: 'room:created'; code: string }
  | { type: 'room:not_found' }
  | { type: 'room:full' }
  | { type: 'error'; code: string; message: string };
