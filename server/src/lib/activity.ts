import { prisma } from '../db';
import { uzDateKey } from './quests';

// A single answer's `responseMs` occasionally arrives huge (tab backgrounded
// mid-question, a slow device clock) — cap what any one event can add to
// `activeMs` so one outlier can't distort a day's total. This is the only
// place activity time is clamped; nothing here is invented.
export const ACTIVE_MS_PER_EVENT_CAP = 60_000;

export interface ActivityDelta {
  activeMs?: number;
  sessionCount?: number;
  answerCount?: number;
  newWordCount?: number;
}

/** Upserts today's (UZ time) ActivityDay row for a user with the given
 * deltas. Called inline from the existing DB-writing chokepoints
 * (learn /answer, /session-complete, quiz/listen /answer, battle
 * handleAnswerSubmit + endMatch) — never from a new endpoint or a
 * client-sent heartbeat, per TASK.md C1. */
export async function recordActivity(userId: number, delta: ActivityDelta, now = new Date()): Promise<void> {
  const dateKey = uzDateKey(now);
  const activeMs = Math.max(0, Math.min(delta.activeMs ?? 0, ACTIVE_MS_PER_EVENT_CAP));
  const sessionCount = delta.sessionCount ?? 0;
  const answerCount = delta.answerCount ?? 0;
  const newWordCount = delta.newWordCount ?? 0;
  if (activeMs === 0 && sessionCount === 0 && answerCount === 0 && newWordCount === 0) return;

  await prisma.activityDay.upsert({
    where: { userId_dateKey: { userId, dateKey } },
    create: { userId, dateKey, activeMs, sessionCount, answerCount, newWordCount },
    update: {
      activeMs: { increment: activeMs },
      sessionCount: { increment: sessionCount },
      answerCount: { increment: answerCount },
      newWordCount: { increment: newWordCount },
    },
  });
}
