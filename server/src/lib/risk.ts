/**
 * TASK.md B4 — "at-risk students" signal for the teacher dashboard. Pure,
 * DB-free computation (data is fetched once by rosterQuery.ts and handed in
 * here) so the risk rules are easy to read and change in one place, and easy
 * to unit-test later without a database.
 *
 * Tone note (per the task): this is shown to teachers about children. Flags
 * are neutral/actionable signals, never a "weak student" label, and this
 * data must never be exposed on any student-facing endpoint.
 */

const DAY_MS = 24 * 60 * 60 * 1000;
const INACTIVE_DAYS = 7;
const HIGH_RISK_INACTIVE_DAYS = 14;
// A "just broke it" window: no activity in the last 2-3 days after a
// streak of >=5. Below 2 days it's not broken yet; past 3 it's just folded
// into the plain `inactive` flag instead — this flag exists to catch it
// *freshly*, while a teacher nudge still matters.
const STREAK_BROKEN_MIN_DAYS = 2;
const STREAK_BROKEN_MAX_DAYS = 3;
const STREAK_BROKEN_THRESHOLD = 5;
// The lapses >= 3 threshold itself is applied where highLapseWordCount is
// computed (rosterQuery.ts's Prisma query) — this only counts how many
// words cleared that bar.
const HIGH_LAPSE_WORD_COUNT = 5;
const RECENT_ANSWERS_WINDOW = 50;
// Below this many recent graded answers, a student's accuracy figure is too
// noisy to compare against the class — they're simply too new, not
// necessarily struggling. Excluded from the quartile calculation entirely.
const MIN_ANSWERS_FOR_ACCURACY_SIGNAL = 10;
const BEHIND_WORDS_RATIO = 0.5;

export type RiskFlag = 'inactive' | 'struggling' | 'behind' | 'streakBroken';
export type RiskLevel = 'none' | 'watch' | 'high';

export interface StudentRisk {
  flags: RiskFlag[];
  level: RiskLevel;
}

export interface MemberActivity {
  userId: number;
  wordsKnownCount: number;
  streak: number;
  /** Most recent `LearnSession.completedAt` for this user (learn activity
   * only — matches the task's "no LearnBlockProgress/LearnSession" wording;
   * battle participation doesn't count toward this signal). */
  lastLearnActivity: Date | null;
  /** When they joined the class — the fallback clock for a student who has
   * never completed a session, so a brand-new student reads as "hasn't
   * started yet", not "gone for an unknown length of time". */
  joinedAt: Date;
  /** Up to the last 50 graded (non-intro) answers, most-recent-first. */
  recentAnswers: { correct: boolean }[];
  /** Count of UserWordProgress rows with lapses >= HIGH_LAPSE_THRESHOLD. */
  highLapseWordCount: number;
}

function daysSince(date: Date | null, now: number): number | null {
  if (!date) return null;
  return (now - date.getTime()) / DAY_MS;
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

/** The value at the 25th percentile of a sorted-ascending numeric array —
 * "bottom quartile" means at or below this. */
function quartile25(sortedAsc: number[]): number {
  if (sortedAsc.length === 0) return 0;
  const idx = Math.floor((sortedAsc.length - 1) * 0.25);
  return sortedAsc[idx];
}

/** Computes risk flags/level for every member of one class, using the whole
 * class as the comparison group for the class-relative flags (struggling,
 * behind). Call once per roster request with every member's data — never
 * per-student, to keep this O(class size) in memory, not in queries. */
export function computeClassRisk(members: MemberActivity[], now: Date = new Date()): Map<number, StudentRisk> {
  const nowMs = now.getTime();

  const wordsKnownMedian = median(members.map((m) => m.wordsKnownCount));

  const accuracyByUser = new Map<number, number>();
  for (const m of members) {
    const sample = m.recentAnswers.slice(0, RECENT_ANSWERS_WINDOW);
    if (sample.length < MIN_ANSWERS_FOR_ACCURACY_SIGNAL) continue;
    const correct = sample.filter((a) => a.correct).length;
    accuracyByUser.set(m.userId, correct / sample.length);
  }
  const accuracySorted = [...accuracyByUser.values()].sort((a, b) => a - b);
  // Need a real spread to talk about a "bottom quartile" at all — and that
  // means checking the spread, not just the sample count. When enough
  // students tie at the top, the 25th percentile lands ON the maximum, and
  // since the comparison below is `<=` ("at or below"), every single student
  // then matches: a class where all four are at 100% accuracy would have all
  // four reported to their teacher as struggling. Requiring the threshold to
  // sit strictly below the best score is what makes "bottom" mean something;
  // with no spread there is no bottom, and the flag correctly stays silent.
  const accuracyCandidate = accuracySorted.length >= 4 ? quartile25(accuracySorted) : null;
  const accuracyMax = accuracySorted[accuracySorted.length - 1];
  const accuracyThreshold = accuracyCandidate !== null && accuracyCandidate < accuracyMax ? accuracyCandidate : null;

  const result = new Map<number, StudentRisk>();
  for (const m of members) {
    const flags: RiskFlag[] = [];
    // A student who has never completed a session reads as "hasn't started
    // since joining" via joinedAt, not as an unknown/infinite gap — so a
    // student who joined an hour ago isn't instantly flagged.
    const inactiveDays = daysSince(m.lastLearnActivity ?? m.joinedAt, nowMs)!;

    if (inactiveDays >= INACTIVE_DAYS) {
      flags.push('inactive');
    }

    const accuracy = accuracyByUser.get(m.userId);
    const strugglingByAccuracy = accuracy !== undefined && accuracyThreshold !== null && accuracy <= accuracyThreshold;
    const strugglingByLapses = m.highLapseWordCount >= HIGH_LAPSE_WORD_COUNT;
    if (strugglingByAccuracy || strugglingByLapses) flags.push('struggling');

    if (wordsKnownMedian > 0 && m.wordsKnownCount < wordsKnownMedian * BEHIND_WORDS_RATIO) {
      flags.push('behind');
    }

    // Approximation, documented: there's no historical streak log, only the
    // current stored value. A stored streak >= 5 with no activity in the
    // last 2-3 days means the *next* login will reset it — this catches
    // that "about to lose a good streak" window while it's still fresh
    // enough for a teacher nudge to matter, without over-firing on students
    // who have been gone for weeks (those are just `inactive`).
    if (
      m.streak >= STREAK_BROKEN_THRESHOLD &&
      inactiveDays >= STREAK_BROKEN_MIN_DAYS &&
      inactiveDays <= STREAK_BROKEN_MAX_DAYS
    ) {
      flags.push('streakBroken');
    }

    const highRisk = flags.length >= 2 || inactiveDays >= HIGH_RISK_INACTIVE_DAYS;
    const level: RiskLevel = highRisk ? 'high' : flags.length >= 1 ? 'watch' : 'none';

    result.set(m.userId, { flags, level });
  }

  return result;
}
