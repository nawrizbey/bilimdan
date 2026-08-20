/**
 * One-off backfill for the `ActivityDay` table (TASK.md C1). Run once,
 * right after the ActivityDay migration lands on a database, so the new
 * `GET /api/admin/metrics` endpoint isn't empty on day one:
 *
 *   npm run backfill:activity
 *
 * ============================================================================
 * READ THIS BEFORE QUOTING ANY NUMBER THIS SCRIPT PRODUCES IN THE GRANT
 * APPLICATION OR AN INCUBATION REPORT.
 *
 * This script RECONSTRUCTS historical daily activity from rows that were
 * captured for other purposes (LearnSession, LearnBlockProgress, UserBadge)
 * — it does not replay real request timings. The reconstruction is an
 * APPROXIMATION, not a measurement:
 *   - `answerCount`/`activeMs`/`newWordCount` for a session are all
 *     attributed to the day the session was *completed*, even though a
 *     long-idle session's individual answers could technically have
 *     happened on a different Uzbekistan-local day.
 *   - LearnBlockProgress and UserBadge rows only widen which (user, day)
 *     pairs count as "active" (so DAU/retention aren't undercounted) — they
 *     never contribute counts of their own, since they don't carry per-event
 *     timing detail.
 *   - Any (user, day) that already has a live ActivityDay row is left
 *     untouched (this script only ever CREATEs missing rows, never
 *     increments), and "today" (Uzbekistan local time) is always skipped —
 *     it belongs to the live chokepoints, which may already be writing to
 *     it while this script runs.
 *
 * Every row this script creates is therefore an ESTIMATE of pre-C1 history.
 * Every row written by the live chokepoints from the day this script is run
 * onward (server/src/lib/activity.ts) is an exact, real-time count. Do not
 * present backfilled figures as measured — say "approximate, reconstructed
 * from historical session data" wherever they are quoted.
 * ============================================================================
 */
import 'dotenv/config';
import { prisma } from './db';
import { uzDateKey } from './lib/quests';
import { ACTIVE_MS_PER_EVENT_CAP } from './lib/activity';

interface AnsweredEntry {
  wordId: number;
  exercise: string;
  correct: boolean;
  responseMs: number;
  newlyKnown: boolean;
}

interface AggRow {
  userId: number;
  dateKey: string;
  sessionCount: number;
  answerCount: number;
  newWordCount: number;
  activeMs: number;
}

function ensure(agg: Map<string, AggRow>, userId: number, dateKey: string): AggRow {
  const key = `${userId}|${dateKey}`;
  let row = agg.get(key);
  if (!row) {
    row = { userId, dateKey, sessionCount: 0, answerCount: 0, newWordCount: 0, activeMs: 0 };
    agg.set(key, row);
  }
  return row;
}

async function main() {
  let dbHost = 'unknown';
  try {
    dbHost = new URL(process.env.DATABASE_URL ?? '').host;
  } catch {
    // leave dbHost as 'unknown'
  }
  console.log(`Backfilling ActivityDay (target database host: ${dbHost})`);

  const agg = new Map<string, AggRow>();

  // --- Primary source: completed LearnSession rows carry real per-answer
  // responseMs + newlyKnown flags in `answered`, and a real completion
  // timestamp. This is the most detailed signal available. ---
  const sessions = await prisma.learnSession.findMany({
    where: { completedAt: { not: null } },
    select: { userId: true, completedAt: true, answered: true },
  });
  for (const s of sessions) {
    if (!s.completedAt) continue;
    const dateKey = uzDateKey(s.completedAt);
    const row = ensure(agg, s.userId, dateKey);
    row.sessionCount += 1;
    const answered = (s.answered as unknown as AnsweredEntry[]) ?? [];
    for (const a of answered) {
      row.answerCount += 1;
      const ms = Number(a.responseMs);
      row.activeMs += Number.isFinite(ms) ? Math.max(0, Math.min(ms, ACTIVE_MS_PER_EVENT_CAP)) : 0;
      if (a.newlyKnown) row.newWordCount += 1;
    }
  }

  // --- Fallback sources: widen DAU/retention coverage for (user, day) pairs
  // that show real activity but wouldn't otherwise surface above — no
  // per-event detail, so these never add counts, only presence. ---
  const blockRows = await prisma.learnBlockProgress.findMany({ select: { userId: true, completedAt: true } });
  for (const b of blockRows) ensure(agg, b.userId, uzDateKey(b.completedAt));

  const badgeRows = await prisma.userBadge.findMany({ select: { userId: true, earnedAt: true } });
  for (const b of badgeRows) ensure(agg, b.userId, uzDateKey(b.earnedAt));

  const todayKey = uzDateKey(new Date());
  let created = 0;
  let skippedExisting = 0;
  let skippedToday = 0;

  for (const row of agg.values()) {
    if (row.dateKey === todayKey) {
      skippedToday++;
      continue;
    }
    const existing = await prisma.activityDay.findUnique({
      where: { userId_dateKey: { userId: row.userId, dateKey: row.dateKey } },
    });
    if (existing) {
      skippedExisting++;
      continue;
    }
    await prisma.activityDay.create({
      data: {
        userId: row.userId,
        dateKey: row.dateKey,
        sessionCount: row.sessionCount,
        answerCount: row.answerCount,
        newWordCount: row.newWordCount,
        activeMs: row.activeMs,
      },
    });
    created++;
  }

  console.log(`
Backfill complete.
  (user, day) pairs reconstructed from history: ${agg.size}
  ActivityDay rows created:                     ${created}
  Skipped — row already existed (live data):    ${skippedExisting}
  Skipped — dated "today" (${todayKey}, owned by live writes): ${skippedToday}

>>> These ${created} created rows are an APPROXIMATE RECONSTRUCTION of
>>> historical activity, not a real-time measurement. See the header comment
>>> of this file before quoting any number derived from them.
`);
}

main()
  .catch((err) => {
    console.error('Backfill failed:', err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
