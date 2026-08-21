import { Router } from 'express';
import { prisma } from '../db';
import { requireAuth } from '../middleware/auth';
import { rateLimit } from '../middleware/rateLimit';
import { awardProgress } from '../lib/progress';
import { recordActivity } from '../lib/activity';
import { badRequest, notFound } from '../lib/errors';
import { parseWordLang } from '../lib/wordText';
import { currentSerializedUser, findAnswerAttempt, parseAttemptId, recordAnswerAttempt } from '../lib/answerAttempt';

export const quizRouter = Router();

const QUESTION_MINUTES = 1;
const QUIZ_CORRECT_XP = 15;

const QUIZ_COUNT = 10;

quizRouter.get('/', requireAuth, async (req, res, next) => {
  try {
    const lang = parseWordLang(req.query.lang);
    const all = await prisma.quizQuestion.findMany({ where: { lang } });
    // Shuffle on every request so each quiz session has a different order.
    const questions = all.sort(() => Math.random() - 0.5).slice(0, QUIZ_COUNT);
    res.json({ questions });
  } catch (err) {
    next(err);
  }
});

quizRouter.post('/answer', requireAuth, rateLimit(30, 60_000), async (req, res, next) => {
  try {
    const { questionId, picked, attemptId: rawAttemptId } = req.body ?? {};
    const questionIdNum = Number(questionId);
    if (!questionIdNum || typeof picked !== 'number') throw badRequest("Javob noto'g'ri");
    const attemptId = parseAttemptId(rawAttemptId);

    // Idempotent replay (TASK.md D3 — the client's offline queue resends this
    // exact attemptId once connectivity returns): don't re-run awardProgress.
    const existing = await findAnswerAttempt(req.userId!, 'quiz', attemptId);
    if (existing) {
      res.json({ correct: existing.correct, user: await currentSerializedUser(req.userId!) });
      return;
    }

    const question = await prisma.quizQuestion.findUnique({ where: { id: questionIdNum } });
    if (!question) throw notFound('Savol topilmadi');

    const correct = picked === question.correctIndex;
    const user = await awardProgress(req.userId!, {
      minutes: QUESTION_MINUTES,
      xpGain: correct ? QUIZ_CORRECT_XP : 0,
    });
    await recordAnswerAttempt(req.userId!, 'quiz', attemptId, correct);
    // Usage analytics (TASK.md C1) — quiz has no per-question responseMs, so
    // activeMs reuses the same QUESTION_MINUTES heuristic already used for
    // goal-minutes above, not a new client-timed measurement.
    await recordActivity(req.userId!, { answerCount: 1, activeMs: QUESTION_MINUTES * 60_000 });

    res.json({ correct, user });
  } catch (err) {
    next(err);
  }
});
