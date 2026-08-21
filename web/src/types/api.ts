export interface ApiUser {
  id: number;
  username: string;
  fullName: string;
  role: 'student' | 'teacher' | 'director';
  region: string;
  district: string;
  school: string;
  xp: number;
  level: number;
  xpInLevel: number;
  xpForNextLevel: number;
  streak: number;
  goalMin: number;
  goalDoneToday: number;
  wordsKnownCount: number;
  speakAttemptsCount: number;
  battleWins: number;
  battleLosses: number;
  battleDraws: number;
  uiLang: string; // TASK.md B1 — 'kaa' | 'uz'. See web/src/i18n/index.ts's SupportedLang.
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
  complete: boolean;
  blocks: LearnBlockStatus[];
}

export interface LearnUnitStatus {
  id: number;
  title: string;
  emoji: string;
  order: number;
  wordsCount: number;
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

export interface TeacherClass {
  id: number;
  name: string;
  joinCode: string;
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

// --- School dashboard (director role, TASK.md B3) ---

export interface SchoolOverview {
  totals: {
    studentsRegistered: number;
    activeThisWeek: number;
    wordsLearnedSchoolWide: number;
    averageStreak: number;
  };
  sparkline: { dateKey: string; activeCount: number }[];
}

export interface SchoolClassSummary {
  id: number;
  name: string;
  teacherName: string;
  memberCount: number;
  averageWordsKnown: number;
  activeThisWeekShare: number;
}

export interface ApiQuizQuestion {
  id: number;
  question: string;
  options: string[];
  correctIndex: number;
  order: number;
}

export interface ListenQuestion {
  id: number;
  sentence: string;
  options: string[];
  correctIndex: number;
  order: number;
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

export interface BattleQuestionPayload {
  id: number;
  question: string;
  options: string[];
}

export type BattleServerMessage =
  | { type: 'queue:waiting' }
  | { type: 'match:found'; matchId: number; opponent: BattleOpponent; startsInMs: number; yourScore: number; oppScore: number }
  | { type: 'question:start'; qIndex: number; question: BattleQuestionPayload; deadline: number }
  | {
      type: 'question:reveal';
      qIndex: number;
      correctIndex: number;
      yourChoice: number | null;
      oppChoice: number | null;
      yourScore: number;
      oppScore: number;
    }
  | {
      type: 'match:end';
      winnerId: number | null;
      finalScores: { yours: number; opponent: number };
      xpAwarded: number;
      user: ApiUser;
    }
  | { type: 'room:created'; code: string }
  | { type: 'room:not_found' }
  | { type: 'room:full' }
  | { type: 'error'; code: string; message: string };
