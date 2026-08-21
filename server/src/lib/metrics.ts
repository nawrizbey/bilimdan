import { prisma } from '../db';
import { uzDateKey } from './quests';

// Same shift `uzDay`/`uzDateKey` use elsewhere (server/src/lib/progress.ts,
// server/src/lib/quests.ts) — Uzbekistan is UTC+5, no DST.
const UZ_OFFSET_MS = 5 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

function parseDateKey(s: string): { y: number; m: number; d: number } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!match) return null;
  return { y: Number(match[1]), m: Number(match[2]), d: Number(match[3]) };
}

function isDateKey(s: unknown): s is string {
  return typeof s === 'string' && parseDateKey(s) !== null;
}

function dateKeyToUtcMs(dateKey: string): number {
  const p = parseDateKey(dateKey)!;
  return Date.UTC(p.y, p.m - 1, p.d);
}

function utcMsToDateKey(ms: number): string {
  const d = new Date(ms);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
}

function addDays(dateKey: string, days: number): string {
  return utcMsToDateKey(dateKeyToUtcMs(dateKey) + days * DAY_MS);
}

/** Monday-of-week (as its own dateKey) for a given dateKey — buckets days
 * into ISO-style Mon-Sun weeks for WAU and the weekly retention cohorts. */
function weekStartOf(dateKey: string): string {
  const ms = dateKeyToUtcMs(dateKey);
  const dow = new Date(ms).getUTCDay(); // 0=Sun..6=Sat
  const diffToMonday = (dow + 6) % 7; // Mon->0 ... Sun->6
  return utcMsToDateKey(ms - diffToMonday * DAY_MS);
}

function monthKeyOf(dateKey: string): string {
  return dateKey.slice(0, 7); // 'YYYY-MM'
}

export interface MetricsRange {
  from: string;
  to: string;
}

const DEFAULT_RANGE_DAYS = 30;
const MAX_RANGE_DAYS = 366;

/** Resolves the `from`/`to` query params into a validated dateKey range,
 * defaulting to the trailing 30 days ending "today" in UZ local time.
 * Invalid or backwards input falls back to the default rather than erroring
 * — a metrics dashboard should never 400 on a fat-fingered date. */
export function resolveRange(fromQ: unknown, toQ: unknown): MetricsRange {
  const today = uzDateKey(new Date());
  let to = isDateKey(toQ) ? toQ : today;
  let from = isDateKey(fromQ) ? fromQ : addDays(to, -(DEFAULT_RANGE_DAYS - 1));
  if (from > to) [from, to] = [to, from];
  if (dateKeyToUtcMs(to) - dateKeyToUtcMs(from) > MAX_RANGE_DAYS * DAY_MS) {
    from = addDays(to, -MAX_RANGE_DAYS);
  }
  return { from, to };
}

/** Working agreement #6 (TASK.md): demo/seed accounts must never be counted
 * in a metric that feeds the grant application. A3 seeds demo users behind
 * a `demo_` username prefix so this filter can find them — plus the single
 * legacy `demo` account from the original seed.ts (predates that
 * convention, still used by the login screen's "Demo retinde kóriw"
 * button), matched explicitly since it doesn't carry the prefix. Keep both
 * arms in sync if either naming ever changes. */
const DEMO_USERNAME_FILTER = { OR: [{ username: { startsWith: 'demo_' } }, { username: 'demo' }] };

async function getDemoUserIds(): Promise<number[]> {
  const rows = await prisma.user.findMany({ where: DEMO_USERNAME_FILTER, select: { id: true } });
  return rows.map((r) => r.id);
}

export interface AdminMetrics {
  range: MetricsRange;
  dau: { dateKey: string; count: number }[];
  wau: { weekStart: string; count: number }[];
  mau: { month: string; count: number }[];
  retention: {
    weekly: { cohortWeekStart: string; nextWeekStart: string; cohortSize: number; returned: number; retentionPct: number | null }[];
  };
  sessionDuration: { sampleCount: number; avgMs: number | null; medianMs: number | null };
  wordsLearnedPerDay: { dateKey: string; count: number }[];
  totals: { registered: number; everActive: number };
  bySchool: { schoolId: number; schoolName: string; registered: number; activeInRange: number }[];
  byGrade: { grade: string; registered: number; activeInRange: number }[];
  meta: {
    generatedAt: string;
    excludedDemoUsers: number;
    definitions: Record<string, string>;
    historicalDataCaveat: string;
  };
}

/** Computes every figure `GET /api/admin/metrics` (TASK.md C1) reports.
 *
 * All numbers here are derived from real rows: `ActivityDay` (written
 * inline at the learn/quiz/listen/battle chokepoints, see
 * server/src/lib/activity.ts) for DAU/WAU/MAU/retention/words-learned, and
 * `LearnSession`/`BattleMatch` start/end timestamps (exact, not
 * approximated) for session duration. `ActivityDay` rows dated before the
 * table existed were reconstructed by a one-off backfill script
 * (server/src/backfillActivityDay.ts) and are an APPROXIMATION of
 * historical activity, not a real-time measurement — see `meta.
 * historicalDataCaveat` below and the script's own output. Demo/seed
 * accounts (`demo_` username prefix) are excluded from every query in this
 * function, per TASK.md working agreement #6.
 */
export async function computeAdminMetrics(range: MetricsRange): Promise<AdminMetrics> {
  const demoUserIds = await getDemoUserIds();
  const excludeUserId = demoUserIds.length > 0 ? { notIn: demoUserIds } : undefined;
  const excludeUsername = { notIn: ['demo'], not: { startsWith: 'demo_' } };

  // Fetch one extra trailing week before `from` so a retention pair
  // (week N -> week N+1) whose week N starts just before the visible range
  // can still be computed for week N+1 falling inside it.
  const fetchFrom = addDays(range.from, -7);

  const activityRows = await prisma.activityDay.findMany({
    where: {
      dateKey: { gte: fetchFrom, lte: range.to },
      ...(excludeUserId ? { userId: excludeUserId } : {}),
    },
    select: { userId: true, dateKey: true, newWordCount: true },
  });

  // --- DAU + words-learned-per-day (restricted to the visible range) ---
  const usersByDate = new Map<string, Set<number>>();
  const wordsByDate = new Map<string, number>();
  for (const row of activityRows) {
    if (row.dateKey < range.from) continue; // lookback-only rows feed retention below
    if (!usersByDate.has(row.dateKey)) usersByDate.set(row.dateKey, new Set());
    usersByDate.get(row.dateKey)!.add(row.userId);
    wordsByDate.set(row.dateKey, (wordsByDate.get(row.dateKey) ?? 0) + row.newWordCount);
  }

  const dau: AdminMetrics['dau'] = [];
  const wordsLearnedPerDay: AdminMetrics['wordsLearnedPerDay'] = [];
  for (let dk = range.from; dk <= range.to; dk = addDays(dk, 1)) {
    dau.push({ dateKey: dk, count: usersByDate.get(dk)?.size ?? 0 });
    wordsLearnedPerDay.push({ dateKey: dk, count: wordsByDate.get(dk) ?? 0 });
  }

  // --- WAU / MAU: distinct active users per calendar week / month touched
  // by the visible range (simpler to define to a jury than a rolling
  // window, and cheap to derive from the same rows). ---
  const usersByWeek = new Map<string, Set<number>>();
  const usersByMonth = new Map<string, Set<number>>();
  for (const [dateKey, users] of usersByDate) {
    const wk = weekStartOf(dateKey);
    const mk = monthKeyOf(dateKey);
    if (!usersByWeek.has(wk)) usersByWeek.set(wk, new Set());
    if (!usersByMonth.has(mk)) usersByMonth.set(mk, new Set());
    for (const u of users) {
      usersByWeek.get(wk)!.add(u);
      usersByMonth.get(mk)!.add(u);
    }
  }
  const wau: AdminMetrics['wau'] = [...usersByWeek.entries()]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([weekStart, users]) => ({ weekStart, count: users.size }));
  const mau: AdminMetrics['mau'] = [...usersByMonth.entries()]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([month, users]) => ({ month, count: users.size }));

  // --- Weekly retention: uses the full fetched window (including the
  // trailing lookback week) so a cohort week right at the edge of the
  // visible range still has its "did they come back" week available. ---
  const weekUsersAll = new Map<string, Set<number>>();
  for (const row of activityRows) {
    const wk = weekStartOf(row.dateKey);
    if (!weekUsersAll.has(wk)) weekUsersAll.set(wk, new Set());
    weekUsersAll.get(wk)!.add(row.userId);
  }
  const weekly: AdminMetrics['retention']['weekly'] = [];
  for (const wk of [...weekUsersAll.keys()].sort()) {
    const nextWk = addDays(wk, 7);
    const next = weekUsersAll.get(nextWk);
    if (!next) continue; // no data yet for the following week — not a 0%, just unknown
    const cohort = weekUsersAll.get(wk)!;
    let returned = 0;
    for (const u of cohort) if (next.has(u)) returned++;
    weekly.push({
      cohortWeekStart: wk,
      nextWeekStart: nextWk,
      cohortSize: cohort.size,
      returned,
      retentionPct: cohort.size > 0 ? Math.round((returned / cohort.size) * 1000) / 10 : null,
    });
  }

  // --- Session duration: exact start/end timestamps, not the approximated
  // ActivityDay.activeMs sum. Quiz/listen have no session concept (a single
  // request-response per question) so they are intentionally excluded. ---
  const fromTs = new Date(dateKeyToUtcMs(range.from) - UZ_OFFSET_MS);
  const toTsExclusive = new Date(dateKeyToUtcMs(addDays(range.to, 1)) - UZ_OFFSET_MS);

  const [learnSessions, battleMatches] = await Promise.all([
    prisma.learnSession.findMany({
      where: {
        completedAt: { gte: fromTs, lt: toTsExclusive },
        ...(excludeUserId ? { userId: excludeUserId } : {}),
      },
      select: { startedAt: true, completedAt: true },
    }),
    prisma.battleMatch.findMany({
      where: {
        endedAt: { gte: fromTs, lt: toTsExclusive },
        ...(demoUserIds.length > 0
          ? { NOT: { OR: [{ player1Id: { in: demoUserIds } }, { player2Id: { in: demoUserIds } }] } }
          : {}),
      },
      select: { startedAt: true, endedAt: true },
    }),
  ]);

  const durationsMs: number[] = [];
  for (const s of learnSessions) if (s.completedAt) durationsMs.push(s.completedAt.getTime() - s.startedAt.getTime());
  for (const m of battleMatches) if (m.endedAt) durationsMs.push(m.endedAt.getTime() - m.startedAt.getTime());
  durationsMs.sort((a, b) => a - b);
  const sessionDuration: AdminMetrics['sessionDuration'] = {
    sampleCount: durationsMs.length,
    avgMs: durationsMs.length ? Math.round(durationsMs.reduce((a, b) => a + b, 0) / durationsMs.length) : null,
    medianMs: durationsMs.length ? durationsMs[Math.floor(durationsMs.length / 2)] : null,
  };

  // --- Totals + breakdowns (registered = all-time, unbounded by range;
  // activeInRange = active at some point within [from, to]). ---
  const activeUserIdsInRange = new Set<number>();
  for (const users of usersByDate.values()) for (const u of users) activeUserIdsInRange.add(u);

  const [allUsers, everActiveRows] = await Promise.all([
    prisma.user.findMany({
      where: { username: excludeUsername },
      select: { id: true, grade: true, schoolId: true, school: { select: { name: true } } },
    }),
    prisma.activityDay.findMany({
      where: excludeUserId ? { userId: excludeUserId } : undefined,
      distinct: ['userId'],
      select: { userId: true },
    }),
  ]);

  const schoolMap = new Map<number, { name: string; registered: number; active: number }>();
  const gradeMap = new Map<string, { registered: number; active: number }>();
  for (const u of allUsers) {
    if (!schoolMap.has(u.schoolId)) schoolMap.set(u.schoolId, { name: u.school.name, registered: 0, active: 0 });
    const s = schoolMap.get(u.schoolId)!;
    s.registered++;
    if (activeUserIdsInRange.has(u.id)) s.active++;

    if (!gradeMap.has(u.grade)) gradeMap.set(u.grade, { registered: 0, active: 0 });
    const g = gradeMap.get(u.grade)!;
    g.registered++;
    if (activeUserIdsInRange.has(u.id)) g.active++;
  }

  const bySchool: AdminMetrics['bySchool'] = [...schoolMap.entries()]
    .map(([schoolId, v]) => ({ schoolId, schoolName: v.name, registered: v.registered, activeInRange: v.active }))
    .sort((a, b) => b.activeInRange - a.activeInRange);
  const byGrade: AdminMetrics['byGrade'] = [...gradeMap.entries()]
    .map(([grade, v]) => ({ grade, registered: v.registered, activeInRange: v.active }))
    .sort((a, b) => a.grade.localeCompare(b.grade));

  return {
    range,
    dau,
    wau,
    mau,
    retention: { weekly },
    sessionDuration,
    wordsLearnedPerDay,
    totals: { registered: allUsers.length, everActive: everActiveRows.length },
    bySchool,
    byGrade,
    meta: {
      generatedAt: new Date().toISOString(),
      excludedDemoUsers: demoUserIds.length,
      definitions: {
        dau: 'Distinct users with at least one graded learn answer, completed learn session, quiz/listen answer, or battle answer that calendar day (Uzbekistan local time).',
        wau: 'Distinct active users at any point in the Mon-Sun calendar week.',
        mau: 'Distinct active users at any point in the calendar month.',
        weeklyRetention:
          'Of the users active in cohort week N, the percentage also active in week N+1 — this is the §9 weekly-retention KPI.',
        sessionDuration:
          'Wall-clock duration (completedAt/endedAt - startedAt) of completed learn sessions and battle matches. Quiz/listen answers are single request-response events with no session boundary and are excluded from this figure.',
        wordsLearnedPerDay: 'Words crossing the "known" mastery threshold that day, summed across users.',
        registered: 'All non-demo user accounts, regardless of activity, as of now.',
        everActive: 'Non-demo user accounts with at least one ActivityDay row ever (all-time, not limited to the selected range).',
      },
      historicalDataCaveat:
        'ActivityDay rows dated before the C1 migration (2026-08-20) were reconstructed by a one-off backfill script ' +
        '(server/src/backfillActivityDay.ts) from LearnSession/LearnBlockProgress/UserBadge history. Those ' +
        'rows are an APPROXIMATE RECONSTRUCTION, not a real-time measurement, and should be labelled as such anywhere ' +
        'they are quoted (e.g. in the grant application). Rows dated on or after that migration are exact, real-time counts.',
    },
  };
}
