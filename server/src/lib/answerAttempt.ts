import { prisma } from '../db';
import { serializeUser } from './serialize';
import { badRequest } from './errors';

export type AnswerAttemptSource = 'quiz' | 'listen';

/** Quiz/listen have no session concept server-side (unlike LearnSession's
 * `answered` log) — a client-generated attemptId is the only way to detect
 * a queued offline answer being replayed, so this is what makes D3's
 * optimistic offline queue for those two screens idempotent. */
export function parseAttemptId(value: unknown): string {
  if (typeof value !== 'string' || value.length === 0 || value.length > 100) {
    throw badRequest("Urınıw identifikatorı qáte");
  }
  return value;
}

export async function findAnswerAttempt(userId: number, source: AnswerAttemptSource, attemptId: string) {
  return prisma.answerAttempt.findUnique({
    where: { userId_source_attemptId: { userId, source, attemptId } },
  });
}

export async function recordAnswerAttempt(userId: number, source: AnswerAttemptSource, attemptId: string, correct: boolean) {
  await prisma.answerAttempt.create({ data: { userId, source, attemptId, correct } });
}

export async function currentSerializedUser(userId: number) {
  const user = await prisma.user.findUniqueOrThrow({
    where: { id: userId },
    include: { region: true, district: true, school: true },
  });
  return serializeUser(user);
}
