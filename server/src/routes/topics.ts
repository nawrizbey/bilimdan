import { Router } from 'express';
import { prisma } from '../db';
import { requireAuth } from '../middleware/auth';
import { rateLimit } from '../middleware/rateLimit';
import { awardProgress } from '../lib/progress';
import { recordActivity, ACTIVE_MS_PER_EVENT_CAP } from '../lib/activity';
import { recordSkillAnswer } from '../lib/skills';
import { serializeUser } from '../lib/serialize';
import { badRequest, forbidden, notFound } from '../lib/errors';
import {
  findExercise,
  findTopic,
  gradeExerciseResponse,
  topicsForGrade,
  toPublicExercise,
  type Topic,
} from '../lib/topics';

export const topicsRouter = Router();

const CORRECT_XP = 4;
const EXERCISE_MINUTES = 1;

/** Loads the caller's grade and resolves the requested topic, refusing any
 * topic outside their own grade. Grade separation is a real access rule here,
 * not just a UI filter — a 5th-grader hand-crafting a request for a 6th-grade
 * topic gets a 403, so progress rows can never be created against content the
 * student isn't enrolled in. */
async function resolveOwnTopic(userId: number, unitParam: unknown): Promise<Topic> {
  if (typeof unitParam !== 'string') throw badRequest('Tema nomeri qáte');
  const unitOrder = Number(unitParam);
  if (!Number.isInteger(unitOrder)) throw badRequest('Tema nomeri qáte');

  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { grade: true } });
  const topic = findTopic(unitOrder);
  if (!topic) throw notFound('Tema tabılmadı');
  if (topic.grade !== user.grade) throw forbidden('Bul tema sizin klasińiz ushın emes');

  return topic;
}

topicsRouter.get('/', requireAuth, async (req, res, next) => {
  try {
    const userId = req.userId!;
    const user = await prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { grade: true } });

    const topics = topicsForGrade(user.grade);
    if (topics.length === 0) {
      res.json({ topics: [] });
      return;
    }

    // Unit titles/emojis stay in the DB (seeded from units.json) rather than
    // being duplicated into the topic content file, so a renamed unit renames
    // in both modules at once.
    const units = await prisma.unit.findMany({
      where: { order: { in: topics.map((t) => t.unit) } },
      select: { order: true, title: true, emoji: true },
    });
    const unitByOrder = new Map(units.map((u) => [u.order, u]));

    const progressRows = await prisma.topicProgress.findMany({
      where: { userId, unitOrder: { in: topics.map((t) => t.unit) } },
    });
    const progressByUnit = new Map(progressRows.map((p) => [p.unitOrder, p]));

    res.json({
      topics: topics.map((t) => {
        const unit = unitByOrder.get(t.unit);
        const progress = progressByUnit.get(t.unit);
        return {
          unit: t.unit,
          title: unit?.title ?? t.title,
          emoji: unit?.emoji ?? '📘',
          exerciseCount: t.exercises.length,
          correctCount: progress?.correctCount ?? 0,
          totalCount: progress?.totalCount ?? 0,
          completedAt: progress?.completedAt ?? null,
        };
      }),
    });
  } catch (err) {
    next(err);
  }
});

topicsRouter.get('/:unit', requireAuth, async (req, res, next) => {
  try {
    const userId = req.userId!;
    const topic = await resolveOwnTopic(userId, req.params.unit);

    const unit = await prisma.unit.findFirst({
      where: { order: topic.unit },
      select: { title: true, emoji: true },
    });

    res.json({
      unit: topic.unit,
      title: unit?.title ?? topic.title,
      emoji: unit?.emoji ?? '📘',
      grammar: topic.grammar,
      sayIt: topic.sayIt,
      // toPublicExercise builds an explicit answer-free shape — see the note
      // on it in lib/topics.ts for why this is never a spread-and-delete.
      exercises: topic.exercises.map(toPublicExercise),
    });
  } catch (err) {
    next(err);
  }
});

topicsRouter.post('/:unit/answer', requireAuth, rateLimit(120, 60_000), async (req, res, next) => {
  try {
    const userId = req.userId!;
    const topic = await resolveOwnTopic(userId, req.params.unit);

    const { exerciseId, response, responseMs } = req.body ?? {};
    if (typeof exerciseId !== 'string') throw badRequest('Mashq identifikatorı qáte');

    const exercise = findExercise(topic, exerciseId);
    if (!exercise) throw notFound('Mashq tabılmadı');

    // Graded here, from the content file's answer key. The client sends only
    // what the student did — never a correctness claim.
    const graded = gradeExerciseResponse(exercise, response);

    const existing = await prisma.topicProgress.findUnique({
      where: { userId_unitOrder: { userId, unitOrder: topic.unit } },
    });
    const alreadyAnswered = existing?.answeredIds.includes(exerciseId) ?? false;

    if (!alreadyAnswered) {
      // First real attempt at this exercise: it counts. A replay (student
      // redoing the topic, a retried request) is still graded above so the UI
      // can show feedback, but awards nothing — otherwise replaying one topic
      // would farm unlimited XP and inflate the skill bands.
      await prisma.topicProgress.upsert({
        where: { userId_unitOrder: { userId, unitOrder: topic.unit } },
        create: {
          userId,
          unitOrder: topic.unit,
          correctCount: graded.correct ? 1 : 0,
          totalCount: 1,
          answeredIds: [exerciseId],
        },
        update: {
          correctCount: { increment: graded.correct ? 1 : 0 },
          totalCount: { increment: 1 },
          answeredIds: { push: exerciseId },
        },
      });

      await awardProgress(userId, {
        minutes: EXERCISE_MINUTES,
        xpGain: graded.correct ? CORRECT_XP : 0,
      });

      // Usage analytics (TASK.md C1) — activeMs comes from the client's
      // measured response time for this exercise, clamped by recordActivity's
      // own per-event cap; falls back to the same per-exercise minute
      // heuristic used for goal-minutes above when the client sent nothing.
      const measuredMs = Number(responseMs);
      const activeMs = Number.isFinite(measuredMs) && measuredMs > 0
        ? Math.min(measuredMs, ACTIVE_MS_PER_EVENT_CAP)
        : EXERCISE_MINUTES * 60_000;
      await recordActivity(userId, { answerCount: 1, activeMs });

      await recordSkillAnswer(userId, exercise.type, graded.correct);
    }

    res.json(graded);
  } catch (err) {
    next(err);
  }
});

topicsRouter.post('/:unit/complete', requireAuth, rateLimit(15, 60_000), async (req, res, next) => {
  try {
    const userId = req.userId!;
    const topic = await resolveOwnTopic(userId, req.params.unit);

    const progress = await prisma.topicProgress.findUnique({
      where: { userId_unitOrder: { userId, unitOrder: topic.unit } },
    });
    if (!progress) throw badRequest('Bul temada hesh mashq islenbegen');

    // completedAt is set once, the first time the student works through the
    // whole set. XP was already awarded per answer, so finishing awards
    // nothing extra — xpAwarded is reported for the summary screen only.
    const answeredAll = progress.answeredIds.length >= topic.exercises.length;
    if (answeredAll && !progress.completedAt) {
      await prisma.topicProgress.update({
        where: { userId_unitOrder: { userId, unitOrder: topic.unit } },
        data: { completedAt: new Date() },
      });
    }

    const user = await prisma.user.findUniqueOrThrow({
      where: { id: userId },
      include: { region: true, district: true, school: true },
    });

    res.json({
      correctCount: progress.correctCount,
      totalCount: progress.totalCount,
      xpAwarded: progress.correctCount * CORRECT_XP,
      user: serializeUser(user),
    });
  } catch (err) {
    next(err);
  }
});
