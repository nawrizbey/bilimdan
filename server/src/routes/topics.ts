import { Router } from 'express';
import { prisma } from '../db';
import { requireAuth } from '../middleware/auth';
import { rateLimit } from '../middleware/rateLimit';
import { awardProgress } from '../lib/progress';
import { recordActivity, ACTIVE_MS_PER_EVENT_CAP } from '../lib/activity';
import { recordSkillAnswer } from '../lib/skills';
import { serializeUser } from '../lib/serialize';
import { badRequest, notFound } from '../lib/errors';
import { getUiLang, isUiLang, resolveUnitTitle } from '../lib/unitTitle';
import {
  findExercise,
  findTopic,
  gradeExerciseResponse,
  allTopics,
  toPublicExercise,
  type Topic,
} from '../lib/topics';

export const topicsRouter = Router();

const CORRECT_XP = 4;
const EXERCISE_MINUTES = 1;

/** Resolves the requested topic by unit number alone — no grade check. This
 * still lets a direct link reach any topic regardless of grade (a 5th-grader
 * working ahead, a 6th-grader revising last year's grammar, the demo
 * account), even though GET / below now only *lists* the student's own
 * grade by default. */
async function resolveTopic(unitParam: unknown): Promise<Topic> {
  if (typeof unitParam !== 'string') throw badRequest('Tema nomeri qáte');
  const unitOrder = Number(unitParam);
  if (!Number.isInteger(unitOrder)) throw badRequest('Tema nomeri qáte');

  const topic = findTopic(unitOrder);
  if (!topic) throw notFound('Tema tabılmadı', 'TOPIC_NOT_FOUND');

  return topic;
}

topicsRouter.get('/', requireAuth, async (req, res, next) => {
  try {
    const userId = req.userId!;

    // Owner's instruction (2026-08-26): the list a student sees here should
    // match the grade they registered with, not every grade at once. This is
    // a default-view filter, not an access rule — resolveTopic below still
    // resolves any unit regardless of grade, so a direct link to another
    // grade's topic (a student working ahead, a teacher checking next year's
    // content, the grade-6 demo account) still works. Only what's *listed*
    // here changed.
    const user = await prisma.user.findUnique({ where: { id: userId }, select: { grade: true, uiLang: true } });
    const uiLang = isUiLang(user?.uiLang) ? user!.uiLang : 'en';
    const topics = allTopics().filter((t) => t.grade === user?.grade);
    if (topics.length === 0) {
      res.json({ topics: [] });
      return;
    }

    // Unit titles/emojis stay in the DB (seeded from units.json) rather than
    // being duplicated into the topic content file, so a renamed unit renames
    // in both modules at once.
    const units = await prisma.unit.findMany({
      where: { order: { in: topics.map((t) => t.unit) } },
      select: { order: true, title: true, titleEn: true, titleUz: true, emoji: true },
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
          grade: t.grade,
          title: unit ? resolveUnitTitle(unit, uiLang) : t.title,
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
    const topic = await resolveTopic(req.params.unit);
    const uiLang = await getUiLang(req.userId!);

    const unit = await prisma.unit.findFirst({
      where: { order: topic.unit },
      select: { title: true, titleEn: true, titleUz: true, emoji: true },
    });

    res.json({
      unit: topic.unit,
      title: unit ? resolveUnitTitle(unit, uiLang) : topic.title,
      emoji: unit?.emoji ?? '📘',
      grammar: topic.grammar,
      sayIt: topic.sayIt,
      reading: topic.reading ?? [],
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
    const topic = await resolveTopic(req.params.unit);

    const { exerciseId, response, responseMs } = req.body ?? {};
    if (typeof exerciseId !== 'string') throw badRequest('Mashq identifikatorı qáte');

    const exercise = findExercise(topic, exerciseId);
    if (!exercise) throw notFound('Mashq tabılmadı', 'EXERCISE_NOT_FOUND');

    // Graded here, from the content file's answer key. The client sends only
    // what the student did — never a correctness claim.
    const graded = gradeExerciseResponse(exercise, response);

    // Atomic claim on `answeredIds`, via a single INSERT .. ON CONFLICT ..
    // WHERE rather than a read-then-write (`findUnique` to check membership,
    // then `upsert` with `{ push: exerciseId }`). Two requests racing for the
    // same exerciseId both used to see a stale "not yet answered" read and
    // both reach the upsert's `update` branch — Prisma's `push` doesn't check
    // for existing membership, so both would append the same id and both
    // increment `correctCount`/`totalCount`, and both then call
    // `awardProgress` below: a student could double their XP for one
    // exercise from two requests that happen to land close together (a
    // flaky-network retry, a double-tap). The `WHERE NOT (id = ANY(...))`
    // guard is evaluated atomically against the row Postgres just locked, so
    // only one of two concurrent statements can ever affect a row — verified
    // against a real Postgres: the losing statement reports 0 rows changed
    // and leaves `answeredIds`/`correctCount`/`totalCount` untouched.
    const correctInc = graded.correct ? 1 : 0;
    const claimedRows = await prisma.$executeRaw`
      INSERT INTO "TopicProgress" ("userId", "unitOrder", "correctCount", "totalCount", "answeredIds", "updatedAt")
      VALUES (${userId}, ${topic.unit}, ${correctInc}, 1, ARRAY[${exerciseId}]::text[], now())
      ON CONFLICT ("userId", "unitOrder") DO UPDATE
      SET "correctCount" = "TopicProgress"."correctCount" + ${correctInc},
          "totalCount" = "TopicProgress"."totalCount" + 1,
          "answeredIds" = array_append("TopicProgress"."answeredIds", ${exerciseId}),
          "updatedAt" = now()
      WHERE NOT (${exerciseId} = ANY("TopicProgress"."answeredIds"))
    `;

    if (claimedRows > 0) {
      // First real attempt at this exercise: it counts. A replay (student
      // redoing the topic, a retried request) is still graded above so the UI
      // can show feedback, but awards nothing — otherwise replaying one topic
      // would farm unlimited XP and inflate the skill bands.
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
    const topic = await resolveTopic(req.params.unit);

    const progress = await prisma.topicProgress.findUnique({
      where: { userId_unitOrder: { userId, unitOrder: topic.unit } },
    });
    if (!progress) throw badRequest('Bul temada hesh mashq islenbegen', 'TOPIC_NOT_STARTED');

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
