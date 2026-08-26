/**
 * Shared class-roster query — extracted from teacher.ts (TASK.md B4) so B3
 * (school-level dashboard, deferred) can reuse it for a school-wide view
 * without copy-pasting. Bundles risk flags (lib/risk.ts) into the same
 * response so the client never needs a second round trip for them.
 *
 * Query count is fixed regardless of class size (batched `in:` queries, no
 * per-student round trip) — 4 queries total: members, this-week block
 * counts, each member's most recent completed learn sessions (for accuracy +
 * last-activity), and high-lapse word counts.
 */
import { prisma } from '../db';
import { computeClassRisk, type MemberActivity, type StudentRisk } from './risk';

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
const RECENT_ANSWERS_WINDOW = 50;

/** How many completed sessions to read per member.
 *
 * Only the newest `RECENT_ANSWERS_WINDOW` graded answers per student are ever
 * used. A lesson block is 5 items, so ~10 sessions already fill that window;
 * 30 leaves room for the pathological case of a student who only ever
 * replays `intro` blocks, whose answers are all skipped as ungraded.
 *
 * The bound is the point. This query used to fetch EVERY completed session
 * ever, `answered` JSON blob and all, with no `take` and no date floor — a
 * 30-student class a term into the year is tens of thousands of JSON blobs
 * pulled into memory on every roster page load, and it only ever grows.
 * A per-student limit needs a window function rather than a plain `take`,
 * since a single hyperactive student would otherwise consume a global limit
 * and starve everyone else's sample. */
const SESSIONS_PER_MEMBER = 30;

interface SessionRow {
  userId: number;
  completedAt: Date;
  answered: unknown;
}

export interface RosterEntry {
  userId: number;
  fullName: string;
  wordsKnownCount: number;
  xp: number;
  streak: number;
  lastActiveDate: Date | null;
  blocksThisWeek: number;
  risk: StudentRisk;
}

interface AnsweredEntry {
  exercise: string;
  correct: boolean;
}

/** Sort order: highest risk first, then alphabetical within a tier — a
 * teacher opening the roster sees who needs attention before anyone else. */
const RISK_ORDER: Record<StudentRisk['level'], number> = { high: 0, watch: 1, none: 2 };

export async function getClassRoster(classId: number): Promise<RosterEntry[]> {
  const members = await prisma.classMember.findMany({
    where: { classId },
    include: {
      user: { select: { id: true, fullName: true, wordsKnownCount: true, xp: true, streak: true, lastActiveDate: true } },
    },
    orderBy: { user: { fullName: 'asc' } },
  });
  if (members.length === 0) return [];

  const memberIds = members.map((m) => m.userId);
  const weekStart = new Date(Date.now() - WEEK_MS);

  const [blockCounts, sessions, lapseCounts] = await Promise.all([
    prisma.learnBlockProgress.groupBy({
      by: ['userId'],
      where: { userId: { in: memberIds }, completedAt: { gte: weekStart } },
      _count: { _all: true },
    }),
    // Newest N sessions PER member, ordered newest-first within each member —
    // which is what the grouping loop below relies on to pick last-activity.
    prisma.$queryRaw<SessionRow[]>`
      SELECT "userId", "completedAt", "answered"
      FROM (
        SELECT "userId", "completedAt", "answered",
               ROW_NUMBER() OVER (PARTITION BY "userId" ORDER BY "completedAt" DESC) AS rn
        FROM "LearnSession"
        WHERE "userId" = ANY(${memberIds}) AND "completedAt" IS NOT NULL
      ) ranked
      WHERE rn <= ${SESSIONS_PER_MEMBER}
      ORDER BY "userId", "completedAt" DESC
    `,
    prisma.userWordProgress.groupBy({
      by: ['userId'],
      where: { userId: { in: memberIds }, lapses: { gte: 3 } },
      _count: { _all: true },
    }),
  ]);

  const blockCountByUser = new Map(blockCounts.map((b) => [b.userId, b._count._all]));
  const lapseCountByUser = new Map(lapseCounts.map((l) => [l.userId, l._count._all]));

  // Group sessions per user (each user's rows arrive newest-first from the
  // query above), take the last-activity date and up to 50 graded answers.
  const lastActivityByUser = new Map<number, Date>();
  const recentAnswersByUser = new Map<number, { correct: boolean }[]>();
  for (const s of sessions) {
    if (!lastActivityByUser.has(s.userId)) lastActivityByUser.set(s.userId, s.completedAt);
    const bucket = recentAnswersByUser.get(s.userId) ?? [];
    if (bucket.length < RECENT_ANSWERS_WINDOW) {
      const answered = s.answered as unknown as AnsweredEntry[];
      for (const a of answered) {
        if (a.exercise === 'intro') continue;
        bucket.push({ correct: a.correct });
        if (bucket.length >= RECENT_ANSWERS_WINDOW) break;
      }
      recentAnswersByUser.set(s.userId, bucket);
    }
  }

  const activity: MemberActivity[] = members.map((m) => ({
    userId: m.userId,
    wordsKnownCount: m.user.wordsKnownCount,
    streak: m.user.streak,
    lastLearnActivity: lastActivityByUser.get(m.userId) ?? null,
    joinedAt: m.joinedAt,
    recentAnswers: recentAnswersByUser.get(m.userId) ?? [],
    highLapseWordCount: lapseCountByUser.get(m.userId) ?? 0,
  }));

  const riskByUser = computeClassRisk(activity);

  const roster: RosterEntry[] = members.map((m) => ({
    userId: m.user.id,
    fullName: m.user.fullName,
    wordsKnownCount: m.user.wordsKnownCount,
    xp: m.user.xp,
    streak: m.user.streak,
    lastActiveDate: m.user.lastActiveDate,
    blocksThisWeek: blockCountByUser.get(m.userId) ?? 0,
    risk: riskByUser.get(m.userId) ?? { flags: [], level: 'none' },
  }));

  roster.sort((a, b) => RISK_ORDER[a.risk.level] - RISK_ORDER[b.risk.level] || a.fullName.localeCompare(b.fullName));

  return roster;
}
